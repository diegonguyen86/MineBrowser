/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { MineMediaRegistry } = ChromeUtils.importESModule(
  "moz-src:///browser/components/minedownloads/MineMediaRegistry.sys.mjs"
);

const TEST_URL =
  "https://example.com/browser/browser/components/minedownloads/test/browser/file_media_candidate.html";

add_task(async function test_dom_media_candidate_is_registered_per_tab() {
  await BrowserTestUtils.withNewTab(TEST_URL, async browser => {
    const contextId = browser.browsingContext.id;
    await TestUtils.waitForCondition(
      () =>
        MineMediaRegistry.list(contextId).some(item =>
          item.url.endsWith("/test/video.mp4")
        ),
      "DOM media candidate is registered"
    );
    const candidate = MineMediaRegistry.list(contextId).find(item =>
      item.url.endsWith("/test/video.mp4")
    );
    Assert.equal(candidate.source, "dom", "candidate records the DOM source");
    Assert.equal(
      candidate.kind,
      "element",
      "candidate is an element candidate"
    );
    Assert.equal(
      candidate.contextId,
      contextId,
      "candidate belongs to the current tab"
    );
    MineMediaRegistry.clear(contextId);
    Assert.equal(
      MineMediaRegistry.list(contextId).length,
      0,
      "tab candidates can be cleared"
    );
  });
});
