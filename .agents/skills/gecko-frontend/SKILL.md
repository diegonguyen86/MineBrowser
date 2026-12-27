---
name: gecko-frontend
description: >-
  Conventions and code patterns for writing Firefox browser-chrome code (privileged
  JS ES modules, XHTML pages, CSS, Fluent strings, JSWindowActors, CustomizableUI
  widgets, prefs, observers, subprocesses) for MineBrowser. Use this skill whenever
  writing or changing code under src/browser/ or a patch to Firefox frontend files.
---

# gecko-frontend — Viết code giao diện Firefox

> Mọi mẫu dưới đây đúng với Firefox hiện đại (ESR 128+), nhưng **bắt buộc** đối chiếu với ENGINE trước khi dùng. Tìm cách Firefox tự làm điều tương tự: `rg "createWidget\(" D:\mozbuild\engine\browser` là cách học nhanh và chắc nhất. Có thể tham khảo https://searchfox.org (lưu ý: searchfox mặc định là mozilla-central, có thể khác bản ESR).

## 1. Vị trí & URL

| File trong `src/` | Đăng ký trong build | URL khi chạy |
|---|---|---|
| `browser/components/minedownloads/Foo.sys.mjs` | `moz.build`: `EXTRA_JS_MODULES.minedownloads += ["Foo.sys.mjs"]` | `resource:///modules/minedownloads/Foo.sys.mjs` |
| `.../content/manager.xhtml` | `jar.mn` (`browser.jar:` → `content/browser/minedownloads/manager.xhtml (content/manager.xhtml)`) + `moz.build`: `JAR_MANIFESTS += ["jar.mn"]` | `chrome://browser/content/minedownloads/manager.xhtml` |
| Chuỗi en-US | `browser/locales/en-US/browser/minedownloads.ftl` (kiểm chứng `browser/locales/jar.mn` có tự gom `*.ftl` không) | Fluent id `browser/minedownloads.ftl` |
| Thư mục con mới | thêm vào `DIRS` của `browser/components/moz.build` (patch 1 dòng) | — |

Lưu ý: `resource:///` (3 dấu `/`) = module của thư mục `browser/`; `resource://gre/modules/` = module của `toolkit/`.

## 2. Khung module
```js
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  AsyncShutdown: "resource://gre/modules/AsyncShutdown.sys.mjs",
  Downloads: "resource://gre/modules/Downloads.sys.mjs",
  DownloadPaths: "resource://gre/modules/DownloadPaths.sys.mjs",
  Subprocess: "resource://gre/modules/Subprocess.sys.mjs",
  CustomizableUI: "resource:///modules/CustomizableUI.sys.mjs",
  BrowserWindowTracker: "resource:///modules/BrowserWindowTracker.sys.mjs",
});
XPCOMUtils.defineLazyPreferenceGetter(lazy, "connections", "minebrowser.downloads.connections", 8);

const log = console.createInstance({
  prefix: "MineDownloads",
  maxLogLevelPref: "minebrowser.downloads.loglevel",
});

export const MineFoo = {
  _initialized: false,
  async init() {
    if (this._initialized) return;
    this._initialized = true;
    lazy.AsyncShutdown.profileBeforeChange.addBlocker("MineFoo: shutdown", () => this.shutdown());
  },
  async shutdown() {},
};
```
(Kiểm chứng: `XPCOMUtils.sys.mjs` có thể là global sẵn trong module chrome ở một số bản; làm theo cách các module cùng thư mục `browser/components` đang làm.)

## 3. Mẫu thường dùng
- **Observer:** `Services.obs.addObserver(this, "topic")` và nhớ `removeObserver` khi tắt. Đối tượng có `observe(subject, topic, data)`.
- **Pref:** đọc `Services.prefs.getIntPref(name, default)`; theo dõi bằng `defineLazyPreferenceGetter` (có callback khi đổi).
- **Mở tab:** `lazy.BrowserWindowTracker.getTopWindow()?.openTrustedLinkIn(url, "tab")`.
- **Toolbar widget:** `lazy.CustomizableUI.createWidget({ id, type: "button" | "view", viewId, defaultArea: lazy.CustomizableUI.AREA_NAVBAR, l10nId, onCommand(event) {} })`. Gọi 1 lần lúc init, trước khi cửa sổ build toolbar là tốt nhất. Kiểm chứng tên thuộc tính trong `CustomizableUI.sys.mjs`.
- **JSWindowActor — đăng ký lúc chạy, không cần patch:**
  ```js
  ChromeUtils.registerWindowActor("MineMedia", {
    parent: { esModuleURI: "resource:///modules/minedownloads/MineMediaParent.sys.mjs" },
    child: {
      esModuleURI: "resource:///modules/minedownloads/MineMediaChild.sys.mjs",
      events: { DOMContentLoaded: {} },
    },
    matches: ["http://*/*", "https://*/*"],
    allFrames: true,
  });
  ```
  Child: `class MineMediaChild extends JSWindowActorChild { handleEvent(e) {} receiveMessage(m) {} }`. Gửi lên: `this.sendAsyncMessage("MineMedia:Found", data)` hoặc `await this.sendQuery(...)`.
  Dữ liệu gửi qua actor phải là dữ liệu thuần (structured clone), không gửi DOM node.
- **Tiến trình con:** `const proc = await lazy.Subprocess.call({ command, arguments: [...], stderr: "pipe" })`; đọc `proc.stdout.readString()`; `proc.kill()`; `await proc.wait()`.
- **File:** `IOUtils.writeJSON(path, obj, { tmpPath: path + ".tmp" })`, `IOUtils.readJSON`, `IOUtils.exists`, `PathUtils.join(PathUtils.profileDir, "minedownloads.json")`.
- **Fluent trong JS:** `const l10n = new Localization(["browser/minedownloads.ftl"], true); l10n.formatValueSync("id", args)`; trong XHTML: `<link rel="localization" href="browser/minedownloads.ftl"/>` và gắn `data-l10n-id`.
- **Cookie:** `Services.cookies.getCookiesFromHost(host, originAttributes)` → mảng `nsICookie` (`name`, `value`, `path`, `isSecure`, `expiry`).

## 4. Trang XHTML chrome
- Không viết script inline, không dùng `onclick=""`. Mỗi trang có file `.js` riêng, nạp bằng `<script src="...">`.
- Dùng HTML chuẩn + web component `moz-*` có sẵn (`moz-button`, `moz-toggle`… nếu bản ESR có; kiểm chứng trong `toolkit/content/widgets/`).
- Màu dùng biến CSS hệ thống của Firefox (`--in-content-page-background`… hoặc token design system), hỗ trợ dark mode.
- Dữ liệu từ web (tên file, URL) chỉ gán bằng `textContent`, **không bao giờ** `innerHTML`.

## 5. Bản địa hoá tiếng Việt
Bản build là en-US. Chuỗi `vi` của ta tạm để ở `src/l10n/vi/browser/minedownloads.ftl`. Việc đóng gói tiếng Việt (langpack) sẽ làm thành task riêng sau. Vẫn bắt buộc viết đủ cả 2 file `.ftl` cùng bộ id.

## 6. Debug
- Trong profile chạy thử: `devtools.chrome.enabled=true`, `devtools.debugger.remote-enabled=true`.
- Browser Console: Ctrl+Shift+J. Browser Toolbox: Ctrl+Alt+Shift+I.
- Thử nhanh một module: Browser Console → `ChromeUtils.importESModule("resource:///modules/minedownloads/X.sys.mjs")`.
