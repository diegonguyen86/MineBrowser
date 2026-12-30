/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * Steps aside for games (docs/DECISIONS.md D-017).
 *
 * While another program is full screen, unused tabs sleep and Windows is told
 * to serve that program first: our processes get a lower CPU and memory
 * priority and hand back the memory they are not using. Everything returns to
 * normal when the program is closed or left.
 *
 * A game inside a tab keeps that tab awake and puts the others to sleep.
 */

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";
import {
  clearInterval,
  setInterval,
  setTimeout,
} from "resource://gre/modules/Timer.sys.mjs";
import { AppConstants } from "resource://gre/modules/AppConstants.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  ctypes: "resource://gre/modules/ctypes.sys.mjs",
  MineMemory: "moz-src:///browser/components/minedownloads/MineMemory.sys.mjs",
});
ChromeUtils.defineLazyGetter(lazy, "log", () =>
  console.createInstance({ prefix: "MineGame", maxLogLevel: "Warn" })
);
XPCOMUtils.defineLazyPreferenceGetter(
  lazy,
  "enabled",
  "minebrowser.game.auto",
  true
);

const POLL_MS = 5000;
// Looks in a row before acting, so that a short visit changes nothing.
const LOOKS = 2;
// Tabs used in the last seconds stay awake.
const UNUSED_MINUTES = 0.05;
const TRIM_MS = 3000;

// SHQueryUserNotificationState
const QUNS_BUSY = 2;
const QUNS_RUNNING_D3D_FULL_SCREEN = 3;
// SetPriorityClass
const NORMAL_PRIORITY = 0x20;
const BELOW_NORMAL_PRIORITY = 0x4000;
// SetProcessInformation(ProcessMemoryPriority)
const MEMORY_PRIORITY_LOW = 2;
const MEMORY_PRIORITY_NORMAL = 5;
// PROCESS_SET_QUOTA | PROCESS_SET_INFORMATION | PROCESS_QUERY_INFORMATION
const PROCESS_ACCESS = 0x0100 | 0x0200 | 0x0400;

/** The few Windows calls this needs. */
class WindowsApi {
  constructor() {
    const { ctypes } = lazy;
    const { winapi_abi: abi, voidptr_t: handle, uint32_t: dword } = ctypes;
    const bool = ctypes.int;
    const shell32 = ctypes.open("shell32.dll");
    const user32 = ctypes.open("user32.dll");
    const kernel32 = ctypes.open("kernel32.dll");
    this.dword = dword;
    this.queryState = shell32.declare(
      "SHQueryUserNotificationState",
      abi,
      // Not ctypes.long: that comes back as an object, never equal to 0.
      ctypes.int32_t,
      ctypes.int.ptr
    );
    this.getForegroundWindow = user32.declare(
      "GetForegroundWindow",
      abi,
      handle
    );
    this.getWindowProcess = user32.declare(
      "GetWindowThreadProcessId",
      abi,
      dword,
      handle,
      dword.ptr
    );
    this.openProcess = kernel32.declare(
      "OpenProcess",
      abi,
      handle,
      dword,
      bool,
      dword
    );
    this.closeHandle = kernel32.declare("CloseHandle", abi, bool, handle);
    this.getPriority = kernel32.declare("GetPriorityClass", abi, dword, handle);
    this.setPriority = kernel32.declare(
      "SetPriorityClass",
      abi,
      bool,
      handle,
      dword
    );
    this.setInformation = kernel32.declare(
      "SetProcessInformation",
      abi,
      bool,
      handle,
      ctypes.int,
      ctypes.voidptr_t,
      dword
    );
    this.emptyWorkingSet = kernel32.declare(
      "K32EmptyWorkingSet",
      abi,
      bool,
      handle
    );
  }

  /** True while the window in front belongs to another full screen program. */
  otherProgramIsFullScreen() {
    const state = lazy.ctypes.int(0);
    if (
      this.queryState(state.address()) !== 0 ||
      ![QUNS_BUSY, QUNS_RUNNING_D3D_FULL_SCREEN].includes(state.value)
    ) {
      return false;
    }
    const window = this.getForegroundWindow();
    if (window.isNull()) {
      return false;
    }
    const pid = this.dword(0);
    this.getWindowProcess(window, pid.address());
    return pid.value !== 0 && pid.value !== Services.appinfo.processID;
  }

