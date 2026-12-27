/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * Browser-window integration of MineDownloads (docs/03 section 7):
 * toolbar button + panel, Ctrl+J / Tools > Downloads open the manager tab.
 * Entry points are registered in minedownloads.manifest (category manager),
 * so no Firefox file has to be patched for startup.
 */

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  BrowserWindowTracker: "resource:///modules/BrowserWindowTracker.sys.mjs",
  CustomizableUI:
    "moz-src:///browser/components/customizableui/CustomizableUI.sys.mjs",
  MineDownloadInterceptor:
    "moz-src:///browser/components/minedownloads/MineDownloadInterceptor.sys.mjs",
  MineDownloadService:
    "moz-src:///browser/components/minedownloads/MineDownloadService.sys.mjs",
  MineDownloadUtils:
    "moz-src:///browser/components/minedownloads/MineDownloadUtils.sys.mjs",
});
XPCOMUtils.defineLazyPreferenceGetter(
  lazy,
  "enabled",
  "minebrowser.downloads.enabled",
  true
);
XPCOMUtils.defineLazyPreferenceGetter(
  lazy,
  "hideNativeButton",
  "minebrowser.downloads.hideNativeButton",
  true
);

export const MANAGER_URL =
  "chrome://browser/content/minedownloads/manager.xhtml";
const WIDGET_ID = "minedownloads-button";
const VIEW_ID = "PanelUI-minedownloads";
const STYLESHEET = "chrome://browser/content/minedownloads/browser.css";
const TOPIC = "minedownloads-changed";
const PANEL_ITEMS = 10;

/**
 *
 */
class UI {
  #started = false;
  #windows = new WeakSet();

  // ---------------------------------------------- category manager entry points

  async browserFirstWindowReady() {
    if (!lazy.enabled) {
      return;
    }
    await lazy.MineDownloadService.init();
    lazy.MineDownloadInterceptor.init();
    this.#createWidget();
    Services.obs.addObserver(this, TOPIC);
    this.#started = true;
    for (const win of lazy.BrowserWindowTracker.orderedWindows) {
      this.#initWindow(win);
    }
  }

  browserWindowDelayedStartup(win) {
    if (this.#started) {
      this.#initWindow(win);
    }
  }

  browserQuitApplicationGranted() {
    if (this.#started) {
      Services.obs.removeObserver(this, TOPIC);
      lazy.MineDownloadInterceptor.uninit();
    }
  }

  // ------------------------------------------------------------- per window

  #initWindow(win) {
    if (this.#windows.has(win)) {
      return;
    }
    this.#windows.add(win);
    const utils = win.windowUtils;
    utils.loadSheetUsingURIString(STYLESHEET, utils.AUTHOR_SHEET);
    const doc = win.document;
    doc.defaultView.MozXULElement.insertFTLIfNeeded(
      "browser/minedownloads.ftl"
    );
    doc.documentElement.toggleAttribute(
      "minedownloads-hide-native",
      lazy.hideNativeButton
    );

