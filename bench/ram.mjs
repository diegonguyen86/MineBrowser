/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Đo RAM của MineBrowser và trình duyệt nhân Chromium với cùng một bộ trang.
// Không cần mã nguồn Firefox: tự nói giao thức Marionette và DevTools.
//
//   node bench/ram.mjs [--runs 3] [--wait 20] [--sites 10] <tên>=<exe>[,pref=giá trị...] ...
//
// Tên bắt đầu bằng "chromium" thì điều khiển qua DevTools. Mỗi lượt dùng hồ sơ
// mới trong thư mục tạm; hồ sơ thật của người dùng không bị đụng tới.
// Số đo là private working set (cột Memory của Task Manager), tính cả cây tiến trình.

import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

const sleep = ms => new Promise(r => setTimeout(r, ms));
const args = process.argv.slice(2);
const option = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? fallback : args.splice(i, 2)[1];
};
const RUNS = Number(option("runs", 3));
const WAIT = Number(option("wait", 20));
const OUT = option("out", "");
const COUNT = Number(option("sites", 10));
const SITES = readFileSync(new URL("sites.txt", import.meta.url), "utf8")
  .split(/\r?\n/)
  .filter(l => l && !l.startsWith("#"))
  .slice(0, COUNT);

const freePort = () =>
  new Promise(resolve => {
    const s = net.createServer().listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });

/** Private working set và commit của tiến trình gốc cùng mọi tiến trình con. */
function memory(pid) {
  const script = `
    $all = Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId
    $ErrorActionPreference = "Stop"; $ids = New-Object "Collections.Generic.HashSet[int]"; [void]$ids.Add(${pid})
    do { $n = $ids.Count; foreach ($p in $all) { if ($ids.Contains([int]$p.ParentProcessId)) { [void]$ids.Add([int]$p.ProcessId) } } } while ($ids.Count -ne $n)
    $m = Get-CimInstance Win32_PerfRawData_PerfProc_Process | Where-Object { $ids.Contains([int]$_.IDProcess) }
    '{0} {1} {2}' -f $m.Count, ($m | Measure-Object WorkingSetPrivate -Sum).Sum, ($m | Measure-Object PrivateBytes -Sum).Sum`;
  const [processes, working, commit] = execFileSync(
    "powershell.exe",
    ["-NoProfile", "-Command", script],
    { encoding: "utf8" }
  )
    .trim()
    .split(" ")
    .map(Number);
  const mb = n => Math.round(n / 1048576);
  return { processes, ram: mb(working), commit: mb(commit) };
}

class Marionette {
  #buffer = Buffer.alloc(0);
  #waiting = new Map();
  #id = 0;

  static async connect(port) {
    for (let i = 0; i < 150; i++) {
      try {
        const socket = await new Promise((resolve, reject) => {
          const s = net.connect(port, "127.0.0.1", () => resolve(s));
          s.on("error", reject);
        });
        return new Marionette(socket);
      } catch {
        await sleep(200);
      }
    }
    throw new Error("Marionette did not start");
  }

