/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * MineDownloadService: queue, state, persistence and events of downloads
 * handled by aria2 (docs/03 sections 3 and 5.3).
 *
 * Persistence: <profile>/minedownloads.json (never private items).
 * Resume after restart: unfinished items are re-added to aria2 with the same
 * GID, directory and file name; aria2 continues from its ".aria2" control file.
 */

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";
import {
  MineDownloadUtils,
  CATEGORY_DIRS,
} from "moz-src:///browser/components/minedownloads/MineDownloadUtils.sys.mjs";
import { Aria2Process } from "moz-src:///browser/components/minedownloads/Aria2Process.sys.mjs";
import {
  YtDlp,
  buildChoices,
} from "moz-src:///browser/components/minedownloads/YtDlp.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  FileUtils: "resource://gre/modules/FileUtils.sys.mjs",
  AsyncShutdown: "resource://gre/modules/AsyncShutdown.sys.mjs",
  DeferredTask: "resource://gre/modules/DeferredTask.sys.mjs",
  Downloads: "resource://gre/modules/Downloads.sys.mjs",
  NetUtil: "resource://gre/modules/NetUtil.sys.mjs",
  setInterval: "resource://gre/modules/Timer.sys.mjs",
  clearInterval: "resource://gre/modules/Timer.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
});
XPCOMUtils.defineLazyServiceGetter(
  lazy,
  "gProxyService",
  "@mozilla.org/network/protocol-proxy-service;1",
  Ci.nsIProtocolProxyService
);
ChromeUtils.defineLazyGetter(lazy, "ReferrerInfo", () =>
  Components.Constructor(
    "@mozilla.org/referrer-info;1",
    "nsIReferrerInfo",
    "init"
  )
);
XPCOMUtils.defineLazyServiceGetter(
  lazy,
  "gDownloadPlatform",
  "@mozilla.org/toolkit/download-platform;1",
  Ci.mozIDownloadPlatform
);
XPCOMUtils.defineLazyServiceGetter(
  lazy,
  "gClipboardHelper",
  "@mozilla.org/widget/clipboardhelper;1",
  Ci.nsIClipboardHelper
);
ChromeUtils.defineLazyGetter(lazy, "log", () =>
  console.createInstance({
    prefix: "MineDownloads",
    maxLogLevelPref: "minebrowser.downloads.loglevel",
  })
);

const PREF = "minebrowser.downloads.";
const STORE_FILE = "minedownloads.json";
const STORE_VERSION = 1;
const POLL_MS = 500;
// Video formats change rarely; yt-dlp runs again for the download itself.
const PROBE_CACHE_MS = 10 * 60 * 1000;
const UNFINISHED = new Set(["queued", "active", "paused"]);
const STATUS_KEYS = [
  "gid",
  "status",
  "totalLength",
  "completedLength",
  "downloadSpeed",
  "connections",
  "errorCode",
  "errorMessage",
  "files",
];

export const TOPIC_CHANGED = "minedownloads-changed";

// yt-dlp would warn that account cookies can get a Google account flagged.
const NO_COOKIE_HOSTS =
  /(^|\.)(youtube\.com|youtu\.be|google\.com|googlevideo\.com)$/i;

const isVideoJob = item => item?.engine === "ytdlp";

/**
 *
 */
class Service {
  /** @type {Map<string, object>} */
  #items = new Map();
  #byGid = new Map();
  #aria2 = null;
  #startingAria2 = null;
  #pollTimer = null;
  #polling = false;
  #saveTask = null;
  #initPromise = null;
  #blockerAdded = false;
  #lastUpdateNotify = new Map();
  /** @type {Map<string, {proc: object, stopping: string|null}>} yt-dlp jobs */
  #jobs = new Map();
  /** probeVideo() answers by page, see there. */
  #probes = new Map();
  testing = { storePath: null, binary: null, proxyFor: null };

  /** Tests only: process id of the running aria2c, or null. */
  get _aria2PidForTests() {
    return this.#aria2?.pid ?? null;
  }

  get storePath() {
    return (
      this.testing.storePath ?? PathUtils.join(PathUtils.profileDir, STORE_FILE)
    );
  }

  init() {
    this.#initPromise ??= this.#init();
    return this.#initPromise;
  }

