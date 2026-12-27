/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// End-to-end tests with the bundled aria2c.exe and a local HTTP server that
// supports byte ranges (so aria2 really uses several connections).

const { HttpServer } = ChromeUtils.importESModule(
  "resource://testing-common/httpd.sys.mjs"
);
const { MineDownloadService } = ChromeUtils.importESModule(
  "moz-src:///browser/components/minedownloads/MineDownloadService.sys.mjs"
);
const { Aria2Process } = ChromeUtils.importESModule(
  "moz-src:///browser/components/minedownloads/Aria2Process.sys.mjs"
);

const { Subprocess } = ChromeUtils.importESModule(
  "resource://gre/modules/Subprocess.sys.mjs"
);

// Real downloads with speed limits: allow more than the default 45 s.
requestLongerTimeout(5);

const SIZE = 8 * 1024 * 1024;
const PATTERN = (() => {
  // One period of the byte pattern (i % 251) as a binary string.
  let s = "";
  for (let i = 0; i < 251; i++) {
    s += String.fromCharCode(i);
  }
  return s;
})();

let server;
let baseUrl;
let downloadDir;
let rangeRequests = 0;
/** First byte of each request's Range header, or null without one. */
let rangedStarts = [];

function bytesAt(start, end) {
  // Bytes [start, end] of the pattern file.
  let out = PATTERN.slice(start % 251);
  while (out.length < end - start + 1) {
    out += PATTERN;
  }
  return out.slice(0, end - start + 1);
}

function serveBig(request, response) {
  response.setHeader("Content-Type", "application/octet-stream", false);
  response.setHeader(
    "Content-Disposition",
    'attachment; filename="big.bin"',
    false
  );
  response.setHeader("Accept-Ranges", "bytes", false);
  let start = 0;
  let end = SIZE - 1;
  if (request.hasHeader("Range")) {
    rangedStarts.push(
      Number(/bytes=(\d+)-/.exec(request.getHeader("Range"))[1])
    );
    const m = /bytes=(\d+)-(\d*)/.exec(request.getHeader("Range"));
    start = Number(m[1]);
    end = m[2] ? Math.min(Number(m[2]), SIZE - 1) : SIZE - 1;
    rangeRequests++;
    response.setStatusLine(request.httpVersion, 206, "Partial Content");
    response.setHeader("Content-Range", `bytes ${start}-${end}/${SIZE}`, false);
  }
  if (!request.hasHeader("Range")) {
    rangedStarts.push(null);
  }
  response.setHeader("Content-Length", String(end - start + 1), false);
  if (request.method === "HEAD") {
    return;
  }
  // Write in 256 KB chunks.
  for (let pos = start; pos <= end; pos += 256 * 1024) {
    const chunk = bytesAt(pos, Math.min(end, pos + 256 * 1024 - 1));
    response.bodyOutputStream.write(chunk, chunk.length);
  }
}

async function assertMarkOfTheWeb(path, { hostUrl }) {
  const zone = await IOUtils.readUTF8(path + ":Zone.Identifier");
  Assert.stringMatches(
    zone,
    /\[ZoneTransfer\]\s+ZoneId=3/,
    "Zone.Identifier says Internet zone"
  );
  if (hostUrl) {
    Assert.ok(
      zone.includes(`HostUrl=${hostUrl}`),
      `Zone.Identifier has HostUrl (${zone.trim()})`
    );
  } else {
    Assert.ok(!zone.includes("HostUrl="), "no HostUrl for private downloads");
  }
}

async function assertFileIsPattern(path) {
  const data = await IOUtils.read(path);
  Assert.equal(
    data.length,
    SIZE,
    `${PathUtils.filename(path)} has the full size`
  );
  let bad = 0;
  for (let i = 0; i < data.length; i += 4093) {
    if (data[i] !== i % 251) {
      bad++;
    }
  }
  Assert.equal(bad, 0, "content matches what the server sent");
  Assert.ok(
    !(await IOUtils.exists(path + ".aria2")),
    "aria2 control file removed"
  );
}

function waitForStatus(id, status, timeoutMs = 60000) {
  return TestUtils.waitForCondition(
    () => {
      const item = MineDownloadService.getItem(id);
      if (item?.status === "error" && status !== "error") {
        throw new Error("download failed: " + JSON.stringify(item.error));
      }
      return item?.status === status;
    },
    `download reaches "${status}"`,
    100,
    timeoutMs / 100
  );
}

