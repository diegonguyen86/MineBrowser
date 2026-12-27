/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * Starts, watches and stops the bundled aria2c.exe (docs/03 section 4.1).
 * RPC listens on 127.0.0.1 only, on a random port, with a random secret that
 * is created for every launch and never written anywhere.
 */

import { Aria2Client } from "moz-src:///browser/components/minedownloads/Aria2Client.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  Subprocess: "resource://gre/modules/Subprocess.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
});
ChromeUtils.defineLazyGetter(lazy, "log", () =>
  console.createInstance({
    prefix: "MineDownloads.aria2",
    maxLogLevelPref: "minebrowser.downloads.loglevel",
  })
);

const MAX_PORT_ATTEMPTS = 5;
const READY_TIMEOUT_MS = 8000;
const MAX_RESTARTS = 3;
const RESTART_WINDOW_MS = 5 * 60 * 1000;

function randomHex(bytes) {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), b =>
    b.toString(16).padStart(2, "0")
  ).join("");
}

function randomPort() {
  const [n] = crypto.getRandomValues(new Uint16Array(1));
  return 49152 + (n % (65535 - 49152));
}

const sleep = ms => new Promise(resolve => lazy.setTimeout(resolve, ms));

/**
 *
 */
export class Aria2Process {
  #proc = null;
  #client = null;
  #stopping = false;
  #restarts = [];
  #options;

  /**
   * @param {object} options
   * @param {string} options.binary absolute path of aria2c.exe
   * @param {() => object} options.getSettings returns {connections, maxConcurrent, speedLimitKBps}
   * @param {() => void} [options.onUnexpectedExit] called after aria2 died and was restarted (or gave up)
   */
  constructor(options) {
    this.#options = options;
  }

  get client() {
    return this.#client;
  }

  get running() {
    return !!this.#proc && !!this.#client;
  }

  /** aria2c.exe ships in the app directory (<install>/browser), see moz.build. */
  static defaultBinaryPath() {
    return PathUtils.join(
      Services.dirsvc.get("XCurProcD", Ci.nsIFile).path,
      "aria2c.exe"
    );
  }

  async start() {
    if (this.running) {
      return this.#client;
    }
    if (!(await IOUtils.exists(this.#options.binary))) {
      throw new Error(`aria2c not found: ${this.#options.binary}`);
    }
    this.#stopping = false;
    let lastError;
    for (let attempt = 0; attempt < MAX_PORT_ATTEMPTS; attempt++) {
      const port = randomPort();
      const secret = randomHex(32);
      try {
        await this.#launch(port, secret);
        return this.#client;
      } catch (ex) {
        lastError = ex;
        lazy.log.warn(
          `aria2 start attempt ${attempt + 1} failed: ${ex.message}`
        );
        await this.#kill();
      }
    }
    throw lastError ?? new Error("aria2 failed to start");
  }

  #buildArguments(port, secret) {
    const s = this.#options.getSettings();
    const args = [
      "--enable-rpc=true",
      "--rpc-listen-all=false",
      `--rpc-listen-port=${port}`,
      `--rpc-secret=${secret}`,
      "--rpc-allow-origin-all=false",
      "--continue=true",
      `--max-concurrent-downloads=${s.maxConcurrent}`,
      `--split=${s.connections}`,
      `--max-connection-per-server=${s.connections}`,
      "--min-split-size=1M",
      `--file-allocation=${s.fileAllocation}`,
      "--auto-file-renaming=true",
      "--allow-overwrite=false",
      "--check-certificate=true",
      "--max-tries=5",
      "--retry-wait=3",
      "--timeout=30",
      "--connect-timeout=15",
      "--console-log-level=warn",
      "--summary-interval=0",
      "--show-console-readout=false",
      "--enable-color=false",
      `--stop-with-process=${Services.appinfo.processID}`,
      `--max-overall-download-limit=${s.speedLimitKBps > 0 ? `${s.speedLimitKBps}K` : "0"}`,
    ];
    return args;
  }

  async #launch(port, secret) {
    const proc = await lazy.Subprocess.call({
      command: this.#options.binary,
      arguments: this.#buildArguments(port, secret),
      stdout: "pipe",
      stderr: "stdout",
    });
    this.#proc = proc;
    this.#drain(proc);
    const client = new Aria2Client({ port, secret, timeoutMs: 2000 });

    let exited = false;
    proc.wait().then(({ exitCode }) => {
      exited = true;
      this.#onExit(proc, exitCode);
    });

    const deadline = Date.now() + READY_TIMEOUT_MS;
    while (Date.now() < deadline) {
      if (exited) {
        throw new Error("aria2 exited during startup");
      }
      try {
        const version = await client.getVersion();
        lazy.log.info(`aria2 ${version.version} ready`);
        this.#client = new Aria2Client({ port, secret });
        return;
      } catch {
        await sleep(150);
      }
    }
    throw new Error("aria2 RPC did not become ready");
  }

  /**
   * Reads aria2 output so its pipe never fills up; logs warnings only.
   *
   * @param {object} proc
   */
  async #drain(proc) {
    try {
      let text;
      while ((text = await proc.stdout.readString())) {
        for (const line of text.split(/\r?\n/)) {
          if (line.trim()) {
            lazy.log.warn(line.trim());
          }
        }
      }
    } catch {
      // Pipe closed: process ended.
    }
  }

  async #onExit(proc, exitCode) {
    if (proc !== this.#proc) {
      return;
    }
    this.#proc = null;
    this.#client = null;
    if (this.#stopping) {
      return;
    }
    lazy.log.error(`aria2 exited unexpectedly (code ${exitCode})`);
    const now = Date.now();
    this.#restarts = this.#restarts.filter(t => now - t < RESTART_WINDOW_MS);
    if (this.#restarts.length >= MAX_RESTARTS) {
      lazy.log.error(
        "aria2 crashed too often; giving up until next browser start"
      );
      this.#options.onUnexpectedExit?.({ restarted: false });
      return;
    }
    this.#restarts.push(now);
    try {
      await this.start();
      this.#options.onUnexpectedExit?.({ restarted: true });
    } catch (ex) {
      lazy.log.error(`aria2 restart failed: ${ex.message}`);
      this.#options.onUnexpectedExit?.({ restarted: false });
    }
  }

  get crashedTooOften() {
    const now = Date.now();
    return (
      this.#restarts.filter(t => now - t < RESTART_WINDOW_MS).length >=
      MAX_RESTARTS
    );
  }

  async #kill() {
    const proc = this.#proc;
    this.#proc = null;
    this.#client = null;
    if (proc) {
      try {
        proc.kill();
        await proc.wait();
      } catch {}
    }
  }

  /** Process id of the running aria2c, or null. */
  get pid() {
    return this.#proc?.pid ?? null;
  }

  async stop() {
    this.#stopping = true;
    const proc = this.#proc;
    const client = this.#client;
    if (!proc) {
      return;
    }
    let exited = false;
    try {
      // forceShutdown makes aria2 write the .aria2 control files and exit.
      await Promise.race([client?.shutdown(), sleep(1500)]);
      exited = await Promise.race([
        proc.wait().then(() => true),
        sleep(5000).then(() => false),
      ]);
    } catch {}
    if (!exited) {
      // Still running after a graceful shutdown request: unfinished
      // downloads may lose the progress saved in their .aria2 files.
      lazy.log.warn("aria2 did not exit in time, killing it");
      await this.#kill();
    }
    this.#proc = null;
    this.#client = null;
  }
}
