"""Tốc độ tải file lớn: Firefox gốc (1 kết nối) vs MineBrowser (aria2) — T2.9.

  scripts/mach.ps1 python <repo>/bench/download_bench.py <exe> <url> <download dir> [window seconds]
Mở URL trong tab như người dùng click link, lấy mẫu số byte mỗi 10 s. Hết khung
thời gian thì huỷ lượt tải và xoá tệp (hoặc dừng sớm nếu đã xong). In JSON một dòng.
"""
import json, os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import run_bench as rb  # noqa: E402

exe, url, ddir = sys.argv[1], sys.argv[2], sys.argv[3]
window = int(sys.argv[4]) if len(sys.argv) > 4 else 300
os.makedirs(ddir, exist_ok=True)
rb.PREFS.update({
    "browser.download.dir": ddir.replace("/", "\\"),
    "browser.download.folderList": 2,
    "browser.download.always_ask_before_handling_new_types": False,
    "browser.download.useDownloadDir": True,
    "minebrowser.downloads.categorize": False,
    "minebrowser.downloads.showCompletedNotification": False,
})
proc, c, prof, _ = rb.launch(exe)
try:
    c.set_context("chrome")
    result = c.execute_async_script(
        """
        const [url, windowMs, resolve] = [arguments[0], arguments[1], arguments[arguments.length - 1]];
        const { Downloads } = ChromeUtils.importESModule("resource://gre/modules/Downloads.sys.mjs");
        const { setTimeout, setInterval, clearInterval } =
          ChromeUtils.importESModule("resource://gre/modules/Timer.sys.mjs");
        let MDS = null;
        try {
          MDS = ChromeUtils.importESModule(
            "moz-src:///browser/components/minedownloads/MineDownloadService.sys.mjs"
          ).MineDownloadService;
        } catch {}
        const t0 = Date.now();
        let tracker = null; // { engine, bytes(), done(), total(), cancel(), extra() }
        const samples = [];
        let finished = false;
        const finish = async reason => {
          if (finished) return;
          finished = true;
          clearInterval(timer);
          const out = {
            reason,
            engine: tracker?.engine ?? null,
            seconds: (Date.now() - t0) / 1000,
            bytes: tracker ? tracker.bytes() : 0,
            total: tracker ? tracker.total() : null,
            samples,
            ...(tracker ? tracker.extra() : {}),
          };
          if (tracker && reason !== "completed") {
            await tracker.cancel();
          }
          resolve(out);
        };
        const timer = setInterval(() => {
          if (tracker) {
            samples.push([Math.round((Date.now() - t0) / 1000), tracker.bytes()]);
            if (tracker.done()) finish("completed");
          }
        }, 10000);
        setTimeout(() => finish("window"), windowMs);
        if (MDS) {
          Services.obs.addObserver(function obs(subject, topic, data) {
            const { type, id } = JSON.parse(data);
            if (type !== "added" || tracker) return;
            Services.obs.removeObserver(obs, "minedownloads-changed");
            tracker = {
              engine: "MineDownloads/aria2",
              bytes: () => MDS.getItem(id)?.completedBytes ?? 0,
              total: () => MDS.getItem(id)?.totalBytes ?? null,
              done: () => MDS.getItem(id)?.status === "completed",
              extra: () => ({ connections: MDS.getItem(id)?.connections, status: MDS.getItem(id)?.status }),
              cancel: () => MDS.cancel(id, { deleteFile: true }),
            };
          }, "minedownloads-changed");
        }
        Downloads.getList(Downloads.ALL).then(list => list.addView({
          onDownloadAdded(d) {
            if (tracker) return;
            tracker = {
              engine: "Firefox",
              bytes: () => d.currentBytes,
              total: () => d.totalBytes,
              done: () => d.succeeded,
              extra: () => ({ error: d.error ? String(d.error) : null }),
              cancel: async () => { await d.finalize(true); await list.remove(d); },
            };
          },
        }));
        Services.wm.getMostRecentWindow("navigator:browser").openTrustedLinkIn(url, "current");
        """,
        script_args=[url, window * 1000],
        script_timeout=(window + 120) * 1000,
    )
    s = result.get("samples") or []
    if result.get("bytes"):
        result["avgMBps"] = round(result["bytes"] / 1048576 / result["seconds"], 2)
    # Steady rate: from the first sample at >= 30 s to the last sample.
    steady = [x for x in s if x[0] >= 30]
    if len(steady) >= 2:
        (t1, b1), (t2, b2) = steady[0], steady[-1]
        result["steadyMBps"] = round((b2 - b1) / 1048576 / (t2 - t1), 2)
    print(json.dumps(result), flush=True)
finally:
    rb.close(proc, c, prof)
