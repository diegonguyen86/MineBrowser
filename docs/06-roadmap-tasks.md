# 06 — Roadmap & danh sách task cho agent

Quy ước:
- Mỗi task làm **độc lập trong 1 phiên**, theo thứ tự. Không làm task sau khi task trước chưa đạt tiêu chí nghiệm thu (✅).
- "Đọc" = tài liệu agent phải đọc trước khi bắt đầu.
- Task đánh dấu 👤 cần người dùng làm một phần (agent dừng lại, hướng dẫn, chờ xác nhận).
- `ENGINE` = `D:\mozbuild\engine` (cây source Firefox). `REPO` = thư mục repo này.

---

## Giai đoạn 0 — Nền móng

### T0.1 👤 Cài môi trường build
- Đọc: 02 mục 1–3.
- Làm: hướng dẫn người dùng cài MozillaBuild, thêm exclusion Defender (người dùng tự làm). Xác định nhánh/tag ESR mới nhất, ghi vào `REPO/upstream.json`.
- ✅ `upstream.json` có `repo`, `ref`, `version`, `checkedAt`; trong `start-shell.bat` chạy được `git --version`, `python3 --version`.

### T0.2 Script fetch/apply/export
- Đọc: 01 mục 2.
- Làm: `scripts/fetch.ps1` (clone shallow hoặc fetch + checkout đúng `ref`), `scripts/apply.ps1` (reset sạch, copy `src/` đè lên ENGINE, `git apply --3way` từng patch theo thứ tự tên, dừng và báo rõ patch nào lỗi), `scripts/export.ps1 -Name <0100-xxx> -Paths <danh sách file>` (tạo patch từ `git diff` của các file chỉ định). Tất cả có `-WhatIf`/log rõ ràng, idempotent.
- ✅ Chạy `fetch` → `apply` 2 lần liên tiếp không lỗi; tạo 1 patch thử bằng `export` rồi `apply` lại được.

### T0.3 Artifact build Firefox gốc (kiểm chứng lõi tải sẵn)
- Đọc: 01 mục 1.1, 02 toàn bộ.
- Làm: `./mach bootstrap` (Artifact Mode), tạo `mozconfigs/dev.mozconfig` (tạm bỏ dòng `--with-branding` vì chưa có branding), `scripts/build.ps1 -Config dev|release` gọi mach qua bash của MozillaBuild (agent tự xác minh cách gọi đúng, ví dụ `C:\mozilla-build\msys2\usr\bin\bash.exe -lc "..."`).
- **Câu hỏi bắt buộc phải trả lời:** nhánh trong `upstream.json` có artifact không? Nếu không → thử Release, cập nhật `upstream.json`, ghi lý do.
- ✅ `./mach run` mở được trình duyệt; build xong trong < 30 phút; không có bước biên dịch C++ trong log.

### T0.4 Thử hậu xử lý exe
- Đọc: 01 mục 1.1.
- Làm: sau `./mach package`, thử đổi tên `firefox.exe` → `minebrowser.exe` và chạy. Hướng dẫn người dùng tải `rcedit` chính thức (GitHub electron/rcedit) nếu cần thay icon/version info; viết khung `scripts/postprocess.ps1`.
- ✅ Bản đã đổi tên + đổi icon chạy được, mở trang web bình thường, dùng profile riêng (không dùng chung profile Firefox nếu máy có Firefox).

---

## Giai đoạn 1 — Thương hiệu & cấu hình

### T1.1 Branding
- Đọc: 05 mục 1–2.
- Làm: `src/browser/branding/minebrowser/` copy từ `unofficial`, đổi tên + icon placeholder (tạo bằng script từ 1 SVG đơn giản, không giống logo Firefox). Thêm `--with-branding` vào mozconfig. Patch `0001-...` nếu cần.
- ✅ Cửa sổ, About dialog, taskbar hiển thị "MineBrowser" + icon mới. `rg -i firefox` trong các chuỗi hiển thị chính (menu, about) không còn.

