/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// This file contains branding-specific prefs.

pref("startup.homepage_override_url", "");
pref("startup.homepage_welcome_url", "");
pref("startup.homepage_welcome_url.additional", "");
// Vietnamese unless the user picks another language in the settings. A build
// without it shows English.
pref("intl.locale.requested", "vi");
// The time interval between checks for a new version (in seconds)
pref("app.update.interval", 86400); // 24 hours
// Give the user x seconds to react before showing the big UI. default=24 hours
pref("app.update.promptWaitTime", 86400);
// URL user can browse to manually if for some reason all update installation
// attempts fail.
pref("app.update.url.manual", "https://github.com/diegonguyen86/MineBrowser/releases/latest");
// A default value for the "More information about this update" link
// supplied in the "An update is available" page of the update wizard.
pref("app.update.url.details", "https://github.com/diegonguyen86/MineBrowser/releases/latest");

// The number of days a binary is permitted to be old
// without checking for an update.  This assumes that
// app.update.checkInstallTime is true.
pref("app.update.checkInstallTime.days", 2);

// Give the user x seconds to reboot before showing a badge on the hamburger
// button. default=immediately
pref("app.update.badgeWaitTime", 0);

// Number of usages of the web console.
// If this is less than 5, then pasting code into the web console is disabled
pref("devtools.selfxss.count", 5);

// ===================================================================
// MineBrowser defaults (T1.2). Tệp này nạp SAU firefox.js (Preferences.cpp
// nạp defaults/preferences theo thứ tự ngược bảng chữ cái) nên ghi đè được.
// Mỗi pref đã được xác minh tồn tại trong Firefox 153 — xem reports/T1.2.md.
// ===================================================================

// --- Telemetry & thu thập dữ liệu: tắt ---
pref("datareporting.healthreport.uploadEnabled", false);
pref("datareporting.policy.dataSubmissionEnabled", false);
pref("toolkit.telemetry.enabled", false);
pref("toolkit.telemetry.unified", false);
pref("toolkit.telemetry.archive.enabled", false);
pref("app.shield.optoutstudies.enabled", false);
pref("app.normandy.enabled", false);
pref("browser.discovery.enabled", false);
pref("browser.newtabpage.activity-stream.telemetry", false);
pref("breakpad.reportURL", "");
pref("browser.tabs.crashReporting.sendReport", false);

// --- Bỏ nội dung tài trợ / gợi ý ---
pref("browser.newtabpage.activity-stream.showSponsored", false);
pref("browser.newtabpage.activity-stream.showSponsoredTopSites", false);
pref("browser.newtabpage.activity-stream.feeds.section.topstories", false);
pref("browser.urlbar.suggest.quicksuggest.sponsored", false);
pref("browser.urlbar.suggest.quicksuggest.nonsponsored", false);
pref("extensions.htmlaboutaddons.recommendations.enabled", false);

// --- Mạng ---
pref("network.http.max-connections", 1800);
pref("network.http.max-persistent-connections-per-server", 10);
pref("network.http.speculative-parallel-limit", 20);

// --- Bộ nhớ, đĩa ---
pref("browser.cache.disk.capacity", 1048576);   // KB = 1 GB
pref("browser.tabs.unloadOnLowMemory", true);
pref("browser.sessionstore.interval", 60000);   // ms
// Thẻ không xem trong N phút thì ngủ (MineMemory.sys.mjs); 0 = không bao giờ.
pref("minebrowser.memory.sleepMinutes", 15);
pref("minebrowser.memory.saver", false);
// Give memory and CPU time to a full screen game (MineGame.sys.mjs).
pref("minebrowser.game.auto", true);
pref("dom.ipc.processPrelaunch.fission.number", 1);

// --- Giao diện ---
// Kiểu bo tròn sẵn có của Gecko, MineBrowserShell tô màu. Trang thẻ mới là
// trang riêng (bản vá 0104), không dùng Activity Stream của Mozilla.
pref("browser.nova.enabled", true);
pref("browser.newtab.preload", false);
pref("browser.startup.homepage.abouthome_cache.enabled", false);
pref("browser.topsites.component.enabled", true);
pref("browser.ml.chat.enabled", false);
pref("browser.ml.linkPreview.enabled", false);
pref("browser.tabs.groups.smart.enabled", false);
// Mục Cài đặt chỉ dành cho Firefox: AI, Firefox Labs, quảng bá Mozilla.
pref("browser.preferences.aiControls", false);
pref("browser.preferences.experimental.hidden", true);
pref("browser.preferences.moreFromMozilla", false);
pref("browser.settings-redesign.promo.dismissed", true);

// --- MineDownloads (docs/03 mục 8) ---
pref("minebrowser.downloads.enabled", true);
pref("minebrowser.downloads.connections", 8);
pref("minebrowser.downloads.fileAllocation", "trunc");
pref("minebrowser.downloads.maxConcurrent", 3);
pref("minebrowser.downloads.speedLimitKBps", 0);
pref("minebrowser.downloads.minSizeKB", 1024);
pref("minebrowser.downloads.askWhereToSave", false);
pref("minebrowser.downloads.categorize", true);
pref("minebrowser.downloads.excludeExtensions", "pdf,xpi,json,txt");
pref("minebrowser.downloads.hideNativeButton", true);
pref("minebrowser.downloads.showCompletedNotification", true);
pref("minebrowser.downloads.loglevel", "Warn");
pref("minebrowser.mediaSniffer.enabled", true);
// The Download bar over videos: shown, and its place in thousandths of the video.
pref("minebrowser.media.button", true);
pref("minebrowser.media.buttonX", 1000);
pref("minebrowser.media.buttonY", 0);
pref("minebrowser.mediaSniffer.minVideoSizePx", 200);
pref("minebrowser.torrent.enabled", false);

// --- Phiên bản và cập nhật (MineUpdater.sys.mjs) ---
// Phiên bản Firefox + số lần phát hành của MineBrowser. Tăng số này trước khi
// chạy scripts\release.ps1; tag trên GitHub là "v" + số này.
pref("minebrowser.version", "153.8.0.7");
pref("minebrowser.update.auto", true);
pref("minebrowser.update.url", "https://api.github.com/repos/diegonguyen86/MineBrowser/releases/latest");
