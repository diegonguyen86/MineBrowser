/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * Facebook and Instagram players fetch a video in pieces, as two files (one
 * with the picture, one with the sound). Stories and the videos of a feed
 * have no page yt-dlp can read, but every request names its video, its track
 * and its length in the `efg` parameter. Without `bytestart` and `byteend`
 * the same address is the whole file.
 */

const HOSTS = /(^|\.)(fbcdn\.net|cdninstagram\.com)$/;
// `efg` rounds lengths to whole seconds.
const LENGTH_SLACK_S = 1.5;

/**
 * @param {string} url a request the network sniffer saw
 * @returns {?object} the track it is a piece of
 */
export function parseTrack(url) {
  const parsed = URL.parse(url);
  if (parsed?.protocol !== "https:" || !HOSTS.test(parsed.hostname)) {
    return null;
  }
  let info;
  try {
    const efg = parsed.searchParams
      .get("efg")
      .replace(/[-_]/g, c => (c === "-" ? "+" : "/"));
    // Ids can be larger than a JS number holds: keep them as text.
    info = JSON.parse(
      atob(efg).replace(/("(?:video_id|xpv_asset_id)":)(\d+)/g, '$1"$2"')
    );
  } catch {
    return null;
  }
  const tag = String(info?.vencode_tag ?? "");
  const id = String(info?.video_id || info?.xpv_asset_id || "");
  if (!tag || !id) {
    return null;
  }
  const dash = /dash/i.test(tag) && !/progressive/i.test(tag);
  const audio = /audio/i.test(tag);
  return {
    id,
    path: parsed.pathname,
    // Cut out of the text: the rest of the address is signed as it stands.
    url: url.replace(/&byte(?:start|end)=\d*/g, ""),
    hasVideo: !audio,
    hasAudio: audio || !dash,
    duration: Number(info.duration_s) || 0,
    bitrate: Number(info.bitrate) || 0,
  };
}

/**
 * The tracks of the video being watched. The page also loads the next videos
 * ahead, so a guess could save the wrong one: null unless it is certain.
 *
 * @param {Array<{url: string}>} items requests of the document, newest first
 * @param {object} [player]
 * @param {string[]} [player.ids] ids the player's own data mentions, the
 *   closest to the <video> first
 * @param {number} [player.duration] seconds
 * @returns {?{id: string, tracks: object[]}}
 */
export function pickVideo(items, { ids = [], duration = 0 } = {}) {
  const videos = new Map();
  for (const item of items) {
    const track = parseTrack(item.url);
    if (!track) {
      continue;
    }
    const tracks = videos.get(track.id) ?? new Map();
    videos.set(track.id, tracks);
    if (!tracks.has(track.path)) {
      tracks.set(track.path, track);
    }
  }
  const fits = [...videos].filter(([, tracks]) =>
    [...tracks.values()].every(
      t =>
        !(duration > 0 && Number.isFinite(duration) && t.duration) ||
        Math.abs(t.duration - duration) <= LENGTH_SLACK_S
    )
  );
  const named = ids.find(id => fits.some(([other]) => other === id));
  const match = named
    ? fits.find(([id]) => id === named)
    : fits.length === 1 && duration > 0 && fits[0];
  return match ? { id: match[0], tracks: [...match[1].values()] } : null;
}

/**
 * The same facts as a yt-dlp info file: buildChoices() and
 * `yt-dlp --load-info-json` read it.
 *
 * @param {{id: string, tracks: object[]}} video
 */
export function toInfo({ id, tracks }) {
  return {
    id,
    title: id,
    ext: "mp4",
    extractor: "minebrowser",
    extractor_key: "Generic",
    webpage_url: "https://www.facebook.com/",
    formats: tracks.map((t, i) => ({
      format_id: String(i),
      url: t.url,
      ext: t.hasVideo ? "mp4" : "m4a",
      protocol: "https",
      vcodec: t.hasVideo ? "h264" : "none",
      acodec: t.hasAudio ? "aac" : "none",
      // The player's pick changes with the connection: the best one seen.
      quality: t.bitrate,
      filesize_approx: Math.round((t.bitrate * t.duration) / 8) || null,
    })),
  };
}
