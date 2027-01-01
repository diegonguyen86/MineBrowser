/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { HttpServer } = ChromeUtils.importESModule(
  "resource://testing-common/httpd.sys.mjs"
);
const { MineMediaRegistry } = ChromeUtils.importESModule(
  "moz-src:///browser/components/minedownloads/MineMediaRegistry.sys.mjs"
);
const { MineDownloadService } = ChromeUtils.importESModule(
  "moz-src:///browser/components/minedownloads/MineDownloadService.sys.mjs"
);

requestLongerTimeout(2);

const PAYLOAD = "media-transport-test".repeat(4096);
const rangeHits = [];
let server;
let base;

add_setup(async () => {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["minebrowser.downloads.categorize", false],
      // Most tasks check the direct path; test_ytdlp_choices enables yt-dlp.
      [
        "minebrowser.video.ytdlpPath",
        "C:\\minebrowser-test\\missing-yt-dlp.exe",
      ],
    ],
  });
  server = new HttpServer();
  const page = video =>
    `<!doctype html><body style="margin:8px"><video style="width:640px;height:360px" ${video}></video></body>`;
  server.registerPathHandler("/page", (request, response) => {
    response.setHeader("Content-Type", "text/html");
    // preload=auto makes Gecko fetch with "Range: bytes=0-", answered by 206.
    response.write(page('preload="auto" src="/video.mp4"'));
  });
  server.registerPathHandler("/small", (request, response) => {
    response.setHeader("Content-Type", "text/html");
    response.write(
      '<video style="width:120px;height:80px" preload="none" src="/video.mp4"></video>'
    );
  });
  server.registerPathHandler("/stream", (request, response) => {
    response.setHeader("Content-Type", "text/html");
    response.write(page('preload="none" src="/playlist"'));
  });
  server.registerPathHandler("/blob", (request, response) => {
    response.setHeader("Content-Type", "text/html");
    // Like an MSE player: the element's source is a blob: URL.
    response.write(
      page('preload="none"') +
        '<script>document.querySelector("video").src = URL.createObjectURL(new Blob(["x"], {type: "video/mp4"}));</script>'
    );
  });
  server.registerPathHandler("/late", (request, response) => {
    response.setHeader("Content-Type", "text/html");
    response.write(`<!doctype html><body><script>
      document.addEventListener("add-video", () => {
        const video = document.createElement("video");
        video.style = "width:640px;height:360px";
        video.src = URL.createObjectURL(new Blob(["x"], {type: "video/mp4"}));
        document.body.append(video);
      });
    </script></body>`);
  });
  server.registerPathHandler("/video.mp4", (request, response) => {
    response.setHeader("Content-Type", "video/mp4");
    response.setHeader("Accept-Ranges", "bytes");
    const range = request.hasHeader("Range")
      ? /bytes=(\d+)-/.exec(request.getHeader("Range"))
      : null;
    rangeHits.push(range ? Number(range[1]) : null);
    if (range) {
      const start = Number(range[1]);
      response.setStatusLine(request.httpVersion, 206, "Partial Content");
      response.setHeader(
        "Content-Range",
        `bytes ${start}-${PAYLOAD.length - 1}/${PAYLOAD.length}`
      );
      response.write(PAYLOAD.slice(start));
    } else {
      response.write(PAYLOAD);
    }
  });
  server.registerPathHandler("/playlist", (request, response) => {
    response.setHeader("Content-Type", "application/vnd.apple.mpegurl");
    response.write("#EXTM3U\n");
  });
  server.start(-1);
  base = `http://127.0.0.1:${server.identity.primaryPort}`;
  registerCleanupFunction(() => new Promise(resolve => server.stop(resolve)));
});

function controls(browser) {
  return SpecialPowers.spawn(browser, [], () =>
    content.windowGlobalChild.getActor("MineMedia").controlsForTests()
  );
}

/**
 * Moves the pointer over the video, which shows the bar (like a player).
 *
 * @param {object} browser
 */
let hoverStep = 0;
function hover(browser) {
  // A different point each time: a move to where the pointer already is
  // may not reach the page.
  hoverStep = (hoverStep + 1) % 8;
  return BrowserTestUtils.synthesizeMouse(
    "video",
    200 + hoverStep * 20,
    180,
    { type: "mousemove" },
    browser
  );
}

