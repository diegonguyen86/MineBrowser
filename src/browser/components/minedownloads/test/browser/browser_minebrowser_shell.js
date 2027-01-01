/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

add_task(async function test_minebrowser_shell_keeps_core_controls() {
  await TestUtils.waitForCondition(
    () => document.documentElement.hasAttribute("minebrowser-shell"),
    "MineBrowser shell attribute is applied"
  );

  Assert.equal(
    document.documentElement.getAttribute("minebrowser-shell"),
    "true",
    "shell is enabled on the browser window"
  );
  Assert.notEqual(
    getComputedStyle(document.getElementById("urlbar")).display,
    "none",
    "URL bar remains visible"
  );
  Assert.notEqual(
    getComputedStyle(document.getElementById("back-button")).display,
    "none",
    "back navigation remains visible"
  );
  Assert.equal(
    getComputedStyle(document.getElementById("firefox-view-button")).display,
    "none",
    "Firefox View entry is hidden"
  );
  for (const id of ["toolbar-menubar", "PersonalToolbar"]) {
    // Users toggle these from the toolbar context menu; the shell must not
    // override that choice with display: none.
    const toolbar = document.getElementById(id);
    const hiding =
      toolbar.getAttribute("type") === "menubar" ? "autohide" : "collapsed";
    const wasVisible = toolbar.getAttribute(hiding) !== "true";
    setToolbarVisibility(toolbar, true, false, false);
    Assert.notEqual(
      getComputedStyle(toolbar).display,
      "none",
      `${id} can still be shown by the user`
    );
    setToolbarVisibility(toolbar, wasVisible, false, false);
  }
  Assert.notEqual(
    getComputedStyle(document.getElementById("unified-extensions-button"))
      .display,
    "none",
    "WebExtension toolbar entry remains visible"
  );
  Assert.notEqual(
    getComputedStyle(document.getElementById("minedownloads-button")).display,
    "none",
    "MineDownloads entry remains visible"
  );
});

add_task(async function test_no_frame_around_the_window() {
  const win = await BrowserTestUtils.openNewBrowserWindow();
  const doc = win.document;
  const box = selector => doc.querySelector(selector).getBoundingClientRect();
  Assert.ok(
    doc.documentElement.hasAttribute("minebrowser-shell"),
    "a new window has the shell"
  );
  const toolbox = box("#navigator-toolbox");
  Assert.equal(toolbox.left, 0, "toolbars start at the left edge");
  Assert.equal(toolbox.top, 0, "toolbars start at the top edge");
  Assert.equal(toolbox.right, win.innerWidth, "and end at the right edge");

  const tab = win.gBrowser.selectedTab.getBoundingClientRect();
  Assert.equal(
    doc.elementFromPoint(tab.left + tab.width / 2, 0).closest("tab"),
    win.gBrowser.selectedTab,
    "the tab can be clicked at the very top of the window"
  );
  Assert.equal(
    win.getComputedStyle(win.gBrowser.tabContainer, "::before").display,
    "none",
    "nothing keeps the first tab from the edge"
  );
  const page = win.gBrowser.selectedBrowser.getBoundingClientRect();
  Assert.equal(page.left, 0, "the page has no frame on the left");
  Assert.equal(page.right, win.innerWidth, "on the right");
  Assert.equal(page.bottom, win.innerHeight, "and at the bottom");

  const close = doc.querySelector("#TabsToolbar .titlebar-close");
  if (BrowserTestUtils.isVisible(close)) {
    Assert.equal(
      doc.elementFromPoint(win.innerWidth - 1, 0).closest("toolbarbutton"),
      close,
      "the corner of the window closes it"
    );
  }
  await BrowserTestUtils.closeWindow(win);
});
