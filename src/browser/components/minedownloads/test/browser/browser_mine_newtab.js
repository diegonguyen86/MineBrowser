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
