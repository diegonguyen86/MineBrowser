/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// Updates from GitHub releases. data: URLs stand in for GitHub, and starting
// the installer and quitting are replaced.

const { MineUpdater } = ChromeUtils.importESModule(
  "moz-src:///browser/components/minedownloads/MineUpdater.sys.mjs"
);

const PAYLOAD = "pretend installer";
const NAME = "MineBrowser-Setup-999.0.0.1.exe";
const DIR = PathUtils.join(PathUtils.localProfileDir, "mineupdate");
const launched = [];
let quits = 0;

async function sha256(text) {
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text)
  );
  return new Uint8Array(hash).toHex();
}

async function offer({ tag = "v999.0.0.1", digest, size } = {}) {
  const release = {
    tag_name: tag,
    assets: [
      {
        name: NAME,
        size: size ?? PAYLOAD.length,
        digest: `sha256:${digest ?? (await sha256(PAYLOAD))}`,
        browser_download_url: `data:application/octet-stream,${encodeURIComponent(PAYLOAD)}`,
      },
    ],
  };
  Services.prefs.setStringPref(
    "minebrowser.update.url",
    `data:application/json,${encodeURIComponent(JSON.stringify(release))}`
  );
}

function reset() {
  MineUpdater.state = "idle";
  MineUpdater.update = null;
}

add_setup(async function () {
  MineUpdater.assetPrefix = "data:";
  MineUpdater.launch = (path, args) => launched.push({ path, args });
  MineUpdater.quit = () => quits++;
  let canInstall = true;
  Object.defineProperty(MineUpdater, "canInstall", {
    configurable: true,
    get: () => canInstall,
    set: value => {
      canInstall = value;
    },
  });
  registerCleanupFunction(async () => {
    delete MineUpdater.launch;
    delete MineUpdater.quit;
    delete MineUpdater.canInstall;
    MineUpdater.assetPrefix =
      "https://github.com/diegonguyen86/MineBrowser/releases/download/";
    reset();
    Services.prefs.clearUserPref("minebrowser.update.url");
    Services.prefs.clearUserPref("minebrowser.update.auto");
    Services.prefs.clearUserPref("browser.sessionstore.resume_session_once");
    Services.env.set("XRE_PROFILE_PATH", "");
    Services.env.set("XRE_PROFILE_LOCAL_PATH", "");
    await IOUtils.remove(DIR, { recursive: true, ignoreAbsent: true });
  });
});

add_task(async function test_update_from_notification() {
  await offer();
  await MineUpdater.check();
  Assert.equal(MineUpdater.state, "available");
  await MineUpdater.notifyUser(window);
  const bar = gNotificationBox.getNotificationWithValue("minebrowser-update");
  Assert.ok(bar, "notification bar shown");
  await document.l10n.translateElements([...bar.buttonContainer.children]);
  const buttons = () => [...bar.buttonContainer.children].map(b => b.label);
  Assert.deepEqual(buttons(), ["Download update", "What’s new"]);
  await BrowserTestUtils.waitForCondition(() =>
    bar.shadowRoot.textContent.includes("999.0.0.1 is available")
  );
  Assert.ok(!(await IOUtils.exists(DIR)), "nothing downloaded before a click");

  await MineUpdater.act(window);
  Assert.equal(MineUpdater.state, "ready");
  Assert.equal(await IOUtils.readUTF8(PathUtils.join(DIR, NAME)), PAYLOAD);
  await document.l10n.translateElements([...bar.buttonContainer.children]);
  Assert.deepEqual(buttons(), ["Restart to update", "What’s new"]);
  Assert.equal(launched.length, 0, "installer not started before the restart");

  await MineUpdater.act(window);
  Assert.deepEqual(launched.pop(), {
    path: PathUtils.join(DIR, NAME),
    args: ["/UPDATE"],
  });
  Assert.equal(quits, 1, "browser quits for the installer");
  Assert.ok(
    Services.prefs.getBoolPref("browser.sessionstore.resume_session_once"),
    "tabs come back"
  );
  Assert.equal(Services.env.get("XRE_PROFILE_PATH"), PathUtils.profileDir);
  gNotificationBox.removeNotification(bar);
});

