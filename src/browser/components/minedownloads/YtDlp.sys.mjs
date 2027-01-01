/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * Runs the bundled yt-dlp.exe: reads a page's video formats (probe) and
 * downloads one choice (job). yt-dlp knows YouTube, Facebook, TikTok and
 * about 1800 other sites; it merges video + audio with ffmpeg.
 *
 * DRM-protected formats are never offered (has_drm) and never downloaded.
 * The format selector always comes from buildChoices(), never from a page.
 */

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  Subprocess: "resource://gre/modules/Subprocess.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
});
ChromeUtils.defineLazyGetter(lazy, "log", () =>
  console.createInstance({
    prefix: "MineDownloads.ytdlp",
    maxLogLevelPref: "minebrowser.downloads.loglevel",
  })
);

const PREF = "minebrowser.video.";
const PROBE_TIMEOUT_MS = 60000;
const MAX_HEIGHTS = 7;
const PROGRESS_TAG = "[mine-progress]";
const FILE_TAG = "[mine-file]";

const STANDARD_HEIGHTS = [144, 240, 360, 480, 720, 1080, 1440, 2160, 4320];

/**
 * The "1080p" number a player shows, which is not always the pixel height: a
 * 3840x1600 film is "2160p" and a 1080x1920 phone video "1080p".
 *
 * @param {object} format yt-dlp format with a height
 * @returns {number}
 */
export function qualityOf(format) {
  // YouTube's own name, e.g. "1080p" or "2160p60 HDR".
  const named = /^(\d{3,4})p/.exec(format.format_note ?? "");
  if (named) {
    return Number(named[1]);
  }
  const height = Number(format.height);
  const width = Number(format.width) || 0;
  if (!width) {
    return height;
  }
  const short = Math.min(width, height);
  const p = Math.max(short, Math.round((Math.max(width, height) * 9) / 16));
  // Encoders round sizes: 1918x802 is still 1080p.
  return STANDARD_HEIGHTS.find(s => Math.abs(s - p) <= s * 0.03) ?? p;
}

/**
 * Turns a yt-dlp info JSON into the choices offered to the user.
 *
 * @param {object} info yt-dlp `-J` output
 * @returns {{drm: boolean, choices: Array<{id: string, height: number, audioOnly: boolean, selector: string, size: number}>}}
 */
export function buildChoices(info) {
  const all = Array.isArray(info?.formats) ? info.formats : [];
  const formats = all.filter(f => f && !f.has_drm);
  if (all.length && !formats.length) {
    return { drm: true, choices: [] };
  }
  const size = f => Number(f?.filesize || f?.filesize_approx) || 0;
  const hasVideo = f => f.vcodec && f.vcodec !== "none";
  const hasAudio = f => f.acodec && f.acodec !== "none";
  const audioOnly = formats.filter(f => hasAudio(f) && !hasVideo(f));
  const rankAudio = f =>
    (f.ext === "m4a" ? 1e12 : 0) + (Number(f.abr) || 0) * 1e6 + size(f);
  const bestAudio = [...audioOnly].sort(
    (a, b) => rankAudio(b) - rankAudio(a)
  )[0];

  const video = formats.filter(f => hasVideo(f) && Number(f.height) > 0);
  const qualities = [...new Set(video.map(qualityOf))]
    .sort((a, b) => b - a)
    .slice(0, MAX_HEIGHTS);
  const rankVideo = f =>
    (/^(avc|h\.?264)/i.test(f.vcodec) ? 4 : 0) +
    (f.protocol === "https" ? 2 : 0) +
    (size(f) > 0 ? 1 : 0);

  const choices = qualities.map(quality => {
    const best = video
      .filter(f => qualityOf(f) === quality)
      .sort((a, b) => rankVideo(b) - rankVideo(a) || size(b) - size(a))[0];
    const height = Number(best.height);
    const needsAudio = !hasAudio(best);
    // Exactly the height and codec listed. Falling back to H.264 of a lower
    // height would hand out 1080p for "2160p", as YouTube has no H.264 there.
    const codec = /^[a-z0-9]+/i.exec(best.vcodec)?.[0] ?? "";
    const exact = `[height=${height}]`;
    const same = `${exact}[vcodec^=${codec}]`;
    return {
      id: `v${quality}`,
      height: quality,
      audioOnly: false,
      selector:
        (needsAudio ? `bv*${same}+ba[ext=m4a]/bv*${same}+ba/` : `b${same}/`) +
        `bv*${exact}+ba/b${exact}/` +
        // The site changed its list since the probe.
        `bv*[height<=${height}]+ba/b[height<=${height}]/b`,
      size:
        size(best) && (!needsAudio || size(bestAudio))
          ? size(best) + (needsAudio ? size(bestAudio) : 0)
          : 0,
    };
  });
  if (!choices.length && formats.length) {
    // Sites that do not report a height: one "best quality" choice.
    choices.push({
      id: "best",
      height: 0,
      audioOnly: false,
      selector: "bv*+ba/b",
      size: 0,
    });
  }
  if (bestAudio || formats.some(hasAudio)) {
    choices.push({
      id: "audio",
      height: 0,
      audioOnly: true,
      selector: "ba/b",
      size: size(bestAudio),
    });
  }
  return { drm: false, choices };
}

