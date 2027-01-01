/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

const MAX_CONTROLS = 20;
const MIN_WIDTH = 200;
const MIN_HEIGHT = 120;
const HIDE_DELAY_MS = 1500;
const STATUS_MS = 6000;
// Space between the bar and the edges of its video, and the width of its list.
const MARGIN = 12;
const WRAPPER_WIDTH = 260;
// The pointer has to move this far before a press becomes a drag.
const DRAG_PX = 5;
const PREF_SHOWN = "minebrowser.media.button";
// Where the bar sits in the free space of the video, in thousandths.
const PREF_X = "minebrowser.media.buttonX";
const PREF_Y = "minebrowser.media.buttonY";
const HIDDEN_PERMISSION = "minemedia-button";
// How far to look for a video's id in the data of a React page.
const MAX_COMPONENTS = 80;
const MAX_PROPS = 300;
const MAX_IDS = 200;
const SVG_NS = "http://www.w3.org/2000/svg";

const BAR_STYLE =
  "display:inline-flex;align-items:stretch;border-radius:999px;overflow:hidden;" +
  "box-shadow:0 2px 10px rgba(30,24,52,.45);border:1px solid #C9B8F2;";
const MAIN_STYLE =
  "display:inline-flex;align-items:center;gap:6px;font:600 13px system-ui,sans-serif;" +
  "padding:7px 12px;border:0;background:#3E3560;color:#FFF7F0;cursor:pointer;white-space:nowrap;";
const QUALITY_STYLE =
  "font:600 13px system-ui,sans-serif;padding:7px 10px;border:0;" +
  "border-inline-start:1px solid #6B6190;background:#4A4282;color:#FFF7F0;cursor:pointer;";
const ITEM_STYLE =
  "display:flex;justify-content:space-between;gap:16px;width:100%;text-align:start;" +
  "font:13px system-ui,sans-serif;padding:7px 12px;border:0;border-radius:10px;" +
  "background:transparent;color:#3E3560;cursor:pointer;";

/**
 * @param {number} bytes
 * @returns {string} "12.3 MB", or "" when unknown
 */