async function waitForControl(browser, until = c => c.visible && c.url) {
  // Background windows throttle timers and frames: the bar would lag.
  await SimpleTest.promiseFocus(window);
  let list = [];
  await TestUtils.waitForCondition(async () => {
    await hover(browser);
    list = await controls(browser);
    info(`controls: ${JSON.stringify(list)}`);
    return list.length && until(list[0]);
  }, "download control shown over the video");
  return list[0];
}

/**
 * Clicks a part of the bar with a real (trusted) mouse event.
 *
 * @param {object} browser
 * @param {"main"|"qualityAt"} part
 */
async function clickBar(browser, part) {
  const control = await waitForControl(browser);
  await BrowserTestUtils.synthesizeMouseAtPoint(
    control[part].x,
    control[part].y,
    {},
    browser
  );
}

async function clickControl(browser) {
  // Waits for the qualities first, then clicks the main button.
  await waitForControl(browser, c => c.visible && !/…/.test(c.quality));
  await clickBar(browser, "main");
  let status = "";
  await TestUtils.waitForCondition(async () => {
    status = (await controls(browser))[0]?.status;
    return status && !/Looking for/.test(status);
  }, "control reports a result");
  return status;
}

add_task(
  async function test_ranged_video_downloads_with_default_proxy_settings() {
    info(
      `network.proxy.type is ${Services.prefs.getIntPref("network.proxy.type")} (not overridden)`
    );
    let id;
    try {
      await BrowserTestUtils.withNewTab(base + "/page", async browser => {
        const contextId = browser.browsingContext.id;
        await TestUtils.waitForCondition(
          () =>
            MineMediaRegistry.list(contextId).some(i => i.source === "network"),
          "network saw the ranged media response"
        );
        Assert.ok(
          rangeHits.some(start => start !== null),
          "Gecko fetched the video with a Range request"
        );
        const network = MineMediaRegistry.list(contextId).find(
          i => i.source === "network"
        );
        Assert.equal(
          network.size,
          PAYLOAD.length,
          "size comes from Content-Range, not the range length"
        );

        await TestUtils.waitForCondition(
          async () => (await controls(browser))[0]?.url,
          "video tracked"
        );
        Assert.ok(
          !(await controls(browser))[0].visible,
          "bar hidden until the pointer is over the video"
        );
        const control = await waitForControl(browser);
        Assert.equal(
          control.url,
          base + "/video.mp4",
          "control tracks the video URL"
        );
        Assert.ok(control.label.length, "button is localized");

        const pageView = await SpecialPowers.spawn(browser, [], () => ({
          rootChildren: [...content.document.documentElement.children].map(
            e => e.localName
          ),
          divs: content.document.querySelectorAll("div, button").length,
        }));
        Assert.deepEqual(
          pageView.rootChildren,
          ["head", "body"],
          "nothing is added to the page DOM"
        );
        Assert.equal(pageView.divs, 0, "page cannot find the control");

        const added = TestUtils.topicObserved(
          "minedownloads-changed",
          (s, data) => JSON.parse(data).type === "added"
        );
        const status = await clickControl(browser);
        const [, data] = await added;
        id = JSON.parse(data).id;
        Assert.ok(
          /added/i.test(status),
          `button reports the download was queued: ${status}`
        );
        await TestUtils.waitForCondition(
          () => MineDownloadService.getItem(id)?.status === "completed"
        );
        const item = MineDownloadService.getItem(id);
        Assert.equal(item.kind, "media", "item is a media download");
        Assert.equal(
          item.mime,
          "video/mp4",
          "MIME comes from the network response"
        );
        Assert.equal(
          await IOUtils.readUTF8(PathUtils.join(item.dir, item.fileName)),
          PAYLOAD,
          "the whole file was downloaded by aria2"
        );
      });
    } finally {
      if (id) {
        await MineDownloadService.remove(id, { deleteFile: true });
      }
    }
  }
);

