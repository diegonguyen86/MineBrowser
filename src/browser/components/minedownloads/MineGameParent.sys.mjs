/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  MineGame: "moz-src:///browser/components/minedownloads/MineGame.sys.mjs",
});

/** Receives MineGameChild's messages. */
export class MineGameParent extends JSWindowActorParent {
  async receiveMessage({ name }) {
    const { browsingContext } = this;
    const browser = browsingContext?.top.embedderElement;
    if (!browser) {
      return;
    }
    // Game sites put the game in a frame and make that frame full screen.
    if (
      name === "FrameFullScreen" &&
      !(await this.#frameHasGame(browsingContext))
    ) {
      return;
    }
    await lazy.MineGame.pageGameStarted(browser);
  }

  async #frameHasGame(parent) {
    const frames = parent
      .getAllBrowsingContextsInSubtree()
      .filter(context => context !== parent);
    const answers = await Promise.all(
      frames.map(async context => {
        try {
          return await context.currentWindowGlobal
            .getActor("MineGame")
            .sendQuery("HasGame");
        } catch {
          // The frame is gone, or is not a web page.
          return false;
        }
      })
    );
    return answers.includes(true);
  }
}