    // Ctrl+J and Tools > Downloads open our manager instead of Firefox's Library.
    const command = doc.getElementById("Tools:Downloads");
    command?.addEventListener(
      "command",
      event => {
        event.stopImmediatePropagation();
        this.openManager(win);
      },
      { capture: true }
    );
    this.#updateButton(doc);
  }

  openManager(win = lazy.BrowserWindowTracker.getTopWindow()) {
    if (!win) {
      return;
    }
    win.switchToTabHavingURI(MANAGER_URL, true, {
      ignoreFragment: "whenComparing",
    });
  }

  // ------------------------------------------------------------------ widget

  #createWidget() {
    // getWidget() returns a "xul" wrapper even for unknown ids.
    if (
      lazy.CustomizableUI.getWidget(WIDGET_ID)?.provider ===
      lazy.CustomizableUI.PROVIDER_API
    ) {
      return;
    }
    lazy.CustomizableUI.createWidget({
      id: WIDGET_ID,
      type: "view",
      viewId: VIEW_ID,
      l10nId: "minedownloads-button",
      defaultArea: lazy.CustomizableUI.AREA_NAVBAR,
      showInPrivateBrowsing: true,
      onBeforeCreated: doc => {
        // The widget can be built before #initWindow() ran for this window.
        doc.defaultView.MozXULElement.insertFTLIfNeeded(
          "browser/minedownloads.ftl"
        );
        if (!doc.getElementById(VIEW_ID)) {
          this.#buildView(doc);
        }
        return true;
      },
      onCreated: node => this.#updateButton(node.ownerDocument),
      onViewShowing: event => this.#renderView(event.target),
    });
  }

  #buildView(doc) {
    const view = doc.createXULElement("panelview");
    view.id = VIEW_ID;
    view.className = "minedownloads-view";
    view.setAttribute("flex", "1");

    const header = doc.createElement("h2");
    header.className = "minedownloads-view-title";
    doc.l10n.setAttributes(header, "minedownloads-panel-title");

    const list = doc.createElement("div");
    list.className = "minedownloads-list";

    const empty = doc.createElement("p");
    empty.className = "minedownloads-empty";
    doc.l10n.setAttributes(empty, "minedownloads-panel-empty");

    const footer = doc.createElement("div");
    footer.className = "minedownloads-footer";
    const openManager = doc.createElement("button");
    doc.l10n.setAttributes(openManager, "minedownloads-panel-open-manager");
    openManager.addEventListener("click", () => {
      lazy.CustomizableUI.hidePanelForNode(view);
      this.openManager(doc.defaultView);
    });
    const pauseAll = doc.createElement("button");
    doc.l10n.setAttributes(pauseAll, "minedownloads-panel-pause-all");
    pauseAll.addEventListener("click", () =>
      lazy.MineDownloadService.pauseAll()
    );
    footer.append(pauseAll, openManager);

    const body = doc.createXULElement("vbox");
    body.className = "panel-subview-body";
    body.append(list, empty);
    view.append(header, body, footer);
    doc.getElementById("appMenu-viewCache").appendChild(view);
    return view;
  }

  #renderView(view) {
    const doc = view.ownerDocument;
    const list = view.querySelector(".minedownloads-list");
    const items = lazy.MineDownloadService.list().slice(0, PANEL_ITEMS);
    view.querySelector(".minedownloads-empty").hidden = !!items.length;
    list.replaceChildren(...items.map(item => this.#renderRow(doc, item)));
  }

  #renderRow(doc, item) {
    const U = lazy.MineDownloadUtils;
    const row = doc.createElement("div");
    row.className = "minedownloads-row";
    row.dataset.id = item.id;
    row.dataset.status = item.status;
    row.dataset.category = item.category;

    const name = doc.createElement("div");
    name.className = "minedownloads-name";
    name.textContent = item.fileName;
    name.title = item.fileName;

    const progress = doc.createElement("progress");
    progress.max = 100;
    progress.value =
      item.totalBytes > 0 ? (100 * item.completedBytes) / item.totalBytes : 0;
    progress.hidden = item.status === "completed";

    const status = doc.createElement("div");
    status.className = "minedownloads-status";
    if (item.status === "active") {
      doc.l10n.setAttributes(status, "minedownloads-status-active", {
        done: U.formatBytes(item.completedBytes),
        total: U.formatBytes(item.totalBytes),
        speed: U.formatSpeed(item.speedBps),
        eta: U.formatEta(item.etaSeconds) || "?",
      });
    } else {
      doc.l10n.setAttributes(status, `minedownloads-status-${item.status}`, {
        size: U.formatBytes(item.totalBytes),
      });
    }

    const actions = doc.createElement("div");
    actions.className = "minedownloads-actions";
    const action = (l10nId, fn) => {
      const b = doc.createElement("button");
      doc.l10n.setAttributes(b, l10nId);
      b.addEventListener("click", e => {
        e.stopPropagation();
        fn();
      });
      actions.append(b);
    };
    const S = lazy.MineDownloadService;
    switch (item.status) {
      case "active":
      case "queued":
        action("minedownloads-action-pause", () => S.pause(item.id));
        action("minedownloads-action-cancel", () => S.cancel(item.id));
        break;
      case "paused":
        action("minedownloads-action-resume", () => S.resume(item.id));
        action("minedownloads-action-cancel", () => S.cancel(item.id));
        break;
      case "completed":
        action("minedownloads-action-open", () => S.openFile(item.id));
        action("minedownloads-action-show", () => S.showInFolder(item.id));
        break;
      case "error":
        action("minedownloads-action-retry", () => S.retry(item.id));
        action("minedownloads-action-remove", () => S.remove(item.id));
        break;
    }
    row.append(name, progress, status, actions);
    return row;
  }

  // ---------------------------------------------------------- button state

  #summary() {
    const items = lazy.MineDownloadService.list();
    const active = items.filter(i => ["active", "queued"].includes(i.status));
    const total = active.reduce((n, i) => n + Math.max(0, i.totalBytes), 0);
    const done = active.reduce((n, i) => n + i.completedBytes, 0);
    let state = "idle";
    if (items.some(i => i.status === "error")) {
      state = "error";
    }
    if (active.length) {
      state = "active";
    }
    return {
      state,
      count: active.length,
      percent: total > 0 ? Math.floor((100 * done) / total) : 0,
    };
  }

  #updateButton(doc, { justCompleted = false } = {}) {
    const node = doc.getElementById(WIDGET_ID);
    if (!node) {
      return;
    }
    const { state, count, percent } = this.#summary();
    node.setAttribute(
      "minedownloads-state",
      justCompleted && state === "idle" ? "done" : state
    );
    node.style.setProperty("--minedownloads-progress", `${percent}%`);
    node.setAttribute("minedownloads-count", count ? String(count) : "");
    if (justCompleted) {
      doc.defaultView.setTimeout(() => {
        if (node.getAttribute("minedownloads-state") === "done") {
          node.setAttribute("minedownloads-state", "idle");
        }
      }, 3000);
    }
  }

  observe(subject, topic, data) {
    if (topic !== TOPIC) {
      return;
    }
    const { type } = JSON.parse(data);
    for (const win of lazy.BrowserWindowTracker.orderedWindows) {
      this.#updateButton(win.document, { justCompleted: type === "completed" });
      const view = win.document.getElementById(VIEW_ID);
      if (
        view?.hasAttribute("visible") ||
        view?.closest("panel")?.state === "open"
      ) {
        this.#renderView(view);
      }
    }
  }
}

export const MineDownloadsUI = new UI();
