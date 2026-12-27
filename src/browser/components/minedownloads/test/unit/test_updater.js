/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { AppConstants } = ChromeUtils.importESModule(
  "resource://gre/modules/AppConstants.sys.mjs"
);
const { parseRelease } = ChromeUtils.importESModule(
  "moz-src:///browser/components/minedownloads/MineUpdater.sys.mjs"
);

const PREFIX =
  "https://github.com/diegonguyen86/MineBrowser/releases/download/";

function release(tag, asset = {}, rest = {}) {
  const name = `MineBrowser-Setup-${tag.replace("v", "")}.exe`;
  return {
    tag_name: tag,
    assets: [
      { name: "SHA256SUMS", digest: "sha256:" + "b".repeat(64), size: 1 },
      {
        name,
        size: 1000,
        digest: "sha256:" + "a".repeat(64),
        browser_download_url: `${PREFIX}${tag}/${name}`,
        ...asset,
      },
    ],
    ...rest,
  };
}

add_task(function test_newer_versions_only() {
  const current = "153.8.0.9";
  for (const tag of ["v153.8.0.10", "v153.8.1.1", "v153.10.0.1", "154.0"]) {
    const update = parseRelease(release(tag), current);
    Assert.equal(update?.version, tag.replace("v", ""), `${tag} is offered`);
    Assert.equal(update.sha256, "a".repeat(64));
  }
  for (const tag of ["v153.8.0.9", "v153.8.0.8", "v153.8.0", "v152.9.9.9"]) {
    Assert.equal(parseRelease(release(tag), current), null, `${tag} is not`);
  }
  for (const flag of ["draft", "prerelease"]) {
    Assert.equal(
      parseRelease(release("v999.0", {}, { [flag]: true }), current),
      null,
      `${flag} is not offered`
    );
  }
});

add_task(function test_unsafe_releases_are_refused() {
  const bad = {
    "no digest": { digest: null },
    "wrong algorithm": { digest: "md5:" + "a".repeat(32) },
    "other repository": {
      browser_download_url: "https://github.com/x/y/releases/download/a.exe",
    },
    "plain http": {
      browser_download_url: PREFIX.replace("https", "http") + "a.exe",
    },
    "other file name": { name: "setup.exe" },
    "path in the name": { name: "MineBrowser-Setup-1/../../a.exe" },
    "empty file": { size: 0 },
    "huge file": { size: 2 ** 40 },
  };
  for (const [name, asset] of Object.entries(bad)) {
    Assert.throws(
      () => parseRelease(release("v999.0", asset), "1.0"),
      /verified/,
      name
    );
  }
  for (const tag of ["", "latest", "v1", "v1.0-beta", "v1.0/../2"]) {
    Assert.throws(
      () => parseRelease({ tag_name: tag, assets: [] }, "1.0"),
      /version tag/,
      `tag "${tag}"`
    );
  }
});

add_task(function test_default_prefs() {
  const defaults = Services.prefs.getDefaultBranch("minebrowser.");
  Assert.ok(
    defaults
      .getStringPref("version")
      .startsWith(AppConstants.MOZ_APP_VERSION + "."),
    "version is the Firefox version plus our release number"
  );
  Assert.ok(defaults.getBoolPref("update.auto"));
  Assert.ok(
    defaults
      .getStringPref("update.url")
      .startsWith("https://api.github.com/repos/diegonguyen86/MineBrowser/")
  );
});
