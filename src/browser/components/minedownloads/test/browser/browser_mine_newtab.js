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
