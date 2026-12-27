/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * Pure helpers for MineDownloads. Nothing here touches the network, the file
 * system or preferences, so everything can be unit tested in xpcshell.
 */

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  DownloadPaths: "resource://gre/modules/DownloadPaths.sys.mjs",
});

export const CATEGORIES = Object.freeze([
  "video",
  "audio",
  "document",
  "archive",
  "program",
  "image",
  "other",
]);

/** Sub-folder (inside the download directory) used for each category. */
export const CATEGORY_DIRS = Object.freeze({
  video: "Video",
  audio: "Music",
  document: "Documents",
  archive: "Compressed",
  program: "Programs",
  image: "Images",
  other: "Other",
});

const CATEGORY_EXTENSIONS = {
  video: [
    "mp4",
    "mkv",
    "webm",
    "avi",
    "mov",
    "flv",
    "wmv",
    "m4v",
    "3gp",
    "mpg",
    "mpeg",
  ],
  audio: ["mp3", "m4a", "aac", "flac", "wav", "ogg", "oga", "opus", "wma"],
  document: [
    "pdf",
    "doc",
    "docx",
    "xls",
    "xlsx",
    "ppt",
    "pptx",
    "odt",
    "ods",
    "odp",
    "txt",
    "rtf",
    "epub",
    "csv",
    "md",
  ],
  archive: [
    "zip",
    "rar",
    "7z",
    "tar",
    "gz",
    "tgz",
    "bz2",
    "xz",
    "zst",
    "iso",
    "cab",
  ],
  program: [
    "exe",
    "msi",
    "msix",
    "appx",
    "apk",
    "dmg",
    "pkg",
    "deb",
    "rpm",
    "appimage",
    "bat",
    "cmd",
  ],
  image: [
    "jpg",
    "jpeg",
    "png",
    "gif",
    "webp",
    "bmp",
    "svg",
    "heic",
    "avif",
    "tif",
    "tiff",
    "ico",
  ],
};

const EXTENSION_TO_CATEGORY = new Map();
for (const [category, extensions] of Object.entries(CATEGORY_EXTENSIONS)) {
  for (const ext of extensions) {
    EXTENSION_TO_CATEGORY.set(ext, category);
  }
}

/** Maps aria2's `status` field to MineDownloads item status. */
const ARIA2_STATUS = {
  active: "active",
  waiting: "queued",
  paused: "paused",
  error: "error",
  complete: "completed",
  removed: "removed",
};

