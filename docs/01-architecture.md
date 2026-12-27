# 01 — Kiến trúc & quyết định kỹ thuật

## 1. Các phương án nền tảng (đã cân nhắc)

| Phương án | Mô tả | Đánh giá |
|---|---|---|
| A. Firefox + extension đóng gói sẵn | Phát hành Firefox gốc + policies.json + 1 WebExtension | Nhanh nhưng **không phải trình duyệt riêng**; WebExtension không chặn tải sâu được, không thay được UI. Loại. |
| B. Fork một fork khác (Floorp/Zen) | Bắt đầu từ code của họ | Kế thừa cả thiết kế + nợ kỹ thuật của họ, phụ thuộc lịch phát hành của họ. Chỉ dùng để **tham khảo**. |
| **C. Fork Firefox gốc theo kiểu "patch set"** ✅ | Repo của ta chỉ chứa: patch + file mới + branding + script. Script tự clone Firefox đúng tag rồi áp patch. | Cách Zen/LibreWolf làm. Dễ cập nhật lên bản Firefox mới nhất. **CHỌN.** |
| D. Fork toàn bộ repo Firefox rồi sửa trực tiếp | Sửa thẳng trong cây source 30GB | Rebase cực khổ mỗi bản mới. Loại. |

### Kênh Firefox để bám
- **Chọn ESR (Extended Support Release)**: tính năng đứng yên ~1 năm, chỉ nhận vá bảo mật → patch ít vỡ.
- Agent phải **tự kiểm tra** bản ESR mới nhất tại thời điểm bắt đầu: https://whattrainisitnow.com/ và https://www.mozilla.org/en-US/firefox/organizations/notes/
- Source chính thức: Firefox đã chuyển sang Git trên GitHub (`https://github.com/mozilla-firefox/firefox`). Agent kiểm tra tên nhánh/tag ESR thực tế (dạng `esrNNN`, tag dạng `FIREFOX_NNN_x_yesr_RELEASE`) trước khi ghi vào script.

### 1.1 QUYẾT ĐỊNH: dùng lõi đã biên dịch sẵn, không tự build lõi
Firefox trên đĩa gồm 2 lớp:

| Lớp | File | Ai làm |
|---|---|---|
| **Lõi (Gecko)** — engine HTML/CSS/JS, mạng, đồ hoạ, sandbox | `xul.dll`, `mozglue.dll`, `nss3.dll`, `gkcodecs.dll`, `lgpllibs.dll`, `freebl3.dll`, `softokn3.dll`, … | **Mozilla** — dùng nguyên bản đã biên dịch, không sửa |
| **Trình duyệt** — toàn bộ giao diện, tab, thanh địa chỉ, cài đặt, panel tải | `browser/omni.ja` + `omni.ja` (JS/CSS/XHTML/Fluent), `application.ini`, prefs, branding | **MineBrowser** — đây là phần của ta |

Gecko **không có** thư viện nhúng chính thức cho desktop (khác Chromium có CEF). Vì vậy cách hợp lệ và được Mozilla hỗ trợ là **artifact build**: `mach` tải các file lõi đã biên dịch từ CI của Mozilla khớp đúng revision source, rồi chỉ đóng gói phần frontend của ta lên trên.

Hệ quả (agent phải tuân theo):
- **CẤM** sửa file `.cpp/.h/.rs/.idl/.webidl` hoặc bất cứ thứ gì cần biên dịch lại lõi. Mọi tính năng phải làm bằng JS/CSS/XHTML/Fluent/prefs.
- Không có PGO/LTO/AVX2 tự làm — lõi giữ nguyên tối ưu của Mozilla.
- Patch updater/MAR cần sửa C++ → dùng phương án cập nhật đơn giản (05 mục 6, phương án 2).
- Phần phải xử lý **sau khi đóng gói** (vì nằm trong file đã biên dịch):
  - Tên file exe: đổi `firefox.exe` → `minebrowser.exe` (task kiểm chứng exe vẫn chạy sau khi đổi tên; nếu không chạy được thì giữ tên gốc và chỉ đổi shortcut/installer).
  - Icon + thông tin phiên bản (ProductName, CompanyName) trong exe: thay bằng công cụ `rcedit` (MIT, của dự án Electron) sau khi build. Việc này làm mất chữ ký số của Mozilla trên exe → **bắt buộc** ký lại bằng chứng chỉ của ta (05 mục 4).
  - Tên ứng dụng, vendor, thư mục profile: lấy từ `application.ini` (text, sửa được) + branding trong omni.ja.
  - Các DLL lõi giữ nguyên chữ ký Mozilla, không sửa.
