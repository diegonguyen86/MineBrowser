/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

// MineDownloads manager page (docs/03 section 7.3). Privileged chrome page.

const { MineDownloadService } = ChromeUtils.importESModule(
  "moz-src:///browser/components/minedownloads/MineDownloadService.sys.mjs"
);
const { MineDownloadUtils: U } = ChromeUtils.importESModule(
  "moz-src:///browser/components/minedownloads/MineDownloadUtils.sys.mjs"
);

const TOPIC = "minedownloads-changed";
const RUNNING = ["active", "queued", "paused"];

const state = { filter: "all", query: "", menuFor: null };
const $ = id => document.getElementById(id);

function currentItems() {
  const opts = { query: state.query };
  if (state.filter === "running") {
    opts.status = RUNNING;
  } else if (state.filter === "completed" || state.filter === "error") {
    opts.status = state.filter;
  } else if (state.filter.startsWith("category:")) {
    opts.category = state.filter.slice("category:".length);
  }
  return MineDownloadService.list(opts);
}

function fileIcon(item) {
  return `moz-icon://.${U.getExtension(item.fileName) || "bin"}?size=16`;
}

function actionButton(l10nId, onClick) {
  const b = document.createElement("button");
  document.l10n.setAttributes(b, l10nId);
  b.addEventListener("click", event => {
    event.stopPropagation();
    onClick();
  });
  return b;
}

function renderRow(item) {
  const tr = document.createElement("tr");
  tr.dataset.id = item.id;
  tr.dataset.status = item.status;

  const name = document.createElement("td");
  name.className = "col-name";
  const icon = document.createElement("img");
  icon.src = fileIcon(item);
  icon.alt = "";
  const label = document.createElement("span");
  label.textContent = item.fileName;
  label.title = item.url;
  name.append(icon, label);
  if (item.error) {
    const err = document.createElement("div");
    err.className = "error";
    err.textContent = item.error.message;
    name.append(err);
  }

  const size = document.createElement("td");
  size.className = "col-size";
  size.textContent = U.formatBytes(item.totalBytes);

  const progressCell = document.createElement("td");
  progressCell.className = "col-progress";
  const progress = document.createElement("progress");
  progress.max = 100;
  let percent = item.status === "completed" ? 100 : 0;
  if (item.totalBytes > 0) {
    percent = (100 * item.completedBytes) / item.totalBytes;
  }
  progress.value = percent;
  const statusText = document.createElement("span");
  document.l10n.setAttributes(
    statusText,
    `minedownloads-status-${item.status}`,
    {
      size: U.formatBytes(item.totalBytes),
    }
  );
  progressCell.append(progress, statusText);

  const speed = document.createElement("td");
  speed.className = "col-speed";
  speed.textContent =
    item.status === "active" ? U.formatSpeed(item.speedBps) : "";

  const eta = document.createElement("td");
  eta.className = "col-eta";
  eta.textContent =
    item.status === "active" ? U.formatEta(item.etaSeconds) : "";

  const date = document.createElement("td");
  date.className = "col-date";
  date.textContent = new Date(item.createdAt).toLocaleString();

  const actions = document.createElement("td");
  actions.className = "col-actions";
  const S = MineDownloadService;
  switch (item.status) {
    case "active":
    case "queued":
      actions.append(
        actionButton("minedownloads-action-pause", () => S.pause(item.id))
      );
      actions.append(
        actionButton("minedownloads-action-cancel", () => S.cancel(item.id))
      );
      break;
    case "paused":
      actions.append(
        actionButton("minedownloads-action-resume", () => S.resume(item.id))
      );
      actions.append(
        actionButton("minedownloads-action-cancel", () => S.cancel(item.id))
      );
      break;
    case "completed":
      actions.append(
        actionButton("minedownloads-action-open", () => S.openFile(item.id))
      );
      actions.append(
        actionButton("minedownloads-action-show", () => S.showInFolder(item.id))
      );
      break;
    case "error":
      actions.append(
        actionButton("minedownloads-action-retry", () => S.retry(item.id))
      );
      break;
  }

  tr.append(name, size, progressCell, speed, eta, date, actions);
  tr.addEventListener(
    "dblclick",
    () => item.status === "completed" && S.openFile(item.id)
  );
  tr.addEventListener("contextmenu", event => openMenu(event, item));
  return tr;
}

function render() {
  const items = currentItems();
  $("rows").replaceChildren(...items.map(renderRow));
  $("empty").hidden = !!items.length;
  const speed = MineDownloadService.list({ status: "active" }).reduce(
    (n, i) => n + i.speedBps,
    0
  );
  $("total-speed").textContent = speed > 0 ? U.formatSpeed(speed) : "";
}

