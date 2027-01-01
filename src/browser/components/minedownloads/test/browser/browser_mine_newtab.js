/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { PlacesTestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/PlacesTestUtils.sys.mjs"
);

const SITE =
  "https://example.com/browser/browser/components/minedownloads/test/browser/file_media_candidate.html";

add_setup(async function () {
  await PlacesUtils.history.clear();
  await PlacesTestUtils.addVisits(
    Array.from({ length: 4 }, () => ({
      uri: SITE,
      transition: PlacesUtils.history.TRANSITION_TYPED,
    }))
  );
  registerCleanupFunction(() => PlacesUtils.history.clear());
});

add_task(async function test_newtab() {
  for (const url of ["about:newtab", "about:home"]) {
    await BrowserTestUtils.withNewTab(url, async browser => {
      const doc = browser.contentDocument;
      ok(!browser.isRemoteBrowser, `${url} needs no content process`);
      is(gURLBar.value, "", "the address bar stays empty");
      ok(doc.getElementById("greeting"), "MineBrowser's page is shown");

      doc.getElementById("search").click();
      ok(gURLBar.focused, "the search box opens the address bar");

      const link = await BrowserTestUtils.waitForCondition(
        () => doc.querySelector(".site"),
        "a visited site is listed"
      );
      is(link.href, SITE, "with its address");
      const loaded = BrowserTestUtils.browserLoaded(browser, false, SITE);
      link.click();
      await loaded;
      ok(
        gBrowser.selectedBrowser.isRemoteBrowser,
        "sites load in their own process"
      );
      ok(
        gBrowser.contentPrincipal.isContentPrincipal,
        "and without the page's privileges"
      );
    });
  }
});

add_task(async function test_activity_stream_is_not_started() {
  const { AboutNewTab } = ChromeUtils.importESModule(
    "resource:///modules/AboutNewTab.sys.mjs"
  );
  ok(!AboutNewTab.activityStream, "Mozilla's new tab code never starts");
});

add_task(async function test_add_change_and_remove_a_site() {
  const { NewTabUtils } = ChromeUtils.importESModule(
    "resource://gre/modules/NewTabUtils.sys.mjs"
  );
  const clean = () => {
    for (const link of [...NewTabUtils.pinnedLinks.links]) {
      link && NewTabUtils.pinnedLinks.unpin(link);
    }
    for (const url of [SITE, "https://example.org/", "https://example.net/a"]) {
      NewTabUtils.blockedLinks.unblock({ url });
    }
  };
  registerCleanupFunction(clean);

  await BrowserTestUtils.withNewTab("about:newtab", async browser => {
    const doc = browser.contentDocument;
    const $ = id => doc.getElementById(id);
    const captions = () =>
      [...doc.querySelectorAll("a.site span")].map(s => s.textContent);
    const shows = (text, there = true) =>
      BrowserTestUtils.waitForCondition(
        () => captions().includes(text) === there,
        `${text} ${there ? "shown" : "gone"}`
      );
    const editorOf = text =>
      [...doc.querySelectorAll("#sites li")]
        .find(li => li.querySelector("span").textContent === text)
        .querySelector(".edit");

    const add = await BrowserTestUtils.waitForCondition(
      () => doc.querySelector(".add"),
      "there is a tile to add a site"
    );
    add.click();
    ok($("editor").open, "it opens the editor");
    for (const bad of ["", "two words", "javascript:alert(1)", "file:///C:/"]) {
      $("site-url").value = bad;
      $("site-save").click();
      await BrowserTestUtils.waitForCondition(
        () => !$("site-url").validity.valid,
        `"${bad}" is refused`
      );
      $("site-url").setCustomValidity("");
    }
    $("site-name").value = "My site";
    $("site-url").value = "example.org";
    $("site-save").click();
    await shows("My site");
    ok(!$("editor").open, "the editor closes");
    is(captions()[0], "My site", "chosen sites come first");
    is(
      doc.querySelector("a.site").href,
      "https://example.org/",
      "https is added"
    );
    await BrowserTestUtils.waitForCondition(
      () => doc.querySelector("a.site .letter")?.textContent === "M",
      "a site without an icon shows its first letter"
    );

    editorOf("My site").click();
    is($("site-url").value, "https://example.org/", "address is filled in");
    $("site-name").value = "Changed";
    $("site-url").value = "https://example.net/a";
    $("site-save").click();
    await shows("Changed");
    await shows("My site", false);

    editorOf("Changed").click();
    $("site-remove").click();
    await shows("Changed", false);

    editorOf("example.com").click();
    $("site-remove").click();
    await shows("example.com", false);
  });
});