- Giao diện sản phẩm sẽ là browser shell MineBrowser tối giản; Firefox UI hiện tại chỉ là nền chuyển tiếp cho các task đầu tiên.
- WebExtensions vẫn được giữ qua subsystem của Firefox. Chỉ thêm API `browser.mineMedia` sau khi chứng minh WebExtensions chuẩn không đủ cho media picker.
- Rủi ro cần kiểm chứng sớm (task T0.3): Mozilla có phát hành artifact cho nhánh ESR đang chọn không. Nếu không → chuyển sang bám kênh **Release** (artifact luôn có), chấp nhận rebase patch mỗi 4 tuần.

## 2. Cấu trúc repo của chúng ta

```
MineBrowser/
├─ GEMINI.md, README.md
├─ docs/                          # tài liệu này
├─ upstream.json                  # {"repo": "...", "ref": "<tag ESR>", "version": "NNN.x.y"}
├─ mozconfigs/
│   ├─ dev.mozconfig              # artifact build, debug bật
│   └─ release.mozconfig          # artifact build, bản phát hành
├─ patches/                       # sửa file CÓ SẴN của Firefox (git diff format)
│   ├─ 0001-branding-app-name.patch
│   ├─ 0010-prefs-defaults.patch
│   ├─ 0100-downloads-intercept-hook.patch
│   └─ ...
├─ src/                           # file MỚI hoàn toàn, copy đè vào cây Firefox
│   ├─ browser/branding/minebrowser/...
│   ├─ browser/components/minedownloads/...
│   └─ browser/app/profile/minebrowser-prefs.js
├─ third_party/
│   ├─ aria2/  (aria2c.exe + LICENSE + VERSION + SHA256SUMS)
│   └─ ffmpeg/ (ffmpeg.exe + LICENSE + VERSION + SHA256SUMS)
├─ scripts/
│   ├─ fetch.ps1        # clone/update Firefox về D:\mozbuild\engine theo upstream.json
│   ├─ apply.ps1        # reset engine sạch → copy src/ → git apply patches/*
│   ├─ export.ps1       # tạo lại patches/ từ thay đổi trong engine (git diff theo từng nhóm)
│   ├─ build.ps1        # chọn mozconfig, chạy mach build
│   ├─ package.ps1      # mach package + tạo installer
│   └─ postprocess.ps1  # đổi tên exe, rcedit icon/version, chép aria2/ffmpeg, ký số
└─ .github/workflows/   # CI build (sau này)
```

### Quy tắc patch
- **Ưu tiên file mới** (`src/`) hơn sửa file cũ. Mỗi chỗ phải sửa file Firefox gốc = thêm 1 điểm có thể vỡ khi cập nhật.
- Patch nhỏ, mỗi patch 1 mục đích, tên có số thứ tự. Đánh số nhóm: `00xx` branding, `001x–009x` prefs/debloat, `01xx` downloads, `02xx` video, `03xx` UI khác.
- Sửa file gốc: chỉ thêm "móc" (hook) 1–5 dòng gọi sang module của ta, không viết logic dài trong file gốc.
- `scripts/apply.ps1` phải idempotent: `git -C engine reset --hard <ref>; git -C engine clean -fdx -e obj-*` rồi áp lại toàn bộ.

## 3. Các thành phần Firefox sẽ đụng tới

> Đường dẫn theo cây source Firefox hiện đại (ESR 128+). Tên file có thể dịch chuyển giữa các bản — agent luôn `rg`/`Get-ChildItem` kiểm tra trước khi sửa.

