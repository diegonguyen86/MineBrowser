/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * Minimal aria2 JSON-RPC client over HTTP POST (docs/03 section 4.2).
 * The secret is only kept in memory and never logged.
 */

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
});

/**
 *
 */
export class Aria2Error extends Error {
  constructor(code, message) {
    super(`aria2 error ${code}: ${message}`);
    this.name = "Aria2Error";
    this.code = code;
  }
}

/**
 *
 */
export class Aria2Client {
  #url;
  #token;
  #fetch;
  #timeoutMs;
  #nextId = 1;

  /**
   * @param {object} options
   * @param {number} options.port
   * @param {string} options.secret
   * @param {Function} [options.fetchImpl] injectable for tests
   * @param {number} [options.timeoutMs]
   */
  constructor({ port, secret, fetchImpl, timeoutMs = 5000 }) {
    this.#url = `http://127.0.0.1:${port}/jsonrpc`;
    this.#token = `token:${secret}`;
    this.#fetch = fetchImpl ?? ((...args) => fetch(...args));
    this.#timeoutMs = timeoutMs;
  }

  async #post(body) {
    // AbortSignal.timeout() needs a window; system modules have none.
    const controller = new AbortController();
    const timer = lazy.setTimeout(() => controller.abort(), this.#timeoutMs);
    let json;
    try {
      const response = await this.#fetch(this.#url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      try {
        json = await response.json();
      } catch {
        throw new Aria2Error(-1, `invalid response (HTTP ${response.status})`);
      }
    } finally {
      lazy.clearTimeout(timer);
    }
    if (json.error) {
      throw new Aria2Error(json.error.code, json.error.message);
    }
    return json.result;
  }

  /**
   * Calls an aria2.* method; the secret token is added automatically.
   *
   * @param {string} method
   * @param {...any} params
   */
  call(method, ...params) {
    return this.#post({
      jsonrpc: "2.0",
      id: String(this.#nextId++),
      method,
      params: [this.#token, ...params],
    });
  }

  /**
   * system.multicall. Each entry is [method, ...params]. Returns one result
   * per call: the value, or an Aria2Error for calls that failed.
   *
   * @param {Array<Array>} calls
   */
  async multicall(calls) {
    const results = await this.#post({
      jsonrpc: "2.0",
      id: String(this.#nextId++),
      method: "system.multicall",
      params: [
        calls.map(([methodName, ...params]) => ({
          methodName,
          params: [this.#token, ...params],
        })),
      ],
    });
    return results.map(r =>
      Array.isArray(r)
        ? r[0]
        : new Aria2Error(r?.code ?? -1, r?.message ?? "unknown")
    );
  }

  getVersion() {
    return this.call("aria2.getVersion");
  }

  addUri(uris, options = {}) {
    return this.call("aria2.addUri", uris, options);
  }

  tellStatus(gid, keys) {
    return keys
      ? this.call("aria2.tellStatus", gid, keys)
      : this.call("aria2.tellStatus", gid);
  }

  pause(gid) {
    return this.call("aria2.forcePause", gid);
  }

  unpause(gid) {
    return this.call("aria2.unpause", gid);
  }

  remove(gid) {
    return this.call("aria2.forceRemove", gid);
  }

  removeDownloadResult(gid) {
    return this.call("aria2.removeDownloadResult", gid);
  }

  changeGlobalOption(options) {
    return this.call("aria2.changeGlobalOption", options);
  }

  shutdown() {
    return this.call("aria2.forceShutdown");
  }
}