add_task(async function test_stream_and_small_videos() {
  // A captured HLS playlist is offered as a stream choice and handed to
  // yt-dlp with the page as Referer; it is never saved as a plain file.
  const real = {
    addVideo: MineDownloadService.addVideo,
    probeVideo: MineDownloadService.probeVideo,
  };
  const started = [];
  let drm = false;
  MineDownloadService.probeVideo = async (url, oa, { referrer } = {}) => {
    if (url !== base + "/playlist") {
      throw new Error("Unsupported URL: " + url);
    }
    is(referrer, base + "/stream", "stream is read with the page as Referer");
    if (drm) {
      throw new Error("[generic] playlist: This video is DRM protected");
    }
    return {
      title: "playlist",
      drm: false,
      choices: [
        { id: "v720", height: 720, audioOnly: false, selector: "x", size: 0 },
        { id: "best", height: 0, audioOnly: false, selector: "y", size: 0 },
      ],
    };
  };
  MineDownloadService.addVideo = async request => {
    started.push(request);
    return "stub-id";
  };
  registerCleanupFunction(() => Object.assign(MineDownloadService, real));
  try {
    await BrowserTestUtils.withNewTab(base + "/stream", async browser => {
      const contextId = browser.browsingContext.id;
      await TestUtils.waitForCondition(
        async () => (await controls(browser)).length,
        "video tracked"
      );
      await SpecialPowers.spawn(browser, [], async () => {
        await content.fetch("/playlist");
      });
      await TestUtils.waitForCondition(() =>
        MineMediaRegistry.list(contextId).some(i => i.kind === "manifest")
      );
      const control = await waitForControl(
        browser,
        c => c.visible && !/…/.test(c.quality)
      );
      is(control.quality, "720p ▾", "the stream's quality is the default");
      await clickBar(browser, "qualityAt");
      let menu = [];
      await TestUtils.waitForCondition(async () => {
        menu = (await controls(browser))[0]?.menu ?? [];
        return menu.length;
      }, "list opens");
      Assert.deepEqual(
        menu,
        ["720p MP4", "HLS stream (best quality)"],
        "the stream, and no 'original file' for a playlist"
      );
      const status = await clickControl(browser);
      ok(/added/i.test(status), `status: ${status}`);
      is(started.length, 1, "one download");
      is(started[0].pageUrl, base + "/playlist", "yt-dlp gets the playlist");
      is(started[0].referrer, base + "/stream", "with the page as Referer");
      isnot(started[0].title, "playlist", "named after the page");

      // Protected streams are refused before any download starts.
      drm = true;
      const actor =
        browser.browsingContext.currentWindowGlobal.getActor("MineMedia");
      is((await actor.probeForPanel()).status, "drm", "DRM is reported");
    });
  } finally {
    Object.assign(MineDownloadService, real);
  }

  await BrowserTestUtils.withNewTab(base + "/small", async browser => {
    await TestUtils.waitForCondition(
      async () => (await controls(browser)).length,
      "small video tracked"
    );
    // Let one more frame run so the position/visibility update has happened.
    await new Promise(resolve =>
      requestAnimationFrame(() => requestAnimationFrame(resolve))
    );
    Assert.ok(
      !(await controls(browser))[0].visible,
      "no control over videos under 200x120"
    );
  });
});

add_task(async function test_quality_menu() {
  // yt-dlp itself cannot reach httpd.js through the test proxy, so the probe
  // is stubbed here; test_ytdlp_job runs the real yt-dlp.
  const real = {
    probeVideo: MineDownloadService.probeVideo,
    addVideo: MineDownloadService.addVideo,
  };
  const started = [];
  MineDownloadService.probeVideo = async pageUrl => {
    info(`probe ${pageUrl}`);
    return {
      title: "Clip",
      drm: false,
      choices: [
        {
          id: "v1080",
          height: 1080,
          audioOnly: false,
          selector: "x",
          size: 52428800,
        },
        { id: "audio", height: 0, audioOnly: true, selector: "ba/b", size: 0 },
      ],
    };
  };
  MineDownloadService.addVideo = async request => {
    started.push(request);
    return "stub-id";
  };
  registerCleanupFunction(() => Object.assign(MineDownloadService, real));
  try {
    await BrowserTestUtils.withNewTab(base + "/page", async browser => {
      const control = await waitForControl(
        browser,
        c => c.visible && !/…/.test(c.quality)
      );
      is(control.quality, "1080p ▾", "default quality on the bar");
      await clickBar(browser, "qualityAt");
      let menu = [];
      await TestUtils.waitForCondition(async () => {
        menu = (await controls(browser))[0]?.menu ?? [];
        return menu.length;
      }, "quality menu opens");
      Assert.deepEqual(
        menu,
        ["1080p MP4 | 50.0 MB", "Audio only (MP3)", "Original file"],
        "choices with sizes, plus the file the page plays"
      );
      await SpecialPowers.spawn(browser, [], () =>
        content.windowGlobalChild.getActor("MineMedia").clickForTests("v1080")
      );
      await TestUtils.waitForCondition(
        () => started.length,
        "download started"
      );
      is(started[0].pageUrl, base + "/page", "page URL comes from the parent");
      is(started[0].choice.height, 1080, "the chosen quality");
      is(started[0].title, "Clip", "title from yt-dlp");
      const after = (await controls(browser))[0];
      Assert.deepEqual(after.menu, [], "menu closes");
      ok(/added/i.test(after.status), `status: ${after.status}`);
      // The main button takes the default quality without opening the list.
      await clickBar(browser, "main");
      await TestUtils.waitForCondition(() => started.length === 2);
      is(started[1].choice.id, "v1080", "main button downloads 1080p");
    });
  } finally {
    Object.assign(MineDownloadService, real);
  }
});

