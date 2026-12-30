/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Games draw on a canvas; a player may use one too, next to its video.
function looksLikeGame(root) {
  return (
    !!root &&
    (root.localName === "canvas" ||
      (!!root.querySelector("canvas") && !root.querySelector("video")))
  );
}

/** Notices when a game in this page goes full screen. */
export class MineGameChild extends JSWindowActorChild {
  handleEvent() {
    const element = this.document?.fullscreenElement;
    if (!element) {
      return;
    }
    if (element.localName === "iframe") {
      this.sendAsyncMessage("FrameFullScreen");
    } else if (looksLikeGame(element)) {
      this.sendAsyncMessage("Game");
    }
  }

  receiveMessage({ name }) {
    return name === "HasGame" && looksLikeGame(this.document?.documentElement);
  }
}