/**
 * Parses one line printed by a job. Returns null for other output.
 *
 * @param {string} line
 */
export function parseLine(line) {
  if (line.startsWith(PROGRESS_TAG)) {
    const [done, total, estimate, speed] = line
      .slice(PROGRESS_TAG.length)
      .trim()
      .split("/")
      .map(v => Number(v));
    return {
      type: "progress",
      downloaded: Number.isFinite(done) ? done : 0,
      total: Math.max(
        0,
        Number.isFinite(total) && total > 0 ? total : estimate || 0
      ),
      speed: Number.isFinite(speed) ? speed : 0,
    };
  }
  if (line.startsWith(FILE_TAG)) {
    return { type: "file", path: line.slice(FILE_TAG.length).trim() };
  }
  if (
    /^\[(Merger|ExtractAudio|VideoConvertor|FixupM3u8|FixupM4a)\]/.test(line)
  ) {
    return { type: "postprocess" };
  }
  if (line.startsWith("ERROR:")) {
    return { type: "error", message: line.slice(6).trim() };
  }
  return null;
}

/**
 * Command line shared by probe and job.
 *
 * @param {object} options
 * @param {string} [options.proxy]
 * @param {string} [options.cookiesFile]
 * @param {string} [options.referrer] sent as Referer (captured streams)
 */
function commonArgs(options) {
  const { proxy, cookiesFile, referrer } = options;
  const args = [
    "--no-playlist",
    "--encoding",
    "utf-8",
    "--color",
    "never",
    "--no-cache-dir",
    "--js-runtimes",
    "deno",
    "--js-runtimes",
    "node",
  ];
  if (proxy) {
    args.push("--proxy", proxy);
  }
  if (cookiesFile) {
    args.push("--cookies", cookiesFile);
  }
  if (referrer && /^https?:\/\//i.test(referrer)) {
    args.push("--referer", referrer);
  }
  const ffmpeg = Services.prefs.getStringPref(PREF + "ffmpegPath", "");
  if (ffmpeg) {
    args.push("--ffmpeg-location", ffmpeg);
  }
  args.push(...YtDlp.testingExtraArgs);
  return args;
}

const ENV = { PYTHONIOENCODING: "utf-8", PYTHONUTF8: "1" };

/**
 * Splits a pipe into lines.
 *
 * @param {object} pipe Subprocess output pipe
 * @param {(line: string) => void} onLine
 */
async function readLines(pipe, onLine) {
  let rest = "";
  try {
    let text;
    while ((text = await pipe.readString())) {
      const parts = (rest + text).split(/\r?\n|\r/);
      rest = parts.pop();
      parts.forEach(onLine);
    }
  } catch {
    // Pipe closed.
  }
  if (rest) {
    onLine(rest);
  }
}