add_task(async function test_meta_video() {
  // A Facebook story: yt-dlp cannot read the page, the player's own data and
  // the pieces it fetched tell the video.
  const real = {
    probeVideo: MineDownloadService.probeVideo,
    addVideo: MineDownloadService.addVideo,
  };
  const started = [];
  MineDownloadService.probeVideo = async url => {
    throw new Error("Unsupported URL: " + url);
  };
  MineDownloadService.addVideo = async request => {
    started.push(request);
    return "stub-id";
  };
  registerCleanupFunction(() => Object.assign(MineDownloadService, real));
  try {
    await BrowserTestUtils.withNewTab(base + "/blob", async browser => {
      await SpecialPowers.spawn(browser, [], () => {
        const page = Cu.waiveXrays(content);
        const video = page.document.querySelector("video");
        video.__reactFiber$x1 = Cu.cloneInto(
          {
            memoizedProps: { playerID: "id-1" },
            return: {
              memoizedProps: { video: { videoFBID: "1234567890" } },
              return: { memoizedProps: { next: "2234567890" } },
            },
          },
          page
        );
      });
      const contextId = browser.browsingContext.id;
      const fetched = (id, tag) => {
        const efg = btoa(
          JSON.stringify({ vencode_tag: tag, video_id: id, bitrate: 1000 })
        );
        MineMediaRegistry.add({
          contextId,
          url: `https://video.xx.fbcdn.net/${id}-${tag}.mp4?efg=${encodeURIComponent(efg)}&oe=1&bytestart=0&byteend=9`,
          contentType: "video/mp4",
        });
      };
      for (const id of ["1234567890", "2234567890"]) {
        fetched(id, "dash_baseline_3_v1");
        fetched(id, "dash_ln_heaac_vbr3_audio");
      }
      const control = await waitForControl(
        browser,
        c => c.visible && !/…/.test(c.quality)
      );
      is(control.quality, "Best ▾", "the story can be saved");
      // The player moves to a better picture after the list was made.
      fetched("1234567890", "dash_vp9-basic-gen2_1080p");
      const status = await clickControl(browser);
      ok(/added/i.test(status), `status: ${status}`);
      const [{ info: found, pageUrl }] = started;
      is(pageUrl, base + "/blob", "page URL comes from the parent");
      is(found.id, "1234567890", "the video being watched, not the next one");
      is(found.formats.length, 3, "both pictures and the sound");
      ok(
        found.formats.every(f => f.url.endsWith("&oe=1")),
        "whole files, not pieces"
      );
      const actor =
        browser.browsingContext.currentWindowGlobal.getActor("MineMedia");
      is((await actor.probeForPanel()).status, "choices", "panel too");
    });
  } finally {
    Object.assign(MineDownloadService, real);
  }
});

add_task(async function test_probe_error_is_shown() {
  const real = { probeVideo: MineDownloadService.probeVideo };
  MineDownloadService.probeVideo = async () => {
    throw new Error("[youtube] abc: Sign in to confirm you're not a bot");
  };
  registerCleanupFunction(() => Object.assign(MineDownloadService, real));
  try {
    await BrowserTestUtils.withNewTab(base + "/blob", async browser => {
      const control = await waitForControl(
        browser,
        c => c.visible && !/…/.test(c.quality)
      );
      is(control.quality, "!", "bar marks the failure");
      await clickBar(browser, "main");
      let status = "";
      await TestUtils.waitForCondition(async () => {
        status = (await controls(browser))[0]?.status;
        return /not a bot/.test(status);
      }, "yt-dlp's own message is shown");
      ok(status.startsWith("Could not read this video"), status);
    });
  } finally {
    Object.assign(MineDownloadService, real);
  }
});

