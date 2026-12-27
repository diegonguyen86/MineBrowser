/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { AddonTestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/AddonTestUtils.sys.mjs"
);

AddonTestUtils.initMochitest(this);

function makeExtension(manifestVersion) {
  const manifest = {
    manifest_version: manifestVersion,
    name: `MineBrowser compatibility MV${manifestVersion}`,
    version: "1.0.0",
    browser_specific_settings: {
      gecko: { id: `minebrowser-mv${manifestVersion}@tests.invalid` },
    },
    permissions: ["storage", "tabs"],
    options_ui: { page: "options.html", open_in_tab: true },
    sidebar_action: { default_panel: "sidebar.html" },
    content_scripts: [{ matches: ["<all_urls>"], js: ["content.js"] }],
  };

  const files = {
    "background.js": `
      browser.test.onMessage.addListener(async message => {
        if (message === "ping") {
          await browser.storage.local.set({ minebrowserTest: true });
          browser.test.sendMessage("pong", await browser.storage.local.get("minebrowserTest"));
        }
      });
      browser.test.sendMessage("background-ready");
    `,
    "content.js":
      "document.documentElement.dataset.minebrowserExtensionTest = 'true';",
    "options.html": "<!doctype html><title>Options</title><p>Options works</p>",
    "sidebar.html": "<!doctype html><title>Sidebar</title><p>Sidebar works</p>",
  };

  // Firefox runs MV3 backgrounds as event pages (background.scripts);
  // background.service_worker is disabled in Firefox desktop.
  manifest.background = { scripts: ["background.js"] };
  if (manifestVersion === 2) {
    manifest.browser_action = { default_title: "MineBrowser test action" };
  } else {
    manifest.action = { default_title: "MineBrowser test action" };
  }
  return ExtensionTestUtils.loadExtension({
    manifest,
    files,
    useAddonManager: "temporary",
  });
}

add_task(async function test_manifest_v2_webextension_baseline() {
  const extension = makeExtension(2);
  await extension.startup();
  await extension.awaitMessage("background-ready");
  extension.sendMessage("ping");
  Assert.deepEqual(
    await extension.awaitMessage("pong"),
    { minebrowserTest: true },
    "MV2 background can use storage and test messaging"
  );
  await extension.unload();
});

add_task(async function test_manifest_v3_webextension_baseline() {
  const extension = makeExtension(3);
  await extension.startup();
  await extension.awaitMessage("background-ready");
  extension.sendMessage("ping");
  Assert.deepEqual(
    await extension.awaitMessage("pong"),
    { minebrowserTest: true },
    "MV3 background can use storage and test messaging"
  );
  await extension.unload();
});