function formatSize(bytes) {
  if (!(bytes > 0)) {
    return "";
  }
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value.toFixed(value >= 100 ? 0 : 1)} ${units[unit]}`;
}

/**
 * "Download" bar over the videos of one document: [⬇ Download][1080p ▾].
 *
 * Videos are found three ways (see MineMediaSniffer): media events, one
 * querySelectorAll at DOMContentLoaded, and a scan request when the network
 * sniffer sees media for this frame. The bar shows while the pointer is over
 * a video; the qualities are read in the background the first time it shows.
 *
 * Controls live in the document's AnonymousContent layer: page scripts cannot
 * see, style, click or remove them, and they never change the page's DOM or
 * layout. Window listeners exist only while at least one video is tracked.
 */
export class MineMediaChild extends JSWindowActorChild {
  #entries = new Map();
  #content = null;
  #resize = null;
  #frame = null;
  #listening = false;
  #labels = null;
  #retries = 0;
  /** MineMedia:HasVideo was sent (lights the toolbar button). */
  #reported = false;
  /** Last pointer position in this document (client coordinates). */
  #pointer = null;

  receiveMessage(message) {
    if (message.name === "MineMedia:Scan") {
      this.#scan();
    } else if (message.name === "MineMedia:ShowButton") {
      for (const entry of this.#entries.values()) {
        entry.hiddenUrl = null;
      }
      this.#schedule();
    } else if (message.name === "MineMedia:YouTubeId") {
      // For the toolbar panel: the largest video is the one being watched.
      const area = video => video.clientWidth * video.clientHeight;
      const [video] = [...this.#entries.keys()].sort(
        (a, b) => area(b) - area(a)
      );
      return video ? this.#youTubeId(video) : "";
    } else if (message.name === "MineMedia:Player") {
      return this.#player(message.data?.source);
    }
    return undefined;
  }

  #scan() {
    for (const video of this.document?.querySelectorAll("video") ?? []) {
      this.#track(video);
    }
    this.#schedule();
  }

  handleEvent(event) {
    if (event.type === "mousemove") {
      this.#pointer = { x: event.clientX, y: event.clientY };
      // A quick move leaves the bar before the bar hears of it.
      for (const [video, entry] of this.#entries) {
        this.#dragMove(event, video, entry);
      }
      this.#schedule();
      return;
    }
    if (event.type === "mouseup") {
      for (const entry of this.#entries.values()) {
        this.#dragEnd(entry);
      }
      return;
    }
    if (event.type === "DOMContentLoaded") {
      if (event.target === this.document) {
        this.#scan();
      }
      return;
    }
    const target = event.target;
    if (
      ["loadstart", "loadedmetadata", "emptied", "encrypted"].includes(
        event.type
      ) &&
      target?.localName === "video" &&
      target.namespaceURI === "http://www.w3.org/1999/xhtml"
    ) {
      this.#track(target);
      const entry = this.#entries.get(target);
      if (entry && event.type === "encrypted") {
        entry.encrypted = true;
      }
    }
    this.#schedule();
  }

  #track(video) {
    if (this.#entries.has(video) || this.#entries.size >= MAX_CONTROLS) {
      return;
    }
    const doc = this.document;
    if (!this.#content) {
      try {
        this.#content = doc.insertAnonymousContent();
      } catch {
        // Documents without a frame (not laid out yet) cannot host anonymous
        // content. A video that fails or comes from cache may fire no other
        // media event, so retry for a few seconds.
        if (this.#retries++ < 30) {
          this.contentWindow?.setTimeout(() => {
            if (video.isConnected) {
              this.#track(video);
              this.#schedule();
            }
          }, 100);
        }
        return;
      }
      this.#labels = new Localization(["browser/minedownloads.ftl"], true);
      this.#resize = new this.contentWindow.ResizeObserver(() =>
        this.#schedule()
      );
    }
    const wrapper = doc.createElement("div");
    wrapper.style.cssText =
      "position:fixed;display:none;flex-direction:column;gap:6px;pointer-events:auto;" +
      `z-index:1;width:${WRAPPER_WIDTH}px;font:13px system-ui,sans-serif;`;
    const bar = doc.createElement("div");
    bar.style.cssText = BAR_STYLE;
    const main = doc.createElement("button");
    main.type = "button";
    main.style.cssText = MAIN_STYLE;
    const icon = doc.createElementNS(SVG_NS, "svg");
    icon.setAttribute("viewBox", "0 0 16 16");
    icon.setAttribute("width", "14");
    icon.setAttribute("height", "14");
    icon.setAttribute("aria-hidden", "true");
    const path = doc.createElementNS(SVG_NS, "path");
    path.setAttribute("d", "M8 2v8M4.5 7 8 10.5 11.5 7M3 13.5h10");
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-width", "1.8");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
    icon.append(path);
    const mainLabel = doc.createElement("span");
    mainLabel.textContent = this.#labels.formatValueSync("minemedia-download");
    main.append(icon, mainLabel);
    const quality = doc.createElement("button");
    quality.type = "button";
    quality.style.cssText = QUALITY_STYLE;
    quality.textContent = "…";
    quality.setAttribute("aria-haspopup", "true");
    quality.setAttribute("aria-expanded", "false");
    quality.setAttribute(
      "aria-label",
      this.#labels.formatValueSync("minemedia-quality-button")
    );
    const hide = doc.createElement("button");
    hide.type = "button";
    hide.style.cssText = QUALITY_STYLE;
    hide.textContent = "✕";
    hide.setAttribute("aria-haspopup", "true");
    hide.setAttribute(
      "aria-label",
      this.#labels.formatValueSync("minemedia-hide-button")
    );
    bar.append(main, quality, hide);
    const menu = doc.createElement("div");
    menu.setAttribute("role", "group");
    menu.style.cssText =
      "display:none;padding:6px;border-radius:14px;background:#FFF7F0;" +
      "box-shadow:0 6px 24px rgba(30,24,52,.35);text-align:start;";
    const status = doc.createElement("div");
    status.setAttribute("role", "status");
    status.style.cssText =
      "display:none;padding:6px 10px;border-radius:10px;background:#3E3560;" +
      "color:#FFF7F0;text-align:start;";
    wrapper.append(bar, menu, status);
    this.#content.root.append(wrapper);
    const entry = {
      wrapper,
      bar,
      main,
      mainLabel,
      quality,
      hide,
      menu,
      status,
      url: null,
      width: 0,
      encrypted: false,
      youTubeId: "",
      hoverUntil: 0,
      statusUntil: 0,
      // {key, state: "pending"|"done", choices, status, message}
      probe: null,
      wantStart: false,
      // The source for which the user hid the bar.
      hiddenUrl: null,
      // {x, y, left, top, moved} while the bar is pressed
      drag: null,
      // The click that ends a drag is not a click on a button.
      ignoreClick: false,
    };
    this.#entries.set(video, entry);
    this.#resize.observe(video);
    // Found before layout settled (DOMContentLoaded, scan): look again, since
    // a static page may never scroll, resize or fire another media event.
    for (const delay of [250, 1000, 3000]) {
      this.contentWindow.setTimeout(() => this.#schedule(), delay);
    }
    main.addEventListener("click", event => {
      if (this.#acceptClick(event, video, entry)) {
        this.#onMain(entry);
      }
    });
    quality.addEventListener("click", event => {
      if (this.#acceptClick(event, video, entry)) {
        this.#onQuality(entry);
      }
    });
    hide.addEventListener("click", event => {
      if (this.#acceptClick(event, video, entry)) {
        this.#onHide(entry);
      }
    });
    bar.addEventListener("pointerdown", event => this.#dragStart(event, entry));
    bar.addEventListener("pointermove", event =>
      this.#dragMove(event, video, entry)
    );
    for (const type of ["pointerup", "pointercancel"]) {
      bar.addEventListener(type, () => this.#dragEnd(entry));
    }
    wrapper.addEventListener("mouseenter", () => {
      entry.hoverUntil = Infinity;
    });
    wrapper.addEventListener("mouseleave", () => {
      entry.hoverUntil = Date.now() + HIDE_DELAY_MS;
      this.#later(HIDE_DELAY_MS + 50);
    });
  }

  #later(ms) {
    this.contentWindow?.setTimeout(() => this.#schedule(), ms);
  }

  #acceptClick(event, video, entry) {
    if (!event.isTrusted || video.mediaKeys || entry.encrypted) {
      return false;
    }
    event.preventDefault();
    event.stopPropagation();
    if (entry.ignoreClick) {
      entry.ignoreClick = false;
      return false;
    }
    return true;
  }

  #dragStart(event, entry) {
    entry.ignoreClick = false;
    if (!event.isTrusted || event.button !== 0) {
      return;
    }
    const { left, top } = entry.bar.getBoundingClientRect();
    entry.drag = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      left,
      top,
      moved: false,
    };
  }

  #dragMove(event, video, entry) {
    const { drag } = entry;
    if (!drag) {
      return;
    }
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < DRAG_PX) {
        return;
      }
      drag.moved = true;
      // Only now: a captured pointer would take the click from the buttons.
      entry.bar.setPointerCapture(drag.pointerId);
      this.#closeMenu(entry);
    }
    const area = this.#freeArea(video, entry);
    const part = (start, size) =>
      size > 0 ? Math.min(1, Math.max(0, start / size)) : 0;
    drag.at = {
      x: part(drag.left + dx - area.left, area.width),
      y: part(drag.top + dy - area.top, area.height),
    };
    this.#schedule();
  }

  #dragEnd(entry) {
    const { drag } = entry;
    entry.drag = null;
    if (drag?.at) {
      entry.ignoreClick = true;
      // Shown there until the new place comes back from the parent process.
      entry.at = drag.at;
      this.sendAsyncMessage("MineMedia:MoveButton", drag.at);
      this.#schedule();
    }
  }

  /**
   * Where the bar's top left corner can be.
   *
   * @param {HTMLVideoElement} video
   * @param {object} entry
   */
  #freeArea(video, entry) {
    const rect = video.getBoundingClientRect();
    const bar = entry.bar.getBoundingClientRect();
    return {
      left: rect.left + MARGIN,
      top: rect.top + MARGIN,
      width: rect.width - 2 * MARGIN - bar.width,
      height: rect.height - 2 * MARGIN - bar.height,
      bar,
    };
  }

  /**
   * Puts the bar where the user left it, with its list on the roomier side.
   *
   * @param {HTMLVideoElement} video
   * @param {object} entry
   * @param {number} viewWidth
   */
  #place(video, entry, viewWidth) {
    const at = entry.drag?.at ??
      entry.at ?? {
        x: Services.prefs.getIntPref(PREF_X, 1000) / 1000,
        y: Services.prefs.getIntPref(PREF_Y, 0) / 1000,
      };
    const { style } = entry.wrapper;
    const atEnd = at.x >= 0.5;
    const atBottom = at.y > 0.5;
    entry.bar.style.alignSelf = atEnd ? "flex-end" : "flex-start";
    style.flexDirection = atBottom ? "column-reverse" : "column";
    const { left, top, width, height, bar } = this.#freeArea(video, entry);
    const barLeft = left + at.x * width;
    const barTop = top + at.y * Math.max(0, height);
    const wrapperLeft = atEnd ? barLeft + bar.width - WRAPPER_WIDTH : barLeft;
    const wrapperTop = atBottom
      ? barTop + bar.height - entry.wrapper.getBoundingClientRect().height
      : barTop;
    style.left = `${Math.max(8, Math.min(wrapperLeft, viewWidth - WRAPPER_WIDTH - MARGIN))}px`;
    style.top = `${Math.max(8, wrapperTop)}px`;
  }

  /** The user does not want the bar on this site, or anywhere. */
  #isHidden() {
    return (
      !Services.prefs.getBoolPref(PREF_SHOWN, true) ||
      Services.perms.testPermissionFromPrincipal(
        this.document.nodePrincipal,
        HIDDEN_PERMISSION
      ) === Services.perms.DENY_ACTION
    );
  }

  #onHide(entry) {
    if (entry.menu.dataset.kind === "hide") {
      this.#closeMenu(entry);
      return;
    }
    this.#setStatus(entry, "");
    this.#openMenu(
      entry,
      "hide",
      ["video", "site", "always"].map(where => ({
        text: this.#labels.formatValueSync(`minemedia-hide-${where}`),
        run: () => this.#hide(entry, where),
      }))
    );
  }

  #hide(entry, where) {
    this.#closeMenu(entry);
    entry.hiddenUrl = entry.url;
    if (where !== "video") {
      this.sendAsyncMessage("MineMedia:HideButton", { where });
    }
    this.#schedule();
  }

  /**
   * YouTube plays videos away from their own page: in the mini player and in
   * the previews of a list. Only the player knows which video it is; links
   * around it lead to other videos.
   *
   * @param {HTMLVideoElement} video
   * @returns {string} the video's id, or ""
   */
  #youTubeId(video) {
    const { hostname } = this.contentWindow.location;
    if (!/(^|\.)youtube\.com$/.test(hostname)) {
      return "";
    }
    try {
      const player = video.closest(".html5-video-player");
      const id = Cu.waiveXrays(player).getVideoData().video_id;
      return typeof id === "string" && /^[\w-]{11}$/.test(id) ? id : "";
    } catch {
      return "";
    }
  }

  /**
   * What a Facebook or Instagram player says about its video. Their pages are
   * made with React, which keeps the data of every component on the elements.
   *
   * @param {string} source the video's source, "" for the largest video
   * @returns {?{ids: string[], duration: number}} every id in the components
   *   around the video, the closest first
   */
  #player(source) {
    const area = v => v.clientWidth * v.clientHeight;
    const all = [...this.#entries.keys()].sort((a, b) => area(b) - area(a));
    const video = source
      ? all.find(v => (v.currentSrc || v.src) === source)
      : all[0];
    if (!video) {
      return null;
    }
    const ids = new Set();
    try {
      const raw = Cu.waiveXrays(video);
      const key = Object.getOwnPropertyNames(raw).find(k =>
        k.startsWith("__reactFiber$")
      );
      let fiber = key && raw[key];
      for (let i = 0; fiber && i < MAX_COMPONENTS; i++, fiber = fiber.return) {
        this.#collectIds(fiber.memoizedProps, ids);
      }
    } catch {
      // Not what we expect: the length may still tell the video.
    }
    return { ids: [...ids], duration: video.duration };
  }

  /**
   * @param {object} props of one component
   * @param {Set<string>} ids
   */
  #collectIds(props, ids) {
    let level = [props];
    for (let depth = 0, seen = 0; depth < 3; depth++) {
      const next = [];
      for (const object of level) {
        if (!object || typeof object !== "object" || Node.isInstance(object)) {
          continue;
        }
        for (const name of Object.getOwnPropertyNames(object)) {
          if (++seen > MAX_PROPS || ids.size >= MAX_IDS) {
            return;
          }
          // "children" are other components, "_owner" leads to all of them.
          if (name === "children" || name === "_owner") {
            continue;
          }
          const value = object[name];
          if (typeof value === "string" && /^\d{8,25}$/.test(value)) {
            ids.add(value);
          } else if (typeof value === "object") {
            next.push(value);
          }
        }
      }
      level = next;
    }
  }

  /**
   * What a probe answers for: the page and the element's source.
   *
   * @param {object} entry
   */
  #probeKey(entry) {
    return `${this.document.documentURI}\n${entry.url ?? ""}\n${entry.youTubeId}`;
  }

  #mediaUrl(entry) {
    return /^https?:/i.test(entry.url ?? "") ? entry.url : "";
  }

  /**
   * Reads the qualities in the background the first time the bar shows for
   * this page + source, so they are ready when the user opens the list.
   *
   * @param {object} entry
   */
  async #ensureProbe(entry) {
    const key = this.#probeKey(entry);
    if (entry.probe?.key === key) {
      return;
    }
    const probe = {
      key,
      state: "pending",
      choices: [],
      status: "",
      message: "",
    };
    entry.probe = probe;
    this.#renderQuality(entry);
    let result = null;
    try {
      result = await this.sendQuery("MineMedia:Probe", {
        url: this.#mediaUrl(entry),
        youTubeId: entry.youTubeId,
        source: entry.url,
      });
    } catch {}
    if (entry.probe !== probe || !entry.wrapper.isConnected) {
      return;
    }
    probe.state = "done";
    probe.status = result?.status ?? "failed";
    probe.message = String(result?.message ?? "").slice(0, 200);
    probe.choices = probe.status === "choices" ? result.choices : [];
    this.#renderQuality(entry);
    if (entry.wantStart) {
      entry.wantStart = false;
      this.#onMain(entry);
    }
  }

  /**
   * The choice the main button downloads: up to 1080p, else the best one.
   *
   * @param {object[]} choices
   */
  #defaultChoice(choices) {
    const videos = choices.filter(c => !c.audioOnly && c.height > 0);
    return (
      videos.find(c => c.height <= 1080) ??
      videos[0] ??
      choices.find(c => !c.audioOnly) ??
      choices[0] ??
      null
    );
  }

  #choiceLabel(choice, short = false) {
    if (choice.height > 0 && !choice.audioOnly) {
      return short
        ? `${choice.height}p`
        : this.#labels.formatValueSync("minemedia-choice-video", {
            height: String(choice.height),
          });
    }
    let id = short ? "minemedia-short-best" : "minemedia-choice-best";
    if (choice.id === "direct") {
      id = short ? "minemedia-short-direct" : "minemedia-choice-direct";
    } else if (choice.audioOnly) {
      id = short ? "minemedia-short-audio" : "minemedia-choice-audio";
    } else if (choice.kind) {
      if (short) {
        return String(choice.kind);
      }
      id = "minemedia-choice-stream";
    }
    return this.#labels.formatValueSync(id, { kind: choice.kind ?? "" });
  }

  #renderQuality(entry) {
    const probe = entry.probe;
    let text = "…";
    if (probe?.state === "done") {
      const choice = this.#defaultChoice(probe.choices);
      text = choice ? `${this.#choiceLabel(choice, true)} ▾` : "!";
    }
    entry.quality.textContent = text;
  }

  #setStatus(entry, text) {
    entry.status.textContent = text;
    entry.status.style.display = text ? "block" : "none";
    entry.statusUntil = text ? Date.now() + STATUS_MS : 0;
    if (text) {
      this.#later(STATUS_MS + 50);
    }
    this.#schedule();
  }

  #probeError(entry) {
    const probe = entry.probe;
    const status = probe?.status || "failed";
    if (status === "error" && probe.message) {
      return this.#labels.formatValueSync("minemedia-error", {
        message: probe.message,
      });
    }
    return this.#labels.formatValueSync(`minemedia-${status}`);
  }

  #onMain(entry) {
    this.#closeMenu(entry);
    const probe = entry.probe;
    if (
      !probe ||
      probe.key !== this.#probeKey(entry) ||
      probe.state === "pending"
    ) {
      entry.wantStart = true;
      this.#setStatus(entry, this.#labels.formatValueSync("minemedia-probing"));
      this.#ensureProbe(entry);
      return;
    }
    const choice = this.#defaultChoice(probe.choices);
    if (!choice) {
      this.#setStatus(entry, this.#probeError(entry));
      return;
    }
    this.#start(entry, choice.id);
  }

  #onQuality(entry) {
    if (entry.menu.dataset.kind === "quality") {
      this.#closeMenu(entry);
      return;
    }
    const probe = entry.probe;
    if (
      !probe ||
      probe.key !== this.#probeKey(entry) ||
      probe.state === "pending"
    ) {
      this.#setStatus(entry, this.#labels.formatValueSync("minemedia-probing"));
      this.#ensureProbe(entry);
      return;
    }
    if (!probe.choices.length) {
      this.#setStatus(entry, this.#probeError(entry));
      return;
    }
    this.#setStatus(entry, "");
    this.#openMenu(
      entry,
      "quality",
      probe.choices.map(choice => ({
        text: this.#choiceLabel(choice),
        note: formatSize(choice.size),
        run: () => this.#start(entry, choice.id),
      }))
    );
  }

  /**
   * @param {object} entry
   * @param {string} kind "quality" or "hide"
   * @param {Array<{text: string, note: string, run: Function}>} items
   */
  #openMenu(entry, kind, items) {
    const doc = this.document;
    this.#closeMenu(entry);
    for (const { text, note, run } of items) {
      const item = doc.createElement("button");
      item.type = "button";
      item.style.cssText = ITEM_STYLE;
      const name = doc.createElement("span");
      name.textContent = text;
      item.append(name);
      if (note) {
        const small = doc.createElement("span");
        small.style.cssText = "color:#6B6190;white-space:nowrap;";
        small.textContent = note;
        item.append(small);
      }
      item.addEventListener("mouseenter", () => {
        item.style.background = "#EDE6FB";
      });
      item.addEventListener("mouseleave", () => {
        item.style.background = "transparent";
      });
      item.addEventListener("click", event => {
        if (!event.isTrusted) {
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        run();
      });
      entry.menu.append(item);
    }
    entry.menu.style.display = "block";
    entry.menu.dataset.kind = kind;
    entry.quality.setAttribute("aria-expanded", String(kind === "quality"));
    entry.hide.setAttribute("aria-expanded", String(kind === "hide"));
    this.#schedule();
  }

  #closeMenu(entry) {
    entry.menu.style.display = "none";
    entry.menu.replaceChildren();
    delete entry.menu.dataset.kind;
    entry.quality.setAttribute("aria-expanded", "false");
    entry.hide.setAttribute("aria-expanded", "false");
  }

  async #start(entry, choiceId) {
    this.#closeMenu(entry);
    let result = null;
    try {
      result = await this.sendQuery("MineMedia:Start", {
        url: this.#mediaUrl(entry),
        choiceId,
      });
    } catch {}
    if (!entry.wrapper.isConnected) {
      return;
    }
    const status = result?.status ?? "failed";
    this.#setStatus(
      entry,
      status === "error" && result.message
        ? this.#labels.formatValueSync("minemedia-error", {
            message: String(result.message).slice(0, 200),
          })
        : this.#labels.formatValueSync(`minemedia-${status}`)
    );
  }

  #schedule() {
    if (this.#frame !== null || !this.#entries.size) {
      return;
    }
    const win = this.contentWindow;
    // rAF stops while the window is hidden or covered; a timer makes sure
    // the bar still follows state changes (probe result, messages).
    const run = () => {
      if (this.#frame === null) {
        return;
      }
      win.cancelAnimationFrame(this.#frame.raf);
      win.clearTimeout(this.#frame.timer);
      this.#frame = null;
      this.#update();
    };
    this.#frame = {
      raf: win.requestAnimationFrame(run),
      timer: win.setTimeout(run, 100),
    };
  }

  #update() {
    const win = this.contentWindow;
    const now = Date.now();
    // A minimized or covered window may report a 0x0 viewport.
    const root = this.document.documentElement;
    const viewWidth = win.innerWidth || root?.clientWidth || Infinity;
    const viewHeight = win.innerHeight || root?.clientHeight || Infinity;
    const hidden = this.#isHidden();
    for (const [video, entry] of this.#entries) {
      if (!video.isConnected) {
        entry.wrapper.remove();
        this.#resize.unobserve(video);
        this.#entries.delete(video);
        continue;
      }
      const url = video.currentSrc || video.src;
      // Any source counts, blob: (MSE) included: yt-dlp reads the page, not
      // the element. DRM (EME) media is never offered.
      const supported =
        /^(https?|blob):/i.test(url) && !video.mediaKeys && !entry.encrypted;
      const rect = video.getBoundingClientRect();
      const onScreen =
        supported &&
        rect.width >= MIN_WIDTH &&
        rect.height >= MIN_HEIGHT &&
        rect.bottom > 0 &&
        rect.right > 0 &&
        rect.top < viewHeight &&
        rect.left < viewWidth;
      const p = this.#pointer;
      if (
        p &&
        p.x >= rect.left &&
        p.x <= rect.right &&
        p.y >= rect.top &&
        p.y <= rect.bottom
      ) {
        entry.hoverUntil = Math.max(entry.hoverUntil, now + HIDE_DELAY_MS);
        this.#later(HIDE_DELAY_MS + 50);
      }
      if (entry.statusUntil && entry.statusUntil <= now && !entry.wantStart) {
        entry.status.style.display = "none";
        entry.statusUntil = 0;
      }
      // Like a player's own controls: shown while the pointer is over the
      // video or the bar, or while a list or a message is open.
      const visible =
        onScreen &&
        !hidden &&
        entry.hiddenUrl !== url &&
        (entry.drag ||
          entry.hoverUntil > now ||
          entry.statusUntil > now ||
          entry.wantStart ||
          entry.menu.style.display !== "none");
      entry.wrapper.style.display = visible ? "flex" : "none";
      if (visible) {
        this.#place(video, entry, viewWidth);
      }
      if (supported && !this.#reported) {
        this.#reported = true;
        this.sendAsyncMessage("MineMedia:HasVideo");
      }
      if (!supported) {
        entry.url = null;
        entry.probe = null;
        entry.status.style.display = "none";
        this.#closeMenu(entry);
        continue;
      }
      if (entry.url !== url || entry.width !== video.videoWidth) {
        if (entry.url !== url) {
          entry.status.style.display = "none";
          entry.statusUntil = 0;
          this.#closeMenu(entry);
        }
        entry.url = url;
        entry.width = video.videoWidth;
        if (/^https?:/i.test(url)) {
          this.sendAsyncMessage("MineMedia:DOMCandidate", {
            url,
            contentType: video.querySelector("source[src]")?.type || "",
            width: video.videoWidth,
            height: video.videoHeight,
          });
        }
      }
      if (visible) {
        entry.youTubeId = this.#youTubeId(video);
        this.#ensureProbe(entry);
      }
    }
    this.#setListening(this.#entries.size > 0);
  }

  #setListening(on) {
    if (on === this.#listening) {
      return;
    }
    this.#listening = on;
    const win = this.contentWindow;
    const method = on ? "addEventListener" : "removeEventListener";
    win[method]("scroll", this, { capture: true, passive: true });
    win[method]("resize", this, { passive: true });
    win[method]("mousemove", this, { capture: true, passive: true });
    win[method]("mouseup", this, { capture: true, passive: true });
  }

  /** Test-only view of the controls, which page code cannot reach. */
  controlsForTests() {
    const center = node => {
      const r = node.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    };
    return [...this.#entries.values()].map(e => ({
      main: center(e.main),
      qualityAt: center(e.quality),
      hideAt: center(e.hide),
      visible: e.wrapper.style.display !== "none",
      label: e.mainLabel.textContent,
      quality: e.quality.textContent,
      menu: [...e.menu.children].map(c =>
        [...c.children].map(n => n.textContent).join(" | ")
      ),
      items: [...e.menu.children].map(center),
      status: e.status.style.display === "none" ? "" : e.status.textContent,
      url: e.url,
    }));
  }

  /**
   * Test-only: acts like a click on the first control's main button
   * ("main"), its quality button ("quality"), or a choice of its list.
   *
   * @param {string} what "main", "quality" or a choice id
   */
  clickForTests(what) {
    const entry = this.#entries.values().next().value;
    if (!entry) {
      return null;
    }
    if (what === "main") {
      return this.#onMain(entry);
    }
    if (what === "quality") {
      return this.#onQuality(entry);
    }
    if (what === "hide") {
      return this.#onHide(entry);
    }
    return this.#start(entry, what);
  }

  didDestroy() {
    this.#resize?.disconnect();
    try {
      if (this.#frame !== null) {
        this.contentWindow?.cancelAnimationFrame(this.#frame.raf);
        this.contentWindow?.clearTimeout(this.#frame.timer);
      }
      if (this.#listening) {
        this.#setListening(false);
      }
      if (this.#content) {
        this.document.removeAnonymousContent(this.#content);
      }
    } catch {}
    this.#entries.clear();
    this.#content = null;
  }
}