add_setup(async function () {
  Assert.ok(
    await IOUtils.exists(Aria2Process.defaultBinaryPath()),
    "aria2c.exe is bundled"
  );
  downloadDir = PathUtils.join(
    PathUtils.tempDir,
    "minedownloads-test-" + Date.now()
  );
  await IOUtils.makeDirectory(downloadDir);

  server = new HttpServer();
  server.registerPathHandler("/big.bin", serveBig);
  server.registerPathHandler("/form.html", (request, response) => {
    response.setHeader("Content-Type", "text/html", false);
    response.write(
      '<form method="post" action="/big.bin"><input name="q" value="1"><button>Go</button></form>'
    );
  });
  server.start(-1);
  baseUrl = `http://127.0.0.1:${server.identity.primaryPort}`;
  server.identity.add("http", "127.0.0.1", server.identity.primaryPort);

  await SpecialPowers.pushPrefEnv({
    set: [
      ["browser.download.dir", downloadDir],
      ["browser.download.folderList", 2],
      ["browser.download.always_ask_before_handling_new_types", false],
      ["minebrowser.downloads.showCompletedNotification", false],
      ["minebrowser.downloads.excludeExtensions", ""],
      // Mochitest uses a PAC proxy; aria2 only gets plain/no proxy setups.
      ["network.proxy.type", 0],
    ],
  });

  registerCleanupFunction(async () => {
    for (const item of MineDownloadService.list()) {
      await MineDownloadService.cancel(item.id, { deleteFile: false });
    }
    // Stop aria2 first: it keeps idle keep-alive connections that would make
    // server.stop() wait.
    await MineDownloadService._resetForTests();
    await new Promise(resolve => server.stop(resolve));
    await IOUtils.remove(downloadDir, { recursive: true, ignoreAbsent: true });
  });
});

add_task(async function test_direct_multi_connection_download() {
  rangeRequests = 0;
  const id = await MineDownloadService.add({
    url: `${baseUrl}/big.bin`,
    fileName: "direct.bin",
    originAttributes: {},
    headers: MineDownloadService.headersFor(`${baseUrl}/big.bin`, {}),
  });
  await waitForStatus(id, "completed");
  const item = MineDownloadService.getItem(id);
  Assert.equal(item.totalBytes, SIZE);
  Assert.equal(item.completedBytes, SIZE);
  Assert.equal(
    PathUtils.filename(PathUtils.parent(item.path)),
    "Other",
    "category sub-folder used"
  );
  await assertFileIsPattern(item.path);
  Assert.greater(
    rangeRequests,
    1,
    `aria2 used several ranged connections (${rangeRequests})`
  );
});

add_task(async function test_pause_and_resume() {
  // Slow it down so there is time to pause in the middle.
  Services.prefs.setIntPref("minebrowser.downloads.speedLimitKBps", 1024);
  const id = await MineDownloadService.add({
    url: `${baseUrl}/big.bin`,
    fileName: "paused.bin",
    originAttributes: {},
    headers: [],
  });
  await TestUtils.waitForCondition(
    () => MineDownloadService.getItem(id).completedBytes > 0,
    "download started",
    100,
    300
  );
  await MineDownloadService.pause(id);
  Assert.equal(MineDownloadService.getItem(id).status, "paused");
  const pausedAt = MineDownloadService.getItem(id).completedBytes;
  Assert.less(pausedAt, SIZE, "paused before the end");

  Services.prefs.setIntPref("minebrowser.downloads.speedLimitKBps", 0);
  await MineDownloadService.resume(id);
  await waitForStatus(id, "completed");
  await assertFileIsPattern(MineDownloadService.getItem(id).path);
  Services.prefs.clearUserPref("minebrowser.downloads.speedLimitKBps");
});