export const YtDlp = {
  /** Tests only: replaces the binary path. */
  testingBinary: null,
  /** Tests only: extra command line arguments (e.g. --enable-file-urls). */
  testingExtraArgs: [],

  binaryPath() {
    if (this.testingBinary) {
      return this.testingBinary;
    }
    const pref = Services.prefs.getStringPref(PREF + "ytdlpPath", "");
    return (
      pref ||
      PathUtils.join(
        Services.dirsvc.get("XCurProcD", Ci.nsIFile).path,
        "yt-dlp.exe"
      )
    );
  },

  async available() {
    return IOUtils.exists(this.binaryPath());
  },

  /**
   * Reads the formats of `url`.
   *
   * @param {string} url page URL
   * @param {object} options
   * @param {string} [options.proxy]
   * @param {string} [options.cookiesFile]
   * @param {string} [options.referrer]
   * @returns {Promise<object>} yt-dlp info JSON
   */
  async probe(url, options = {}) {
    const proc = await lazy.Subprocess.call({
      command: this.binaryPath(),
      arguments: ["-J", ...commonArgs(options), "--", url],
      environment: ENV,
      environmentAppend: true,
      stdout: "pipe",
      stderr: "pipe",
    });
    let timedOut = false;
    const timer = lazy.setTimeout(() => {
      timedOut = true;
      proc.kill();
    }, PROBE_TIMEOUT_MS);
    let out = "";
    let err = "";
    let last = "";
    let warning = "";
    const reading = Promise.all([
      (async () => {
        let t;
        while ((t = await proc.stdout.readString())) {
          out += t;
        }
      })().catch(() => {}),
      readLines(proc.stderr, line => {
        if (line.startsWith("ERROR:")) {
          err = line.slice(6).trim();
        } else if (line.startsWith("WARNING:")) {
          warning = line.slice(8).trim();
        } else if (line.trim()) {
          last = line.trim();
        }
      }),
    ]);
    const { exitCode } = await proc.wait();
    await reading;
    lazy.clearTimeout(timer);
    if (exitCode !== 0 || !out.trim()) {
      const message = timedOut
        ? "timeout"
        : err || last || `yt-dlp exited with ${exitCode}`;
      lazy.log.warn(`probe failed (${exitCode}): ${message}`);
      const error = new Error(message);
      error.unsupported = /Unsupported URL/i.test(err);
      throw error;
    }
    const info = JSON.parse(out);
    if (info && typeof info === "object") {
      // Explains an empty format list (e.g. "Requested format is not
      // available", "No supported JavaScript runtime").
      Object.defineProperty(info, "mineWarning", { value: warning });
    }
    return info;
  },

  /**
   * Starts downloading one choice. Resumes .part files left by an earlier run.
   *
   * @param {object} job
   * @param {string} job.url page URL
   * @param {string} job.selector from buildChoices()
   * @param {boolean} job.audioOnly
   * @param {string} job.tempDir directory for partial files and the result;
   *   the caller moves the finished file out, so names never clash
   * @param {string} [job.name] file name without extension; default: the
   *   title and id yt-dlp found
   * @param {string} [job.quality] "1080p", added to the file name
   * @param {string} [job.proxy]
   * @param {string} [job.cookiesFile]
   * @param {string} [job.referrer]
   * @param {string} [job.infoFile] read the formats from here, not from url
   * @param {(event: object) => void} onEvent parsed output lines
   * @returns {Promise<object>} the process (has kill() and wait())
   */
  async start(job, onEvent) {
    const base = job.name
      ? job.name.replaceAll("%", "%%")
      : "%(title).150B [%(id)s]";
    const tag = /^\d+p$/.test(job.quality ?? "") ? ` ${job.quality}` : "";
    const args = [
      // --print implies --quiet; --progress keeps the progress lines.
      "--progress",
      "--newline",
      "--no-mtime",
      "--no-overwrites",
      "--continue",
      "--concurrent-fragments",
      String(Services.prefs.getIntPref("minebrowser.downloads.connections", 8)),
      "-f",
      job.selector,
      "-P",
      job.tempDir,
      "-o",
      `${base}${tag}.%(ext)s`,
      "--progress-template",
      `download:${PROGRESS_TAG}%(progress.downloaded_bytes)s/%(progress.total_bytes)s/%(progress.total_bytes_estimate)s/%(progress.speed)s`,
      "--print",
      `after_move:${FILE_TAG}%(filepath)s`,
      ...commonArgs(job),
    ];
    if (job.audioOnly) {
      args.push("-x", "--audio-format", "mp3", "--audio-quality", "0");
    } else {
      args.push("--merge-output-format", "mp4");
    }
    if (job.infoFile) {
      args.push("--load-info-json", job.infoFile);
    } else {
      args.push("--", job.url);
    }
    const proc = await lazy.Subprocess.call({
      command: this.binaryPath(),
      arguments: args,
      environment: ENV,
      environmentAppend: true,
      stdout: "pipe",
      stderr: "stdout",
    });
    readLines(proc.stdout, line => {
      const event = parseLine(line);
      if (event) {
        onEvent(event);
      } else if (line.trim()) {
        lazy.log.debug(line);
      }
    });
    return proc;
  },
};