export const MineDownloadUtils = {
  /**
   * Lower-case extension without the dot, or "" when there is none.
   *
   * @param {string} fileName
   */
  getExtension(fileName) {
    const base = String(fileName ?? "")
      .split(/[\\/]/)
      .pop();
    const dot = base.lastIndexOf(".");
    if (dot <= 0 || dot === base.length - 1) {
      return "";
    }
    return base.slice(dot + 1).toLowerCase();
  },

  /**
   * Picks a category from the extension first, then from the MIME type.
   *
   * @param {string} fileName
   * @param {string} mime
   */
  categorize(fileName, mime = "") {
    const byExt = EXTENSION_TO_CATEGORY.get(this.getExtension(fileName));
    if (byExt) {
      return byExt;
    }
    const type = String(mime).toLowerCase();
    if (type.startsWith("video/")) {
      return "video";
    }
    if (type.startsWith("audio/")) {
      return "audio";
    }
    if (type.startsWith("image/")) {
      return "image";
    }
    if (/zip|compressed|x-7z|x-rar|x-tar|gzip/.test(type)) {
      return "archive";
    }
    if (/msdownload|msi|x-executable|vnd\.android/.test(type)) {
      return "program";
    }
    if (
      type === "application/pdf" ||
      type.startsWith("text/") ||
      /officedocument|msword|ms-excel|ms-powerpoint|opendocument/.test(type)
    ) {
      return "document";
    }
    return "other";
  },

  /**
   * Turns a name coming from the web into a safe leaf name: no directories,
   * no traversal, no reserved characters. Never returns an empty string.
   *
   * @param {string} name
   * @param {boolean} sanitize
   */
  safeFileName(name, sanitize = n => lazy.DownloadPaths.sanitize(n)) {
    let leaf = String(name ?? "")
      .split(/[\\/]/)
      .pop()
      .trim();
    leaf = leaf.replace(/^\.+/, "");
    if (leaf) {
      leaf = sanitize(leaf);
    }
    leaf = (leaf ?? "").replace(/^\.+/, "").trim();
    return leaf || "download";
  },

  formatBytes(bytes) {
    if (typeof bytes !== "number" || !Number.isFinite(bytes) || bytes < 0) {
      return "?";
    }
    const units = ["B", "KB", "MB", "GB", "TB"];
    let value = bytes;
    let unit = 0;
    while (value >= 1024 && unit < units.length - 1) {
      value /= 1024;
      unit++;
    }
    const digits = unit === 0 || value >= 100 ? 0 : 1;
    return `${value.toFixed(digits)} ${units[unit]}`;
  },

  formatSpeed(bytesPerSecond) {
    return `${this.formatBytes(Math.max(0, bytesPerSecond || 0))}/s`;
  },

  /**
   * Seconds -> "1h 02m", "3m 05s", "12s". Unknown -> "".
   *
   * @param {number} seconds
   */
  formatEta(seconds) {
    if (
      typeof seconds !== "number" ||
      !Number.isFinite(seconds) ||
      seconds < 0
    ) {
      return "";
    }
    const s = Math.round(seconds);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    const pad = n => String(n).padStart(2, "0");
    if (h > 0) {
      return `${h}h ${pad(m)}m`;
    }
    if (m > 0) {
      return `${m}m ${pad(sec)}s`;
    }
    return `${sec}s`;
  },

  /**
   * Remaining seconds, or -1 when it cannot be computed.
   *
   * @param {number} totalBytes
   * @param {number} completedBytes
   * @param {number} speedBps
   */
  computeEta(totalBytes, completedBytes, speedBps) {
    if (!(totalBytes > 0) || !(speedBps > 0) || completedBytes > totalBytes) {
      return -1;
    }
    return (totalBytes - completedBytes) / speedBps;
  },

  /**
   * Builds a `Cookie:` header value for `url` from nsICookie-like objects
   * (as returned by Services.cookies.getCookiesFromHost).
   *
   * @param {Array<{name: string, value: string, path: string, isSecure: boolean,
   *   isSession: boolean, expiry: number}>} cookies
   * @param {string} url
   * @param {number} nowSeconds
   * @returns {string} "" when no cookie applies.
   */
  buildCookieHeader(cookies, url, nowSeconds = Date.now() / 1000) {
    let target;
    try {
      target = new URL(url);
    } catch {
      return "";
    }
    const secure = target.protocol === "https:";
    const path = target.pathname || "/";
    const pairs = [];
    for (const c of cookies ?? []) {
      if (!c || (!c.name && !c.value)) {
        continue;
      }
      if (c.isSecure && !secure) {
        continue;
      }
      if (!c.isSession && c.expiry && c.expiry < nowSeconds) {
        continue;
      }
      const cookiePath = c.path || "/";
      const pathMatches =
        path === cookiePath ||
        (path.startsWith(cookiePath) &&
          (cookiePath.endsWith("/") || path[cookiePath.length] === "/"));
      if (!pathMatches) {
        continue;
      }
      pairs.push({
        text: c.name ? `${c.name}=${c.value}` : c.value,
        pathLength: cookiePath.length,
      });
    }
    // RFC 6265 5.4: longer paths first.
    pairs.sort((a, b) => b.pathLength - a.pathLength);
    return pairs.map(p => p.text).join("; ");
  },

  /**
   * "pdf, .XPI ,json" -> Set {"pdf","xpi","json"}
   *
   * @param {string} text
   */
  parseExtensionList(text) {
    return new Set(
      String(text ?? "")
        .split(",")
        .map(s => s.trim().replace(/^\./, "").toLowerCase())
        .filter(Boolean)
    );
  },

  /**
   * Decides whether a download is handed to aria2. Rules are checked in the
   * order of docs/03 section 5.2; the first failing rule wins.
   *
   * @param {object} info
   * @returns {{take: boolean, reason: string}}
   */
  decideTakeOver(info) {
    const rules = [
      [!info.enabled, "disabled"],
      [!["http", "https"].includes(info.scheme), "scheme"],
      [!info.requestKnown, "request-unknown"],
      [info.method && info.method.toUpperCase() !== "GET", "method"],
      [info.hasAuthorization, "http-auth"],
      [
        info.contentLength >= 0 && info.contentLength < info.minSizeKB * 1024,
        "too-small",
      ],
      [
        info.excludedExtensions?.has(this.getExtension(info.fileName)),
        "excluded-type",
      ],
      [!info.proxySupported, "proxy"],
      [!info.aria2Available, "aria2-unavailable"],
    ];
    for (const [failed, reason] of rules) {
      if (failed) {
        return { take: false, reason };
      }
    }
    return { take: true, reason: "ok" };
  },

  mapAria2Status(status) {
    return ARIA2_STATUS[status] ?? "error";
  },

  /**
   * aria2 GID: exactly 16 hex characters.
   *
   * @param {function(number): Uint8Array} randomBytes
   */
  makeGid(randomBytes = n => crypto.getRandomValues(new Uint8Array(n))) {
    return Array.from(randomBytes(8), b =>
      b.toString(16).padStart(2, "0")
    ).join("");
  },

  makeId(now = Date.now(), randomBytes) {
    return `md_${now}_${this.makeGid(randomBytes).slice(0, 6)}`;
  },
};