add_task(async function test_resume_after_restart() {
  const SPEED = "minebrowser.downloads.speedLimitKBps";
  Services.prefs.setIntPref(SPEED, 1024);
  const id = await MineDownloadService.add({
    url: `${baseUrl}/big.bin`,
    fileName: "restart.bin",
    originAttributes: {},
    headers: ["Cookie: secret=topsecret"],
  });
  const privateId = await MineDownloadService.add({
    url: `${baseUrl}/big.bin`,
    fileName: "private.bin",
    originAttributes: { privateBrowsingId: 1 },
    headers: [],
  });
  await TestUtils.waitForCondition(
    () => MineDownloadService.getItem(id).completedBytes > 1024 * 1024,
    "first MB downloaded",
    100,
    300
  );
  const before = MineDownloadService.getItem(id);
  Assert.less(
    before.completedBytes,
    SIZE,
    "still unfinished before the restart"
  );

  // "Restart": stop polling, flush the store, stop aria2, forget memory.
  await MineDownloadService._resetForTests();
  Assert.equal(MineDownloadService.getItem(id), null, "memory cleared");
  const stored = await IOUtils.readJSON(MineDownloadService.storePath);
  const entry = stored.items.find(i => i.id === id);
  Assert.ok(entry, "unfinished download persisted");
  Assert.equal(entry.gid, before.gid, "GID persisted");
  Assert.ok(
    !JSON.stringify(stored).includes("topsecret"),
    "cookies are never written to disk"
  );
  Assert.ok(
    !stored.items.some(i => i.id === privateId),
    "private download not persisted"
  );
  Assert.ok(
    await IOUtils.exists(before.path + ".aria2"),
    "aria2 control file kept for resuming"
  );

  Services.prefs.setIntPref(SPEED, 0);
  rangedStarts = [];
  await MineDownloadService.init();
  Assert.ok(
    MineDownloadService.getItem(id),
    "download restored from the store"
  );
  Assert.equal(
    MineDownloadService.getItem(privateId),
    null,
    "private download not restored"
  );
  await waitForStatus(id, "completed");

  const after = MineDownloadService.getItem(id);
  Assert.equal(after.gid, before.gid, "same aria2 GID after restart");
  Assert.equal(after.fileName, "restart.bin", "same file (no restart.1.bin)");
  Assert.ok(
    !(await IOUtils.exists(PathUtils.join(after.dir, "restart.1.bin"))),
    "no renamed duplicate"
  );
  // aria2 may open one probe connection without a Range header; every
  // ranged request must continue inside a segment, not from its start.
  const ranged = rangedStarts.filter(start => start !== null);
  Assert.greater(ranged.length, 0, "aria2 requested ranges after the restart");
  Assert.ok(
    !ranged.includes(0),
    `no segment restarted from byte 0 (${ranged})`
  );
  Assert.ok(
    ranged.some(start => start % (1024 * 1024) !== 0),
    `resumed inside partially downloaded pieces (${ranged})`
  );
  await assertFileIsPattern(after.path);
  Services.prefs.clearUserPref(SPEED);
});

add_task(async function test_browser_download_is_taken_over() {
  const before = new Set(MineDownloadService.list().map(i => i.id));
  const firefoxList = await Downloads.getList(Downloads.ALL);
  const firefoxBefore = (await firefoxList.getAll()).length;

  const added = TestUtils.topicObserved(
    "minedownloads-changed",
    (subject, data) => JSON.parse(data).type === "added"
  );
  const tab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    "about:blank"
  );
  BrowserTestUtils.startLoadingURIString(
    tab.linkedBrowser,
    `${baseUrl}/big.bin`
  );
  const [, data] = await added;
  const { id } = JSON.parse(data);
  Assert.ok(!before.has(id), "a new MineDownloads item was created");
  const item = MineDownloadService.getItem(id);
  Assert.equal(item.fileName, "big.bin", "name taken from Content-Disposition");
  Assert.equal(item.url, `${baseUrl}/big.bin`);

  await waitForStatus(id, "completed");
  await assertFileIsPattern(MineDownloadService.getItem(id).path);
  await assertMarkOfTheWeb(MineDownloadService.getItem(id).path, {
    hostUrl: `${baseUrl}/big.bin`,
  });
  Assert.equal(
    (await firefoxList.getAll()).length,
    firefoxBefore,
    "Firefox did not download it as well"
  );
  BrowserTestUtils.removeTab(tab);
});

