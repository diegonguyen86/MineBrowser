"""MineBrowser vs Firefox gốc: khởi động lạnh, RAM, Speedometer 3 (T2.9).

Chạy qua mach để có marionette_driver trong cây mã:
  scripts/mach.ps1 python <repo>/bench/run_bench.py <exe A> <exe B> [--runs 3] [--speedometer]
Mỗi lần chạy dùng profile mới, headless, không gửi dữ liệu gì ngoài việc tải trang.
"""
import argparse, json, os, shutil, socket, statistics, subprocess, sys, tempfile, time

ENGINE = os.environ.get("MB_ENGINE", "D:/mozbuild/engine")
for sub in ("testing/marionette/client",):
    sys.path.insert(0, os.path.join(ENGINE, sub))
for name in os.listdir(os.path.join(ENGINE, "testing/mozbase")):
    path = os.path.join(ENGINE, "testing/mozbase", name)
    if os.path.isdir(path):
        sys.path.insert(0, path)
from marionette_driver.marionette import Marionette  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
PREFS = {
    "browser.shell.checkDefaultBrowser": False,
    "browser.startup.homepage_override.mstone": "ignore",
    "startup.homepage_welcome_url": "about:blank",
    "browser.startup.page": 0,
    "browser.aboutwelcome.enabled": False,
    "datareporting.policy.dataSubmissionEnabled": False,
    "toolkit.telemetry.reportingpolicy.firstRun": False,
    "app.update.disabledForTesting": True,
}


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def launch(exe):
    profile = tempfile.mkdtemp(prefix="mbbench-")
    port = free_port()
    prefs = dict(PREFS, **{"marionette.port": port})
    with open(os.path.join(profile, "user.js"), "w") as f:
        for k, v in prefs.items():
            f.write(f"user_pref({json.dumps(k)}, {json.dumps(v)});\n")
    env = dict(os.environ, MOZ_HEADLESS="1", MOZ_CRASHREPORTER_DISABLE="1")
    t0 = time.perf_counter()
    proc = subprocess.Popen([exe, "-marionette", "-remote-allow-system-access", "-no-remote", "-profile", profile], env=env)
    client = Marionette(host="127.0.0.1", port=port, socket_timeout=int(os.environ.get("MB_SOCKET_TIMEOUT", "300")))
    client.start_session()
    return proc, client, profile, t0


def close(proc, client, profile):
    try:
        client.quit(in_app=True)
    except Exception:
        proc.kill()
    proc.wait(timeout=60)
    shutil.rmtree(profile, ignore_errors=True)


def startup_and_memory(exe, sites):
    proc, client, profile, t0 = launch(exe)
    try:
        client.set_context("chrome")
        # Wait for session restore, then read the startup timestamps.
        info = client.execute_async_script(
            """
            const [resolve] = arguments;
            const read = () => {
              const i = Services.startup.getStartupInfo();
              if (!i.sessionRestored) { return setTimeout(read, 100); }
              resolve({
                firstPaint: i.firstPaint2 ? i.firstPaint2 - i.process : (i.firstPaint - i.process),
                sessionRestored: i.sessionRestored - i.process,
              });
            };
            read();
            """,
            script_timeout=60000,
        )
        time.sleep(10)  # let delayed startup work finish
        rss_idle = total_rss(client)
        client.set_context("content")
        client.timeout.page_load = 60
        # Open each site in its own tab and wait for it to finish loading, so
        # both browsers measure the same amount of content.
        for url in sites:
            handle = client.open(type="tab", focus=True)["handle"]
            client.switch_to_window(handle)
            try:
                client.navigate(url)
            except Exception as ex:
                print(f"  load failed {url}: {type(ex).__name__}", flush=True)
        time.sleep(int(os.environ.get("MB_SITES_WAIT", "20")))
        client.set_context("chrome")
        rss_sites = total_rss(client)
        shape = client.execute_async_script(
            """
            const [resolve] = arguments;
            const win = Services.wm.getMostRecentWindow("navigator:browser");
            ChromeUtils.requestProcInfo().then(p => resolve({
              tabs: win.gBrowser.tabs.length,
              tabInfo: win.gBrowser.tabs.map(t =>
                `${t.linkedBrowser.currentURI.spec.slice(0, 50)} | ${t.label.slice(0, 30)} | remote=${t.linkedBrowser.remoteType}`),
              procs: p.children.length,
              byType: p.children.reduce((m, c) => {
                m[c.type] = (m[c.type] || 0) + Math.round(c.memory / 1048576);
                return m;
              }, { parent: Math.round(p.memory / 1048576) }),
            }));
            """
        )
        return {**info, "rssIdleMB": rss_idle, "rssSitesMB": rss_sites, **shape}
    finally:
        close(proc, client, profile)


def total_rss(client):
    return client.execute_async_script(
        """
        const [resolve] = arguments;
        ChromeUtils.requestProcInfo().then(p => {
          let sum = p.memory;
          for (const c of p.children) { sum += c.memory; }
          resolve(Math.round(sum / 1048576));
        });
        """
    )


def speedometer(exe):
    proc, client, profile, _ = launch(exe)
    try:
        client.timeout.page_load = 120
        client.navigate("https://browserbench.org/Speedometer3.1/?startAutomatically=true")
        deadline = time.time() + 1800
        while time.time() < deadline:
            score = client.execute_script(
                "const e = document.querySelector('#result-number');"
                "return e && e.textContent.trim() ? e.textContent.trim() : null;"
            )
            if score:
                return float(score)
            time.sleep(10)
        return None
    finally:
        close(proc, client, profile)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("exes", nargs="+")
    ap.add_argument("--runs", type=int, default=3)
    ap.add_argument("--speedometer", action="store_true")
    ap.add_argument("--sp-runs", type=int, default=1)
    ap.add_argument("--out", default=os.path.join(HERE, "results", "raw.json"))
    a = ap.parse_args()
    with open(os.path.join(HERE, "sites.txt")) as f:
        sites = [l.strip() for l in f if l.strip() and not l.startswith("#")]
    results = {}
    # Interleave the browsers so machine load drifts hit both equally.
    for run in range(a.runs):
        for exe in a.exes:
            try:
                r = startup_and_memory(exe, sites)
            except Exception as ex:
                print(f"[run {run + 1}] {exe}: FAILED {type(ex).__name__}: {ex}", flush=True)
                results.setdefault(exe, {"runs": [], "failed": 0})
                results[exe]["failed"] = results[exe].get("failed", 0) + 1
                continue
            r.pop("tabInfo", None)
            print(f"[run {run + 1}] {exe}: {r}", flush=True)
            results.setdefault(exe, {"runs": []})["runs"].append(r)
    if a.speedometer:
        for sp_run in range(a.sp_runs):
            for exe in a.exes:
                try:
                    s = speedometer(exe)
                except Exception as ex:
                    print(f"[speedometer] {exe}: FAILED {type(ex).__name__}", flush=True)
                    s = None
                print(f"[speedometer {sp_run + 1}] {exe}: {s}", flush=True)
                results.setdefault(exe, {"runs": []}).setdefault("speedometer", []).append(s)
    for exe, r in results.items():
        if not r["runs"]:
            continue
        r["median"] = {
            k: statistics.median(x[k] for x in r["runs"])
            for k, v in r["runs"][0].items()
            if isinstance(v, (int, float))
        }
        print(exe, json.dumps(r["median"]), flush=True)
    os.makedirs(os.path.dirname(a.out), exist_ok=True)
    with open(a.out, "w") as f:
        json.dump(results, f, indent=2)


if __name__ == "__main__":
    main()
