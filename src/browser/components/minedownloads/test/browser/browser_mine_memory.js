/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { MineMemory } = ChromeUtils.importESModule(
  "moz-src:///browser/components/minedownloads/MineMemory.sys.mjs"
);
const PAGE =
  "https://example.com/browser/browser/components/minedownloads/test/browser/file_media_candidate.html";
const NOW = 0.0001; // minutes

const open = () => BrowserTestUtils.openNewForegroundTab(gBrowser, PAGE);
const isAsleep = tab => !tab.linkedPanel;
// Gecko keeps the previous tab active for a moment after a switch.
const inBackground = tab =>
  BrowserTestUtils.waitForCondition(
    () => !tab.linkedBrowser.browsingContext.isActive,
    "tab is in the background"
  );

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [
      // The test decides when tabs sleep, not the timer.
      ["minebrowser.memory.sleepMinutes", 0],
      ["media.autoplay.default", 0],
      ["media.autoplay.blocking_policy", 0],
    ],
  });
});

add_task(async function test_sleep_and_wake() {
  const tab = await open();
  const current = await open();

  is(await MineMemory.sleepIdleTabs(), 0, "0 minutes means never");
  is(await MineMemory.sleepIdleTabs(60), 0, "recently used tabs stay awake");
  ok(!isAsleep(tab), "tab still awake");

  await inBackground(tab);
  await MineMemory.sleepIdleTabs(NOW);
  ok(isAsleep(tab), "unused tab sleeps");
  ok(!isAsleep(current), "selected tab stays awake");
  is(MineMemory.countAsleep(), 1, "sleeping tab is counted");

  const loaded = BrowserTestUtils.waitForEvent(tab, "SSTabRestored");
  await BrowserTestUtils.switchTab(gBrowser, tab);
  await loaded;
  is(gBrowser.currentURI.spec, PAGE, "selecting it loads the page again");

  BrowserTestUtils.removeTab(tab);
  BrowserTestUtils.removeTab(current);
});

add_task(async function test_tabs_in_use_stay_awake() {
  const typed = await open();
  await SpecialPowers.spawn(typed.linkedBrowser, [], () => {
    const input = content.document.createElement("input");
    input.id = "note";
    content.document.body.append(input);
    SpecialPowers.wrap(input).setUserInput("half a sentence");
  });
  const pinned = await open();
  gBrowser.pinTab(pinned);
  const playing = await open();
  const sound = BrowserTestUtils.waitForAttribute("soundplaying", playing);
  await SpecialPowers.spawn(playing.linkedBrowser, [], async () => {
    const audio = new content.AudioContext();
    const tone = audio.createOscillator();
    const gain = audio.createGain();
    gain.gain.value = 0.02;
    tone.connect(gain).connect(audio.destination);
    tone.start();
    await audio.resume();
  });
  await sound;
  const current = await open();

  for (const tab of [typed, pinned]) {
    await inBackground(tab);
  }
  await MineMemory.sleepIdleTabs(NOW);
  ok(!isAsleep(typed), "a tab with typed text stays awake");
  ok(!isAsleep(pinned), "a pinned tab stays awake");
  ok(!isAsleep(playing), "a tab playing sound stays awake");

  for (const tab of [typed, pinned, playing, current]) {
    BrowserTestUtils.removeTab(tab);
  }
});

add_task(async function test_untyped_fields_do_not_keep_tabs_awake() {
  const tab = await open();
  await SpecialPowers.spawn(tab.linkedBrowser, [], () => {
    const doc = content.document;
    const box = doc.createElement("input");
    box.type = "checkbox";
    box.id = "theme";
    const list = doc.createElement("select");
    list.id = "version";
    list.append(new content.Option("1"), new content.Option("2"));
    const empty = doc.createElement("textarea");
    empty.id = "comment";
    doc.body.append(box, list, empty);
    // What pages do while loading: set fields and announce the change.
    box.checked = true;
    list.selectedIndex = 1;
    empty.value = "x";
    empty.value = "";
    for (const field of [box, list, empty]) {
      field.dispatchEvent(new content.Event("input", { bubbles: true }));
      field.dispatchEvent(new content.Event("change", { bubbles: true }));
    }
  });
  const current = await open();
  await inBackground(tab);
  await MineMemory.sleepIdleTabs(NOW);
  const { formdata } = JSON.parse(SessionStore.getTabState(tab));
  ok(formdata?.id?.theme, "the page's own changes were recorded");
  ok(isAsleep(tab), "but the tab sleeps, as nobody typed anything");
  BrowserTestUtils.removeTab(tab);
  BrowserTestUtils.removeTab(current);
});

add_task(async function test_sites_with_notifications_stay_awake() {
  await SpecialPowers.pushPermissions([
    { type: "desktop-notification", allow: true, context: PAGE },
  ]);
  const tab = await open();
  const current = await open();
  await inBackground(tab);
  await MineMemory.sleepIdleTabs(NOW);
  ok(!isAsleep(tab), "a site that may send notifications stays awake");
  BrowserTestUtils.removeTab(tab);
  BrowserTestUtils.removeTab(current);
  await SpecialPowers.popPermissions();
});

add_task(async function test_memory_is_given_back_at_a_pause() {
  let trims = 0;
  const count = () => trims++;
  Services.obs.addObserver(count, "child-mmu-request");
  const tab = await open();
  const current = await open();
  await inBackground(tab);
  await MineMemory.sleepIdleTabs(NOW);
  ok(isAsleep(tab), "tab sleeps");
  MineMemory.observe(null, "idle", "30");
  ok(trims, "memory is trimmed after tabs went to sleep");
  trims = 0;
  MineMemory.observe(null, "active", "30");
  is(trims, 0, "but not when the user comes back");
  Services.obs.removeObserver(count, "child-mmu-request");
  BrowserTestUtils.removeTab(tab);
  BrowserTestUtils.removeTab(current);
});

add_task(async function test_super_saver() {
  const shared = "dom.ipc.processCount.webIsolated";
  const normal = Services.prefs.getIntPref(shared);
  await SpecialPowers.pushPrefEnv({
    set: [["minebrowser.memory.saver", true]],
  });
  is(MineMemory.minutes, 2, "tabs sleep sooner");
  is(Services.prefs.getIntPref(shared), 1, "one process per site");
  await SpecialPowers.popPrefEnv();
  is(MineMemory.minutes, 0, "back to the chosen time");
  is(Services.prefs.getIntPref(shared), normal, "and to normal processes");
});

add_task(async function test_settings() {
  await SpecialPowers.pushPrefEnv({
    set: [["minebrowser.memory.sleepMinutes", 15]],
  });
  await BrowserTestUtils.withNewTab(
    "about:preferences#tabsBrowsing",
    async browser => {
      const doc = browser.contentDocument;
      const get = id =>
        BrowserTestUtils.waitForCondition(
          () => doc.querySelector(`setting-group[groupid="mineMemory"] #${id}`),
          `${id} is shown`
        );
      const sleep = await get("mineMemorySleep");
      const saver = await get("mineMemorySaver");
      const game = await get("mineGameAuto");
      ok(game.checked, "stepping aside for games is on");
      is(sleep.value, "15", "shows the current time");
      saver.click();
      await BrowserTestUtils.waitForCondition(
        () => Services.prefs.getBoolPref("minebrowser.memory.saver"),
        "the switch turns super saver on"
      );
      await BrowserTestUtils.waitForCondition(
        () => sleep.disabled,
        "super saver decides the time"
      );
    }
  );
  Services.prefs.clearUserPref("minebrowser.memory.saver");
});