### T1.2 Prefs mặc định + debloat
- Đọc: 04 mục 3–4.
- Làm: `src/browser/app/profile/minebrowser-prefs.js` + cách để nó được nạp (cách đơn giản nhất: patch thêm `#include minebrowser-prefs.js` vào cuối `browser/app/profile/firefox.js` — xác minh cơ chế preprocessor; hoặc đặt vào `firefox-branding.js` của branding). Xác minh từng pref tồn tại.
- ✅ `about:config` hiển thị đúng giá trị; `about:telemetry` cho thấy upload tắt; không còn Pocket / sponsored trên trang tab mới.

### T1.3 Benchmark gốc
- Đọc: 04 mục 1.
- Làm: tạo `bench/sites.txt`, `bench/README.md` (cách đo), đo Firefox ESR chính thức vs bản dev hiện tại.
- ✅ `bench/results/<ngày>-baseline.md` có số liệu.

---

## Giai đoạn 2 — Trình tải xuống MVP

### T2.1 Khung component
- Đọc: 03 mục 2, 01 mục 3.
- Làm: thư mục `src/browser/components/minedownloads/` với `moz.build`, `jar.mn`, file ESM rỗng có export, `.ftl` en-US + vi. Patch thêm vào `DIRS` của `browser/components/moz.build`. Gọi `MineDownloadService.init()` từ BrowserGlue khi cửa sổ đầu tiên load (patch 1–3 dòng).
- ✅ Browser Console in `[MineDownloads] init` khi khởi động; `ChromeUtils.importESModule("resource:///modules/MineDownloadService.sys.mjs")` thành công.

### T2.2 Utils + test
- Đọc: 03 mục 3, 5.2, 10.
- Làm: `MineDownloadUtils.sys.mjs` (sanitize, phân loại, format, ghép cookie). xpcshell test đầy đủ.
- ✅ `./mach test browser/components/minedownloads/test/unit` pass toàn bộ.

### T2.3 👤 Đóng gói aria2
- Đọc: 03 mục 4.1, 05 mục 3.
- Làm: hướng dẫn người dùng tải bản aria2 Windows 64-bit chính thức từ https://github.com/aria2/aria2/releases (người dùng xác nhận tải), đặt vào `third_party/aria2/` kèm LICENSE, VERSION, SHA256SUMS. Đóng gói vào bản build (moz.build `FINAL_TARGET_FILES` + `package-manifest.in`).
- ✅ Sau `./mach build`, `aria2c.exe` nằm cạnh `minebrowser.exe` trong `obj-*/dist/bin`; `./mach package` có file đó.

### T2.4 Aria2Process + Aria2Client
- Đọc: 03 mục 4.
- Làm: spawn với cổng/secret ngẫu nhiên, health-check bằng `aria2.getVersion`, tự khởi động lại, shutdown sạch. Client HTTP POST JSON-RPC (MVP) + `system.multicall`.
- ✅ xpcshell test với server giả pass. Thủ công: gọi từ Browser Console `addUri` một file 100 MB → tải xong. Tắt trình duyệt → không còn tiến trình `aria2c.exe` trong Task Manager.

### T2.5 MineDownloadService
- Đọc: 03 mục 3, 5.3.
- Làm: hàng đợi, poll trạng thái khi có item active, lưu JSON debounce, khôi phục khi khởi động (ghép theo `--input-file` session), sự kiện `minedownloads-changed`, private browsing.
- ✅ Test xpcshell về lưu/khôi phục/private. Thủ công: tải 1 GB, tạm dừng, tắt trình duyệt, mở lại, tiếp tục → hoàn tất, file đúng dung lượng.

### T2.6 Interceptor
- Đọc: 03 mục 5, 6.
- Làm: patch `HelperAppDlg.sys.mjs` (+ `DownloadLegacy.sys.mjs` nếu cần), `MineDownloadInterceptor.sys.mjs` theo đúng thứ tự quy tắc 5.2, Mark-of-the-Web.
- ✅ mochitest-browser 3 ca ở 03 mục 10 pass. Thủ công: tải từ trang có cookie đăng nhập (ví dụ file đính kèm sau khi login 1 site test) thành công; file có `Zone.Identifier`.

