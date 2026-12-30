/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * Updates MineBrowser from its GitHub releases.
 *
 * When the browser starts, and every hour after that, the latest release is
 * read from the GitHub API. When its tag is
 * newer than this build, the user is offered the update. Nothing is downloaded
 * or installed before they agree. The installer must match the SHA-256 that
 * GitHub publishes for it, and is checked again right before it runs.
 */

import { AppConstants } from "resource://gre/modules/AppConstants.sys.mjs";
import {
  clearInterval,
  clearTimeout,
  setInterval,
  setTimeout,
} from "resource://gre/modules/Timer.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  BrowserWindowTracker: "resource:///modules/BrowserWindowTracker.sys.mjs",
  MineDownloadService:
    "moz-src:///browser/components/minedownloads/MineDownloadService.sys.mjs",
  WindowsRegistry: "resource://gre/modules/WindowsRegistry.sys.mjs",
});
ChromeUtils.defineLazyGetter(lazy, "log", () =>
  console.createInstance({ prefix: "MineUpdater", maxLogLevel: "Warn" })
);

const P = "minebrowser.update.";
const REPO = "https://github.com/diegonguyen86/MineBrowser";
const RELEASES_PAGE = `${REPO}/releases/latest`;
const ASSET_PREFIX = `${REPO}/releases/download/`;
const ASSET_NAME = /^MineBrowser-Setup-[\d.]+\.exe$/;
const UNINSTALL_KEY =
  "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\MineBrowser";
const NOTIFICATION_ID = "minebrowser-update";
const FTL = "browser/minedownloads.ftl";

// Lets the first window finish opening.
const FIRST_CHECK_MS = 5 * 1000;
const CHECK_TIMEOUT_MS = 30 * 1000;
const CHECK_EVERY_MS = 60 * 60 * 1000;
const MAX_INSTALLER_BYTES = 1024 * 1024 * 1024;

/**
 * Picks the installer out of a GitHub "release" object.
 *
 * @param {object} release
 * @param {string} current - version of the running build
 * @param {string} [assetPrefix] - where installers may be downloaded from
 * @returns {?{version: string, url: string, sha256: string, size: number, notesUrl: string}}
 *   null when the release is not newer
 * @throws when a newer release has no installer that can be verified
 */
export function parseRelease(release, current, assetPrefix = ASSET_PREFIX) {
  const version = /^v?(\d+(?:\.\d+){1,3})$/.exec(release?.tag_name)?.[1];
  if (!version) {
    throw new Error("release has no usable version tag");
  }
  if (
    release.draft ||
    release.prerelease ||
    Services.vc.compare(version, current) <= 0
  ) {
    return null;
  }
  const asset = release.assets?.find(a => ASSET_NAME.test(a.name));
  const sha256 = /^sha256:([0-9a-f]{64})$/.exec(asset?.digest)?.[1];
  if (
    !sha256 ||
    !asset.browser_download_url?.startsWith(assetPrefix) ||
    !(asset.size > 0 && asset.size <= MAX_INSTALLER_BYTES)
  ) {
    throw new Error("release has no installer that can be verified");
  }
  return {
    version,
    url: asset.browser_download_url,
    sha256,
    size: asset.size,
    notesUrl: `${REPO}/releases/tag/${release.tag_name}`,
  };
}

/** Checks for, downloads and starts updates; owns the notification bar. */
class Updater {
  /**
   * idle | checking | current | available | downloading | ready | error
   */
  state = "idle";
  update = null;
  percent = 0;

  #timer = null;
  #listeners = new Set();
  #notification = null;
  // The version the user was told about; closing the bar is an answer.
  #announced = null;
  #abort = null;

  // Replaced by tests, which cannot use GitHub or run an installer.
  assetPrefix = ASSET_PREFIX;

  get version() {
    return Services.prefs.getStringPref("minebrowser.version", "0.0");
  }