add_task(async function test_background_check() {
  const bar = () =>
    gNotificationBox.getNotificationWithValue("minebrowser-update");
  const close = async () => {
    const closing = bar();
    gNotificationBox.removeNotification(closing);
    await BrowserTestUtils.waitForCondition(
      () => !closing.isConnected,
      "bar has slid away"
    );
  };
  reset();
  await offer({ tag: "v1.0" });
  await MineUpdater.checkInBackground();
  Assert.ok(!bar(), "silent while up to date");

  await offer({ tag: "v999.0.0.2" });
  Services.prefs.setBoolPref("minebrowser.update.auto", false);
  await MineUpdater.checkInBackground();
  Assert.ok(!bar(), "can be turned off");
  Services.prefs.clearUserPref("minebrowser.update.auto");

  await MineUpdater.checkInBackground();
  Assert.ok(bar(), "a release that came a moment later is announced");
  await close();
  await MineUpdater.checkInBackground();
  Assert.ok(!bar(), "a closed bar stays closed for this version");

  reset();
  await offer({ tag: "v999.0.0.3" });
  await MineUpdater.checkInBackground();
  Assert.ok(bar(), "the next version is announced again");
  await close();
});

add_task(async function test_file_changed_after_download() {
  reset();
  await offer();
  await MineUpdater.check();
  await MineUpdater.download();
  await IOUtils.writeUTF8(PathUtils.join(DIR, NAME), "something else");
  await MineUpdater.install();
  Assert.equal(MineUpdater.state, "error", "changed installer is refused");
  Assert.equal(launched.length, 0, "and never started");
});

add_task(async function test_bad_downloads() {
  for (const bad of [{ digest: "0".repeat(64) }, { size: 3 }]) {
    reset();
    await offer(bad);
    await MineUpdater.check();
    await MineUpdater.download();
    Assert.equal(MineUpdater.state, "error", JSON.stringify(bad));
    Assert.ok(
      !(await IOUtils.exists(PathUtils.join(DIR, NAME))),
      "bad file is deleted"
    );
  }
});

add_task(async function test_up_to_date_and_errors() {
  reset();
  await offer({ tag: "v1.0" });
  await MineUpdater.check();
  Assert.equal(MineUpdater.state, "current");
  Services.prefs.setStringPref("minebrowser.update.url", "data:,not json");
  await MineUpdater.check();
  Assert.equal(MineUpdater.state, "error");
});

add_task(async function test_copy_without_installer_opens_page() {
  reset();
  await offer();
  await MineUpdater.check();
  MineUpdater.canInstall = false;
  const opened = [];
  MineUpdater.openPage = (win, url) => opened.push(url);
  await MineUpdater.act(window);
  delete MineUpdater.openPage;
  MineUpdater.canInstall = true;
  Assert.equal(MineUpdater.state, "available", "nothing downloaded");
  Assert.ok(opened[0].endsWith("/MineBrowser/releases/latest"));
});

add_task(async function test_about_dialog() {
  reset();
  await offer();
  const loaded = BrowserTestUtils.domWindowOpenedAndLoaded(
    null,
    win => win.location.href === "chrome://browser/content/aboutDialog.xhtml"
  );
  openAboutDialog();
  const win = await loaded;
  const button = win.document.getElementById("mineUpdateButton");
  await win.document.l10n.translateElements([button]);
  Assert.ok(
    !win.document.getElementById("checkForUpdatesButton"),
    "Mozilla's updater is gone"
  );
  await BrowserTestUtils.waitForCondition(
    () => button.label === "Download update",
    "offers the update without being asked"
  );
  const status = win.document.getElementById("mineUpdateStatus");
  await BrowserTestUtils.waitForCondition(
    () => status.textContent.includes("999.0.0.1 is available"),
    "names the new version"
  );
  await BrowserTestUtils.closeWindow(win);
});

add_task(async function test_preferences() {
  const tab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    "about:preferences#about"
  );
  const doc = tab.linkedBrowser.contentDocument;
  await BrowserTestUtils.waitForCondition(() => {
    const el = doc.getElementById("setting-control-mineUpdateAuto");
    return el?.controlEl?.checked && BrowserTestUtils.isVisible(el);
  }, "automatic check shown and on by default");
  Assert.ok(doc.getElementById("setting-control-mineUpdateCheck"));
  BrowserTestUtils.removeTab(tab);
});