add_task(async function test_drag_and_drop() {
  const { NewTabUtils } = ChromeUtils.importESModule(
    "resource://gre/modules/NewTabUtils.sys.mjs"
  );
  const { pinnedLinks } = NewTabUtils;
  const clean = () => {
    pinnedLinks.links.splice(0);
    pinnedLinks.save();
  };
  registerCleanupFunction(clean);
  clean();
  ["a", "b", "c"].forEach((label, i) =>
    pinnedLinks.pin({ url: `https://${label}.example.org/`, label }, i)
  );
  const saved = () => pinnedLinks.links.map(link => link.label).join("");

  await BrowserTestUtils.withNewTab("about:newtab", async browser => {
    const win = browser.contentWindow;
    const doc = browser.contentDocument;
    const shown = () =>
      [...doc.querySelectorAll("a.site span")]
        .map(span => span.textContent)
        .join("");
    const tile = label =>
      [...doc.querySelectorAll("a.site")].find(
        a => a.querySelector("span").textContent === label
      );
    const fire = (type, target, dataTransfer, over = target) => {
      const { left, top, width, height } = over.getBoundingClientRect();
      const event = new win.DragEvent(type, {
        bubbles: true,
        cancelable: true,
        dataTransfer,
        clientX: left + width / 2,
        clientY: top + height / 2,
      });
      target.dispatchEvent(event);
      return event;
    };
    const order = text =>
      BrowserTestUtils.waitForCondition(
        () => shown().startsWith(text) && !doc.querySelector(".dragged"),
        `order is ${text}`
      );
    // The page draws its tiles anew after every drag.
    const redrawn = async action => {
      const old = tile("b");
      action();
      await BrowserTestUtils.waitForCondition(
        () => !old.isConnected && tile("b"),
        "tiles are drawn again"
      );
    };
    await order("abc");

    info("move the first site to the end");
    let data = new win.DataTransfer();
    fire("dragstart", tile("a"), data);
    fire("dragover", tile("c"), data);
    ok(shown().startsWith("bca"), "tiles make room while dragging");
    is(saved(), "abc", "nothing is stored before the drop");
    ok(fire("drop", tile("a"), data).defaultPrevented, "the drop is taken");
    await redrawn(() => fire("dragend", tile("a"), data));
    await order("bca");
    is(saved(), "bca", "the new order is stored");

    info("give up");
    await Promise.all(doc.getAnimations().map(a => a.finished));
    data = new win.DataTransfer();
    fire("dragstart", tile("a"), data);
    fire("dragover", tile("b"), data);
    ok(shown().startsWith("abc"), "moved to the front");
    await redrawn(() => fire("dragend", tile("a"), data));
    await order("bca");

    info("a near miss must not open the site");
    data = new win.DataTransfer();
    fire("dragstart", tile("a"), data);
    ok(
      fire("dragover", doc.body, data).defaultPrevented &&
        fire("drop", doc.body, data).defaultPrevented,
      "drops next to the tiles are taken too"
    );
    await redrawn(() => fire("dragend", tile("a"), data));
    await order("bca");

    info("drop a link from elsewhere");
    data = new win.DataTransfer();
    data.setData("text/x-moz-url", "https://d.example.org/\nd");
    ok(
      fire("dragover", doc.getElementById("sites"), data).defaultPrevented,
      "links are welcome"
    );
    await redrawn(() => fire("drop", doc.getElementById("sites"), data));
    await order("bcad");
    is(saved(), "bcad", "the link became a site");

    info("with the mouse, through a real drag session");
    await Promise.all(doc.getAnimations().map(a => a.finished));
    await EventUtils.synthesizePlainDragAndDrop({
      srcElement: tile("d"),
      destElement: tile("b"),
      srcWindow: win,
      destWindow: win,
      // The corners of a tile are round.
      srcX: 40,
      srcY: 40,
    });
    await order("dbca");
    is(saved(), "dbca", "the order is stored");
    is(browser.currentURI.spec, "about:newtab", "and no site was opened");
  });
});