| Mục đích | Vị trí trong Firefox |
|---|---|
| Hộp thoại "mở/lưu file" khi tải | `toolkit/mozapps/downloads/HelperAppDlg.sys.mjs` (cài đặt `nsIHelperAppLauncherDialog`) |
| Tầng tải gốc | `toolkit/components/downloads/` (`Downloads.sys.mjs`, `DownloadCore.sys.mjs`, `DownloadIntegration.sys.mjs`, `DownloadLegacy.sys.mjs`, `DownloadPaths.sys.mjs`) |
| UI tải gốc (panel, about:downloads) | `browser/components/downloads/` |
| Đăng ký JSWindowActor | `browser/components/DesktopActorRegistry.sys.mjs` (bản mới) hoặc `BrowserGlue.sys.mjs` (bản cũ) |
| Khởi động tính năng lúc mở trình duyệt | `browser/components/BrowserGlue.sys.mjs` (`_onFirstWindowLoaded` / idle tasks) |
| Prefs mặc định | `browser/app/profile/firefox.js`, `browser/branding/<tên>/pref/firefox-branding.js` |
| Toolbar widget | `browser/components/customizableui/CustomizableWidgets.sys.mjs` hoặc `CustomizableUI.createWidget()` từ module của ta |
| Trang cài đặt | `browser/components/preferences/` (`main.inc.xhtml`, `main.js`) |
| Chạy tiến trình con | `resource://gre/modules/Subprocess.sys.mjs` |
| Đọc/ghi file | `IOUtils`, `PathUtils` (global trong chrome) |
| Cookie | `Services.cookies` (`nsICookieManager.getCookiesFromHost(host, originAttributes)`) |
| Bản địa hoá | Fluent `.ftl` trong `browser/locales/en-US/...` + bản `vi` |
| Đóng gói file vào bản build | `moz.build` (`EXTRA_JS_MODULES`, `FINAL_TARGET_FILES`), `jar.mn`, `browser/installer/package-manifest.in` |

## 4. Kiến trúc trình tải xuống (tóm tắt — chi tiết ở 03 và 08)

```
Content process (trang web)                 Parent process (chrome)
┌─────────────────────────┐   message    ┌───────────────────────────────────────────┐
│ MineMediaChild (actor)  │ ───────────▶ │ MineMediaParent (actor)                   │
│ - tìm <video>/<audio>   │              │ - gộp với media bắt từ network observer   │
│ - vẽ nút nổi "Tải video"│ ◀─────────── │                                           │
└─────────────────────────┘              │ MineDownloadInterceptor                   │
                                          │ - hook HelperAppDlg: quyết định giao cho  │
                                          │   aria2 hay để Firefox tải như thường     │
                                          │                                           │
                                          │ MineDownloadService (singleton ESM)       │
                                          │ - hàng đợi, trạng thái, lưu JSON          │
                                          │ - Aria2Client (WebSocket JSON-RPC)        │
                                          │ - FfmpegRunner (Subprocess)               │
                                          │ - phát sự kiện cho UI                     │
                                          │                                           │
                                          │ UI: toolbar button, panel, trang quản lý  │
                                          └───────────────────────────────────────────┘
```

### Vì sao aria2 sidecar
- Có sẵn: chia đoạn tới 16 kết nối/máy chủ, resume, retry, giới hạn tốc độ, hàng đợi, BitTorrent/magnet, lưu session.
- Giấy phép GPL-2.0+: phân phối **file thực thi riêng** kèm trình duyệt (aggregation) là hợp lệ, miễn kèm LICENSE + chỉ chỗ lấy source. Không link tĩnh vào Firefox.
- Nhược điểm: không dùng chung stack mạng của Firefox → proxy, chứng chỉ doanh nghiệp, cookie phải được **chuyển giao thủ công**. Những trường hợp không chuyển giao được (POST, auth phức tạp, blob:, data:) → **rơi về trình tải gốc của Firefox** (fallback). Đây là luật cứng.

### Phương án thay thế (giai đoạn sau, không làm ở MVP)
Tự viết bộ tải đa luồng trong JS dùng `NetUtil.newChannel` + header `Range` → dùng đúng stack mạng/proxy/cookie Firefox. Chỉ làm khi aria2 gặp hạn chế thật sự.

## 5. Nguyên tắc đa tiến trình (Fission/e10s)
- Mọi logic tải, file, subprocess chạy ở **parent process**.
- Content process chỉ phát hiện media + vẽ nút; giao tiếp qua `JSWindowActorParent/Child` `sendAsyncMessage`/`sendQuery`.
- Không dùng message manager kiểu cũ (`messageManager.loadFrameScript`) — đã lỗi thời.
- Không dùng `XPCOMUtils.defineLazyModuleGetters` kiểu `.jsm` — dùng `ChromeUtils.defineESModuleGetters` + file `.sys.mjs`.
