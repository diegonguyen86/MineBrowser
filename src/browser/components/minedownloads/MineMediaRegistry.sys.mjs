/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

const TOPIC = "minemedia-candidates-changed";
const MAX_PER_CONTEXT = 100;

function isMediaCandidate(url, contentType = "") {
  if (
    typeof url !== "string" ||
    url.length > 16384 ||
    !/^https?:\/\//i.test(url)
  ) {
    return false;
  }
  const lowerUrl = url.toLowerCase().split("?", 1)[0].split("#", 1)[0];
  const lowerType = contentType.toLowerCase().split(";", 1)[0].trim();
  return (
    [
      "application/vnd.apple.mpegurl",
      "application/x-mpegurl",
      "application/dash+xml",
    ].includes(lowerType) ||
    lowerType.startsWith("video/") ||
    lowerType.startsWith("audio/") ||
    [".m3u8", ".mpd", ".mp4", ".webm", ".m4a", ".mp3", ".ogg", ".ogv"].some(
      ext => lowerUrl.endsWith(ext)
    )
  );
}

/**
 *
 */
class Registry {
  #items = new Map();

  add(candidate) {
    if (!candidate?.url || !candidate.contextId) {
      return false;
    }
    // A <video> source is media by definition, whatever its URL looks like;
    // network responses must look like media.
    const isMedia =
      candidate.source === "dom"
        ? typeof candidate.url === "string" &&
          candidate.url.length <= 16384 &&
          /^https?:\/\//i.test(candidate.url)
        : isMediaCandidate(candidate.url, candidate.contentType);
    if (!isMedia) {
      return false;
    }
    const normalized = {
      contextId: Number(candidate.contextId),
      url: String(candidate.url),
      contentType: String(candidate.contentType || ""),
      kind: candidate.kind === "manifest" ? "manifest" : "element",
      source: candidate.source || "network",
      title: String(candidate.title || ""),
      width: Number(candidate.width || 0),
      height: Number(candidate.height || 0),
      size: Number(candidate.size || 0),
      tabId: Number(candidate.tabId || 0),
      detectedAt: Date.now(),
    };
    // One entry per source: the page's <video> and the network response for
    // the same URL carry different facts and must not shadow each other.
    const key = `${normalized.contextId}:${normalized.source}:${normalized.url}:${normalized.kind}`;
    const existing = this.#items.get(key);
    if (existing) {
      // Later reports (e.g. after loadedmetadata) may know more; keep the
      // first detection time so the list order stays stable.
      for (const field of ["contentType", "title", "width", "height", "size"]) {
        if (normalized[field]) {
          existing[field] = normalized[field];
        }
      }
      return false;
    }
    const contextItems = [...this.#items.entries()].filter(
      ([, item]) => item.contextId === normalized.contextId
    );
    if (contextItems.length >= MAX_PER_CONTEXT) {
      this.#items.delete(contextItems[0][0]);
    }
    this.#items.set(key, normalized);
    while (this.#items.size > 1000) {
      this.#items.delete(this.#items.keys().next().value);
    }
    Services.obs.notifyObservers(
      null,
      TOPIC,
      JSON.stringify({ type: "added", contextId: normalized.contextId })
    );
    return true;
  }

  list(contextId = null) {
    const items = [...this.#items.values()];
    return (
      contextId
        ? items.filter(item => item.contextId === Number(contextId))
        : items
    ).sort((a, b) => b.detectedAt - a.detectedAt);
  }

  clear(contextId) {
    const id = Number(contextId);
    for (const [key, item] of this.#items) {
      if (item.contextId === id) {
        this.#items.delete(key);
      }
    }
    Services.obs.notifyObservers(
      null,
      TOPIC,
      JSON.stringify({ type: "cleared", contextId: id })
    );
  }
}

export const MineMediaRegistry = new Registry();
export const MINE_MEDIA_TOPIC = TOPIC;
export { isMediaCandidate };
