/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const MANAGER_URL = "chrome://browser/content/minedownloads/manager.xhtml";
const { MineDownloadService } = ChromeUtils.importESModule(
  "moz-src:///browser/components/minedownloads/MineDownloadService.sys.mjs"
);
const { MineDownloadInterceptor } = ChromeUtils.importESModule(
  "moz-src:///browser/components/minedownloads/MineDownloadInterceptor.sys.mjs"
);

add_task(async function test_toolbar_button() {
  await TestUtils.waitForCondition(
    () => document.getElementById("minedownloads-button"),
    "MineDownloads button is created at startup"
  );
  const button = document.getElementById("minedownloads-button");
  Assert.equal(
    CustomizableUI.getPlacementOfWidget("minedownloads-button")?.area,
    CustomizableUI.AREA_NAVBAR,
    "button is in the nav bar"
  );
  Assert.equal(
    getComputedStyle(document.getElementById("downloads-button")).display,
    "none",
    "Firefox's own downloads button is hidden"
  );

  const view = PanelMultiView.getViewNode(document, "PanelUI-minedownloads");
  const shown = BrowserTestUtils.waitForEvent(view, "ViewShown");
  button.click();
  await shown;
  Assert.ok(
    !view.querySelector(".minedownloads-empty").hidden,
    "empty state shown"
  );
  await TestUtils.waitForCondition(
    () => view.querySelector(".minedownloads-empty").textContent
  );
  Assert.ok(
    view.querySelector(".minedownloads-empty").textContent.length,
    "empty text localized"
  );
  const hidden = BrowserTestUtils.waitForEvent(
    view.closest("panel"),
    "popuphidden"
  );
  view.closest("panel").hidePopup();
  await hidden;
});

add_task(async function test_ctrl_j_opens_manager() {
  // A blank tab would be reused, so start from a tab with content.
  const pageTab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    "about:robots"
  );
  const opened = BrowserTestUtils.waitForNewTab(gBrowser, MANAGER_URL, true);
  EventUtils.synthesizeKey("j", { accelKey: true });
  const tab = await opened;
  const browser = tab.linkedBrowser;
  Assert.equal(browser.currentURI.spec, MANAGER_URL);
  const doc = browser.contentDocument;
  await TestUtils.waitForCondition(
    () => doc.getElementById("empty")?.textContent,
    "manager localized"
  );
  Assert.ok(!doc.getElementById("empty").hidden, "manager shows empty state");
  Assert.equal(
    doc.querySelectorAll("#filters button").length,
    11,
    "all filters rendered"
  );
  Assert.ok(doc.title.length, "manager has a title");

  // Ctrl+J again switches to the same tab instead of opening another.
  const tabCount = gBrowser.tabs.length;
  await BrowserTestUtils.switchTab(gBrowser, pageTab);
  EventUtils.synthesizeKey("j", { accelKey: true });
  await TestUtils.waitForCondition(() => gBrowser.selectedTab == tab);
  Assert.equal(gBrowser.tabs.length, tabCount, "no duplicate manager tab");
  BrowserTestUtils.removeTab(tab);
  BrowserTestUtils.removeTab(pageTab);
});

add_task(async function test_small_file_stays_with_firefox() {
  Assert.equal(
    await MineDownloadService.isAria2Available(),
    true,
    "aria2 is bundled"
  );
  const fakeLauncher = {
    source: Services.io.newURI("https://example.com/small.zip"),
    browsingContextId: gBrowser.selectedBrowser.browsingContext.id,
    suggestedFileName: "small.zip",
    contentLength: 10 * 1024,
    MIMEInfo: null,
  };
  MineDownloadInterceptor.remember("https://example.com/small.zip", {
    method: "GET",
    hasAuthorization: false,
    referrer: "",
  });
  Assert.equal(
    await MineDownloadInterceptor.maybeTakeOver(fakeLauncher, "small.zip"),
    false,
    "files under minSizeKB are left to Firefox"
  );
});