add_task(async function test_toolbar_panel() {
  const real = {
    probeVideo: MineDownloadService.probeVideo,
    addVideo: MineDownloadService.addVideo,
  };
  const started = [];
  MineDownloadService.probeVideo = async () => ({
    title: "Clip",
    drm: false,
    choices: [
      { id: "v720", height: 720, audioOnly: false, selector: "x", size: 0 },
      { id: "audio", height: 0, audioOnly: true, selector: "ba", size: 0 },
    ],
  });
  MineDownloadService.addVideo = async request => {
    started.push(request);
    return "stub-id";
  };
  registerCleanupFunction(() => Object.assign(MineDownloadService, real));
  try {
    // An MSE-like (blob:) video lights the button up too.
    await BrowserTestUtils.withNewTab(base + "/blob", async browser => {
      const button = document.getElementById("minemedia-button");
      ok(button, "toolbar button exists");
      await TestUtils.waitForCondition(
        () => button.hasAttribute("minemedia-found"),
        "button lights up for the tab's video"
      );
      const view = document.getElementById("PanelUI-minemedia");
      const shown = BrowserTestUtils.waitForEvent(
        document,
        "ViewShown",
        false,
        e => e.target.id === "PanelUI-minemedia"
      );
      button.click();
      await shown;
      await TestUtils.waitForCondition(
        () => view.querySelectorAll(".minemedia-choice").length === 2,
        "panel lists the choices"
      );
      const rows = [...view.querySelectorAll(".minemedia-choice")];
      await document.l10n.translateFragment(view);
      Assert.deepEqual(
        rows.map(r => r.querySelector(".minemedia-choice-name").textContent),
        ["720p MP4", "Audio only (MP3)"],
        "labels"
      );
      const hidden = BrowserTestUtils.waitForEvent(
        view.closest("panel"),
        "popuphidden"
      );
      rows[1].click();
      await TestUtils.waitForCondition(() => started.length, "started");
      await hidden;
      is(started[0].choice.id, "audio", "MP3 chosen from the panel");
      is(started[0].pageUrl, base + "/blob", "page URL from the parent");
      ok(browser, "tab still open");
    });
    // Opened too early: the list appears once the page has its video.
    await BrowserTestUtils.withNewTab(base + "/late", async browser => {
      const view = document.getElementById("PanelUI-minemedia");
      const shown = BrowserTestUtils.waitForEvent(
        document,
        "ViewShown",
        false,
        e => e.target.id === "PanelUI-minemedia"
      );
      document.getElementById("minemedia-button").click();
      await shown;
      is(view.dataset.state, "empty", "no video yet");
      const panel = view.closest("panel");
      await SpecialPowers.spawn(browser, [], () =>
        content.document.dispatchEvent(new content.Event("add-video"))
      );
      await TestUtils.waitForCondition(
        () => view.querySelectorAll(".minemedia-choice").length === 2,
        "open panel fills itself"
      );
      const hidden = BrowserTestUtils.waitForEvent(panel, "popuphidden");
      panel.hidePopup();
      await hidden;
    });
    await BrowserTestUtils.withNewTab("about:blank", async () => {
      ok(
        !document
          .getElementById("minemedia-button")
          .hasAttribute("minemedia-found"),
        "button is dim without a video"
      );
    });
  } finally {
    Object.assign(MineDownloadService, real);
  }
});

