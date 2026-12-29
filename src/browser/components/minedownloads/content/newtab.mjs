/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// The new tab page. It runs in the parent process with chrome privileges, so
// titles and addresses from the web only ever go through textContent and href.

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  BrowserUtils: "resource://gre/modules/BrowserUtils.sys.mjs",
  MineDownloadsUI:
    "moz-src:///browser/components/minedownloads/MineDownloadsUI.sys.mjs",
  MineMemory: "moz-src:///browser/components/minedownloads/MineMemory.sys.mjs",
  NewTabUtils: "resource://gre/modules/NewTabUtils.sys.mjs",
});

const MAX_SITES = 10;
const $ = id => document.getElementById(id);
const chromeWindow = window.browsingContext.topChromeWindow;

function greet() {
  const hour = new Date().getHours();
  let part = "evening";
  if (hour >= 5 && hour < 11) {
    part = "morning";
  } else if (hour >= 11 && hour < 18) {
    part = "afternoon";
  }
  document.l10n.setAttributes($("greeting"), `minenewtab-greeting-${part}`);
}

function siteTile({ url, title, label }) {
  const { host } = new URL(url);
  const caption = label || host.replace(/^www\./, "");
  const link = document.createElement("a");
  link.className = "site";
  link.href = url;
  link.title = title || caption;
  const icon = document.createElement("img");
  icon.src = `page-icon:${url}`;
  icon.alt = "";
  const text = document.createElement("span");
  text.textContent = caption;
  link.append(icon, text);
  // A link in a privileged page would load with its principal.
  const openSite = event => {
    event.preventDefault();
    chromeWindow.openLinkIn(url, lazy.BrowserUtils.whereToOpenLink(event), {
      triggeringPrincipal: Services.scriptSecurityManager.createNullPrincipal(
        {}
      ),
    });
  };
  link.addEventListener("click", openSite);
  link.addEventListener(
    "auxclick",
    event => event.button === 1 && openSite(event)
  );
  const item = document.createElement("li");
  item.append(link);
  return item;
}

async function showSites() {
  const links = await lazy.NewTabUtils.activityStreamLinks.getTopSites({
    numItems: MAX_SITES,
  });
  const pinned = lazy.NewTabUtils.pinnedLinks.links.filter(Boolean);
  const seen = new Set();
  const sites = [...pinned, ...links].filter(({ url }) => {
    if (!/^https?:/.test(url) || seen.has(url)) {
      return false;
    }
    seen.add(url);
    return true;
  });
  $("sites").replaceChildren(...sites.slice(0, MAX_SITES).map(siteTile));
}

function showAsleep() {
  const count = lazy.MineMemory.countAsleep();
  $("asleep").hidden = !count;
  document.l10n.setAttributes($("asleep"), "minenewtab-asleep", { count });
}

$("search").addEventListener("click", () => chromeWindow.gURLBar.focus());
$("downloads").addEventListener("click", () =>
  lazy.MineDownloadsUI.openManager(chromeWindow)
);
$("history").addEventListener("click", () =>
  chromeWindow.PlacesCommandHook.showPlacesOrganizer("History")
);
$("settings").addEventListener("click", () => chromeWindow.openPreferences());

greet();
showAsleep();
showSites().catch(console.error);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    greet();
    showAsleep();
  }
});