let renderQueued = false;
function scheduleRender() {
  if (!renderQueued) {
    renderQueued = true;
    window.requestAnimationFrame(() => {
      renderQueued = false;
      render();
    });
  }
}

// ---- context menu ----
function openMenu(event, item) {
  event.preventDefault();
  state.menuFor = item.id;
  const menu = $("context-menu");
  const show = (action, visible) =>
    (menu.querySelector(`[data-action="${action}"]`).hidden = !visible);
  show("open", item.status === "completed");
  show("show", true);
  show("copy", true);
  show("retry", item.status === "error");
  show("remove", !RUNNING.includes(item.status));
  show("delete", true);
  menu.hidden = false;
  menu.style.left = `${Math.min(event.clientX, window.innerWidth - menu.offsetWidth - 8)}px`;
  menu.style.top = `${Math.min(event.clientY, window.innerHeight - menu.offsetHeight - 8)}px`;
}

function closeMenu() {
  $("context-menu").hidden = true;
  state.menuFor = null;
}

async function onMenuAction(action) {
  const id = state.menuFor;
  closeMenu();
  if (!id) {
    return;
  }
  const S = MineDownloadService;
  switch (action) {
    case "open":
      S.openFile(id);
      break;
    case "show":
      S.showInFolder(id);
      break;
    case "copy":
      S.copyUrl(id);
      break;
    case "retry":
      await S.retry(id);
      break;
    case "remove":
      await S.remove(id);
      break;
    case "delete":
      await S.cancel(id, { deleteFile: true });
      break;
  }
}

// ---- add links ----
async function addLinks() {
  const lines = $("add-urls")
    .value.split(/\s+/)
    .map(s => s.trim())
    .filter(Boolean);
  const bad = [];
  for (const line of lines) {
    let url;
    try {
      url = new URL(line);
    } catch {
      bad.push(line);
      continue;
    }
    if (!["http:", "https:"].includes(url.protocol)) {
      bad.push(line);
      continue;
    }
    try {
      await MineDownloadService.add({
        url: url.href,
        originAttributes: {},
        headers: MineDownloadService.headersFor(url.href, {}),
      });
    } catch (ex) {
      bad.push(`${line} (${ex.message})`);
    }
  }
  if (bad.length) {
    const [msg] = await document.l10n.formatValues([
      { id: "minedownloads-add-links-invalid", args: { list: bad.join(", ") } },
    ]);
    $("add-error").textContent = msg;
  } else {
    $("add-urls").value = "";
    $("add-box").hidden = true;
  }
}

// ---- wiring ----
const observer = { observe: scheduleRender };

window.addEventListener("DOMContentLoaded", async () => {
  await MineDownloadService.init();
  Services.obs.addObserver(observer, TOPIC);

  for (const button of document.querySelectorAll("#filters button")) {
    button.addEventListener("click", () => {
      document
        .querySelector("#filters .selected")
        ?.classList.remove("selected");
      button.classList.add("selected");
      state.filter = button.dataset.filter;
      render();
    });
  }
  $("search").addEventListener("input", event => {
    state.query = event.target.value;
    render();
  });
  $("pause-all").addEventListener("click", () =>
    MineDownloadService.pauseAll()
  );
  $("resume-all").addEventListener("click", () =>
    MineDownloadService.resumeAll()
  );
  $("add-button").addEventListener("click", () => {
    $("add-box").hidden = false;
    $("add-error").textContent = "";
    $("add-urls").focus();
  });
  $("add-cancel").addEventListener("click", () => ($("add-box").hidden = true));
  $("add-confirm").addEventListener("click", addLinks);

  const limit = $("speed-limit");
  limit.value = String(
    Services.prefs.getIntPref("minebrowser.downloads.speedLimitKBps", 0)
  );
  if (!limit.value) {
    limit.value = "0";
  }
  limit.addEventListener("change", () =>
    MineDownloadService.setGlobalSpeedLimit(Number(limit.value))
  );

  for (const button of document.querySelectorAll("#context-menu button")) {
    button.addEventListener("click", () => onMenuAction(button.dataset.action));
  }
  window.addEventListener("click", closeMenu);
  window.addEventListener("blur", closeMenu);
  window.addEventListener(
    "keydown",
    event => event.key === "Escape" && closeMenu()
  );

  render();
});

window.addEventListener("unload", () =>
  Services.obs.removeObserver(observer, TOPIC)
);
