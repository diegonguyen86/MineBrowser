/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * Keeps memory low: tabs that have not been looked at for a while go to sleep
 * (they are discarded, and load again when selected), and caches are trimmed
 * when the user walks away.
 *
 * Gecko's TabUnloader already knows which tabs must stay: the selected tab,
 * sound, picture-in-picture, calls and private windows. It only acts when
 * Windows runs out of memory; this module applies the same rules by time.
 */

import {
  clearInterval,
  setInterval,
} from "resource://gre/modules/Timer.sys.mjs";
import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  SessionStore: "resource:///modules/sessionstore/SessionStore.sys.mjs",
  TabUnloader: "moz-src:///browser/components/tabbrowser/TabUnloader.sys.mjs",
});
XPCOMUtils.defineLazyServiceGetter(
  lazy,
  "idleService",
  "@mozilla.org/widget/useridleservice;1",
  Ci.nsIUserIdleService
);
// Minutes without looking at a tab; 0 turns sleeping off.
XPCOMUtils.defineLazyPreferenceGetter(
  lazy,
  "sleepMinutes",
  "minebrowser.memory.sleepMinutes",
  15
);
XPCOMUtils.defineLazyPreferenceGetter(
  lazy,
  "saver",
  "minebrowser.memory.saver",
  false,
  () => MineMemory.applySaver()
);

const CHECK_MS = 60 * 1000;
const SAVER_MINUTES = 2;
// Default values in super saver mode: tabs of one site share a process, and no
// spare process waits for the next site. Sites stay isolated from each other.
const SAVER_PREFS = {
  "dom.ipc.processCount.webIsolated": 1,
  "dom.ipc.processPrelaunch.fission.number": 0,
};
const AWAY_SECONDS = 5 * 60;
// Trimming can make pages stutter, so it waits for a short pause.
const PAUSE_SECONDS = 30;

// True when any frame of the tab's current page has text in a field or a chosen
// file. Check boxes, lists and empty fields do not count: many pages set those
// by themselves, and SessionStore brings them back when the tab wakes up.
function hasFormData(node) {
  if (!node) {
    return false;
  }
  const { id, xpath, innerHTML } = node.formdata ?? {};
  return (
    !!innerHTML ||
    [...Object.values(id ?? {}), ...Object.values(xpath ?? {})].some(value =>
      typeof value === "string" ? value.trim() : value?.type === "file"
    ) ||
    !!node.children?.some(hasFormData)
  );
}

/** The memory saver of this browser session. */
class Memory {
  #timer = null;
  #sleeping = false;
  #trimAtPause = false;
  // Browser to the site of a game that was played in it.
  #awake = new WeakMap();
  #normalPrefs = null;

  browserFirstWindowReady() {
    if (!this.#timer) {
      this.applySaver();
      this.#timer = setInterval(() => this.sleepIdleTabs(), CHECK_MS);
      lazy.idleService.addIdleObserver(this, AWAY_SECONDS);
      lazy.idleService.addIdleObserver(this, PAUSE_SECONDS);
    }
  }

  browserQuitApplicationGranted() {
    if (this.#timer) {
      clearInterval(this.#timer);
      this.#timer = null;
      lazy.idleService.removeIdleObserver(this, AWAY_SECONDS);
      lazy.idleService.removeIdleObserver(this, PAUSE_SECONDS);
    }
  }

  observe(subject, topic) {
    if (
      topic === "idle" &&
      (this.#trimAtPause || lazy.idleService.idleTime >= AWAY_SECONDS * 1000)
    ) {
      this.trim();
    }
  }

  /** Minutes until a tab sleeps, 0 for never. */
  get minutes() {
    return lazy.saver ? SAVER_MINUTES : lazy.sleepMinutes;
  }

  /** Follows the super saver switch; a value the user set always wins. */
  applySaver() {
    const defaults = Services.prefs.getDefaultBranch("");
    if (lazy.saver && !this.#normalPrefs) {
      this.#normalPrefs = {};
      for (const [name, value] of Object.entries(SAVER_PREFS)) {
        this.#normalPrefs[name] = defaults.getIntPref(name);
        defaults.setIntPref(name, value);
      }
    } else if (!lazy.saver && this.#normalPrefs) {
      for (const [name, value] of Object.entries(this.#normalPrefs)) {
        defaults.setIntPref(name, value);
      }
      this.#normalPrefs = null;
    }
  }

  /**
   * Keeps a tab awake for as long as it shows its current site.
   *
   * @param {Browser} browser
   */
  keepAwake(browser) {
    this.#awake.set(browser, browser.currentURI.prePath);
  }

  /** Asks every process to drop caches and collect garbage. */
  trim() {
    this.#trimAtPause = false;
    Services.obs.notifyObservers(null, "child-mmu-request");
    Services.obs.notifyObservers(null, "memory-pressure", "heap-minimize");
  }

  /** Tabs that use no memory until they are opened, in all normal windows. */
  countAsleep() {
    let count = 0;
    for (const { gBrowser } of Services.wm.getEnumerator("navigator:browser")) {
      count += gBrowser?.tabs.filter(tab => !tab.linkedPanel).length ?? 0;
    }
    return count;
  }

  /**
   * Puts every tab to sleep that was last used before the limit.
   *
   * @param {number} [minutes]
   * @returns {Promise<number>} how many tabs went to sleep
   */
  async sleepIdleTabs(minutes = this.minutes) {
    if (this.#sleeping || !(minutes > 0)) {
      return 0;
    }
    this.#sleeping = true;
    let count = 0;
    try {
      const candidates = await lazy.TabUnloader.getSortedTabs(minutes * 60000);
      for (const candidate of candidates) {
        if (
          lazy.TabUnloader.isDiscardable(candidate) &&
          (await this.#sleep(candidate, minutes))
        ) {
          count++;
        }
      }
    } finally {
      this.#sleeping = false;
    }
    if (count) {
      // The graphics process and the window keep what the tabs used until asked.
      this.#trimAtPause = true;
      if (lazy.idleService.idleTime >= PAUSE_SECONDS * 1000) {
        this.trim();
      }
    }
    return count;
  }

  async #sleep({ tab, gBrowser }, minutes) {
    const browser = tab.linkedBrowser;
    if (
      tab.pinned ||
      tab.hasAttribute("busy") ||
      // The other half of a split view is visible without being selected.
      browser.browsingContext?.isActive ||
      this.#awake.get(browser) === browser.currentURI.prePath ||
      // The user asked this site for messages, which a sleeping tab misses.
      Services.perms.testPermissionFromPrincipal(
        browser.contentPrincipal,
        "desktop-notification"
      ) === Services.perms.ALLOW_ACTION ||
      !/^https?:/.test(browser.currentURI.spec)
    ) {
      return false;
    }
    await gBrowser.prepareDiscardBrowser(tab);
    // The page may have changed, or the tab been opened, during the flush.
    if (
      !tab.isConnected ||
      Date.now() - tab.lastAccessed < minutes * 60000 ||
      hasFormData(JSON.parse(lazy.SessionStore.getTabState(tab)))
    ) {
      return false;
    }
    // Refuses by itself when the page asks before closing (beforeunload).
    return gBrowser.discardBrowser(tab);
  }
}

export const MineMemory = new Memory();
