/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// MineBrowser defaults (branding pref file) must win over firefox.js.
const defaults = Services.prefs.getDefaultBranch("");

add_task(function test_telemetry_off() {
  Assert.equal(
    defaults.getBoolPref("datareporting.healthreport.uploadEnabled"),
    false
  );
  Assert.equal(
    defaults.getBoolPref("app.normandy.enabled"),
    false,
    "overrides firefox.js"
  );
  Assert.equal(
    defaults.getBoolPref("app.shield.optoutstudies.enabled"),
    false,
    "overrides firefox.js"
  );
  Assert.equal(
    defaults.getBoolPref("toolkit.telemetry.archive.enabled"),
    false,
    "overrides firefox.js"
  );
});

add_task(function test_sponsored_off() {
  Assert.equal(
    defaults.getBoolPref("browser.urlbar.suggest.quicksuggest.sponsored"),
    false
  );
  Assert.equal(
    defaults.getBoolPref(
      "browser.newtabpage.activity-stream.showSponsoredTopSites"
    ),
    false
  );
});

add_task(function test_network_and_downloads() {
  Assert.equal(
    defaults.getIntPref("network.http.max-persistent-connections-per-server"),
    10
  );
  Assert.equal(defaults.getIntPref("minebrowser.downloads.connections"), 8);
  Assert.equal(defaults.getBoolPref("minebrowser.downloads.enabled"), true);
});

add_task(function test_memory_and_look() {
  Assert.equal(defaults.getIntPref("minebrowser.memory.sleepMinutes"), 15);
  Assert.ok(defaults.getBoolPref("minebrowser.game.auto"));
  Assert.ok(defaults.getBoolPref("minebrowser.media.button"));
  Assert.equal(defaults.getBoolPref("browser.nova.enabled"), true);
  Assert.equal(defaults.getBoolPref("browser.newtab.preload"), false);
  Assert.equal(defaults.getBoolPref("fission.autostart"), true);
});

add_task(function test_language() {
  Assert.equal(defaults.getCharPref("intl.locale.requested"), "vi");
});