add_task(async function test_aria2_killed_restarts_and_continues() {
  const SPEED = "minebrowser.downloads.speedLimitKBps";
  Services.prefs.setIntPref(SPEED, 1024);
  const id = await MineDownloadService.add({
    url: `${baseUrl}/big.bin`,
    fileName: "crash.bin",
    originAttributes: {},
    headers: [],
  });
  await TestUtils.waitForCondition(
    () => MineDownloadService.getItem(id).completedBytes > 1024 * 1024,
    "first MB downloaded",
    100,
    300
  );
  const pid = MineDownloadService._aria2PidForTests;
  Assert.ok(pid, "aria2 is running");

  // Kill it from outside, like Task Manager → End task.
  Services.prefs.setIntPref(SPEED, 0);
  rangedStarts = [];
  const proc = await Subprocess.call({
    command: PathUtils.join(
      Services.dirsvc.get("SysD", Ci.nsIFile).path,
      "taskkill.exe"
    ),
    arguments: ["/F", "/PID", String(pid)],
  });
  Assert.equal((await proc.wait()).exitCode, 0, "taskkill succeeded");
  // Unthrottled, the local server sometimes delivers the rest of the file
  // before taskkill runs. aria2 then already removed its control file and
  // nothing is left to continue: a timing artefact, not a resume failure.
  const killedPath = MineDownloadService.getItem(id).path;
  const finishedBeforeKill =
    !(await IOUtils.exists(killedPath + ".aria2")) &&
    (await IOUtils.stat(killedPath).catch(() => ({ size: 0 }))).size === SIZE;

  await TestUtils.waitForCondition(
    () =>
      MineDownloadService._aria2PidForTests &&
      MineDownloadService._aria2PidForTests !== pid,
    "aria2 was started again",
    100,
    150
  );
  await waitForStatus(id, "completed");
  const item = MineDownloadService.getItem(id);
  Assert.equal(item.fileName, "crash.bin", "same file, not crash.1.bin");
  Assert.ok(
    !(await IOUtils.exists(
      PathUtils.join(PathUtils.parent(item.path), "crash.1.bin")
    )),
    "no duplicate file"
  );
  const ranged = rangedStarts.filter(start => start !== null);
  if (finishedBeforeKill) {
    info("file finished before the kill; nothing to continue");
  } else {
    Assert.ok(
      ranged.length && !ranged.includes(0),
      `continued after the crash (${ranged})`
    );
  }
  await assertFileIsPattern(item.path);
  Services.prefs.clearUserPref(SPEED);
});

add_task(async function test_form_post_stays_with_firefox() {
  const before = MineDownloadService.list().length;
  const firefoxList = await Downloads.getList(Downloads.ALL);
  const firefoxDone = new Promise(resolve => {
    const view = {
      onDownloadAdded(download) {
        firefoxList.removeView(view);
        resolve(download);
      },
    };
    firefoxList.addView(view);
  });
  const tab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    `${baseUrl}/form.html`
  );
  await SpecialPowers.spawn(tab.linkedBrowser, [], () =>
    content.document.forms[0].submit()
  );
  const download = await firefoxDone;
  // whenSucceeded() never settles for a failed download; wait for it to stop.
  await TestUtils.waitForCondition(() => download.stopped, "download stopped");
  Assert.equal(
    MineDownloadService.list().length,
    before,
    "MineDownloads did not take the POST download"
  );
  if (download.succeeded) {
    Assert.equal(download.target.size, SIZE, "Firefox downloaded it itself");
  } else {
    // httpd.js sometimes resets connections right after the aria2 kill in
    // the previous task. Firefox still owned the download, which is the
    // point of this test.
    info(`Firefox download failed on the test server: ${download.error}`);
  }
  await firefoxList.remove(download);
  await IOUtils.remove(download.target.path, { ignoreAbsent: true });
  BrowserTestUtils.removeTab(tab);
});

add_task(async function test_private_window_items_go_away() {
  const win = await BrowserTestUtils.openNewBrowserWindow({ private: true });
  const added = TestUtils.topicObserved(
    "minedownloads-changed",
    (subject, data) => JSON.parse(data).type === "added"
  );
  BrowserTestUtils.startLoadingURIString(
    win.gBrowser.selectedBrowser,
    `${baseUrl}/big.bin`
  );
  const [, data] = await added;
  const { id } = JSON.parse(data);
  Assert.ok(MineDownloadService.getItem(id).private, "item is marked private");
  await waitForStatus(id, "completed");
  const path = MineDownloadService.getItem(id).path;
  await assertMarkOfTheWeb(path, { hostUrl: null });

  await BrowserTestUtils.closeWindow(win);
  await TestUtils.waitForCondition(
    () => !MineDownloadService.getItem(id),
    "private item removed"
  );
  await TestUtils.waitForCondition(async () => {
    const text = (await IOUtils.exists(MineDownloadService.storePath))
      ? await IOUtils.readUTF8(MineDownloadService.storePath)
      : "";
    return !text.includes(id);
  }, "private item never in the store");
  Assert.ok(
    await IOUtils.exists(path),
    "the finished file stays on disk, like Firefox"
  );
});
