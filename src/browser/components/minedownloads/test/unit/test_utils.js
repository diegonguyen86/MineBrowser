/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { MineDownloadUtils: U } = ChromeUtils.importESModule(
  "moz-src:///browser/components/minedownloads/MineDownloadUtils.sys.mjs"
);

add_task(function test_getExtension() {
  Assert.equal(U.getExtension("a.ZIP"), "zip");
  Assert.equal(U.getExtension("archive.tar.gz"), "gz");
  Assert.equal(U.getExtension(".hidden"), "");
  Assert.equal(U.getExtension("noext"), "");
  Assert.equal(U.getExtension("dir.v2/file"), "");
});

add_task(function test_categorize() {
  Assert.equal(U.categorize("movie.mkv"), "video");
  Assert.equal(U.categorize("song.MP3"), "audio");
  Assert.equal(U.categorize("setup.exe"), "program");
  Assert.equal(U.categorize("report.pdf"), "document");
  Assert.equal(U.categorize("x.7z"), "archive");
  Assert.equal(U.categorize("photo.webp"), "image");
  Assert.equal(U.categorize("blob", "video/mp4"), "video");
  Assert.equal(U.categorize("blob", "application/x-msdownload"), "program");
  Assert.equal(U.categorize("blob", "application/octet-stream"), "other");
});

add_task(function test_safeFileName() {
  Assert.equal(U.safeFileName("../../evil.exe"), "evil.exe");
  Assert.equal(U.safeFileName("C:\\Windows\\system32\\x.dll"), "x.dll");
  Assert.equal(U.safeFileName(""), "download");
  Assert.equal(U.safeFileName(".."), "download");
  Assert.ok(
    !U.safeFileName('a<b>c:"d|e?.txt').match(/[<>:"|?]/),
    "reserved characters removed"
  );
});

add_task(function test_format() {
  Assert.equal(U.formatBytes(0), "0 B");
  Assert.equal(U.formatBytes(1536), "1.5 KB");
  Assert.equal(U.formatBytes(1048576), "1.0 MB");
  Assert.equal(U.formatBytes(-1), "?");
  Assert.equal(U.formatSpeed(2048), "2.0 KB/s");
  Assert.equal(U.formatEta(12), "12s");
  Assert.equal(U.formatEta(185), "3m 05s");
  Assert.equal(U.formatEta(3720), "1h 02m");
  Assert.equal(U.formatEta(-1), "");
  Assert.equal(U.computeEta(1000, 500, 100), 5);
  Assert.equal(U.computeEta(-1, 500, 100), -1);
  Assert.equal(U.computeEta(1000, 500, 0), -1);
});

add_task(function test_cookieHeader() {
  const now = 1_000_000;
  const cookies = [
    {
      name: "a",
      value: "1",
      path: "/",
      isSecure: false,
      isSession: true,
      expiry: 0,
    },
    {
      name: "deep",
      value: "2",
      path: "/files",
      isSecure: false,
      isSession: false,
      expiry: now + 10,
    },
    {
      name: "secure",
      value: "3",
      path: "/",
      isSecure: true,
      isSession: true,
      expiry: 0,
    },
    {
      name: "expired",
      value: "4",
      path: "/",
      isSecure: false,
      isSession: false,
      expiry: now - 10,
    },
    {
      name: "other",
      value: "5",
      path: "/other",
      isSecure: false,
      isSession: true,
      expiry: 0,
    },
    {
      name: "prefix",
      value: "6",
      path: "/fil",
      isSecure: false,
      isSession: true,
      expiry: 0,
    },
  ];
  Assert.equal(
    U.buildCookieHeader(cookies, "https://h.test/files/x.zip", now),
    "deep=2; a=1; secure=3"
  );
  Assert.equal(
    U.buildCookieHeader(cookies, "http://h.test/files/x.zip", now),
    "deep=2; a=1",
    "secure cookie not sent over http"
  );
  Assert.equal(U.buildCookieHeader(cookies, "not a url", now), "");
});

add_task(function test_parseExtensionList() {
  Assert.deepEqual(
    [...U.parseExtensionList(" pdf, .XPI ,,json")],
    ["pdf", "xpi", "json"]
  );
});

add_task(function test_decideTakeOver_rule_order() {
  const ok = {
    enabled: true,
    scheme: "https",
    requestKnown: true,
    method: "GET",
    hasAuthorization: false,
    contentLength: 50 * 1024 * 1024,
    minSizeKB: 1024,
    excludedExtensions: new Set(["pdf"]),
    fileName: "big.zip",
    proxySupported: true,
    aria2Available: true,
  };
  Assert.deepEqual(U.decideTakeOver(ok), { take: true, reason: "ok" });
  const reason = patch => U.decideTakeOver({ ...ok, ...patch }).reason;
  Assert.equal(reason({ enabled: false }), "disabled");
  Assert.equal(reason({ scheme: "blob" }), "scheme");
  Assert.equal(reason({ requestKnown: false }), "request-unknown");
  Assert.equal(reason({ method: "POST" }), "method");
  Assert.equal(reason({ hasAuthorization: true }), "http-auth");
  Assert.equal(reason({ contentLength: 10 * 1024 }), "too-small");
  Assert.equal(reason({ contentLength: -1 }), "ok", "unknown size is allowed");
  Assert.equal(reason({ fileName: "doc.PDF" }), "excluded-type");
  Assert.equal(reason({ proxySupported: false }), "proxy");
  Assert.equal(reason({ aria2Available: false }), "aria2-unavailable");
  Assert.equal(
    reason({ enabled: false, scheme: "blob" }),
    "disabled",
    "first failing rule wins"
  );
});

add_task(function test_ids() {
  const gid = U.makeGid();
  Assert.ok(/^[0-9a-f]{16}$/.test(gid), "gid is 16 hex chars");
  Assert.notEqual(U.makeGid(), gid);
  Assert.ok(/^md_\d+_[0-9a-f]{6}$/.test(U.makeId()));
  Assert.equal(U.mapAria2Status("waiting"), "queued");
  Assert.equal(U.mapAria2Status("complete"), "completed");
  Assert.equal(U.mapAria2Status("???"), "error");
});