add_task(async function test_ytdlp_job() {
  const { YtDlp } = ChromeUtils.importESModule(
    "moz-src:///browser/components/minedownloads/YtDlp.sys.mjs"
  );
  await SpecialPowers.pushPrefEnv({
    set: [["minebrowser.video.ytdlpPath", ""]],
  });
  if (!(await YtDlp.available())) {
    ok(false, `yt-dlp.exe is bundled at ${YtDlp.binaryPath()}`);
    return;
  }
  // A page on disk: yt-dlp's generic extractor reads it without a server.
  const dir = await IOUtils.createUniqueDirectory(
    PathUtils.tempDir,
    "mine-ytdlp"
  );
  const clip = PathUtils.join(dir, "clip.mp4");
  await IOUtils.writeUTF8(clip, PAYLOAD);
  await IOUtils.writeUTF8(
    PathUtils.join(dir, "page.html"),
    `<!doctype html><title>Disk clip</title><video src="${PathUtils.toFileURI(clip)}"></video>`
  );
  const pageUrl = PathUtils.toFileURI(PathUtils.join(dir, "page.html"));
  YtDlp.testingExtraArgs = ["--enable-file-urls"];
  registerCleanupFunction(async () => {
    YtDlp.testingExtraArgs = [];
    await IOUtils.remove(dir, { recursive: true, ignoreAbsent: true });
  });

  const probed = await MineDownloadService.probeVideo(pageUrl);
  info(`probe: ${JSON.stringify(probed)}`);
  ok(!probed.drm, "not DRM");
  const choice = probed.choices.find(c => !c.audioOnly);
  ok(choice, "a video choice");

  const id = await MineDownloadService.addVideo({
    pageUrl,
    choice,
    title: probed.title,
  });
  await TestUtils.waitForCondition(
    () =>
      ["completed", "error"].includes(MineDownloadService.getItem(id)?.status),
    "yt-dlp download finishes",
    500,
    120
  );
  const item = MineDownloadService.getItem(id);
  is(item.status, "completed", `finished: ${JSON.stringify(item.error)}`);
  is(item.engine, "ytdlp", "handled by yt-dlp");
  ok(item.fileName.endsWith(".mp4"), `file name ${item.fileName}`);
  is((await IOUtils.stat(item.path)).size, PAYLOAD.length, "exact bytes");
  is(item.completedBytes, PAYLOAD.length, "progress reaches the size");
  ok(!(await IOUtils.exists(item.tempDir)), "partial folder removed");

  // The same video again (e.g. another quality) gets a file of its own.
  const again = await MineDownloadService.addVideo({
    pageUrl,
    choice: { ...choice, height: 360 },
    title: probed.title,
  });
  const third = await MineDownloadService.addVideo({
    pageUrl,
    choice,
    title: probed.title,
  });
  await TestUtils.waitForCondition(
    () =>
      [again, third].every(
        i => MineDownloadService.getItem(i)?.status === "completed"
      ),
    "both finish",
    500,
    120
  );
  const paths = [id, again, third].map(
    i => MineDownloadService.getItem(i).path
  );
  is(new Set(paths).size, 3, `three different files: ${paths.join(", ")}`);
  ok(paths[1].endsWith(" 360p.mp4"), "quality in the file name");
  await MineDownloadService.cancel(again, { deleteFile: true });
  await MineDownloadService.cancel(third, { deleteFile: true });
  ok(await IOUtils.exists(item.path), "the first file is untouched");

  await MineDownloadService.cancel(id, { deleteFile: true });
  ok(!(await IOUtils.exists(item.path)), "file removed on cancel");
  await SpecialPowers.popPrefEnv();
});

add_task(async function test_proxy_routes() {
  const cases = [
    [[["network.proxy.type", 0]], ""],
    [
      [
        ["network.proxy.type", 1],
        ["network.proxy.http", "proxy.example.invalid"],
        ["network.proxy.http_port", 3128],
        ["network.proxy.ssl", "proxy.example.invalid"],
        ["network.proxy.ssl_port", 3128],
      ],
      // aria2 talks plain HTTP to the proxy; the proxy URL scheme is http.
      // eslint-disable-next-line sdl/no-insecure-url
      "http://proxy.example.invalid:3128",
    ],
    [
      [
        ["network.proxy.type", 1],
        ["network.proxy.http", ""],
        ["network.proxy.ssl", ""],
        ["network.proxy.socks", "socks.example.invalid"],
        ["network.proxy.socks_port", 1080],
      ],
      null,
    ],
  ];
  for (const [prefs, expected] of cases) {
    await SpecialPowers.pushPrefEnv({ set: prefs });
    Assert.strictEqual(
      await MineDownloadService.proxyFor(
        "https://download.example.org/file.zip"
      ),
      expected,
      `proxy for ${JSON.stringify(prefs)}`
    );
    await SpecialPowers.popPrefEnv();
  }
});

