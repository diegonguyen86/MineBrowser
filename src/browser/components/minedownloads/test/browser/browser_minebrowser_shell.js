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