  /**
   * @param {number} pid
   * @param {boolean} low - step back, or return to normal
   */
  setProcess(pid, low) {
    const process = this.openProcess(PROCESS_ACCESS, 0, pid);
    if (process.isNull()) {
      return;
    }
    try {
      const [from, to] = low
        ? [NORMAL_PRIORITY, BELOW_NORMAL_PRIORITY]
        : [BELOW_NORMAL_PRIORITY, NORMAL_PRIORITY];
      // Leaves a process alone that Gecko gave another priority itself.
      if (this.getPriority(process) === from) {
        this.setPriority(process, to);
      }
      const memory = this.dword(
        low ? MEMORY_PRIORITY_LOW : MEMORY_PRIORITY_NORMAL
      );
      this.setInformation(process, 0, memory.address(), 4);
      if (low) {
        this.emptyWorkingSet(process);
      }
    } finally {
      this.closeHandle(process);
    }
  }
}

/** The game mode of this browser session. */
class Game {
  /** Another program is full screen and we have stepped aside. */
  yielding = false;

  #timer = null;
  #looks = 0;
  #changing = Promise.resolve();
  #api = null;

  // Replaced by tests, which cannot start a full screen program.
  isOtherProgramFullScreen = () => this.api.otherProgramIsFullScreen();

  get api() {
    return (this.#api ??= new WindowsApi());
  }

  browserFirstWindowReady() {
    if (this.#timer) {
      return;
    }
    ChromeUtils.registerWindowActor("MineGame", {
      parent: {
        esModuleURI:
          "moz-src:///browser/components/minedownloads/MineGameParent.sys.mjs",
      },
      child: {
        esModuleURI:
          "moz-src:///browser/components/minedownloads/MineGameChild.sys.mjs",
        events: { fullscreenchange: { capture: true } },
      },
      matches: ["http://*/*", "https://*/*"],
      allFrames: true,
    });
    this.#timer = setInterval(() => {
      if (AppConstants.platform === "win" && !Cu.isInAutomation) {
        this.look();
      }
    }, POLL_MS);
  }

  browserQuitApplicationGranted() {
    if (this.#timer) {
      clearInterval(this.#timer);
      this.#timer = null;
      ChromeUtils.unregisterWindowActor("MineGame");
    }
  }

  /**
   * One look at the screen.
   *
   * @returns {Promise} settles when a change caused by it is complete
   */
  look() {
    let busy = false;
    try {
      busy = lazy.enabled && this.isOtherProgramFullScreen();
    } catch (e) {
      lazy.log.error(e);
    }
    this.#looks = busy ? this.#looks + 1 : 0;
    const wanted = this.#looks >= LOOKS;
    if (wanted !== this.yielding && (wanted || !busy)) {
      this.yielding = wanted;
      this.#changing = this.#changing
        .then(() => (wanted ? this.#stepAside() : this.#setProcesses(false)))
        .catch(e => lazy.log.error(e));
    }
    return this.#changing;
  }

  async #stepAside() {
    await lazy.MineMemory.sleepIdleTabs(UNUSED_MINUTES);
    lazy.MineMemory.trim();
    // Pages that are in use must not be handed back before the trim is done.
    await new Promise(resolve => setTimeout(resolve, TRIM_MS));
    if (this.yielding) {
      await this.#setProcesses(true);
    }
  }

  async #setProcesses(low) {
    if (AppConstants.platform !== "win") {
      return;
    }
    const { pid, children } = await ChromeUtils.requestProcInfo();
    for (const id of [pid, ...children.map(child => child.pid)]) {
      this.api.setProcess(id, low);
    }
  }

  /**
   * A page went full screen with a game in it.
   *
   * @param {Browser} browser
   */
  async pageGameStarted(browser) {
    if (!lazy.enabled) {
      return;
    }
    lazy.MineMemory.keepAwake(browser);
    await lazy.MineMemory.sleepIdleTabs(UNUSED_MINUTES);
  }
}

export const MineGame = new Game();