add_task(async function test_move_and_hide() {
  const real = MineDownloadService.probeVideo;
  MineDownloadService.probeVideo = async () => ({
    title: "",
    drm: false,
    choices: [
      { id: "v720", height: 720, audioOnly: false, selector: "x", size: 0 },
    ],
  });
  const PREFS = ["button", "buttonX", "buttonY"].map(
    name => `minebrowser.media.${name}`
  );
  registerCleanupFunction(() => {
    MineDownloadService.probeVideo = real;
    PREFS.forEach(name => Services.prefs.clearUserPref(name));
    Services.perms.removeAll();
  });

  const mouse = (browser, x, y, type) =>
    BrowserTestUtils.synthesizeMouseAtPoint(x, y, { type }, browser);
  const menuOf = async browser => {
    let menu = [];
    await TestUtils.waitForCondition(async () => {
      menu = (await controls(browser))[0]?.menu ?? [];
      return menu.length;
    }, "list opens");
    return menu;
  };
  const hide = async (browser, index) => {
    await clickBar(browser, "hideAt");
    const menu = await menuOf(browser);
    is(menu.length, 3, `ways to hide: ${menu}`);
    const at = await SpecialPowers.spawn(browser, [index], i => {
      return content.windowGlobalChild
        .getActor("MineMedia")
        .controlsForTests()[0].items[i];
    });
    await BrowserTestUtils.synthesizeMouseAtPoint(at.x, at.y, {}, browser);
  };
  const staysHidden = async browser => {
    await TestUtils.waitForCondition(async () => {
      await hover(browser);
      return !(await controls(browser))[0].visible;
    }, "bar goes away");
    for (let i = 0; i < 5; i++) {
      await hover(browser);
      // eslint-disable-next-line mozilla/no-arbitrary-setTimeout
      await new Promise(resolve => setTimeout(resolve, 60));
      ok(!(await controls(browser))[0].visible, "and stays away");
    }
  };

  await BrowserTestUtils.withNewTab(base + "/blob", async browser => {
    const before = await waitForControl(
      browser,
      c => c.visible && !/…/.test(c.quality)
    );
    const { x, y } = before.main;
    await mouse(browser, x, y, "mousedown");
    for (const part of [0.2, 0.6, 1]) {
      await mouse(browser, x - 300 * part, y + 200 * part, "mousemove");
    }
    await mouse(browser, x - 300, y + 200, "mouseup");
    let after;
    await TestUtils.waitForCondition(async () => {
      after = (await controls(browser))[0];
      return Math.abs(after.main.x - (x - 300)) < 3;
    }, "bar follows the pointer");
    Assert.less(Math.abs(after.main.y - (y + 200)), 3, "in both directions");
    is(after.status, "", "letting go does not start a download");
    await TestUtils.waitForCondition(
      () => Services.prefs.prefHasUserValue(PREFS[1]),
      "the place is remembered"
    );

    await hide(browser, 0);
    await staysHidden(browser);
  });

  await BrowserTestUtils.withNewTab(base + "/blob", async browser => {
    const moved = await waitForControl(browser);
    Assert.less(moved.main.x, 400, "the next video keeps the place");
    await hide(browser, 1);
    await staysHidden(browser);
    const actor =
      browser.browsingContext.currentWindowGlobal.getActor("MineMedia");
    await TestUtils.waitForCondition(() => actor.buttonHidden, "for the site");
    ok(Services.prefs.getBoolPref(PREFS[0]), "and only there");
    is(
      (await actor.probeForPanel()).status,
      "choices",
      "the toolbar panel still works"
    );
    actor.showButton();
    await waitForControl(browser);
    await hide(browser, 2);
    await staysHidden(browser);
    ok(!Services.prefs.getBoolPref(PREFS[0]), "hidden everywhere");
    actor.showButton();
    await waitForControl(browser);
  });
});

add_task(async function test_page_without_a_video() {
  const real = MineDownloadService.probeVideo;
  MineDownloadService.probeVideo = async () => ({
    title: "list",
    drm: false,
    choices: [],
    warning: "",
    formats: 0,
  });
  try {
    await BrowserTestUtils.withNewTab(base + "/blob", async browser => {
      const status = await clickControl(browser);
      ok(/own page/.test(status), `says what to do: ${status}`);
    });
  } finally {
    MineDownloadService.probeVideo = real;
  }
});
