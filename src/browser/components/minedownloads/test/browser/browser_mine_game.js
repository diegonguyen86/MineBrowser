/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { MineGame } = ChromeUtils.importESModule(
  "moz-src:///browser/components/minedownloads/MineGame.sys.mjs"
);
const PAGE =
  "https://example.com/browser/browser/components/minedownloads/test/browser/file_media_candidate.html";

const open = () => BrowserTestUtils.openNewForegroundTab(gBrowser, PAGE);
const isAsleep = tab => !tab.linkedPanel;

// Longer than the "used just now" limit of the game mode.
const waitUnused = () =>
  // eslint-disable-next-line mozilla/no-arbitrary-setTimeout
  new Promise(resolve => setTimeout(resolve, 3500));

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["minebrowser.memory.sleepMinutes", 0],
      ["full-screen-api.warning.timeout", 0],
      ["full-screen-api.transition-duration.enter", "0 0"],
      ["full-screen-api.transition-duration.leave", "0 0"],
    ],
  });
});

add_task(async function test_steps_aside_and_returns() {
  const look = MineGame.isOtherProgramFullScreen;
  const { setProcess } = MineGame.api;
  const calls = [];
  let game = true;
  MineGame.isOtherProgramFullScreen = () => game;
  MineGame.api.setProcess = (pid, low) => calls.push({ pid, low });

  const tab = await open();
  const current = await open();
  await waitUnused();

  await MineGame.look();
  ok(!MineGame.yielding, "one look is not enough");
  ok(!isAsleep(tab), "nothing happened yet");

  await MineGame.look();
  ok(MineGame.yielding, "steps aside for a game that stays");
  ok(isAsleep(tab), "unused tab sleeps");
  ok(!isAsleep(current), "selected tab stays awake");
  ok(
    calls.some(c => c.pid === Services.appinfo.processID && c.low),
    "the main process steps back"
  );
  Assert.greater(calls.length, 1, "and so do the others");

  calls.length = 0;
  await MineGame.look();
  is(calls.length, 0, "acts once per game");

  game = false;
  await MineGame.look();
  ok(!MineGame.yielding, "game over");
  ok(calls.length && calls.every(c => !c.low), "everything back to normal");

  await SpecialPowers.pushPrefEnv({ set: [["minebrowser.game.auto", false]] });
  game = true;
  await MineGame.look();
  await MineGame.look();
  ok(!MineGame.yielding, "can be turned off");
  await SpecialPowers.popPrefEnv();

  MineGame.isOtherProgramFullScreen = look;
  MineGame.api.setProcess = setProcess;
  BrowserTestUtils.removeTab(tab);
  BrowserTestUtils.removeTab(current);
});

add_task(async function test_windows_calls() {
  const { api } = MineGame;
  const { ctypes } = ChromeUtils.importESModule(
    "resource://gre/modules/ctypes.sys.mjs"
  );
  const state = ctypes.int(0);
  Assert.strictEqual(api.queryState(state.address()), 0, "Windows answers");
  Assert.greater(state.value, 0, "with the state of the screen");
  is(typeof api.otherProgramIsFullScreen(), "boolean", "which is understood");

  const priority = pid => {
    const process = api.openProcess(0x400, 0, pid);
    const value = process.isNull() ? 0 : api.getPriority(process);
    api.closeHandle(process);
    return value;
  };
  // Gecko gives background processes a priority of its own; those stay as
  // they are.
  const NORMAL = 0x20;
  const { pid } = (await ChromeUtils.requestProcInfo()).children.find(
    child => priority(child.pid) === NORMAL
  );
  api.setProcess(pid, true);
  is(priority(pid), 0x4000, "process has a lower priority");
  api.setProcess(pid, false);
  is(priority(pid), NORMAL, "and its normal one again");
});

async function playFullScreen(tab, inFrame) {
  const entered = BrowserTestUtils.waitForEvent(window, "fullscreen");
  await SpecialPowers.spawn(tab.linkedBrowser, [inFrame], async frame => {
    const doc = content.document;
    let target = doc.createElement("canvas");
    if (frame) {
      target = doc.createElement("iframe");
      target.allow = "fullscreen";
      const loaded = ContentTaskUtils.waitForEvent(target, "load");
      target.src = content.location.href;
      doc.body.append(target);
      await loaded;
      const inner = target.contentDocument;
      inner.body.replaceChildren(inner.createElement("canvas"));
    } else {
      doc.body.append(target);
    }
    SpecialPowers.wrap(doc).notifyUserGestureActivation();
    await target.requestFullscreen();
  });
  await entered;
}

for (const inFrame of [false, true]) {
  add_task(async function test_game_in_page() {
    const other = await open();
    const game = await open();
    await waitUnused();
    await playFullScreen(game, inFrame);
    await BrowserTestUtils.waitForCondition(
      () => isAsleep(other),
      "other tab sleeps while a game is played"
    );
    const left = BrowserTestUtils.waitForEvent(window, "fullscreen");
    await SpecialPowers.spawn(game.linkedBrowser, [], () =>
      content.document.exitFullscreen()
    );
    await left;

    const current = await open();
    await waitUnused();
    const { MineMemory } = ChromeUtils.importESModule(
      "moz-src:///browser/components/minedownloads/MineMemory.sys.mjs"
    );
    await MineMemory.sleepIdleTabs(0.0001);
    ok(!isAsleep(game), "the game keeps its progress in the background");
    for (const tab of [other, game, current]) {
      BrowserTestUtils.removeTab(tab);
    }
  });
}
