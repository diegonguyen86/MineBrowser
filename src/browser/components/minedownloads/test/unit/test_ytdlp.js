/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { buildChoices, qualityOf, parseLine } = ChromeUtils.importESModule(
  "moz-src:///browser/components/minedownloads/YtDlp.sys.mjs"
);

// Trimmed from a real YouTube `yt-dlp -J` answer.
const YOUTUBE = {
  formats: [
    {
      format_id: "233",
      ext: "mp4",
      vcodec: "none",
      acodec: "none",
      protocol: "m3u8_native",
    },
    {
      format_id: "140",
      ext: "m4a",
      vcodec: "none",
      acodec: "mp4a.40.2",
      abr: 129,
      filesize: 4383968,
      protocol: "https",
    },
    {
      format_id: "251",
      ext: "webm",
      vcodec: "none",
      acodec: "opus",
      abr: 135,
      filesize: 4331801,
      protocol: "https",
    },
    {
      format_id: "134",
      ext: "mp4",
      height: 360,
      vcodec: "avc1.4D401E",
      acodec: "none",
      filesize: 10126806,
      protocol: "https",
    },
    {
      format_id: "243",
      ext: "webm",
      height: 360,
      vcodec: "vp9",
      acodec: "none",
      filesize: 4862424,
      protocol: "https",
    },
    {
      format_id: "137",
      ext: "mp4",
      height: 1080,
      vcodec: "avc1.640028",
      acodec: "none",
      filesize: 69212713,
      protocol: "https",
    },
    {
      format_id: "270",
      ext: "mp4",
      height: 1080,
      vcodec: "avc1.640028",
      acodec: "none",
      protocol: "m3u8_native",
    },
    {
      format_id: "18",
      ext: "mp4",
      height: 360,
      vcodec: "avc1.42001E",
      acodec: "mp4a.40.2",
      filesize_approx: 15000000,
      protocol: "https",
    },
  ],
};

add_task(function test_youtube_choices() {
  const { drm, choices } = buildChoices(YOUTUBE);
  Assert.ok(!drm);
  Assert.deepEqual(
    choices.map(c => c.id),
    ["v1080", "v360", "audio"],
    "one choice per height, highest first, then audio"
  );
  const hd = choices[0];
  Assert.equal(
    hd.size,
    69212713 + 4383968,
    "1080p = avc1 https video + m4a audio"
  );
  Assert.ok(
    hd.selector.startsWith("bv*[height=1080][vcodec^=avc1]+ba[ext=m4a]/")
  );
  Assert.equal(choices[2].size, 4383968, "audio prefers m4a");
  Assert.ok(choices[2].audioOnly);
});

add_task(function test_quality_names() {
  const f = (width, height, format_note) => ({
    width,
    height,
    format_note,
    vcodec: "vp9",
    acodec: "none",
  });
  Assert.equal(qualityOf(f(3840, 1600, "2160p")), 2160, "YouTube's name");
  Assert.equal(qualityOf(f(1920, 1080, "1080p60 HDR")), 1080);
  Assert.equal(qualityOf(f(3840, 1600)), 2160, "wide film");
  Assert.equal(qualityOf(f(1918, 802)), 1080, "rounded size");
  Assert.equal(qualityOf(f(1080, 1920)), 1080, "phone video");
  Assert.equal(qualityOf(f(576, 1024)), 576, "TikTok");
  Assert.equal(qualityOf(f(640, 480)), 480, "4:3");
  Assert.equal(qualityOf(f(undefined, 534)), 534, "width unknown");

  const { choices } = buildChoices({
    formats: [f(3840, 1600, "2160p"), f(1920, 800, "1080p")],
  });
  Assert.deepEqual(
    choices.map(c => [c.id, c.height]),
    [
      ["v2160", 2160],
      ["v1080", 1080],
    ]
  );
  Assert.ok(
    choices[1].selector.startsWith("bv*[height=800][vcodec^=vp9]+ba"),
    "yt-dlp still gets the real pixel height"
  );
});

add_task(function test_drm_and_generic() {
  Assert.deepEqual(
    buildChoices({
      formats: [{ format_id: "x", has_drm: true, height: 720, vcodec: "avc1" }],
    }),
    { drm: true, choices: [] },
    "only DRM formats: nothing offered"
  );
  const generic = buildChoices({
    formats: [{ format_id: "0", ext: "mp4", url: "https://e.test/a.mp4" }],
  });
  Assert.deepEqual(
    generic.choices.map(c => c.id),
    ["best"],
    "no height: one best choice"
  );
  Assert.deepEqual(buildChoices({}).choices, [], "no formats: nothing");
});

add_task(function test_parse_line() {
  Assert.deepEqual(parseLine("[mine-progress]1024/2508171/NA/370383.5"), {
    type: "progress",
    downloaded: 1024,
    total: 2508171,
    speed: 370383.5,
  });
  Assert.deepEqual(parseLine("[mine-progress]10/NA/500.0/NA"), {
    type: "progress",
    downloaded: 10,
    total: 500,
    speed: 0,
  });
  Assert.deepEqual(parseLine("[mine-file]C:\\Videos\\A [x].mp4"), {
    type: "file",
    path: "C:\\Videos\\A [x].mp4",
  });
  Assert.deepEqual(parseLine("ERROR: [youtube] x: Video unavailable"), {
    type: "error",
    message: "[youtube] x: Video unavailable",
  });
  Assert.equal(parseLine("[download] Destination: a.mp4"), null);
});
