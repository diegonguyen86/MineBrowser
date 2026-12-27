/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import {
  MineMediaRegistry,
  isMediaCandidate,
} from "moz-src:///browser/components/minedownloads/MineMediaRegistry.sys.mjs";

/**
 *
 */
class Sniffer {
  #initialized = false;

  browserFirstWindowReady() {
    this.init();
  }

  browserQuitApplicationGranted() {
    this.shutdown();
  }

  init() {
    if (this.#initialized) {
      return;
    }
    this.#initialized = true;
    Services.obs.addObserver(this, "http-on-examine-response");
    ChromeUtils.registerWindowActor("MineMedia", {
      parent: {
        esModuleURI:
          "moz-src:///browser/components/minedownloads/MineMediaParent.sys.mjs",
      },
      child: {
        esModuleURI:
          "moz-src:///browser/components/minedownloads/MineMediaChild.sys.mjs",
        // Media events, plus one look at each loaded document (a video that
        // fails early or loads with preload="none" may fire no event the
        // actor sees). A document without <video> only pays one query.
        events: {
          DOMContentLoaded: {},
          loadstart: { capture: true },
          loadedmetadata: { capture: true },
          emptied: { capture: true },
          encrypted: { capture: true },
        },
      },
      matches: ["http://*/*", "https://*/*"],
      allFrames: true,
    });
  }

  shutdown() {
    if (!this.#initialized) {
      return;
    }
    this.#initialized = false;
    Services.obs.removeObserver(this, "http-on-examine-response");
    ChromeUtils.unregisterWindowActor("MineMedia");
  }

  observe(subject, topic) {
    if (topic !== "http-on-examine-response") {
      return;
    }
    const channel = subject.QueryInterface(Ci.nsIHttpChannel);
    const context = channel.loadInfo?.browsingContext;
    if (!context || !isMediaCandidate(channel.URI.spec, channel.contentType)) {
      return;
    }
    let size = 0;
    try {
      // A ranged response (normal for <video>) carries the full size in
      // Content-Range; Content-Length is only the size of that range.
      const total = /\/(\d+)\s*$/.exec(
        channel.getResponseHeader("Content-Range")
      )?.[1];
      size = Number(total) || 0;
    } catch {}
    if (!size) {
      try {
        size = Number(channel.getResponseHeader("Content-Length")) || 0;
      } catch {}
    }
    MineMediaRegistry.add({
      contextId: context.id,
      tabId: context.top?.id || context.id,
      url: channel.URI.spec,
      contentType: channel.contentType,
      size,
      kind:
        /mpegurl|dash\+xml/i.test(channel.contentType) ||
        /\.(m3u8|mpd)(?:[?#]|$)/i.test(channel.URI.spec)
          ? "manifest"
          : "element",
      source: "network",
    });
    this.#askToScan(context);
  }

  /** Last scan request per browsing context id (ms). */
  #scanAsked = new Map();

  /**
   * Media events alone can miss a video (an error or a cached load can fire
   * before the page is ready), so a media response also asks the document
   * to look for its <video> elements. At most once a second per frame.
   *
   * @param {BrowsingContext} context
   */
  #askToScan(context) {
    const now = Date.now();
    if (now - (this.#scanAsked.get(context.id) ?? 0) < 1000) {
      return;
    }
    this.#scanAsked.set(context.id, now);
    if (this.#scanAsked.size > 200) {
      this.#scanAsked.clear();
    }
    try {
      context.currentWindowGlobal
        ?.getActor("MineMedia")
        .sendAsyncMessage("MineMedia:Scan");
    } catch {
      // Not an http(s) document, or it is going away.
    }
  }
}

export const MineMediaSniffer = new Sniffer();
