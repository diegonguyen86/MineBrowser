/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// The MineDownloads block in about:preferences (General → Downloads).

const P = "minebrowser.downloads.";

function control(doc, id) {
  return doc.getElementById(`setting-control-${id}`);
}

async function rendered(doc, id) {
  await BrowserTestUtils.waitForMutationCondition(
    doc.documentElement,
    { childList: true, subtree: true },
    () => !!control(doc, id)?.controlEl
  );
  const el = control(doc, id);
  await el.updateComplete;
  return el;
}

async function settled(el) {
  await el.updateComplete;
  await el.controlEl?.updateComplete;
}

add_task(async function test_home_pane_is_not_empty() {
  const tab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    "about:preferences#home"
  );
  const doc = tab.linkedBrowser.contentDocument;
  await TestUtils.waitForCondition(() => {
    const group = doc.querySelector('setting-group[groupid="startupHome"]');
    return group?.getBoundingClientRect().height > 0;
  }, "startup settings are shown");
  BrowserTestUtils.removeTab(tab);
});

add_task(async function test_prefs_block() {
  registerCleanupFunction(() => {
    for (const name of [
      "enabled",
      "connections",
      "maxConcurrent",
      "speedLimitKBps",
      "excludeExtensions",
      "categorize",
    ]) {
      Services.prefs.clearUserPref(P + name);
    }
  });

  // Settings redesign (default in Fx153): Downloads is its own pane.
  const tab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    "about:preferences#downloads"
  );
  registerCleanupFunction(() => BrowserTestUtils.removeTab(tab));
  const doc = tab.linkedBrowser.contentDocument;
  const visibleGroups = () =>
    [...doc.querySelectorAll('setting-group[groupid="mineDownloads"]')].filter(
      g => BrowserTestUtils.isVisible(g) && g.getBoundingClientRect().height > 0
    );
  await TestUtils.waitForCondition(
    () => visibleGroups().length,
    "MineDownloads group shown on the Downloads pane"
  );
  Assert.equal(visibleGroups().length, 1, "shown exactly once");
  const enabled = await rendered(doc, "mineDownloadsEnabled");
  await doc.l10n.translateRoots();
  Assert.greater(
    enabled.controlEl.label?.length,
    0,
    `enabled checkbox labelled: ${enabled.controlEl.label}`
  );
  Assert.ok(enabled.controlEl.checked, "enabled reflects the default pref");

  // Selects show current values and write ints back.
  const conn = await rendered(doc, "mineDownloadsConnections");
  Assert.equal(conn.controlEl.value, "8", "connections shows the default");
  conn.controlEl.value = "4";
  conn.controlEl.dispatchEvent(new Event("change", { bubbles: true }));
  await TestUtils.waitForCondition(
    () => Services.prefs.getIntPref(P + "connections") === 4,
    "connections pref updated"
  );

  const speed = await rendered(doc, "mineDownloadsSpeedLimit");
  Assert.deepEqual(
    [...speed.controlEl.querySelectorAll("moz-option")].map(o => o.label),
    ["Unlimited", "0.5 MB/s", "1 MB/s", "2 MB/s", "5 MB/s", "10 MB/s"],
    "speed options are localised"
  );
  Assert.equal(speed.controlEl.value, "0", "speed limit unlimited by default");
  speed.controlEl.value = "5120";
  speed.controlEl.dispatchEvent(new Event("change", { bubbles: true }));
  await TestUtils.waitForCondition(
    () => Services.prefs.getIntPref(P + "speedLimitKBps") === 5120,
    "speed pref updated"
  );

  // Changing the pref elsewhere updates the UI.
  Services.prefs.setIntPref(P + "maxConcurrent", 5);
  const conc = await rendered(doc, "mineDownloadsMaxConcurrent");
  await TestUtils.waitForCondition(
    () => conc.controlEl.value === "5",
    "UI follows the pref"
  );

  // The extension list is normalised before it is stored.
  const exclude = await rendered(doc, "mineDownloadsExclude");
  Assert.equal(
    exclude.controlEl.value,
    "pdf,xpi,json,txt",
    "exclude list shows the default"
  );
  exclude.controlEl.value = " .PDF; mp3  zip,";
  exclude.controlEl.dispatchEvent(new Event("input", { bubbles: true }));
  exclude.controlEl.dispatchEvent(new Event("change", { bubbles: true }));
  await TestUtils.waitForCondition(
    () =>
      Services.prefs.getStringPref(P + "excludeExtensions") === "pdf,mp3,zip",
    "exclude list normalised"
  );

  // Turning the feature off disables the other controls.
  const categorize = await rendered(doc, "mineDownloadsCategorize");
  Assert.ok(!categorize.controlEl.disabled, "categorize enabled at first");
  enabled.controlEl.click();
  await TestUtils.waitForCondition(
    () => !Services.prefs.getBoolPref(P + "enabled"),
    "enabled pref turned off"
  );
  await settled(categorize);
  await settled(conn);
  Assert.ok(categorize.controlEl.disabled, "categorize disabled when off");
  Assert.ok(conn.controlEl.disabled, "connections disabled when off");
});
