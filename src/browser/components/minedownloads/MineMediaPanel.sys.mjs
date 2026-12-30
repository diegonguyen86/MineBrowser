/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * "Download video & audio" toolbar button and panel.
 *
 * Lists what the selected tab's video can be saved as (the same choices as
 * the bar over the video: yt-dlp qualities, MP3, captured HLS/DASH streams,
 * the original file). The button lights up when the tab has a <video> or a
 * stream. Choices are read and started by the frame's MineMediaParent, so
 * the page never supplies URLs, cookies or format selectors.
 */

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  BrowserWindowTracker: "resource:///modules/BrowserWindowTracker.sys.mjs",
  CustomizableUI:
    "moz-src:///browser/components/customizableui/CustomizableUI.sys.mjs",
});
XPCOMUtils.defineLazyPreferenceGetter(
  lazy,
  "enabled",
  "minebrowser.downloads.enabled",
  true
);

const WIDGET_ID = "minemedia-button";
const VIEW_ID = "PanelUI-minemedia";
const REGISTRY_TOPIC = "minemedia-candidates-changed";

/**
 * @param {number} bytes
 * @returns {string} "12.3 MB", or "" when unknown
 */
function formatSize(bytes) {
  if (!(bytes > 0)) {
    return "";
  }
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value.toFixed(value >= 100 ? 0 : 1)} ${units[unit]}`;
}

/**
 * The MineMedia actor of the frame that plays the tab's video: the top
 * document, or the first subframe that has a <video> or a stream.
 *
 * @param {object} browser
 * @returns {object|null} MineMediaParent
 */
function mediaActor(browser) {
  const top = browser?.browsingContext;
  if (!top) {
    return null;
  }
  let first = null;
  for (const context of top.getAllBrowsingContextsInSubtree()) {
    let actor = null;
    try {
      actor = context.currentWindowGlobal?.getActor("MineMedia");
    } catch {
      // Not an http(s) document.
    }
    if (!actor) {
      continue;
    }
    first ??= actor;
    if (actor.hasMedia()) {
      return actor;
    }
  }
  return first;
}

/**
 *
 */
class Panel {
  #started = false;
  #windows = new WeakSet();

  browserFirstWindowReady() {
    if (!lazy.enabled) {
      return;
    }
    this.#createWidget();
    Services.obs.addObserver(this, REGISTRY_TOPIC);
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
      Services.obs.removeObserver(this, REGISTRY_TOPIC);
    }
  }

  #initWindow(win) {
    if (this.#windows.has(win)) {
      return;
    }
    this.#windows.add(win);
    win.MozXULElement.insertFTLIfNeeded("browser/minedownloads.ftl");
    win.gBrowser.tabContainer.addEventListener("TabSelect", () =>
      this.#updateButton(win)
    );
    win.gBrowser.addProgressListener({
      onLocationChange: webProgress => {
        if (webProgress.isTopLevel) {
          this.#updateButton(win);
        }
      },
      QueryInterface: ChromeUtils.generateQI([
        "nsIWebProgressListener",
        "nsISupportsWeakReference",
      ]),
    });
    this.#updateButton(win);
  }

  #createWidget() {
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
      l10nId: "minemedia-panel-button",
      defaultArea: lazy.CustomizableUI.AREA_NAVBAR,
      showInPrivateBrowsing: true,
      onBeforeCreated: doc => {
        doc.defaultView.MozXULElement.insertFTLIfNeeded(
          "browser/minedownloads.ftl"
        );
        if (!doc.getElementById(VIEW_ID)) {
          this.#buildView(doc);
        }
        return true;
      },
      onCreated: node => this.#updateButton(node.ownerGlobal),
      onViewShowing: event => this.#show(event.target),
    });
  }

  #buildView(doc) {
    const view = doc.createXULElement("panelview");
    view.id = VIEW_ID;
    view.className = "minedownloads-view minemedia-view";
    view.setAttribute("flex", "1");
    const header = doc.createElement("h2");
    header.className = "minedownloads-view-title";
    doc.l10n.setAttributes(header, "minemedia-panel-title");
    const page = doc.createElement("p");
    page.className = "minemedia-page";
    const status = doc.createElement("p");
    status.className = "minedownloads-empty minemedia-status";
    status.setAttribute("role", "status");
    const list = doc.createElement("div");
    list.className = "minedownloads-list minemedia-list";
    const body = doc.createXULElement("vbox");
    body.className = "panel-subview-body";
    const show = doc.createElement("button");
    show.className = "minemedia-show-button subviewbutton";
    show.hidden = true;
    doc.l10n.setAttributes(show, "minemedia-panel-show-button");
    body.append(page, list, status, show);
    view.append(header, body);
    doc.getElementById("appMenu-viewCache").appendChild(view);
    return view;
  }

  /**
   * Fills the panel for the selected tab. Choices come from the parent actor,
   * which shares one yt-dlp run with the bar over the video.
   *
   * @param {Element} view
   */
  async #show(view) {
    const doc = view.ownerDocument;
    const win = doc.defaultView;
    const browser = win.gBrowser.selectedBrowser;
    const list = view.querySelector(".minemedia-list");
    const status = view.querySelector(".minemedia-status");
    const page = view.querySelector(".minemedia-page");
    page.textContent = browser.contentTitle || browser.currentURI?.spec || "";
    list.replaceChildren();
    status.hidden = false;
    const actor = mediaActor(browser);
    const showButton = view.querySelector(".minemedia-show-button");
    showButton.hidden = !actor?.hasMedia() || !actor.buttonHidden;
    showButton.onclick = () => {
      actor.showButton();
      showButton.hidden = true;
    };
    if (!actor?.hasMedia()) {
      doc.l10n.setAttributes(status, "minemedia-panel-empty");
      view.dataset.state = "empty";
      return;
    }
    doc.l10n.setAttributes(status, "minemedia-probing");
    view.dataset.state = "probing";
    let result = null;
    try {
      result = await actor.probeForPanel();
    } catch {}
    if (win.gBrowser.selectedBrowser !== browser || !view.isConnected) {
      return;
    }
    view.dataset.state = result?.status ?? "failed";
    const choices = result?.status === "choices" ? result.choices : [];
    if (!choices.length) {
      if (result?.status === "error" && result.message) {
        doc.l10n.setAttributes(status, "minemedia-error", {
          message: result.message,
        });
      } else {
        doc.l10n.setAttributes(
          status,
          `minemedia-${result?.status ?? "failed"}`
        );
      }
      return;
    }
    status.hidden = true;
    list.replaceChildren(
      ...choices.map(choice => this.#row(doc, view, actor, choice))
    );
  }

  #row(doc, view, actor, choice) {
    const row = doc.createElement("button");
    row.className = "minemedia-choice subviewbutton";
    row.dataset.choice = choice.id;
    const name = doc.createElement("span");
    name.className = "minemedia-choice-name";
    if (choice.height > 0 && !choice.audioOnly) {
      doc.l10n.setAttributes(name, "minemedia-choice-video", {
        height: String(choice.height),
      });
    } else if (choice.id === "direct") {
      doc.l10n.setAttributes(name, "minemedia-choice-direct");
    } else if (choice.audioOnly) {
      doc.l10n.setAttributes(name, "minemedia-choice-audio");
    } else if (choice.kind) {
      doc.l10n.setAttributes(name, "minemedia-choice-stream", {
        kind: String(choice.kind),
      });
    } else {
      doc.l10n.setAttributes(name, "minemedia-choice-best");
    }
    const size = doc.createElement("span");
    size.className = "minemedia-choice-size";
    size.textContent = formatSize(choice.size);
    row.append(name, size);
    row.addEventListener("click", () => this.#start(view, actor, choice));
    return row;
  }

  async #start(view, actor, choice) {
    if (view.dataset.starting) {
      return;
    }
    view.dataset.starting = "1";
    const doc = view.ownerDocument;
    const status = view.querySelector(".minemedia-status");
    let result = null;
    try {
      result = await actor.startForPanel(choice.id);
    } catch {}
    delete view.dataset.starting;
    if (result?.status === "queued") {
      lazy.CustomizableUI.hidePanelForNode(view);
      return;
    }
    status.hidden = false;
    if (result?.status === "error" && result.message) {
      doc.l10n.setAttributes(status, "minemedia-error", {
        message: result.message,
      });
    } else {
      doc.l10n.setAttributes(status, `minemedia-${result?.status ?? "failed"}`);
    }
  }

  #updateButton(win) {
    const node = win?.document?.getElementById(WIDGET_ID);
    if (!node) {
      return;
    }
    let found = false;
    try {
      found = !!mediaActor(win.gBrowser.selectedBrowser)?.hasMedia();
    } catch {}
    node.toggleAttribute("minemedia-found", found);
    // The panel was opened before the page had its video: fill it now.
    const view = win.document.getElementById(VIEW_ID);
    if (
      found &&
      view?.dataset.state === "empty" &&
      view.closest("panel")?.state === "open"
    ) {
      this.#show(view);
    }
  }

  observe(subject, topic) {
    if (topic !== REGISTRY_TOPIC) {
      return;
    }
    for (const win of lazy.BrowserWindowTracker.orderedWindows) {
      this.#updateButton(win);
    }
  }
}

export const MineMediaPanel = new Panel();