  constructor(socket) {
    this.socket = socket;
    socket.on("error", () => {});
    socket.on("data", data => {
      this.#buffer = Buffer.concat([this.#buffer, data]);
      for (;;) {
        const colon = this.#buffer.indexOf(58);
        const size = Number(this.#buffer.subarray(0, Math.max(colon, 0)));
        if (colon < 0 || this.#buffer.length < colon + 1 + size) {
          return;
        }
        const message = JSON.parse(
          this.#buffer.subarray(colon + 1, colon + 1 + size)
        );
        this.#buffer = this.#buffer.subarray(colon + 1 + size);
        if (Array.isArray(message)) {
          const [, id, error, result] = message;
          const { resolve, reject } = this.#waiting.get(id);
          this.#waiting.delete(id);
          error ? reject(new Error(error.message)) : resolve(result);
        }
      }
    });
  }

  send(name, params = {}) {
    const id = ++this.#id;
    const body = Buffer.from(JSON.stringify([0, id, name, params]));
    this.socket.write(Buffer.concat([Buffer.from(`${body.length}:`), body]));
    return new Promise((resolve, reject) =>
      this.#waiting.set(id, { resolve, reject })
    );
  }

  /** Chạy hàm trong tiến trình chính của trình duyệt. */
  async chrome(fn, ...params) {
    const { value } = await this.send("WebDriver:ExecuteAsyncScript", {
      script: `const done = arguments[arguments.length - 1];
        (${fn})(...Array.from(arguments).slice(0, -1)).then(done, e => done({ error: String(e) }));`,
      args: params,
    });
    if (value?.error) {
      throw new Error(value.error);
    }
    return value;
  }
}

export async function launchGecko(exe, prefs = {}) {
  const profile = mkdtempSync(join(tmpdir(), "mbram-"));
  const port = await freePort();
  const all = {
    "marionette.port": port,
    "browser.shell.checkDefaultBrowser": false,
    "browser.startup.homepage_override.mstone": "ignore",
    "browser.aboutwelcome.enabled": false,
    "browser.startup.page": 0,
    "minebrowser.update.auto": false,
    ...prefs,
  };
  writeFileSync(
    join(profile, "user.js"),
    Object.entries(all)
      .map(([k, v]) => `user_pref(${JSON.stringify(k)}, ${JSON.stringify(v)});`)
      .join("\n")
  );
  const child = spawn(
    exe,
    ["-marionette", "-remote-allow-system-access", "-no-remote", "-wait-for-browser", "-profile", profile],
    { stdio: "ignore" }
  );
  const client = await Marionette.connect(port);
  await client.send("WebDriver:NewSession", {});
  await client.send("Marionette:SetContext", { value: "chrome" });
  await client.send("WebDriver:SetTimeouts", { script: 120000 });
  return {
    client,
    pid: child.pid,
    profile,
    async open(url) {
      await client.chrome(async address => {
        const { gBrowser } = Services.wm.getMostRecentWindow("navigator:browser");
        const tab = gBrowser.addTrustedTab(address);
        gBrowser.selectedTab = tab;
        const end = Date.now() + 30000;
        do {
          await new Promise(r => ChromeUtils.importESModule("resource://gre/modules/Timer.sys.mjs").setTimeout(r, 250));
        } while (
          Date.now() < end &&
          (tab.hasAttribute("busy") || tab.linkedBrowser.currentURI.spec === "about:blank")
        );
      }, url);
    },
    async close() {
      const gone = new Promise(r => child.once("exit", r));
      client.send("Marionette:Quit", { flags: ["eForceQuit"] }).catch(() => {});
      await Promise.race([gone, sleep(15000)]);
      try { execFileSync("taskkill", ["/T", "/F", "/PID", String(child.pid)], { stdio: "ignore" }); } catch {}
      await sleep(1000);
      rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    },
  };
}

export async function launchChromium(exe) {
  const profile = mkdtempSync(join(tmpdir(), "mbram-"));
  // Mở được trang discards để cho thẻ ngủ.
  writeFileSync(join(profile, "Local State"), JSON.stringify({ internal_only_uis_enabled: true }));
  const port = await freePort();
  const child = spawn(
    exe,
    [`--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, "--no-first-run", "--no-default-browser-check", "--window-size=1294,741", "about:blank"],
    { stdio: "ignore" }
  );
  const base = `http://127.0.0.1:${port}/json`;
  for (let i = 0; i < 100; i++) {
    try {
      await fetch(`${base}/version`);
      break;
    } catch {
      await sleep(200);
    }
  }
  return {
    pid: child.pid,
    base,
    async open(url) {
      const target = await (await fetch(`${base}/new?${encodeURIComponent(url)}`, { method: "PUT" })).json();
      const socket = new WebSocket(target.webSocketDebuggerUrl);
      await new Promise(r => (socket.onopen = r));
      const end = Date.now() + 30000;
      for (let id = 1; Date.now() < end; id++) {
        const reply = new Promise(r => (socket.onmessage = e => r(JSON.parse(e.data))));
        socket.send(JSON.stringify({ id, method: "Runtime.evaluate", params: { expression: "location.href !== 'about:blank' && document.readyState" } }));
        if ((await reply).result?.result?.value === "complete") {
          break;
        }
        await sleep(250);
      }
      socket.close();
    },
    /** Cho mọi thẻ web trừ thẻ mở sau cùng đi ngủ, qua trang discards của Chromium. */
    async sleepTabs(keep) {
      const target = await (await fetch(`${base}/new?chrome://discards`, { method: "PUT" })).json();
      const socket = new WebSocket(target.webSocketDebuggerUrl);
      await new Promise(r => (socket.onopen = r));
      await sleep(3000);
      const reply = new Promise(r => (socket.onmessage = e => r(JSON.parse(e.data))));
      socket.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { awaitPromise: true, returnByValue: true, expression: `(async () => {
        const root = document.querySelector("discards-main").shadowRoot.querySelector("discards-tab").shadowRoot;
        const rows = () => [...root.querySelectorAll("tr")].filter(r => /^https?:/.test(r.querySelector(".tab-url-cell")?.textContent.trim() ?? ""));
        const url = r => r.querySelector(".tab-url-cell").textContent.trim();
        const link = r => [...r.querySelectorAll("div")].find(d => !d.children.length && /Urgent Discard/.test(d.textContent));
        const all = rows().map(url), tried = new Set();
        for (;;) {
          const row = rows().find(r => !tried.has(url(r)) && !url(r).startsWith(${JSON.stringify(keep)}) && link(r));
          if (!row) break;
          tried.add(url(row));
          link(row).click();
          await new Promise(r => setTimeout(r, 300));
        }
        await new Promise(r => setTimeout(r, 2000));
        return { tabs: all.length, asleep: rows().filter(r => /discarded/i.test(r.textContent)).length, sample: rows()[0].innerText.replace(/\\s+/g, " ") };
      })()` } }));
      const result = (await reply).result;
      socket.close();
      const pages = await (await fetch(base)).json();
      const last = pages.find(t => t.type === "page" && t.url.startsWith(keep));
      if (last) {
        await fetch(`${base}/activate/${last.id}`);
      }
      await fetch(`${base}/close/${target.id}`);
      return result?.result?.value ?? result;
    },
    async close() {
      try { execFileSync("taskkill", ["/T", "/F", "/PID", String(child.pid)], { stdio: "ignore" }); } catch {}
      await sleep(1500);
      rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    },
  };
}

