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
  PlacesUtils: "resource://gre/modules/PlacesUtils.sys.mjs",
});

// Two rows, the "add" tile included.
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

const shortHost = url => new URL(url).host.replace(/^www\./, "");

/**
 * The site's icon, or its first letter until the site was opened once.
 *
 * @param {string} url
 * @param {string} caption
 */
function siteIcon(url, caption) {
  const icon = document.createElement("img");
  icon.src = `page-icon:${url}`;
  icon.alt = "";
  // The tile is what gets dragged.
  icon.draggable = false;
  lazy.PlacesUtils.favicons
    .getFaviconForPage(Services.io.newURI(url))
    .then(found => {
      if (!found) {
        const letter = document.createElement("b");
        letter.className = "letter";
        letter.setAttribute("aria-hidden", "true");
        letter.textContent = [...caption][0].toUpperCase();
        icon.replaceWith(letter);
      }
    })
    .catch(console.error);
  return icon;
}

/** Tile -> the site it shows. The "add" tile has none. */
const siteOf = new WeakMap();

function siteTile(site) {
  const { url, title, label } = site;
  const caption = label || shortHost(url);
  const link = document.createElement("a");
  link.className = "site";
  link.href = url;
  link.title = title || caption;
  const text = document.createElement("span");
  text.textContent = caption;
  link.append(siteIcon(url, caption), text);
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
  const edit = document.createElement("button");
  edit.className = "edit";
  edit.textContent = "⋯";
  document.l10n.setAttributes(edit, "minenewtab-edit-site", { name: caption });
  edit.addEventListener("click", () => openEditor(site));
  const item = document.createElement("li");
  item.append(link, edit);
  siteOf.set(item, site);
  return item;
}

function addTile() {
  const add = document.createElement("button");
  add.className = "site add";
  const plus = document.createElement("b");
  plus.className = "letter";
  plus.setAttribute("aria-hidden", "true");
  plus.textContent = "+";
  const text = document.createElement("span");
  document.l10n.setAttributes(text, "minenewtab-add-site");
  add.append(plus, text);
  add.addEventListener("click", () => openEditor(null));
  const item = document.createElement("li");
  item.append(add);
  return item;
}

/** The site in the dialog; null while adding one. */
let edited = null;

function openEditor(site) {
  edited = site;
  $("site-name").value = site ? site.label || shortHost(site.url) : "";
  $("site-url").value = site?.url ?? "";
  $("site-url").setCustomValidity("");
  $("site-remove").hidden = !site;
  document.l10n.setAttributes(
    $("editor-title"),
    site ? "minenewtab-editor-edit" : "minenewtab-editor-add"
  );
  $("editor").showModal();
  $(site ? "site-name" : "site-url").focus();
}

/**
 * @param {string} text what the user typed, with or without https://
 * @returns {string|null} a web address
 */
