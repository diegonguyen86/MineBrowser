/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * MineBrowser's first shell pass.
 *
 * This module deliberately changes only the browser-chrome presentation. It
 * leaves navigation, permissions, find, devtools, WebExtensions and tab
 * handling in Firefox's existing frontend.
 */

const STYLESHEET = "chrome://browser/content/minedownloads/shell.css";

/** Applies the MineBrowser presentation layer to browser windows. */
class MineBrowserShellController {
  #windows = new WeakSet();

  browserFirstWindowReady() {
    for (const win of Services.wm.getEnumerator("navigator:browser")) {
      this.#initWindow(win);
    }
  }

  browserWindowDelayedStartup(win) {
    this.#initWindow(win);
  }

  #initWindow(win) {
    if (this.#windows.has(win) || !win?.document?.documentElement) {
      return;
    }
    this.#windows.add(win);
    win.windowUtils.loadSheetUsingURIString(
      STYLESHEET,
      win.windowUtils.AUTHOR_SHEET
    );
    win.document.documentElement.setAttribute("minebrowser-shell", "true");
  }
}

export const MineBrowserShell = new MineBrowserShellController();