function parse(spec) {
  const [head, ...prefs] = spec.split(",");
  const at = head.indexOf("=");
  const value = v => (v === "true" ? true : v === "false" ? false : /^-?\d+$/.test(v) ? Number(v) : v);
  return {
    name: head.slice(0, at),
    exe: head.slice(at + 1),
    prefs: Object.fromEntries(prefs.map(p => [p.slice(0, p.indexOf("=")), value(p.slice(p.indexOf("=") + 1))])),
  };
}

async function measure({ name, exe, prefs }) {
  const browser = name.startsWith("chromium") ? await launchChromium(exe) : await launchGecko(exe, prefs);
  if (name.startsWith("minebrowser")) {
    // Giống lúc các thẻ nền đã quá giờ và người dùng rời máy (MineMemory).
    browser.sleepTabs = () =>
      browser.client.chrome(async () => {
        const { MineMemory } = ChromeUtils.importESModule(
          "moz-src:///browser/components/minedownloads/MineMemory.sys.mjs"
        );
        await MineMemory.sleepIdleTabs(0.0001);
        const { gBrowser } = Services.wm.getMostRecentWindow("navigator:browser");
        const web = gBrowser.tabs.filter(t => /^https?:/.test(t.linkedBrowser.currentURI?.spec));
        return { tabs: web.length, asleep: web.filter(t => !t.linkedPanel).length };
      });
  }
  if (name.startsWith("minebrowser")) {
    browser.trim = () =>
      browser.client.chrome(async () =>
        ChromeUtils.importESModule(
          "moz-src:///browser/components/minedownloads/MineMemory.sys.mjs"
        ).MineMemory.trim()
      );
  }
  try {
    await sleep(10000);
    const idle = memory(browser.pid);
    if (!SITES.length) {
      return { idle };
    }
    const result = { idle };
    for (const [i, url] of SITES.entries()) {
      await browser.open(url);
      if (i === 9 && SITES.length > 10) {
        await sleep(WAIT * 1000);
        result.ten = memory(browser.pid);
      }
    }
    await sleep(WAIT * 1000);
    result.sites = memory(browser.pid);
    if (browser.sleepTabs) {
      result.tabs = await browser.sleepTabs(SITES.at(-1));
      await sleep(10000);
      result.asleep = memory(browser.pid);
      // MineMemory tự dọn khi người dùng ngừng tay 30 giây; trình duyệt kia chờ cùng thời gian.
      await browser.trim?.();
      await sleep(30000);
      result.later = memory(browser.pid);
    }
    return result;
  } finally {
    await browser.close();
  }
}

if (process.argv[1]?.endsWith("ram.mjs")) {
  const targets = args.map(parse);
  const results = Object.fromEntries(targets.map(t => [t.name, []]));
  // Xen kẽ để máy bận lúc nào thì mọi trình duyệt chịu như nhau.
  for (let run = 0; run < RUNS; run++) {
    for (const target of targets) {
      try {
        const r = await measure(target);
        results[target.name].push(r);
        console.log(run + 1, target.name, JSON.stringify(r));
      } catch (e) {
        console.log(run + 1, target.name, "FAILED", e.message);
      }
    }
  }
  const median = list => list.sort((a, b) => a - b)[Math.floor(list.length / 2)];
  for (const [name, runs] of Object.entries(results)) {
    if (runs.length) {
      console.log(
        name.padEnd(24),
        "idle", median(runs.map(r => r.idle.ram)),
        "| ten", median(runs.map(r => r.ten?.ram ?? 0)),
        "| sites", median(runs.map(r => r.sites?.ram ?? 0)),
        "| asleep", median(runs.map(r => r.asleep?.ram ?? 0)),
        "| later", median(runs.map(r => r.later?.ram ?? 0)),
        "MB | processes", median(runs.map(r => r.sites?.processes ?? 0))
      );
    }
  }
  if (OUT) {
    writeFileSync(OUT, JSON.stringify(results, null, 2) + "\n");
  }
}