  get #dir() {
    return PathUtils.join(PathUtils.localProfileDir, "mineupdate");
  }

  get #installer() {
    return PathUtils.join(
      this.#dir,
      `MineBrowser-Setup-${this.update.version}.exe`
    );
  }

  // ---------------------------------------------- category manager entry points

  browserFirstWindowReady() {
    if (AppConstants.platform !== "win" || Cu.isInAutomation) {
      return;
    }
    setTimeout(() => this.checkInBackground(), FIRST_CHECK_MS);
    this.#timer = setInterval(() => this.checkInBackground(), CHECK_EVERY_MS);
  }

  browserQuitApplicationGranted() {
    clearInterval(this.#timer);
    this.#abort?.abort();
  }

  /** The check that nobody asked for: silent unless there is an update. */
  async checkInBackground() {
    if (!Services.prefs.getBoolPref(P + "auto", true)) {
      return;
    }
    // An update that is already on offer stays as it is.
    if (this.state !== "available") {
      await this.check();
    }
    if (
      ["available", "ready"].includes(this.state) &&
      this.#announced !== this.update.version
    ) {
      this.#announced = this.update.version;
      await this.notifyUser();
    }
  }

  // ------------------------------------------------------------------- state

  /**
   * @param {Function} listener - called after every state change
   * @returns {Function} removes the listener
   */
  subscribe(listener) {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  #set(state, percent = 0) {
    this.state = state;
    this.percent = percent;
    for (const listener of this.#listeners) {
      try {
        listener();
      } catch (e) {
        lazy.log.error(e);
      }
    }
  }

  /** Reads the latest release. Never throws; the result is in `state`. */
  async check() {
    if (["checking", "downloading", "ready"].includes(this.state)) {
      return;
    }
    this.#set("checking");
    this.#abort = new AbortController();
    const timeout = setTimeout(() => this.#abort.abort(), CHECK_TIMEOUT_MS);
    try {
      const response = await fetch(Services.prefs.getStringPref(P + "url"), {
        credentials: "omit",
        cache: "no-store",
        headers: { Accept: "application/vnd.github+json" },
        signal: this.#abort.signal,
      });
      // 404: the repository has no release yet.
      if (!response.ok && response.status !== 404) {
        throw new Error(`HTTP ${response.status}`);
      }
      this.update = response.ok
        ? parseRelease(await response.json(), this.version, this.assetPrefix)
        : null;
      if (!this.update) {
        // The installer of the version that is now running.
        await IOUtils.remove(this.#dir, {
          recursive: true,
          ignoreAbsent: true,
        });
      }
      this.#set(this.update ? "available" : "current");
    } catch (e) {
      lazy.log.warn("check failed", e);
      this.update = null;
      this.#set("error");
    } finally {
      clearTimeout(timeout);
    }
  }

  /** Downloads and verifies the offered installer. */
  async download() {
    if (!this.update || ["downloading", "ready"].includes(this.state)) {
      return;
    }
    this.#set("downloading");
    this.#abort = new AbortController();
    const { url, size, sha256 } = this.update;
    const path = this.#installer;
    try {
      if (!(await this.#verify(path, sha256))) {
        await IOUtils.remove(this.#dir, {
          recursive: true,
          ignoreAbsent: true,
        });
        await IOUtils.makeDirectory(this.#dir);
        const response = await fetch(url, {
          credentials: "omit",
          cache: "no-store",
          signal: this.#abort.signal,
        });
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        let done = 0;
        for await (const chunk of response.body) {
          done += chunk.length;
          if (done > size) {
            throw new Error("installer is larger than announced");
          }
          await IOUtils.write(path, chunk, { mode: "appendOrCreate" });
          const percent = Math.floor((100 * done) / size);
          if (percent !== this.percent) {
            this.#set("downloading", percent);
          }
        }
        if (!(await this.#verify(path, sha256))) {
          throw new Error("installer does not match its SHA-256");
        }
      }
      this.#set("ready", 100);
    } catch (e) {
      lazy.log.warn("download failed", e);
      await IOUtils.remove(path, { ignoreAbsent: true }).catch(() => {});
      this.#set("error");
    }
  }

  async #verify(path, sha256) {
    return (
      (await IOUtils.exists(path)) &&
      (await IOUtils.computeHexDigest(path, "sha256")) === sha256
    );
  }

  /**
   * Only a copy made by our installer can be upgraded by it; one that was
   * unpacked or built locally gets the download page instead.
   */
  get canInstall() {
    const dir = Services.dirsvc.get("GreD", Ci.nsIFile);
    const uninstaller = dir.clone();
    uninstaller.append("uninstall.exe");
    const registered = lazy.WindowsRegistry.readRegKey(
      Ci.nsIWindowsRegKey.ROOT_KEY_CURRENT_USER,
      UNINSTALL_KEY,
      "InstallLocation"
    );
    return (
      uninstaller.exists() &&
      registered?.toLowerCase() === dir.path.toLowerCase()
    );
  }

  /** Starts the installer and quits; it waits for us, then opens us again. */
  async install() {
    if (this.state !== "ready") {
      return;
    }
    const path = this.#installer;
    if (!(await this.#verify(path, this.update.sha256))) {
      this.#set("error");
      return;
    }
    const cancel = Cc["@mozilla.org/supports-PRBool;1"].createInstance(
      Ci.nsISupportsPRBool
    );
    Services.obs.notifyObservers(
      cancel,
      "quit-application-requested",
      "restart"
    );
    if (cancel.data) {
      return;
    }
    Services.prefs.setBoolPref(
      "browser.sessionstore.resume_session_once",
      true
    );
    // Inherited through the installer, so the same profile is opened again.
    Services.env.set("XRE_PROFILE_PATH", PathUtils.profileDir);
    Services.env.set("XRE_PROFILE_LOCAL_PATH", PathUtils.localProfileDir);
    try {
      this.launch(path, ["/UPDATE"]);
    } catch (e) {
      lazy.log.error("installer did not start", e);
      Services.prefs.clearUserPref("browser.sessionstore.resume_session_once");
      Services.env.set("XRE_PROFILE_PATH", "");
      Services.env.set("XRE_PROFILE_LOCAL_PATH", "");
      this.#set("error");
      return;
    }
    this.quit();
  }

  launch(path, args) {
    const file = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
    file.initWithPath(path);
    const process = Cc["@mozilla.org/process/util;1"].createInstance(
      Ci.nsIProcess
    );
    process.init(file);
    process.runw(false, args, args.length);
  }

  quit() {
    Services.startup.quit(Ci.nsIAppStartup.eForceQuit);
  }

  /**
   * What the main button does in the current state.
   *
   * @param {Window} win
   */
  async act(win) {
    switch (this.state) {
      case "available":
        if (this.canInstall) {
          await this.download();
        } else {
          this.openPage(win, RELEASES_PAGE);
        }
        break;
      case "ready":
        if (this.#confirmStopDownloads(win)) {
          await this.install();
        }
        break;
      case "idle":
      case "current":
      case "error":
        await this.check();
        break;
    }
  }

  #confirmStopDownloads(win) {
    const busy = lazy.MineDownloadService.list().some(i =>
      ["active", "queued"].includes(i.status)
    );
    if (!busy) {
      return true;
    }
    const l10n = new Localization([FTL, "branding/brand.ftl"], true);
    return Services.prompt.confirm(
      win,
      l10n.formatValueSync("mineupdate-busy-title"),
      l10n.formatValueSync("mineupdate-busy-text")
    );
  }

  openPage(win, url) {
    const target = win?.openWebLinkIn
      ? win
      : lazy.BrowserWindowTracker.getTopWindow();
    target?.openWebLinkIn(url, "tab");
  }

  /**
   * Text and button label for the current state.
   *
   * @returns {{text: ?object, button: ?string}} l10n ids; null means hidden
   */
  describe() {
    const args = {
      version: this.update?.version ?? this.version,
      percent: this.percent,
    };
    const text = id => ({ "l10n-id": id, "l10n-args": args });
    switch (this.state) {
      case "checking":
        return { text: text("mineupdate-checking"), button: null };
      case "current":
        return {
          text: text("mineupdate-current"),
          button: "mineupdate-button-check",
        };
      case "available":
        return {
          text: text("mineupdate-available"),
          button: this.canInstall
            ? "mineupdate-button-update"
            : "mineupdate-button-page",
        };
      case "downloading":
        return { text: text("mineupdate-downloading"), button: null };
      case "ready":
        return {
          text: text("mineupdate-ready"),
          button: "mineupdate-button-restart",
        };
      case "error":
        return {
          text: text("mineupdate-error"),
          button: "mineupdate-button-retry",
        };
    }
    return { text: null, button: "mineupdate-button-check" };
  }

  // ----------------------------------------------------------------- windows

  /**
   * Shows the notification bar and keeps it in step with the state.
   *
   * @param {Window} win
   */
  async notifyUser(win = lazy.BrowserWindowTracker.getTopWindow()) {
    if (!win || this.#notification?.isConnected) {
      return;
    }
    win.MozXULElement.insertFTLIfNeeded(FTL);
    let unsubscribe = () => {};
    const buttons = () => {
      const { button } = this.describe();
      const list = [];
      if (button) {
        list.push({
          "l10n-id": button,
          primary: true,
          callback: () => {
            this.act(win);
            return true; // keep the bar open
          },
        });
      }
      if (this.update) {
        list.push({
          "l10n-id": "mineupdate-button-notes",
          callback: () => {
            this.openPage(win, this.update.notesUrl);
            return true;
          },
        });
      }
      return list;
    };
    const box = win.gNotificationBox;
    const notification = await box.appendNotification(
      NOTIFICATION_ID,
      {
        label: this.describe().text,
        priority: box.PRIORITY_INFO_HIGH,
        eventCallback: event => {
          if (event === "disconnected") {
            unsubscribe();
          }
        },
      },
      buttons()
    );
    this.#notification = notification;
    let shown = this.state;
    unsubscribe = this.subscribe(() => {
      if (this.state === "current") {
        box.removeNotification(notification);
        return;
      }
      notification.label = this.describe().text;
      if (shown !== this.state) {
        shown = this.state;
        notification.buttonContainer.replaceChildren();
        notification.setButtons(buttons());
      }
    });
  }

  /**
   * Fills the update area of the About window (patch 0103).
   *
   * @param {Window} win
   */
  initAboutDialog(win) {
    const doc = win.document;
    win.MozXULElement.insertFTLIfNeeded(FTL);
    const box = doc.createXULElement("vbox");
    box.id = "mineUpdateBox";
    const version = doc.createXULElement("description");
    doc.l10n.setAttributes(version, "mineupdate-version", {
      version: this.version,
    });
    const status = doc.createXULElement("description");
    status.id = "mineUpdateStatus";
    const row = doc.createXULElement("hbox");
    const button = doc.createXULElement("button");
    button.id = "mineUpdateButton";
    button.addEventListener("command", () => this.act(win));
    row.append(button);
    box.append(version, status, row);
    doc.getElementById("updateBox").append(box);

    const render = () => {
      const { text, button: label } = this.describe();
      status.hidden = !text;
      if (text) {
        doc.l10n.setAttributes(status, text["l10n-id"], text["l10n-args"]);
      }
      button.hidden = !label;
      if (label) {
        doc.l10n.setAttributes(button, label);
      }
      win.requestAnimationFrame(() => win.sizeToContent());
    };
    const unsubscribe = this.subscribe(render);
    win.addEventListener("unload", unsubscribe, { once: true });
    render();
    if (this.state !== "available") {
      this.check();
    }
  }
}

export const MineUpdater = new Updater();
