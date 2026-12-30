/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// MineDownloads block for about:preferences (General → Downloads).
// Loaded into the preferences window by main.js (patch 0102).

import { Preferences } from "chrome://global/content/preferences/Preferences.mjs";
import { SettingGroupManager } from "chrome://browser/content/preferences/config/SettingGroupManager.mjs";

const P = "minebrowser.downloads.";

document.l10n?.addResourceIds(["browser/minedownloads.ftl"]);

const theme = document.createElement("link");
theme.rel = "stylesheet";
theme.href = "chrome://browser/content/minedownloads/theme.css";
document.head.append(theme);

Preferences.addAll([
  { id: P + "enabled", type: "bool" },
  { id: P + "connections", type: "int" },
  { id: P + "maxConcurrent", type: "int" },
  { id: P + "speedLimitKBps", type: "int" },
  { id: P + "minSizeKB", type: "int" },
  { id: P + "categorize", type: "bool" },
  { id: P + "excludeExtensions", type: "string" },
  { id: P + "hideNativeButton", type: "bool" },
  { id: P + "showCompletedNotification", type: "bool" },
  { id: "minebrowser.update.auto", type: "bool" },
  { id: "minebrowser.memory.sleepMinutes", type: "int" },
  { id: "minebrowser.memory.saver", type: "bool" },
  { id: "minebrowser.game.auto", type: "bool" },
  { id: "minebrowser.media.button", type: "bool" },
]);

const whenEnabled = {
  deps: ["mineDownloadsEnabled"],
  disabled: ({ mineDownloadsEnabled }) => !mineDownloadsEnabled.value,
};

/**
 * moz-select works with string values; the prefs are ints.
 *
 * @param {string} id
 * @param {string} pref
 */
const intSetting = (id, pref) => ({
  id,
  pref: P + pref,
  ...whenEnabled,
  get: value => String(value),
  set: value => parseInt(value, 10) || 0,
});

Preferences.addSetting({ id: "mineDownloadsEnabled", pref: P + "enabled" });
Preferences.addSetting(intSetting("mineDownloadsConnections", "connections"));
Preferences.addSetting(
  intSetting("mineDownloadsMaxConcurrent", "maxConcurrent")
);
Preferences.addSetting(intSetting("mineDownloadsSpeedLimit", "speedLimitKBps"));
Preferences.addSetting(intSetting("mineDownloadsMinSize", "minSizeKB"));
Preferences.addSetting({
  id: "mineDownloadsCategorize",
  pref: P + "categorize",
  ...whenEnabled,
});
Preferences.addSetting({
  id: "mineDownloadsExclude",
  pref: P + "excludeExtensions",
  ...whenEnabled,
  get: value => value || "",
  set: value =>
    String(value)
      .split(/[\s,;]+/)
      .map(ext => ext.replace(/^\.+/, "").toLowerCase())
      .filter(Boolean)
      .join(","),
});
Preferences.addSetting({
  id: "mineDownloadsHideNative",
  pref: P + "hideNativeButton",
  ...whenEnabled,
});
Preferences.addSetting({
  id: "mineDownloadsNotify",
  pref: P + "showCompletedNotification",
  ...whenEnabled,
});

Preferences.addSetting({
  id: "mineMediaButton",
  pref: "minebrowser.media.button",
  ...whenEnabled,
});

Preferences.addSetting({
  id: "mineUpdateAuto",
  pref: "minebrowser.update.auto",
});
// The About window shows the version, the check and its progress.
Preferences.addSetting({
  id: "mineUpdateCheck",
  onUserClick: () => window.browsingContext.topChromeWindow.openAboutDialog(),
});

Preferences.addSetting({
  id: "mineMemorySaver",
  pref: "minebrowser.memory.saver",
});
Preferences.addSetting({
  id: "mineGameAuto",
  pref: "minebrowser.game.auto",
});
Preferences.addSetting({
  id: "mineMemorySleep",
  pref: "minebrowser.memory.sleepMinutes",
  deps: ["mineMemorySaver"],
  disabled: ({ mineMemorySaver }) => mineMemorySaver.value,
  get: value => String(value),
  set: value => parseInt(value, 10) || 0,
});

const options = (prefix, values) =>
  values.map(value => ({
    value: String(value),
    l10nId: `${prefix}-option`,
    l10nArgs: { value },
  }));

SettingGroupManager.registerGroups({
  mineMemory: {
    l10nId: "minememory-prefs-header",
    headingLevel: 2,
    items: [
      {
        id: "mineMemorySleep",
        l10nId: "minememory-prefs-sleep",
        control: "moz-select",
        options: [
          { value: "0", l10nId: "minememory-prefs-sleep-never" },
          ...options("minememory-prefs-sleep", [5, 15, 30, 60, 120]),
        ],
      },
      { id: "mineMemorySaver", l10nId: "minememory-prefs-saver" },
      { id: "mineGameAuto", l10nId: "minememory-prefs-game" },
    ],
  },
  mineUpdates: {
    l10nId: "mineupdate-prefs-header",
    headingLevel: 2,
    items: [
      { id: "mineUpdateAuto", l10nId: "mineupdate-prefs-auto" },
      {
        id: "mineUpdateCheck",
        l10nId: "mineupdate-prefs-check",
        control: "moz-box-button",
      },
    ],
  },
  mineDownloads: {
    l10nId: "minedownloads-prefs-header",
    headingLevel: 2,
    items: [
      { id: "mineDownloadsEnabled", l10nId: "minedownloads-prefs-enabled" },
      { id: "mineMediaButton", l10nId: "minemedia-prefs-button" },
      {
        id: "mineDownloadsConnections",
        l10nId: "minedownloads-prefs-connections",
        control: "moz-select",
        options: options("minedownloads-prefs-connections", [1, 2, 4, 8, 16]),
      },
      {
        id: "mineDownloadsMaxConcurrent",
        l10nId: "minedownloads-prefs-max-concurrent",
        control: "moz-select",
        options: options("minedownloads-prefs-max-concurrent", [1, 2, 3, 4, 5]),
      },
      {
        id: "mineDownloadsSpeedLimit",
        l10nId: "minedownloads-prefs-speed-limit",
        control: "moz-select",
        options: [
          { value: "0", l10nId: "minedownloads-prefs-speed-unlimited" },
          ...[512, 1024, 2048, 5120, 10240].map(kb => ({
            value: String(kb),
            l10nId: "minedownloads-prefs-speed-option",
            l10nArgs: { mb: kb / 1024 },
          })),
        ],
      },
      {
        id: "mineDownloadsMinSize",
        l10nId: "minedownloads-prefs-min-size",
        control: "moz-select",
        options: [
          { value: "0", l10nId: "minedownloads-prefs-min-size-any" },
          ...[1024, 5120, 10240, 51200].map(kb => ({
            value: String(kb),
            l10nId: "minedownloads-prefs-min-size-option",
            l10nArgs: { mb: kb / 1024 },
          })),
        ],
      },
      {
        id: "mineDownloadsExclude",
        l10nId: "minedownloads-prefs-exclude",
        control: "moz-input-text",
      },
      {
        id: "mineDownloadsCategorize",
        l10nId: "minedownloads-prefs-categorize",
      },
      {
        id: "mineDownloadsHideNative",
        l10nId: "minedownloads-prefs-hide-native",
      },
      { id: "mineDownloadsNotify", l10nId: "minedownloads-prefs-notify" },
    ],
  },
});
