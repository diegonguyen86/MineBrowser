/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { parseTrack, pickVideo, toInfo } = ChromeUtils.importESModule(
  "moz-src:///browser/components/minedownloads/MineMetaVideo.sys.mjs"
);
const { buildChoices } = ChromeUtils.importESModule(
  "moz-src:///browser/components/minedownloads/YtDlp.sys.mjs"
);

// Shaped like real requests. The id is larger than a JS number holds.
function piece(id, tag, { duration = 15, bitrate = 1000, start = 0 } = {}) {
  const efg = encodeURIComponent(
    btoa(
      `{"vencode_tag":"${tag}","video_id":${id},"xpv_asset_id":1,"duration_s":${duration},"bitrate":${bitrate}}`
    )
  );
  return {
    url: `https://video.fsgn2-4.fna.fbcdn.net/o1/${id}${tag}.mp4?_nc_cat=1&efg=${efg}&oh=00_x%3D&oe=6A&bytestart=${start}&byteend=${start + 99}`,
  };
}
const A = "10155529876156509123";
const B = "647537299265662";

add_task(function test_parse() {
  const track = parseTrack(piece(A, "dash_vp9-basic-gen2_720p").url);
  Assert.equal(track.id, A, "id kept exactly");
  Assert.ok(
    track.url.endsWith("&oh=00_x%3D&oe=6A"),
    "whole file: " + track.url
  );
  Assert.ok(track.hasVideo && !track.hasAudio, "picture only");
  const audio = parseTrack(piece(A, "dash_ln_heaac_vbr3_audio").url);
  Assert.ok(!audio.hasVideo && audio.hasAudio, "sound only");
  const both = parseTrack(
    piece(A, "xpv_progressive.FACEBOOK.C3.720.dash_baseline_1_v1").url
  );
  Assert.ok(both.hasVideo && both.hasAudio, "one file with both");
  for (const url of [
    piece(A, "dash_a").url.replace("fbcdn.net", "fbcdn.net.example.com"),
    piece(A, "dash_a").url.replace("https:", "http:"),
    "https://video.fbcdn.net/a.mp4?efg=bm90IGpzb24",
    "https://video.fbcdn.net/a.mp4",
    "not a url",
  ]) {
    Assert.equal(parseTrack(url), null, url);
  }
});

add_task(function test_pick() {
  const items = [
    piece(B, "dash_ln_heaac_vbr3_audio"),
    piece(B, "dash_baseline_3_v1"),
    piece(A, "dash_ln_heaac_vbr3_audio", { start: 500 }),
    piece(A, "dash_ln_heaac_vbr3_audio"),
    piece(A, "dash_baseline_3_v1"),
  ];
  const picked = pickVideo(items, { ids: ["99999999", A, B], duration: 15.2 });
  Assert.equal(picked.id, A, "the closest id wins over the newest request");
  Assert.equal(picked.tracks.length, 2, "pieces of one file count once");
  Assert.equal(
    pickVideo(items, { duration: 15.2 }),
    null,
    "two videos as long as each other: no guessing"
  );
  Assert.equal(pickVideo(items, { ids: [A], duration: 40 }), null, "length");
  Assert.equal(
    pickVideo(items.slice(2), { duration: 15.2 })?.id,
    A,
    "one fits"
  );
  Assert.equal(pickVideo(items.slice(2)), null, "nothing known: no guessing");
});

add_task(function test_choices() {
  const { tracks } = pickVideo(
    [
      piece(A, "dash_vp9-basic-gen2_360p", { bitrate: 8000 }),
      piece(A, "dash_vp9-basic-gen2_720p", { bitrate: 80000 }),
      piece(A, "dash_ln_heaac_vbr3_audio", { bitrate: 800 }),
    ],
    { ids: [A] }
  );
  const info = toInfo({ id: A, tracks });
  Assert.deepEqual(
    buildChoices(info).choices.map(c => [c.id, c.selector]),
    [
      ["best", "bv*+ba/b"],
      ["audio", "ba/b"],
    ],
    "best quality, and MP3"
  );
  Assert.equal(info.formats[1].quality, 80000, "ranked by bitrate");
  Assert.equal(info.formats[1].filesize_approx, 150000, "size");
});