### T2.7 Nút toolbar + panel
- Đọc: 03 mục 7.1–7.2, 9.
- ✅ Hiển thị đúng 4 trạng thái; nút điều khiển hoạt động; chuỗi theo ngôn ngữ (en-US/vi); dark mode đọc được.

### T2.8 Trang quản lý + cài đặt
- Đọc: 03 mục 7.3–7.4, 8.
- ✅ Lọc/tìm/menu chuột phải/thêm liên kết thủ công hoạt động; Ctrl+J mở trang này; đổi pref trong about:preferences có hiệu lực ngay (ví dụ giới hạn tốc độ).

### T2.9 Nghiệm thu MVP
- Chạy lại toàn bộ test 03 mục 10 + benchmark 04 mục 1. So sánh tốc độ tải file lớn với Firefox gốc.
- ✅ Báo cáo `bench/results/<ngày>-mvp.md` + danh sách lỗi đã biết.

---

## Giai đoạn 3 — Browser shell và tương thích extension

### T3.0 Thiết kế shell và component UI
- Đọc: 08 toàn bộ, gecko-frontend.
- Làm: tạo token CSS, Fluent en-US/vi, wireframe trong `design/`, component map cho tab strip, URL bar, toolbar, download panel, media picker và settings. Chưa thay toàn bộ Firefox UI ở task này.
- ✅ Có prototype/wireframe xem được; state loading/error/empty/dark/light được mô tả; mapping component → file Firefox rõ ràng.

### T3.1 Browser shell tối giản — pha 1
- Đọc: 08 mục 1–3.
- Làm: ẩn UI không cần thiết bằng prefs/overlay frontend; dựng toolbar, tab strip và download/media entry point theo token; giữ navigation, permissions, find, devtools và accessibility.
- ✅ Build chạy; mở 10 tab; back/forward/reload/address bar/keyboard shortcut hoạt động; extension toolbar không biến mất.

### T3.2 Extension compatibility baseline
- Đọc: 08 mục 8, 09 toàn bộ.
- Làm: kiểm tra manifest MV2/MV3, tạo extension mẫu popup/content/options/sidebar/theme, viết smoke test và tài liệu cài extension. Không sửa API lõi nếu WebExtensions chuẩn đã đủ.
- ✅ Extension mẫu cài được; popup, content script, options, sidebar, theme hoạt động; quyền hiển thị đúng.

---

## Giai đoạn 4 — Video (giống Cốc Cốc)

### T4.1 Network sniffer — 03 mục 7.6, 08 mục 7. ✅ Mở trang có video mp4/HLS test → danh sách media theo tab đúng; không ảnh hưởng benchmark > 1%.
### T4.2 Actors + nút nổi — 03 mục 7.5, 08 mục 4–5. ✅ Nút hiện khi hover video, không hiện với video DRM, không phá layout.
### T4.3 👤 Đóng gói ffmpeg (LGPL) — như T2.3.
### T4.4 FfmpegRunner HLS/DASH → MP4 — 03 mục 7.7. ✅ Tải stream test công khai thành MP4 phát được; từ chối stream có SAMPLE-AES/DRM.

---

## Giai đoạn 5 — Phát hành

### T5.1 Bản release (artifact) + postprocess — 01 mục 1.1, 02 mục 4. ✅ Build + postprocess thành công; benchmark không chậm hơn Firefox gốc quá 2%.
### T5.2 Installer + portable — 05 mục 4. ✅ Cài/gỡ sạch trên máy ảo Windows mới; aria2/ffmpeg có trong bản cài.
### T5.3 👤 Ký số — 05 mục 4. Người dùng mua chứng chỉ; agent viết `scripts/sign.ps1` đọc khoá từ biến môi trường.
### T5.4 Cập nhật tự động (phương án đơn giản) — 05 mục 6.
### T5.5 `THIRD_PARTY_NOTICES.md` + about:license + đăng mã nguồn public.

## Giai đoạn 5 — Tuỳ chọn
- Torrent/magnet (aria2), lên lịch tải, bắt link từ clipboard, CI tự động theo dõi bản ESR mới, chuyển sang updater MAR.