  async #init() {
    this.#saveTask = new lazy.DeferredTask(() => this.#save(), 1000);
    if (!this.#blockerAdded) {
      this.#blockerAdded = true;
      lazy.AsyncShutdown.profileBeforeChange.addBlocker(
        "MineDownloadService: shutdown",
        () => this.shutdown()
      );
    }
    Services.obs.addObserver(this, "last-pb-context-exited");
    Services.prefs.addObserver(PREF + "speedLimitKBps", this);
    Services.prefs.addObserver(PREF + "maxConcurrent", this);
    await this.#load();
    if (
      [...this.#items.values()].some(
        i => !isVideoJob(i) && UNFINISHED.has(i.status)
      )
    ) {
      // Resume in the background; a failure leaves the items in "error".
      this.#resumeAfterRestart().catch(ex =>
        lazy.log.error("resume failed", ex)
      );
    }
    lazy.log.info("init");
  }

  // ---------------------------------------------------------------- settings

  #settings() {
    const prefs = Services.prefs;
    const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
    return {
      connections: clamp(prefs.getIntPref(PREF + "connections", 8), 1, 16),
      maxConcurrent: clamp(prefs.getIntPref(PREF + "maxConcurrent", 3), 1, 10),
      speedLimitKBps: Math.max(0, prefs.getIntPref(PREF + "speedLimitKBps", 0)),
      fileAllocation: prefs.getStringPref(PREF + "fileAllocation", "trunc"),
    };
  }

  /**
   * Asks Necko which route it would take for `url`, so manual, PAC, WPAD and
   * system proxy settings all count. Returns "" for a direct connection,
   * "http://host:port" for an HTTP proxy aria2 can use, or null when the
   * route cannot be handed to aria2 (SOCKS, HTTPS proxy, resolve failure).
   *
   * @param {string} url
   * @returns {Promise<string|null>}
   */
  async proxyFor(url) {
    if (this.testing.proxyFor) {
      return this.testing.proxyFor(url);
    }
    if (!/^https?:/i.test(url)) {
      return ""; // file: and similar never use a proxy
    }
    let channel;
    try {
      channel = lazy.NetUtil.newChannel({
        uri: url,
        loadUsingSystemPrincipal: true,
      });
    } catch {
      return null;
    }
    const info = await new Promise(resolve => {
      const timer = lazy.setTimeout(() => resolve(undefined), 5000);
      try {
        lazy.gProxyService.asyncResolve(channel, 0, {
          onProxyAvailable(request, aChannel, proxyInfo, status) {
            lazy.clearTimeout(timer);
            resolve(Components.isSuccessCode(status) ? proxyInfo : undefined);
          },
        });
      } catch {
        lazy.clearTimeout(timer);
        resolve(undefined);
      }
    });
    if (info === undefined) {
      return null;
    }
    if (!info || info.type === "direct") {
      return "";
    }
    if (info.type !== "http" || !info.host || !info.port) {
      return null;
    }
    const host = info.host.includes(":") ? `[${info.host}]` : info.host;
    return `http://${host}:${info.port}`;
  }

  get aria2Binary() {
    return this.testing.binary ?? Aria2Process.defaultBinaryPath();
  }

  async isAria2Available() {
    if (this.#aria2?.crashedTooOften) {
      return false;
    }
    return IOUtils.exists(this.aria2Binary);
  }

  async #ensureAria2() {
    if (this.#aria2?.running) {
      return this.#aria2.client;
    }
    this.#startingAria2 ??= (async () => {
      this.#aria2 ??= new Aria2Process({
        binary: this.aria2Binary,
        getSettings: () => this.#settings(),
        onUnexpectedExit: ({ restarted }) => this.#onAria2Restarted(restarted),
      });
      return this.#aria2.start();
    })();
    try {
      return await this.#startingAria2;
    } finally {
      this.#startingAria2 = null;
    }
  }

  async #onAria2Restarted(restarted) {
    if (!restarted) {
      for (const item of this.#items.values()) {
        if (UNFINISHED.has(item.status)) {
          this.#setError(item, "aria2-crashed", "Download engine stopped");
        }
      }
      return;
    }
    // aria2 lost its in-memory queue: add unfinished items again.
    await this.#resumeAfterRestart();
  }

  // ------------------------------------------------------------- persistence

  async #load() {
    try {
      const data = await IOUtils.readJSON(this.storePath);
      if (data?.version !== STORE_VERSION || !Array.isArray(data.items)) {
        return;
      }
      for (const item of data.items) {
        if (item?.id && !item.private) {
          if (isVideoJob(item) && UNFINISHED.has(item.status)) {
            // The yt-dlp process is gone; the user resumes it (.part files stay).
            item.status = "paused";
          } else if (item.status === "active") {
            item.status = "queued";
          }
          item.speedBps = 0;
          this.#items.set(item.id, item);
          if (item.gid) {
            this.#byGid.set(item.gid, item.id);
          }
        }
      }
    } catch (ex) {
      if (ex.name !== "NotFoundError") {
        lazy.log.error("cannot read store", ex);
      }
    }
  }

  async #save() {
    const items = [...this.#items.values()]
      .filter(i => !i.private && i.status !== "removed")
      .map(({ headers: _headers, ...rest }) => rest); // headers may contain cookies: never stored
    await IOUtils.writeJSON(
      this.storePath,
      { version: STORE_VERSION, items },
      { tmpPath: this.storePath + ".tmp" }
    );
  }

  #scheduleSave(item) {
    if (!item?.private) {
      this.#saveTask?.arm();
    }
  }

  // ------------------------------------------------------------------ events

  #notify(type, item, { throttle = false } = {}) {
    if (throttle) {
      const now = Date.now();
      if (now - (this.#lastUpdateNotify.get(item.id) ?? 0) < 500) {
        return;
      }
      this.#lastUpdateNotify.set(item.id, now);
    }
    Services.obs.notifyObservers(
      null,
      TOPIC_CHANGED,
      JSON.stringify({ type, id: item.id })
    );
  }

  // --------------------------------------------------------------- public API

  /**
   * @param {object} request docs/03 section 3.3 DownloadRequest. `headers` is
   *   used for this session only and is never persisted.
   * @returns {Promise<string>} item id
   */
  async add(request) {
    await this.init();
    const client = await this.#ensureAria2();
    const isPrivate = !!request.originAttributes?.privateBrowsingId;
    const proxy = await this.proxyFor(request.url);
    if (proxy === null) {
      throw new Error("proxy-unsupported");
    }
    const fileName = MineDownloadUtils.safeFileName(
      request.fileName || this.#nameFromUrl(request.url)
    );
    const category = MineDownloadUtils.categorize(fileName, request.mime);
    const dir = request.dir ?? (await this.#targetDir(category));
    const item = {
      id: MineDownloadUtils.makeId(),
      gid: MineDownloadUtils.makeGid(),
      kind: request.kind ?? "file",
      url: request.url,
      finalUrl: request.url,
      referrer: request.referrer ?? "",
      pageTitle: request.pageTitle ?? "",
      fileName,
      dir,
      category,
      mime: request.mime ?? "",
      totalBytes: request.totalBytes > 0 ? request.totalBytes : -1,
      completedBytes: 0,
      speedBps: 0,
      connections: this.#settings().connections,
      resumable: true,
      status: "queued",
      error: null,
      createdAt: Date.now(),
      completedAt: null,
      private: isPrivate,
      originAttributes: request.originAttributes ?? {},
      headers: request.headers ?? [],
      proxy,
    };
    await IOUtils.makeDirectory(dir, {
      createAncestors: true,
      ignoreExisting: true,
    });
    await client.addUri([item.url], this.#aria2Options(item));
    this.#items.set(item.id, item);
    this.#byGid.set(item.gid, item.id);
    this.#scheduleSave(item);
    this.#notify("added", item);
    this.#startPolling();
    return item.id;
  }

  // ------------------------------------------------------------ video (yt-dlp)

  /**
   * Formats of the video on `pageUrl`, read by yt-dlp.
   *
   * @param {string} pageUrl
   * @param {object} originAttributes cookie jar of the page
   * @param {object} [options]
   * @param {string} [options.referrer] Referer for a captured stream URL
   * @returns {Promise<{title: string, drm: boolean, choices: object[]}>}
   */
  probeVideo(pageUrl, originAttributes = {}, { referrer = "" } = {}) {
    // The bar over the video and the toolbar panel ask for the same page:
    // share one yt-dlp run, and reuse a good answer for a while.
    const key = JSON.stringify([
      pageUrl,
      referrer,
      originAttributes.privateBrowsingId ?? 0,
      originAttributes.userContextId ?? 0,
    ]);
    const now = Date.now();
    for (const [k, entry] of this.#probes) {
      if (entry.expires < now) {
        this.#probes.delete(k);
      }
    }
    const cached = this.#probes.get(key);
    if (cached) {
      return cached.promise;
    }
    const promise = this.#probeVideo(pageUrl, originAttributes, { referrer });
    this.#probes.set(key, { promise, expires: now + PROBE_CACHE_MS });
    promise.catch(() => this.#probes.delete(key));
    return promise;
  }

  async #probeVideo(pageUrl, originAttributes, { referrer }) {
    if (!(await YtDlp.available())) {
      throw new Error("ytdlp-missing");
    }
    const proxy = await this.proxyFor(pageUrl);
    if (proxy === null) {
      throw new Error("proxy-unsupported");
    }
    const cookiesFile = await this.#writeCookies(pageUrl, originAttributes);
    try {
      const options = { proxy, cookiesFile, referrer };
      let info;
      try {
        info = await YtDlp.probe(pageUrl, options);
      } catch (ex) {
        // Sites fail now and then (rate limits, a slow first start of the
        // bundled exe): one more try before telling the user.
        if (ex.unsupported || ex.message === "timeout") {
          throw ex;
        }
        info = await YtDlp.probe(pageUrl, options);
      }
      const { drm, choices } = buildChoices(info);
      return {
        title: String(info?.title ?? ""),
        drm,
        choices,
        // "generic" and "html5" only found the file the page itself plays.
        generic: /^(generic|html5)/i.test(info?.extractor ?? ""),
        warning: String(info?.mineWarning ?? ""),
        formats: Array.isArray(info?.formats) ? info.formats.length : 0,
      };
    } finally {
      if (cookiesFile) {
        await IOUtils.remove(cookiesFile, { ignoreAbsent: true });
      }
    }
  }

  /**
   * Queues a video download handled by yt-dlp.
   *
   * @param {object} request
   * @param {string} request.pageUrl
   * @param {object} request.choice one of probeVideo()'s choices
   * @param {string} [request.title]
   * @param {string} [request.referrer] page that played a captured stream
   * @param {object} [request.info] formats the browser found by itself
   * @param {object} [request.originAttributes]
   * @returns {Promise<string>} item id
   */
  async addVideo({
    pageUrl,
    choice,
    title,
    referrer = "",
    info = null,
    originAttributes = {},
  }) {
    await this.init();
    const ext = choice.audioOnly ? "mp3" : "mp4";
    let quality = choice.height > 0 ? `${choice.height}p` : "";
    if (choice.audioOnly) {
      quality = "mp3";
    }
    const fileName = MineDownloadUtils.safeFileName(
      `${title || this.#nameFromUrl(pageUrl) || "video"}.${ext}`
    );
    const category = MineDownloadUtils.categorize(fileName);
    const dir = await this.#targetDir(category);
    const id = MineDownloadUtils.makeId();
    const item = {
      id,
      gid: "",
      engine: "ytdlp",
      kind: "media",
      url: pageUrl,
      finalUrl: pageUrl,
      referrer: /^https?:\/\//i.test(referrer) ? referrer : "",
      pageTitle: title ?? "",
      fileName,
      dir,
      tempDir: PathUtils.join(dir, `.minebrowser-${id}`),
      category,
      mime: choice.audioOnly ? "audio/mpeg" : "video/mp4",
      selector: choice.selector,
      info,
      audioOnly: !!choice.audioOnly,
      quality,
      totalBytes: choice.size > 0 ? choice.size : -1,
      completedBytes: 0,
      speedBps: 0,
      connections: 1,
      resumable: true,
      status: "queued",
      error: null,
      createdAt: Date.now(),
      completedAt: null,
      private: !!originAttributes.privateBrowsingId,
      originAttributes,
      proxy: "",
    };
    this.#items.set(id, item);
    this.#notify("added", item);
    await this.#startVideo(item);
    return id;
  }

  async #startVideo(item) {
    if (this.#jobs.has(item.id)) {
      return;
    }
    const job = {
      proc: null,
      stopping: null,
      base: 0,
      last: 0,
      lastTotal: 0,
      path: "",
      error: "",
    };
    this.#jobs.set(item.id, job);
    item.status = "active";
    item.error = null;
    this.#scheduleSave(item);
    this.#notify("updated", item);
    const proxy = await this.proxyFor(item.url);
    if (proxy === null) {
      this.#jobs.delete(item.id);
      this.#setError(item, "proxy-unsupported", "Proxy not supported");
      return;
    }
    let cookiesFile = null;
    try {
      await IOUtils.makeDirectory(item.tempDir, {
        createAncestors: true,
        ignoreExisting: true,
      });
      try {
        await IOUtils.setWindowsAttributes(item.tempDir, { hidden: true });
      } catch {}
      let infoFile = "";
      if (item.info) {
        infoFile = PathUtils.join(item.tempDir, "info.json");
        await IOUtils.writeJSON(infoFile, item.info);
      } else {
        cookiesFile = await this.#writeCookies(item.url, item.originAttributes);
      }
      job.proc = await YtDlp.start(
        {
          url: item.url,
          selector: item.selector,
          audioOnly: item.audioOnly,
          tempDir: item.tempDir,
          // A captured stream is called "playlist" or so: use the page title.
          name: item.referrer ? item.fileName.replace(/\.[^.]+$/, "") : "",
          quality: item.quality,
          proxy,
          cookiesFile,
          referrer: item.referrer,
          infoFile,
        },
        event => this.#onVideoEvent(item, job, event)
      );
      if (job.stopping) {
        // Paused or cancelled while starting.
        job.proc.kill();
      }
    } catch (ex) {
      this.#jobs.delete(item.id);
      if (cookiesFile) {
        IOUtils.remove(cookiesFile, { ignoreAbsent: true }).catch(() => {});
      }
      this.#setError(item, "ytdlp-start", ex.message);
      return;
    }
    this.#watchVideo(item, job, cookiesFile).catch(ex =>
      lazy.log.error("video job", ex)
    );
  }

  async #watchVideo(item, job, cookiesFile) {
    const { exitCode } = await job.proc.wait();
    // Let the last output lines arrive before deciding.
    await new Promise(resolve => lazy.setTimeout(resolve, 100));
    if (this.#jobs.get(item.id) === job) {
      this.#jobs.delete(item.id);
    }
    if (cookiesFile) {
      await IOUtils.remove(cookiesFile, { ignoreAbsent: true }).catch(() => {});
    }
    if (job.stopping) {
      return;
    }
    if (exitCode === 0 && job.path) {
      try {
        const target = new lazy.FileUtils.File(
          PathUtils.join(item.dir, job.path.split(/[\\/]/).pop())
        );
        // Reserves a free name, " (1)" added when needed: another download of
        // the same video must never be replaced or mistaken for this one.
        target.createUnique(Ci.nsIFile.NORMAL_FILE_TYPE, 0o644);
        await IOUtils.move(job.path, target.path);
        item.fileName = target.leafName;
        item.totalBytes = (await IOUtils.stat(target.path)).size;
      } catch (ex) {
        this.#setError(item, "ytdlp-move", ex.message);
        return;
      }
      item.completedBytes = item.totalBytes;
      item.status = "completed";
      item.completedAt = Date.now();
      item.speedBps = 0;
      await IOUtils.remove(item.tempDir, {
        recursive: true,
        ignoreAbsent: true,
      }).catch(() => {});
      await this.#markDone(item);
      this.#scheduleSave(item);
      this.#notify("completed", item);
      this.#showCompletedAlert(item);
      return;
    }
    this.#setError(
      item,
      `ytdlp-${exitCode}`,
      job.error || `yt-dlp exited with ${exitCode}`
    );
  }

  #onVideoEvent(item, job, event) {
    if (event.type === "progress") {
      // Video and audio streams are downloaded one after the other: a smaller
      // count means a new stream started, so the finished one is added to base.
      if (event.downloaded < job.last) {
        job.base += job.lastTotal || job.last;
      }
      job.last = event.downloaded;
      job.lastTotal = event.total;
      item.completedBytes = job.base + event.downloaded;
      item.speedBps = event.speed;
      const known = job.base + event.total;
      if (known > item.totalBytes) {
        item.totalBytes = known;
      }
      this.#notify("updated", item, { throttle: true });
    } else if (event.type === "file") {
      job.path = event.path;
    } else if (event.type === "error") {
      job.error = event.message;
    }
  }

  async #stopVideo(item, reason) {
    const job = this.#jobs.get(item.id);
    if (!job) {
      return;
    }
    job.stopping = reason;
    this.#jobs.delete(item.id);
    try {
      job.proc?.kill();
      await job.proc?.wait();
    } catch {}
  }

  /**
   * Netscape cookie file for the page's site, or null. Lives in the temp
   * directory only while yt-dlp runs. Never for Google/YouTube.
   *
   * @param {string} pageUrl
   * @param {object} originAttributes
   */
  async #writeCookies(pageUrl, originAttributes) {
    if (!Services.prefs.getBoolPref("minebrowser.video.sendCookies", true)) {
      return null;
    }
    let cookies;
    try {
      const host = Services.io.newURI(pageUrl).host;
      if (NO_COOKIE_HOSTS.test(host)) {
        return null;
      }
      cookies = Services.cookies.getCookiesFromHost(
        host,
        originAttributes ?? {}
      );
    } catch {
      return null;
    }
    if (!cookies?.length) {
      return null;
    }
    const clean = v => String(v).replace(/[\t\r\n]/g, " ");
    const lines = ["# Netscape HTTP Cookie File"];
    for (const c of cookies) {
      const domain = c.isDomain ? `.${c.rawHost}` : c.rawHost;
      lines.push(
        [
          clean(domain),
          c.isDomain ? "TRUE" : "FALSE",
          clean(c.path || "/"),
          c.isSecure ? "TRUE" : "FALSE",
          c.isSession ? 0 : Math.floor(c.expiry / 1000),
          clean(c.name),
          clean(c.value),
        ].join("\t")
      );
    }
    const path = PathUtils.join(
      PathUtils.tempDir,
      `minebrowser-cookies-${MineDownloadUtils.makeId()}.txt`
    );
    await IOUtils.writeUTF8(path, lines.join("\n") + "\n");
    return path;
  }

  #aria2Options(item, { paused = false } = {}) {
    const s = this.#settings();
    const options = {
      gid: item.gid,
      dir: item.dir,
      out: item.fileName,
      split: String(s.connections),
      "max-connection-per-server": String(s.connections),
      header: item.headers ?? [],
    };
    if (item.referrer) {
      options.referer = item.referrer;
    }
    if (item.proxy) {
      options["all-proxy"] = item.proxy;
    }
    if (paused) {
      options.pause = "true";
    }
    return options;
  }

  #nameFromUrl(url) {
    try {
      const last = new URL(url).pathname.split("/").filter(Boolean).pop() ?? "";
      return decodeURIComponent(last);
    } catch {
      return "";
    }
  }

  async #targetDir(category) {
    const base = await lazy.Downloads.getPreferredDownloadsDirectory();
    if (!Services.prefs.getBoolPref(PREF + "categorize", true)) {
      return base;
    }
    return PathUtils.join(base, CATEGORY_DIRS[category] ?? CATEGORY_DIRS.other);
  }

  /** Re-adds unfinished items to aria2 (after browser or aria2 restart). */
  async #resumeAfterRestart() {
    const pending = [...this.#items.values()].filter(
      i => !isVideoJob(i) && UNFINISHED.has(i.status)
    );
    if (!pending.length) {
      return;
    }
    let client;
    try {
      client = await this.#ensureAria2();
    } catch (ex) {
      for (const item of pending) {
        this.#setError(item, "aria2-unavailable", ex.message);
      }
      return;
    }
    for (const item of pending) {
      item.headers = this.#freshHeaders(item);
      item.proxy = (await this.proxyFor(item.url)) ?? item.proxy ?? "";
      try {
        await client.addUri(
          [item.url],
          this.#aria2Options(item, { paused: item.status === "paused" })
        );
      } catch (ex) {
        // Same GID still known by aria2 (it survived): just keep tracking it.
        if (!/GID .* is not unique/i.test(ex.message)) {
          this.#setError(item, "resume-failed", ex.message);
        }
      }
    }
    this.#startPolling();
  }

  /**
   * Cookie + User-Agent headers for `url`, computed when needed and never
   * persisted. `originAttributes` selects the cookie jar (private, container).
   *
   * @param {string} url
   * @param {object} originAttributes
   */
  headersFor(url, originAttributes = {}) {
    const headers = [];
    try {
      const uri = Services.io.newURI(url);
      const cookies = Services.cookies.getCookiesFromHost(
        uri.host,
        originAttributes
      );
      const cookie = MineDownloadUtils.buildCookieHeader(cookies, url);
      if (cookie) {
        headers.push(`Cookie: ${cookie}`);
      }
    } catch (ex) {
      lazy.log.debug("cookie lookup failed", ex);
    }
    const ua = Cc["@mozilla.org/network/protocol;1?name=http"].getService(
      Ci.nsIHttpProtocolHandler
    ).userAgent;
    headers.push(`User-Agent: ${ua}`);
    return headers;
  }

  #freshHeaders(item) {
    return this.headersFor(item.url, item.originAttributes ?? {});
  }

  getItem(id) {
    const item = this.#items.get(id);
    if (!item) {
      return null;
    }
    // headers may hold cookies; originAttributes stay internal.
    const publicItem = { ...item };
    delete publicItem.headers;
    delete publicItem.originAttributes;
    publicItem.etaSeconds = MineDownloadUtils.computeEta(
      item.totalBytes,
      item.completedBytes,
      item.speedBps
    );
    publicItem.path = PathUtils.join(item.dir, item.fileName);
    return publicItem;
  }

  list({ status, category, query } = {}) {
    const q = query?.trim().toLowerCase();
    return [...this.#items.values()]
      .filter(i => i.status !== "removed")
      .filter(
        i =>
          !status ||
          (Array.isArray(status)
            ? status.includes(i.status)
            : i.status === status)
      )
      .filter(i => !category || i.category === category)
      .filter(
        i =>
          !q ||
          i.fileName.toLowerCase().includes(q) ||
          i.url.toLowerCase().includes(q)
      )
      .sort((a, b) => b.createdAt - a.createdAt)
      .map(i => this.getItem(i.id));
  }

  async pause(id) {
    const item = this.#items.get(id);
    if (!item || !["active", "queued"].includes(item.status)) {
      return;
    }
    if (isVideoJob(item)) {
      await this.#stopVideo(item, "pause");
      item.status = "paused";
      item.speedBps = 0;
      this.#scheduleSave(item);
      this.#notify("updated", item);
      return;
    }
    await (await this.#ensureAria2())
      .pause(item.gid)
      .catch(ex => lazy.log.warn("pause", ex.message));
    item.status = "paused";
    item.speedBps = 0;
    this.#scheduleSave(item);
    this.#notify("updated", item);
  }

  async resume(id) {
    const item = this.#items.get(id);
    if (!item || item.status !== "paused") {
      return;
    }
    if (isVideoJob(item)) {
      await this.#startVideo(item);
      return;
    }
    const client = await this.#ensureAria2();
    try {
      await client.unpause(item.gid);
    } catch {
      // aria2 does not know this GID (e.g. restarted): add it again.
      item.headers = this.#freshHeaders(item);
      item.proxy = (await this.proxyFor(item.url)) ?? item.proxy ?? "";
      await client.addUri([item.url], this.#aria2Options(item));
    }
    item.status = "queued";
    this.#scheduleSave(item);
    this.#notify("updated", item);
    this.#startPolling();
  }

  async retry(id) {
    const item = this.#items.get(id);
    if (!item || !["error", "removed"].includes(item.status)) {
      return;
    }
    if (isVideoJob(item)) {
      item.error = null;
      await this.#startVideo(item);
      return;
    }
    const client = await this.#ensureAria2();
    await client.removeDownloadResult(item.gid).catch(() => {});
    item.headers = this.#freshHeaders(item);
    item.proxy = (await this.proxyFor(item.url)) ?? item.proxy ?? "";
    item.error = null;
    item.status = "queued";
    await client.addUri([item.url], this.#aria2Options(item));
    this.#scheduleSave(item);
    this.#notify("updated", item);
    this.#startPolling();
  }

  /**
   * Stops the download and forgets it. `deleteFile` removes partial/finished data.
   *
   * @param {string} id
   * @param {object} root0
   * @param {boolean} root0.deleteFile
   */
  async cancel(
    id,
    { deleteFile = UNFINISHED.has(this.#items.get(id)?.status) } = {}
  ) {
    const item = this.#items.get(id);
    if (!item) {
      return;
    }
    if (isVideoJob(item)) {
      await this.#stopVideo(item, "cancel");
      if (deleteFile) {
        await IOUtils.remove(item.tempDir, {
          recursive: true,
          ignoreAbsent: true,
        }).catch(() => {});
        if (item.status === "completed") {
          await IOUtils.remove(PathUtils.join(item.dir, item.fileName), {
            ignoreAbsent: true,
          }).catch(() => {});
        }
      }
      this.#forget(item);
      return;
    }
    if (this.#aria2?.running) {
      const client = this.#aria2.client;
      await client.remove(item.gid).catch(() => {});
      await client.removeDownloadResult(item.gid).catch(() => {});
    }
    if (deleteFile) {
      const path = PathUtils.join(item.dir, item.fileName);
      await IOUtils.remove(path, { ignoreAbsent: true }).catch(() => {});
      await IOUtils.remove(path + ".aria2", { ignoreAbsent: true }).catch(
        () => {}
      );
    }
    this.#forget(item);
  }

  /**
   * Removes the entry from the list; keeps the file on disk.
   *
   * @param {string} id
   */
  async remove(id) {
    const item = this.#items.get(id);
    if (!item) {
      return;
    }
    if (UNFINISHED.has(item.status)) {
      await this.cancel(id, { deleteFile: true });
      return;
    }
    if (isVideoJob(item)) {
      // A failed job leaves its hidden folder with partial files.
      await IOUtils.remove(item.tempDir, {
        recursive: true,
        ignoreAbsent: true,
      }).catch(() => {});
    } else {
      await this.#aria2?.client?.removeDownloadResult(item.gid).catch(() => {});
    }
    this.#forget(item);
  }

  #forget(item) {
    item.status = "removed";
    this.#items.delete(item.id);
    this.#byGid.delete(item.gid);
    this.#lastUpdateNotify.delete(item.id);
    this.#scheduleSave(item);
    this.#notify("removed", item);
  }

  async pauseAll() {
    for (const item of [...this.#items.values()]) {
      await this.pause(item.id);
    }
  }

  async resumeAll() {
    for (const item of [...this.#items.values()]) {
      await this.resume(item.id);
    }
  }

  #file(id) {
    const item = this.#items.get(id);
    if (!item) {
      return null;
    }
    const file = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
    file.initWithPath(PathUtils.join(item.dir, item.fileName));
    return file;
  }

  openFile(id) {
    const item = this.#items.get(id);
    if (item?.status !== "completed") {
      return;
    }
    this.#file(id)?.launch();
  }

  showInFolder(id) {
    const file = this.#file(id);
    if (!file) {
      return;
    }
    if (file.exists()) {
      file.reveal();
    } else {
      const dir = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
      dir.initWithPath(this.#items.get(id).dir);
      if (dir.exists()) {
        dir.launch();
      }
    }
  }

  copyUrl(id) {
    const item = this.#items.get(id);
    if (item) {
      lazy.gClipboardHelper.copyString(item.url);
    }
  }

  async setGlobalSpeedLimit(kbps) {
    Services.prefs.setIntPref(PREF + "speedLimitKBps", Math.max(0, kbps | 0));
  }

  observe(subject, topic, data) {
    if (topic === "last-pb-context-exited") {
      for (const item of [...this.#items.values()]) {
        if (item.private) {
          if (UNFINISHED.has(item.status)) {
            this.cancel(item.id, { deleteFile: true });
          } else {
            this.remove(item.id);
          }
        }
      }
    } else if (topic === "nsPref:changed" && data === PREF + "speedLimitKBps") {
      const kbps = this.#settings().speedLimitKBps;
      this.#aria2?.client
        ?.changeGlobalOption({
          "max-overall-download-limit": kbps > 0 ? `${kbps}K` : "0",
        })
        .catch(ex => lazy.log.warn("speed limit", ex.message));
    } else if (topic === "nsPref:changed" && data === PREF + "maxConcurrent") {
      this.#aria2?.client
        ?.changeGlobalOption({
          "max-concurrent-downloads": String(this.#settings().maxConcurrent),
        })
        .catch(ex => lazy.log.warn("max concurrent", ex.message));
    }
  }

  // ------------------------------------------------------------------ polling

  #startPolling() {
    if (this.#pollTimer) {
      return;
    }
    this.#pollTimer = lazy.setInterval(() => this.#poll(), POLL_MS);
  }

  #stopPolling() {
    if (this.#pollTimer) {
      lazy.clearInterval(this.#pollTimer);
      this.#pollTimer = null;
    }
  }

  async #poll() {
    if (this.#polling) {
      return;
    }
    const watched = [...this.#items.values()].filter(
      i => !isVideoJob(i) && ["queued", "active"].includes(i.status)
    );
    if (!watched.length || !this.#aria2?.running) {
      this.#stopPolling();
      return;
    }
    this.#polling = true;
    try {
      const results = await this.#aria2.client.multicall(
        watched.map(i => ["aria2.tellStatus", i.gid, STATUS_KEYS])
      );
      for (let n = 0; n < watched.length; n++) {
        const status = results[n];
        if (!(status instanceof Error)) {
          await this.#applyStatus(watched[n], status);
        }
      }
    } catch (ex) {
      lazy.log.debug("poll failed", ex.message);
    } finally {
      this.#polling = false;
    }
  }

  async #applyStatus(item, s) {
    const before = item.status;
    item.status = MineDownloadUtils.mapAria2Status(s.status);
    item.totalBytes =
      Number(s.totalLength) > 0 ? Number(s.totalLength) : item.totalBytes;
    item.completedBytes = Number(s.completedLength) || 0;
    item.speedBps = item.status === "active" ? Number(s.downloadSpeed) || 0 : 0;
    item.connections = Number(s.connections) || item.connections;
    const realPath = s.files?.[0]?.path;
    if (realPath) {
      // aria2 may rename on conflict ("file.1.zip"). It reports paths with
      // "/" separators, which PathUtils rejects on Windows (release assert),
      // so only take the leaf name as plain text.
      const leaf = realPath.split(/[\\/]/).pop();
      if (leaf) {
        item.fileName = leaf;
      }
    }

    if (item.status === "completed" && before !== "completed") {
      item.completedAt = Date.now();
      item.speedBps = 0;
      await this.#markDone(item);
      this.#scheduleSave(item);
      this.#notify("completed", item);
      this.#showCompletedAlert(item);
      return;
    }
    if (item.status === "error" && before !== "error") {
      this.#setError(
        item,
        `aria2-${s.errorCode}`,
        s.errorMessage || "Download failed"
      );
      return;
    }
    if (item.status !== before) {
      this.#scheduleSave(item);
      this.#notify("updated", item);
    } else {
      this.#notify("updated", item, { throttle: true });
    }
  }

  #setError(item, code, message) {
    item.status = "error";
    item.speedBps = 0;
    item.error = { code, message };
    this.#scheduleSave(item);
    this.#notify("error", item);
  }

  /**
   * Mark-of-the-Web and Windows security hooks, exactly like Firefox downloads.
   *
   * @param {object} item
   */
  async #markDone(item) {
    let target, source, referrer;
    try {
      target = this.#file(item.id);
      source = Services.io.newURI(item.url);
      referrer = item.referrer ? Services.io.newURI(item.referrer) : null;
    } catch (ex) {
      lazy.log.error("markDone", ex);
      return;
    }
    // Same as DownloadIntegration.downloadDone: writes <file>:Zone.Identifier
    // (ZoneId=3, plus HostUrl/ReferrerUrl outside private browsing) unless
    // Group Policy turns it off.
    try {
      const referrerInfo = referrer
        ? new lazy.ReferrerInfo(Ci.nsIReferrerInfo.EMPTY, true, referrer)
        : null;
      await lazy.gDownloadPlatform.maybeWriteDownloadOriginInformation(
        target,
        source,
        referrerInfo,
        item.private
      );
    } catch (ex) {
      lazy.log.error("Mark of the Web failed", ex);
    }
    try {
      await lazy.gDownloadPlatform.downloadDone(
        source,
        referrer,
        target,
        item.mime || "",
        item.private
      );
    } catch (ex) {
      lazy.log.error("downloadDone failed", ex);
    }
  }

  #showCompletedAlert(item) {
    if (!Services.prefs.getBoolPref(PREF + "showCompletedNotification", true)) {
      return;
    }
    try {
      const l10n = new Localization(["browser/minedownloads.ftl"], true);
      const title = l10n.formatValueSync("minedownloads-alert-completed-title");
      const alert = Cc["@mozilla.org/alert-notification;1"].createInstance(
        Ci.nsIAlertNotification
      );
      alert.init(
        "minedownloads-" + item.id,
        "chrome://branding/content/icon64.png",
        title,
        item.fileName
      );
      Cc["@mozilla.org/alerts-service;1"]
        .getService(Ci.nsIAlertsService)
        .showAlert(alert);
    } catch (ex) {
      lazy.log.debug("alert failed", ex);
    }
  }

  // ----------------------------------------------------------------- shutdown

  async shutdown() {
    this.#stopPolling();
    try {
      Services.obs.removeObserver(this, "last-pb-context-exited");
      Services.prefs.removeObserver(PREF + "speedLimitKBps", this);
      Services.prefs.removeObserver(PREF + "maxConcurrent", this);
    } catch {}
    // Safe to call twice (tests reset the service, then the app shuts down).
    const saveTask = this.#saveTask;
    this.#saveTask = null;
    for (const item of this.#items.values()) {
      if (this.#jobs.has(item.id)) {
        await this.#stopVideo(item, "pause");
        item.status = "paused";
      }
    }
    await saveTask?.finalize();
    await this.#aria2?.stop();
  }

  /** Test-only: forget everything in memory. */
  async _resetForTests() {
    await this.shutdown();
    this.#items.clear();
    this.#byGid.clear();
    this.#aria2 = null;
    this.#initPromise = null;
  }
}

export const MineDownloadService = new Service();