function toAddress(text) {
  text = text.trim();
  try {
    const url = new URL(
      /^[a-z][a-z\d+.-]*:\/\//i.test(text) ? text : `https://${text}`
    );
    return /^https?:$/.test(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

async function saveSite() {
  const url = toAddress($("site-url").value);
  if (!url) {
    $("site-url").setCustomValidity(
      await document.l10n.formatValue("minenewtab-editor-bad-address")
    );
    $("site-url").reportValidity();
    return;
  }
  const { pinnedLinks, blockedLinks } = lazy.NewTabUtils;
  const site = { url, label: $("site-name").value.trim() };
  blockedLinks.unblock(site);
  // An edited site keeps its place; a new one goes after the others.
  let index = edited
    ? pinnedLinks.links.findIndex(link => link?.url === edited.url)
    : -1;
  if (edited && edited.url !== url) {
    blockedLinks.block(edited);
  }
  if (index < 0) {
    index = pinnedLinks.links.findIndex(link => !link || link.url === url);
  }
  pinnedLinks.pin(site, index < 0 ? pinnedLinks.links.length : index);
  $("editor").close();
  await showSites();
}

function removeSite() {
  lazy.NewTabUtils.blockedLinks.block(edited);
  $("editor").close();
  return showSites();
}

// ------------------------------------------------------------ drag and drop

/** The tile being dragged. */
let dragged = null;

/**
 * Stores the sites in this order, before any other chosen ones.
 *
 * @param {object[]} sites
 */
function pinInOrder(sites) {
  const { pinnedLinks } = lazy.NewTabUtils;
  const urls = new Set(sites.map(({ url }) => url));
  const rest = pinnedLinks.links.filter(link => link && !urls.has(link.url));
  const links = sites.map(({ url, label, title }) => ({ url, label, title }));
  pinnedLinks.links.splice(0, Infinity, ...links, ...rest);
  pinnedLinks.save();
}

const tiles = () => [...$("sites").children].filter(item => siteOf.has(item));

/**
 * The tile whose place is under the pointer. Layout boxes are used because
 * tiles that are still sliding are somewhere else on the screen.
 *
 * @param {DragEvent} event
 */
function tileAt({ clientX, clientY }) {
  const box = $("sites").getBoundingClientRect();
  const x = clientX - box.left + $("sites").offsetLeft;
  const y = clientY - box.top + $("sites").offsetTop;
  return tiles().find(
    ({ offsetLeft, offsetTop, offsetWidth, offsetHeight }) =>
      x >= offsetLeft &&
      x < offsetLeft + offsetWidth &&
      y >= offsetTop &&
      y < offsetTop + offsetHeight
  );
}

/**
 * Puts the dragged tile at the place of another and lets the rest slide.
 *
 * @param {Element} target
 */
function moveDraggedTo(target) {
  const items = tiles();
  const before = new Map(items.map(i => [i, [i.offsetLeft, i.offsetTop]]));
  if (items.indexOf(dragged) < items.indexOf(target)) {
    target.after(dragged);
  } else {
    target.before(dragged);
  }
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return;
  }
  for (const [item, [oldLeft, oldTop]] of before) {
    const x = oldLeft - item.offsetLeft;
    const y = oldTop - item.offsetTop;
    if (x || y) {
      item.animate(
        { translate: [`${x}px ${y}px`, "0 0"] },
        {
          duration: 160,
          easing: "ease-out",
        }
      );
    }
  }
}

/**
 * A web link dragged here from a page, the address bar or the bookmarks.
 *
 * @param {DragEvent} event
 */
function droppedSite(event) {
  let links = [];
  try {
    links = Services.droppedLinkHandler.dropLinks(event, true);
  } catch {
    // Refused by the security check.
  }
  const url = links[0] && toAddress(links[0].url);
  const label = links[0]?.name?.trim();
  return url && { url, label: label && label !== links[0].url ? label : "" };
}

const isLinkDrag = event =>
  !dragged &&
  !$("editor").open &&
  event.target.closest?.("main") &&
  Services.droppedLinkHandler.canDropLink(event, true);

document.addEventListener("dragstart", event => {
  const item = event.target.closest?.("#sites li");
  if (!item || !siteOf.has(item)) {
    return;
  }
  dragged = item;
  event.dataTransfer.effectAllowed = "copyLinkMove";
  // The picture that follows the pointer is taken before the tile fades.
  requestAnimationFrame(() => dragged?.classList.add("dragged"));
});

document.addEventListener("dragover", event => {
  if (dragged) {
    // Everywhere on the page, or a near miss would open the site.
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    const target = tileAt(event);
    if (target && target !== dragged) {
      moveDraggedTo(target);
    }
  } else if (isLinkDrag(event)) {
    event.preventDefault();
    event.dataTransfer.dropEffect = "link";
    $("sites").classList.add("drop");
  } else {
    $("sites").classList.remove("drop");
  }
});

document.addEventListener("dragleave", event => {
  if (!event.relatedTarget) {
    $("sites").classList.remove("drop");
  }
});

document.addEventListener("drop", event => {
  $("sites").classList.remove("drop");
  if (dragged) {
    event.preventDefault();
    const items = tiles();
    const { pinnedLinks } = lazy.NewTabUtils;
    // The sites after the last chosen one still follow the user's habits.
    const last = items.findLastIndex(
      item => item === dragged || pinnedLinks.isPinned(siteOf.get(item))
    );
    pinInOrder(items.slice(0, last + 1).map(item => siteOf.get(item)));
  } else if (isLinkDrag(event)) {
    event.preventDefault();
    const site = droppedSite(event);
    if (!site) {
      return;
    }
    lazy.NewTabUtils.blockedLinks.unblock(site);
    const chosen = lazy.NewTabUtils.pinnedLinks.links.filter(
      link => link && link.url !== site.url
    );
    pinInOrder([...chosen.slice(0, MAX_SITES - 1), site]);
    showSites().catch(console.error);
  }
});

// Also after Escape, when the old order comes back.
document.addEventListener("dragend", () => {
  if (dragged) {
    dragged = null;
    showSites().catch(console.error);
  }
});

async function showSites() {
  const links = await lazy.NewTabUtils.activityStreamLinks.getTopSites({
    numItems: MAX_SITES,
  });
  const pinned = lazy.NewTabUtils.pinnedLinks.links.filter(Boolean);
  const isWeb = ({ url }) => /^https?:/.test(url);
  const chosen = pinned.filter(isWeb).slice(0, MAX_SITES);
  // One tile per site is enough for those the user did not choose.
  const hosts = new Set(chosen.map(({ url }) => shortHost(url)));
  const often = links.filter(
    link => isWeb(link) && !hosts.has(shortHost(link.url))
  );
  const items = [...chosen, ...often]
    .slice(0, Math.max(chosen.length, MAX_SITES - 1))
    .map(siteTile);
  if (items.length < MAX_SITES) {
    items.push(addTile());
  }
  // A drag that started meanwhile ends with a new call.
  if (!dragged) {
    $("sites").replaceChildren(...items);
  }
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
$("editor-form").addEventListener("submit", event => {
  event.preventDefault();
  saveSite().catch(console.error);
});
$("site-url").addEventListener("input", event =>
  event.target.setCustomValidity("")
);
$("site-remove").addEventListener("click", () =>
  removeSite().catch(console.error)
);
$("site-cancel").addEventListener("click", () => $("editor").close());

greet();
showAsleep();
showSites().catch(console.error);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    greet();
    showAsleep();
    showSites().catch(console.error);
  }
});
