/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { MineMediaRegistry } from "moz-src:///browser/components/minedownloads/MineMediaRegistry.sys.mjs";
import { MineDownloadService } from "moz-src:///browser/components/minedownloads/MineDownloadService.sys.mjs";
import {
  parseTrack,
  pickVideo,
  toInfo,
} from "moz-src:///browser/components/minedownloads/MineMetaVideo.sys.mjs";
import { buildChoices } from "moz-src:///browser/components/minedownloads/YtDlp.sys.mjs";
import { setTimeout } from "resource://gre/modules/Timer.sys.mjs";

const STREAM_TYPE = /mpegurl|dash\+xml/i;
const STREAM_URL = /\.(m3u8|mpd)(?:[?#]|$)/i;
const MAX_STREAMS = 3;
// Pages of Facebook and Instagram that yt-dlp cannot read: stories, the feed.
const META_ONLY =
  /^https:\/\/([\w-]+\.)?(facebook|instagram)\.com\/(stories\/|[?#]|$)/;
// The picture of a video often arrives before its sound.
const TRACK_TRIES = 8;
const TRACK_WAIT_MS = 500;
const HIDDEN_PERMISSION = "minemedia-button";

/** Validates media messages in the parent and preserves origin attributes. */
export class MineMediaParent extends JSWindowActorParent {
  /** Last probe of this document; choices are picked from it by id only. */
  #probed = null;
  /** A playable <video> (any source, blob: included) was seen. */
  #hasVideo = false;

  receiveMessage(message) {
    if (message.name === "MineMedia:Probe") {
      return this.#probe(
        message.data?.url,
        message.data?.youTubeId,
        message.data?.source
      );
    }
    if (message.name === "MineMedia:MoveButton") {
      this.#moveButton(message.data);
      return undefined;
    }
    if (message.name === "MineMedia:HideButton") {
      this.#hideButton(message.data?.where);
      return undefined;
    }
    if (message.name === "MineMedia:Start") {
      return this.#start(message.data?.choiceId);
    }
    if (message.name === "MineMedia:HasVideo") {
      if (!this.#hasVideo) {
        this.#hasVideo = true;
        // Lights up the toolbar button (MineMediaPanel).
        Services.obs.notifyObservers(
          null,
          "minemedia-candidates-changed",
          JSON.stringify({ type: "video", contextId: this.browsingContext.id })
        );
      }
      return undefined;
    }
    if (message.name === "MineMedia:DownloadCandidate") {
      return this.#download(message.data?.url);
    }
    if (message.name !== "MineMedia:DOMCandidate") {
      return undefined;
    }
    const data = message.data;
    if (typeof data?.url !== "string") {
      return undefined;
    }
    MineMediaRegistry.add({
      url: data.url,
      contentType: typeof data.contentType === "string" ? data.contentType : "",
      source: "dom",
      kind: "element",
      width: data.width,
      height: data.height,
      contextId: this.browsingContext.id,
      tabId: this.browsingContext.top.id,
    });
    return undefined;
  }

  #moveButton(at) {
    for (const [name, value] of [
      ["buttonX", at?.x],
      ["buttonY", at?.y],
    ]) {
      if (value >= 0 && value <= 1) {
        Services.prefs.setIntPref(
          `minebrowser.media.${name}`,
          Math.round(value * 1000)
        );
      }
    }
  }

  #hideButton(where) {
    if (where === "always") {
      Services.prefs.setBoolPref("minebrowser.media.button", false);
    } else if (where === "site") {
      const { perms } = Services;
      Services.perms.addFromPrincipal(
        this.manager.documentPrincipal,
        HIDDEN_PERMISSION,
        perms.DENY_ACTION,
        this.browsingContext.usePrivateBrowsing
          ? perms.EXPIRE_SESSION
          : perms.EXPIRE_NEVER
      );
    }
  }

  /** The user hid the bar over the videos of this document. */
  get buttonHidden() {
    return (
      !Services.prefs.getBoolPref("minebrowser.media.button", true) ||
      Services.perms.testPermissionFromPrincipal(
        this.manager.documentPrincipal,
        HIDDEN_PERMISSION
      ) === Services.perms.DENY_ACTION
    );
  }

  showButton() {
    Services.prefs.setBoolPref("minebrowser.media.button", true);
    Services.perms.removeFromPrincipal(
      this.manager.documentPrincipal,
      HIDDEN_PERMISSION
    );
    // The video on screen may have been hidden on its own.
    this.sendAsyncMessage("MineMedia:ShowButton");
  }

  /**
   * The page to read a video from. The address of the tab is that page,
   * except where YouTube plays a video over another one.
   *
   * @param {string} youTubeId sent by the content process, so not trusted
   */
  #pageOf(youTubeId) {
    const { documentURI, documentPrincipal } = this.manager;
    if (
      typeof youTubeId === "string" &&
      /^[\w-]{11}$/.test(youTubeId) &&
      documentPrincipal?.schemeIs("https") &&
      /(^|\.)youtube\.com$/.test(documentPrincipal.host)
    ) {
      return `https://www.youtube.com/watch?v=${youTubeId}`;
    }
    return documentURI?.spec ?? "";
  }

  #enabled() {
    return Services.prefs.getBoolPref("minebrowser.downloads.enabled", true);
  }

  /**
   * True when `url` is played directly by a <video> of this document.
   *
   * @param {string} url
   */
  #isDirect(url) {
    if (typeof url !== "string" || !/^https?:/i.test(url)) {
      return false;
    }
    const known = MineMediaRegistry.list(this.browsingContext.id).filter(
      item => item.url === url
    );
    // A playlist is not a file: it is offered as a stream choice instead.
    return (
      known.some(item => item.source === "dom") &&
      !known.some(
        item => item.kind === "manifest" || STREAM_TYPE.test(item.contentType)
      ) &&
      !STREAM_URL.test(url)
    );
  }

  /**
   * HLS / DASH manifests the network sniffer saw for this document, newest
   * first. yt-dlp downloads and merges them like any page video.
   */
  #streams() {
    const seen = new Set();
    const streams = [];
    for (const item of MineMediaRegistry.list(this.browsingContext.id)) {
      if (item.kind !== "manifest" || seen.has(item.url)) {
        continue;
      }
      seen.add(item.url);
      const dash =
        /dash\+xml/i.test(item.contentType) ||
        /\.mpd(?:[?#]|$)/i.test(item.url);
      streams.push({ url: item.url, kind: dash ? "DASH" : "HLS" });
      if (streams.length >= MAX_STREAMS) {
        break;
      }
    }
    return streams;
  }

  /**
   * Reads the captured streams (a page yt-dlp does not know). A player loads
   * the master playlist and then one per quality; the master lists the most
   * heights, so the richest answer wins.
   *
   * @param {string} pageUrl sent as Referer
   * @returns {Promise<{drm: boolean, choices: object[]}>}
   */
  async #probeStreams(pageUrl) {
    const found = await Promise.all(
      this.#streams().map(async stream => {
        try {
          const result = await MineDownloadService.probeVideo(
            stream.url,
            this.browsingContext.originAttributes,
            { referrer: pageUrl }
          );
          return { ...stream, ...result };
        } catch (ex) {
          return {
            ...stream,
            choices: [],
            drm: /DRM protected/i.test(ex?.message),
          };
        }
      })
    );
    const best = found
      .filter(s => s.choices.length)
      .sort((a, b) => b.choices.length - a.choices.length)[0];
    return {
      drm: !best && found.some(s => s.drm),
      choices: (best?.choices ?? []).map(c => ({
        ...c,
        id: `s-${c.id}`,
        kind: best.kind,
        pageUrl: best.url,
        referrer: pageUrl,
      })),
    };
  }

  #metaTracks() {
    return MineMediaRegistry.list(this.browsingContext.id).filter(item =>
      parseTrack(item.url)
    );
  }

  /**
   * The Facebook or Instagram video being watched, from the pieces its
   * player fetched.
   *
   * @param {string} source the <video>'s source, "" for the largest video
   * @param {boolean} wait its first pieces may still be on their way
   * @returns {Promise<?object>} see pickVideo()
   */
  async #metaVideo(source, wait) {
    let video = null;
    for (let i = 0; i < (wait ? TRACK_TRIES : 1); i++) {
      if (i) {
        await new Promise(resolve => setTimeout(resolve, TRACK_WAIT_MS));
      }
      const items = this.#metaTracks();
      if (!items.length) {
        continue;
      }
      let player;
      try {
        player = await this.sendQuery("MineMedia:Player", { source });
      } catch {
        return null;
      }
      // From the content process, so not trusted: it only picks between
      // addresses the network sniffer saw.
      video = pickVideo(items, {
        ids: Array.isArray(player?.ids) ? player.ids.map(String) : [],
        duration: Number(player?.duration) || 0,
      });
      if (
        video?.tracks.some(t => t.hasVideo) &&
        video.tracks.some(t => t.hasAudio)
      ) {
        break;
      }
    }
    return video?.tracks.some(t => t.hasVideo) ? video : null;
  }

  /**
   * Lists what this document's video can be saved as:
   * - yt-dlp's reading of the page (YouTube, Facebook, TikTok... MSE
   *   players included), one choice per height plus MP3;
   * - HLS / DASH streams the network sniffer caught;
   * - the pieces of a Facebook or Instagram video without its own page;
   * - the file itself when a <video> plays a plain http(s) file.
   *
   * @param {string} mediaUrl the <video>'s current source
   * @param {string} [youTubeId] what a YouTube player says it plays
   * @param {string} [source] the same as mediaUrl, blob: included
   */
  async #probe(mediaUrl, youTubeId = "", source = "") {
    if (!this.#enabled()) {
      return { status: "failed" };
    }
    const pageUrl = this.#pageOf(youTubeId);
    const principal = this.manager.documentPrincipal;
    if (!/^https?:/i.test(pageUrl) || !principal || principal.isNullPrincipal) {
      return { status: "failed" };
    }
    const direct = this.#isDirect(mediaUrl) ? mediaUrl : null;
    let status = "unsupported";
    let message = "";
    let result = null;
    const metaOnly = META_ONLY.test(pageUrl);
    try {
      result = metaOnly
        ? null
        : await MineDownloadService.probeVideo(
            pageUrl,
            this.browsingContext.originAttributes
          );
      if (result?.drm) {
        return { status: "drm" };
      }
    } catch (ex) {
      if (["ytdlp-missing", "proxy-unsupported"].includes(ex?.message)) {
        status = ex.message;
      } else if (ex?.message === "timeout") {
        status = "timeout";
      } else {
        status = "error";
        message = String(ex?.message ?? "").slice(0, 300);
      }
      console.warn(`MineMedia: probe of ${pageUrl} failed:`, ex);
    }
    let choices = (result?.choices ?? []).map(c => ({ ...c, pageUrl }));
    if (direct && result?.generic) {
      // yt-dlp only found the file the <video> plays: aria2 fetches that
      // faster, over several connections.
      choices = choices.filter(c => c.audioOnly);
    }
    let info = null;
    if (!choices.length && !direct) {
      const video = await this.#metaVideo(source, metaOnly);
      if (video) {
        info = toInfo(video);
        choices = buildChoices(info).choices.map(c => ({
          ...c,
          pageUrl,
          referrer: pageUrl,
        }));
      }
    }
    if (!choices.length && !direct) {
      const streams = await this.#probeStreams(pageUrl);
      choices = streams.choices;
      if (streams.drm) {
        return { status: "drm" };
      }
    }
    this.#probed = {
      title:
        (choices[0]?.pageUrl === pageUrl && result?.title) ||
        this.browsingContext.top.currentWindowGlobal?.documentTitle ||
        "",
      choices,
      direct,
      info,
    };
    const list = choices.map(c => ({
      id: c.id,
      height: c.height,
      audioOnly: c.audioOnly,
      size: c.size,
      kind: c.kind,
    }));
    if (direct) {
      const item = { id: "direct", height: 0, audioOnly: false, size: 0 };
      // First (the default) unless yt-dlp knows the site: its choices are
      // then at least as good as the file the player picked.
      if (result && !result.generic) {
        list.push(item);
      } else {
        list.unshift(item);
      }
    }
    if (!list.length && result) {
      // yt-dlp answered but found nothing to save. Without any format the
      // page is a list of videos; otherwise say what it saw.
      status = result.formats ? "error" : "no-video";
      message =
        `no video formats (${result.formats} formats). ${result.warning}`
          .trim()
          .slice(0, 300);
      console.warn(`MineMedia: ${pageUrl}: ${message}`);
    }
    return list.length
      ? { status: "choices", choices: list }
      : { status, message };
  }

  /**
   * Players start with a small picture and move to a better one: what was
   * fetched since the list was made counts too.
   *
   * @param {object} info from toInfo()
   */
  #latestInfo(info) {
    const video = pickVideo(this.#metaTracks(), { ids: [info.id] });
    return video?.tracks.length >= info.formats.length ? toInfo(video) : info;
  }

  async #start(choiceId) {
    const probed = this.#probed;
    if (!probed || typeof choiceId !== "string" || !this.#enabled()) {
      return { status: "failed" };
    }
    if (choiceId === "direct") {
      return probed.direct
        ? this.#download(probed.direct)
        : { status: "failed" };
    }
    const choice = probed.choices.find(c => c.id === choiceId);
    if (!choice) {
      return { status: "failed" };
    }
    try {
      const id = await MineDownloadService.addVideo({
        pageUrl: choice.pageUrl,
        choice,
        referrer: choice.referrer,
        info: probed.info && this.#latestInfo(probed.info),
        title: probed.title,
        originAttributes: this.browsingContext.originAttributes,
      });
      return { status: "queued", id };
    } catch (ex) {
      return {
        status: "error",
        message: String(ex?.message ?? "").slice(0, 300),
      };
    }
  }

  /**
   * True when this document has a <video> or a stream worth offering in the
   * toolbar panel.
   */
  hasMedia() {
    return (
      this.#hasVideo ||
      MineMediaRegistry.list(this.browsingContext.id).some(
        item => item.source === "dom" || item.kind === "manifest"
      )
    );
  }

  /** Toolbar panel: same choices as the bar over the video. */
  async probeForPanel() {
    const dom = MineMediaRegistry.list(this.browsingContext.id).find(
      item => item.source === "dom"
    );
    const youTubeId = await this.sendQuery("MineMedia:YouTubeId").catch(
      () => ""
    );
    return this.#probe(dom?.url ?? "", youTubeId);
  }

  /**
   * Toolbar panel: starts a choice of the last probe of this document.
   *
   * @param {string} choiceId
   */
  startForPanel(choiceId) {
    return this.#start(choiceId);
  }

  async #download(url) {
    if (
      typeof url !== "string" ||
      !Services.prefs.getBoolPref("minebrowser.downloads.enabled", true)
    ) {
      return { status: "failed" };
    }
    const known = MineMediaRegistry.list(this.browsingContext.id).filter(
      item => item.url === url
    );
    // Only a URL the page plays directly in <video> is a whole file. Network
    // only candidates may be MSE segments and are never saved as a video.
    const dom = known.find(item => item.source === "dom");
    if (!dom) {
      return { status: "failed" };
    }
    const mime =
      known.find(item => item.source === "network" && item.contentType)
        ?.contentType || dom.contentType;
    if (
      known.some(item => item.kind === "manifest") ||
      STREAM_URL.test(url) ||
      STREAM_TYPE.test(mime)
    ) {
      return { status: "stream-pending" };
    }
    try {
      const uri = Services.io.newURI(url);
      if (!uri.schemeIs("https") && !uri.schemeIs("http")) {
        return { status: "failed" };
      }
      const principal = this.manager.documentPrincipal;
      if (!principal || principal.isNullPrincipal) {
        return { status: "failed" };
      }
      const originAttributes = this.browsingContext.originAttributes;
      const id = await MineDownloadService.add({
        url,
        kind: "media",
        mime: mime.split(";", 1)[0].trim() || "video/mp4",
        // Same as Firefox's default policy (strict-origin-when-cross-origin):
        // the full page URL only for same-origin media, the origin otherwise.
        referrer: principal.isSameOrigin(uri)
          ? (this.manager.documentURI?.spec ?? "")
          : `${principal.originNoSuffix}/`,
        pageTitle:
          this.browsingContext.top.currentWindowGlobal?.documentTitle ?? "",
        originAttributes,
        // Cookies are derived in the parent, never provided by page messages.
        headers: MineDownloadService.headersFor(url, originAttributes),
      });
      return { status: "queued", id };
    } catch (ex) {
      return {
        status:
          ex?.message === "proxy-unsupported" ? "proxy-unsupported" : "failed",
      };
    }
  }

  didDestroy() {
    MineMediaRegistry.clear(this.browsingContext.id);
  }
}
