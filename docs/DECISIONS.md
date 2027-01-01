# Nhật ký quyết định

Mỗi khi agent chọn khác tài liệu, gặp tài liệu sai so với source Firefox thật, hoặc phải giả định điều gì, ghi 1 mục ở **đầu** danh sách (mới nhất ở trên).

Mẫu:
```
## D-013 — Ghi Build ID mới khi đóng gói; nhãn chất lượng theo trình phát (T4.2, 2026-12-27)
- Thực tế: lõi dựng sẵn giữ nguyên Build ID, nên profile cũ chạy tiếp JS trong startupCache sau khi cập nhật ("This page's video cannot be downloaded").
- Quyết định: postprocess.ps1 ghi thời điểm đóng gói vào Build ID của firefox.exe/minebrowser.exe. xul.dll giữ nguyên vì tiến trình con so ID của nó.
- Nhãn "1080p" lấy từ tên của YouTube, trang khác quy đổi theo khung 16:9 (phim 3840x1600 là 2160p); yt-dlp vẫn nhận chiều cao pixel thật.

## D-NNN — <tiêu đề ngắn>  (task Tx.y, YYYY-MM-DD)
- Bối cảnh: tài liệu nói gì / vấn đề gặp phải
- Thực tế: tìm thấy gì trong source (đường dẫn file:dòng)
- Quyết định: đã chọn gì
- Lý do + phương án đã loại
- Ảnh hưởng: file/tài liệu đã cập nhật theo
```

## D-020 — Tải story và video bảng tin Facebook/Instagram (2027-01-01)
- Bối cảnh: yt-dlp báo "Unsupported URL" với `/stories/`; bảng tin không có địa chỉ riêng cho từng video. Trình phát tải từng đoạn của hai tệp (hình, tiếng), nên phần bắt luồng HLS/DASH không nhận ra.
- Thực tế: mỗi yêu cầu tới fbcdn.net có tham số `efg` ghi mã video, loại luồng, thời lượng; bỏ `bytestart`/`byteend` thì được cả tệp.
- Quyết định: MineMetaVideo.sys.mjs gom các đoạn theo mã video, yt-dlp tải và ghép qua `--load-info-json`. Video đang xem nhận ra bằng mã trong dữ liệu React quanh thẻ `<video>`. Không có mã thì chỉ chọn khi đúng một video khớp thời lượng; không chắc thì báo lỗi, vì trang tải trước cả video kế tiếp và lưu nhầm còn tệ hơn.
- Trang chỉ giúp chọn giữa các địa chỉ trình duyệt đã tự thấy, không đưa địa chỉ vào được. Chỉ có "chất lượng tốt nhất" trong các mức trình phát đã tải.

## D-019 — Cửa sổ không viền, kéo thả ở thẻ mới (2027-01-01)
- Giao diện bo tròn của Gecko (`browser.nova.enabled`) chừa 4 px quanh thanh công cụ và trang, nên góc màn hình không bấm trúng nút đóng. shell.css bỏ lề này; giữ biến `--chrome-window-gap` vì thanh bên còn dùng.
- shell.css nạp lúc `browser-window-domcontentloaded`, trước khi vẽ, để cửa sổ không giật khi mở.
- Kéo một ô sẽ ghim nó và mọi ô đứng trước nó; các ô phía sau vẫn theo thói quen duyệt web.
- Patch 0106 bỏ nhóm cài đặt "homepage", "home", "customHomepage": chúng do trang thẻ mới của Mozilla đăng ký, mà trang đó không chạy.

## D-018 — Tiếng Việt đóng gói sẵn, nút tải video kéo và ẩn được (2026-12-30)
- Bản dịch lấy từ mozilla-l10n/firefox-l10n đúng revision trong `l10n-changesets.json` (fetch.ps1), chuỗi của MineBrowser chép vào cạnh đó (apply.ps1), đóng gói bằng `mach package-multi-locale --locales en-US vi`. Không dùng langpack .xpi: gói đó mang tên Firefox và đã ký nên không sửa được.
- `intl.locale.requested` mặc định là `vi`. Bản build không có tiếng Việt (mochitest) tự dùng en-US.
- Artifact build cần `--build-backends=FasterMake,RecursiveMake` mới đóng gói được nhiều ngôn ngữ.
- YouTube phát video ngoài trang của nó (trình phát thu nhỏ, xem trước): lấy mã video từ `getVideoData()` của trình phát. Đường dẫn quanh trình phát là video gợi ý, không dùng được. Tiến trình cha kiểm lại mã và tự ghép địa chỉ.
- Vị trí nút lưu theo phần nghìn khoảng trống của video (`minebrowser.media.buttonX/Y`); ẩn theo trang lưu bằng quyền `minemedia-button`.

## D-017 — Nhường máy cho game bằng cách trả RAM (2026-12-30)
- Bối cảnh: người dùng muốn trình duyệt tự hạ RAM để nhường cho game, cả game cài trên máy lẫn game web. Không đụng cài đặt đồ hoạ của Windows.
- Quyết định: MineGame.sys.mjs hỏi Windows mỗi 5 giây (SHQueryUserNotificationState và cửa sổ đang ở trước, qua js-ctypes). Hai lần liền thấy chương trình khác toàn màn hình thì cho thẻ không dùng ngủ, dọn cache, hạ ưu tiên CPU và bộ nhớ của mọi tiến trình, trả working set. Hết game thì đặt lại.
- Game web: actor MineGame nghe `fullscreenchange`; có canvas mà không có video thì coi là game, giữ thẻ đó thức và cho thẻ khác ngủ.
- Trang được phép gửi thông báo luôn thức để không lỡ tin nhắn.
- Hàm Windows trả HRESULT phải khai báo int32_t: ctypes.long trả về đối tượng, so với 0 luôn sai. Test gọi hàm thật để giữ điều này.
- Kết quả: bench/results/2026-12-30-game.md.

## D-016 — Giữ Gecko, giảm RAM bằng thẻ ngủ và trang thẻ mới riêng (2026-12-29)
- Bối cảnh: người dùng thấy trình duyệt nặng, từng cân nhắc viết lại bằng Rust. Quyết định giữ Gecko; Fission (tách tiến trình theo trang) luôn bật vì là lớp bảo mật.
- Quyết định: MineMemory.sys.mjs cho thẻ không xem trong `minebrowser.memory.sleepMinutes` phút đi ngủ, dùng luật loại trừ của TabUnloader, thêm: thẻ ghim, thẻ có chữ đang gõ, trang hỏi trước khi đóng. Rời máy 5 phút thì dọn cache mọi tiến trình.
- about:newtab và about:home là trang riêng, chạy trong tiến trình chính như about:preferences (patch 0104). Không khởi động Activity Stream nên bớt một tiến trình; gợi ý trên thanh địa chỉ dùng `browser.topsites.component.enabled`.
- Đo từng cách (bench/ram.mjs) và loại những cách không giảm: chỉnh GC và cache ảnh, tắt canvas GPU, WebRender phần mềm, bỏ tiến trình GPU.
- Chỉ chữ trong ô hoặc tệp đã chọn mới giữ thẻ thức; ô tick, danh sách và ô trống thì không, vì nhiều trang tự đặt chúng. Sau khi có thẻ ngủ, dọn bộ nhớ lúc người dùng ngừng tay 30 giây.
- Kết quả: bench/results/2026-12-29-ram.md và 2026-12-30-ram-30-the.md.

## D-015 — Giao diện bộ cài bằng WPF, NSIS lo phần cài (T5.2, 2026-12-27)
- Quyết định: minebrowser.nsi bung `MineSetupUI.exe` (installer/ui, C# + XAML) và để nó gọi lại chính bộ cài với `/S`. Luồng `/UPDATE`, `/S` và gỡ cài không đổi. Giao diện không chạy được thì dùng các trang MUI cũ.
- Lý do: .NET Framework 4 và csc có sẵn trong Windows 10/11 nên không thêm phụ thuộc. Đã loại: vẽ bằng nsDialogs (không bo góc, không chuyển động, ảnh mờ ở DPI cao).
- Khi không còn mã nguồn Firefox trên máy: `scripts\installer.ps1 -MakeNsis <makensis.exe> -Plugins <thư mục DLL>`.

## D-014 — Cập nhật bằng GitHub Releases (T5.4, 2026-12-27)
- Quyết định: MineUpdater.sys.mjs đọc releases/latest khi mở trình duyệt, mỗi giờ và khi mở cửa sổ About, so tag với pref `minebrowser.version` (phiên bản Firefox + số lần phát hành), hỏi người dùng, tải bộ cài, kiểm SHA-256, chạy với `/UPDATE`. Bộ cài chờ trình duyệt đóng, cài rồi mở lại đúng hồ sơ cũ.
- Phương án đã loại: MAR của Mozilla (cần máy chủ và khoá ký riêng). `--disable-updater` làm libxul dựng sẵn crash vì thiếu UpdateServiceStub, nên patch 0103 chỉ tắt ở tầng giao diện và bỏ lịch kiểm tra nền.

## D-012 — Tải video mọi trang bằng yt-dlp sidecar  (T4.2+, 2026-12-21)
- Bối cảnh: người dùng muốn tải video như Cốc Cốc (YouTube, Facebook, TikTok…). Các trang này phát qua MSE (`blob:`), không có file để tải; spec cũ chờ T4.3–T4.4 (ffmpeg HLS/DASH).
- Quyết định: đóng gói `yt-dlp.exe` (third_party/yt-dlp, kiểm SHA2-256SUMS) như aria2. Nút "Tải video" hiện trên mọi `<video>` không DRM; bấm vào thì parent chạy `yt-dlp -J` trên URL tài liệu (không lấy từ trang), hiện menu chất lượng; chọn xong thì yt-dlp tự tải (xử lý cả DASH/HLS, ghép bằng ffmpeg), MineDownloadService quản lý tiến trình/tạm dừng/huỷ như item thường (`engine: "ytdlp"`).
- Bảo mật: trang chỉ gửi id của lựa chọn; selector, URL, cookie đều do parent quyết định. Định dạng `has_drm` bị loại. Cookie chỉ gửi cho site không phải Google/YouTube, qua file tạm xoá ngay sau khi chạy.
- Lý do + phương án đã loại: tự viết bộ giải YouTube (đổi liên tục); chép luồng MSE khi phát (phải xem hết video). yt-dlp tải bằng downloader riêng (không qua aria2) để có tiến trình; `--concurrent-fragments` theo pref số kết nối.
- Ảnh hưởng: YtDlp.sys.mjs, MineDownloadService, MineMedia*, apply.ps1/postprocess.ps1/moz.build, KNOWN-ISSUES. ffmpeg + JS runtime (deno/node) đang lấy từ PATH của máy dev; bản phát hành phải đóng gói (T4.3).
- Phát hiện kèm: sự kiện media của JSWindowActor có lúc không tới actor (video lỗi sớm, preload="none", tải từ cache) → thêm quét lúc DOMContentLoaded và khi sniffer thấy response media.

## D-009 — Browser shell riêng và WebExtensions là hợp đồng tương thích (T3.0, 2026-12-11)
- Bối cảnh: mục tiêu sản phẩm là browser dùng Gecko làm lõi, giao diện riêng nhẹ, downloader video là tính năng chính và người dùng cần extension.
- Thực tế: Firefox desktop cung cấp WebExtensions; extension cũ kiểu overlay/XUL không còn là mục tiêu. MV3 có từ Firefox 109 nhưng API/manifest key có khác biệt giữa Firefox và Chromium.
- Quyết định: giữ WebExtensions chuẩn của Firefox, thiết kế shell MineBrowser riêng theo từng pha, chỉ thêm `browser.mineMedia` sau khi chứng minh WebExtensions chuẩn không đủ.
- Lý do: giữ tương thích extension mà không buộc extension gọi privileged code; giảm patch vào Firefox core.
- Ảnh hưởng: thêm docs/08-product-ui-and-extension-spec.md, docs/09-extension-compatibility.md, design/minebrowser-ui-wireframe.svg; roadmap đổi T3 thành shell/extension và T4 thành video.

## D-011 — Proxy theo Necko và nút video trong AnonymousContent (review T3–T4, 2026-12-21)
- Bối cảnh: review phần T3.1–T4.2 (do agent khác làm) thấy: `manualProxy()` coi proxy hệ thống (`network.proxy.type` = 5, mặc định) là "không hỗ trợ" nên mọi lượt tải và nút "Tải video" đều rơi về Firefox; test che lỗi vì ép proxy = 0. Nút video được chèn vào DOM trang và actor nghe scroll/MutationObserver trên mọi trang http(s).
- Thực tế: `nsIProtocolProxyService.asyncResolve` trả route thật cho từng URL (PAC/WPAD/hệ thống). `Document.insertAnonymousContent()` (dom/webidl/Document.webidl) cho lớp phủ trang không thấy được, như ScreenshotsOverlayChild.
- Quyết định: `MineDownloadService.proxyFor(url)` thay `manualProxy()`, proxy truyền theo từng lượt tải (`all-proxy`), không còn `--all-proxy` toàn cục. Actor MineMedia chỉ tạo khi có sự kiện media (`loadstart`, `loadedmetadata`, `emptied`, `encrypted`); nút nằm trong AnonymousContent; scroll/resize chỉ nghe khi đang có video. Chỉ URL đang phát trực tiếp trong `<video>` mới được tải; candidate chỉ thấy qua mạng (có thể là segment MSE) không được lưu thành video. Bỏ cờ `partial` theo mã 206 vì `<video>` luôn tải bằng Range.
- Lý do: dùng đúng cấu hình mạng của người dùng; trang không đọc, gỡ hay giả click được nút; trang không có video không tốn gì.
- Ảnh hưởng: MineDownloadService, Aria2Process, MineDownloadInterceptor, MineMedia*.sys.mjs, test browser_mine_media_button.js, 03 mục 4.3, KNOWN-ISSUES.

## D-010 — Wrapper mach dùng Python UTF-8 và không dừng vì stty (T3.1, 2026-12-12)
- Bối cảnh: MozillaBuild có Python ở `C:\mozilla-build\python3`, nhưng wrapper chưa đưa thư mục đó vào PATH; PowerShell còn coi cảnh báo `stty` của login shell là lỗi terminating.
- Thực tế: `mach` báo thiếu `python3`, sau đó formatter lint báo lỗi code page cp1252.
- Quyết định: helper thêm Python MozillaBuild vào PATH, đặt `PYTHONIOENCODING=utf-8`/`PYTHONUTF8=1`, và cho native bash command chạy qua `ErrorActionPreference=Continue` để nhận exit code thật của mach.
- Lý do: giữ nguyên môi trường MozillaBuild, không sửa Windows global settings.
- Ảnh hưởng: `scripts/mach.ps1`; build, test và lint tiếp tục ghi exit code thật.

---

## D-008 — Đóng gói aria2c.exe (T2.3, 2026-12-10)
- Nguồn: aria2 1.37.0 win-64bit-build1 từ GitHub chính thức, người dùng cho phép tải. Upstream không công bố checksum và exe không ký → ghi SHA256 lần đầu (third_party/aria2/SHA256SUMS); apply.ps1 và postprocess.ps1 đều kiểm lại.
- Vị trí: thư mục app `<install>/browser/aria2c.exe` (XCurProcD). Bản dev: FINAL_TARGET_FILES trong moz.build. Bản đóng gói: postprocess.ps1 chép (package-manifest không biết file này). Binary không commit (.gitignore).

## D-007 — Giữ firefox.exe, thêm minebrowser.exe (T0.4, 2026-12-10)
- Thực tế: browser/app/pbproxy/pbproxy.cpp:60 ghép cứng `MOZ_APP_NAME ".exe"` → private_browsing.exe luôn gọi firefox.exe. Đổi MOZ_APP_NAME cần build lại lõi (trái D-002).
- Quyết định: postprocess.ps1 giữ firefox.exe, tạo minebrowser.exe (cùng binary) cho shortcut; rcedit đổi icon + ProductName/FileDescription/CompanyName cho cả firefox.exe, minebrowser.exe, private_browsing.exe. Exe gốc vốn không ký nên rcedit không phá chữ ký nào.

## D-006 — Khởi động trình tải qua category manifest, chỉ 2 patch (T2.1, 2026-12-10)
- Bối cảnh: 03 dự kiến sửa BrowserGlue để khởi động.
- Thực tế: Fx153 có category `browser-first-window-ready`, `browser-window-delayed-startup`, `browser-quit-application-granted` (mẫu: browser/components/tabnotes).
- Quyết định: `minedownloads.manifest` đăng ký 3 hàm của MineDownloadsUI. Chỉ còn 2 patch: 0100 (thêm "minedownloads" vào DIRS của browser/components/moz.build) và 0101 (móc trong HelperAppDlg.sys.mjs, bọc try/catch, lỗi thì Firefox tự tải).
- Ctrl+J: bắt sự kiện `command` của `Tools:Downloads` ở pha capture, không cần patch browser-sets.js.

## D-005 — Không dùng session file của aria2; tự quản GID (T2.5, 2026-12-10)
- Quyết định: mỗi mục có GID 16 hex do ta sinh, lưu trong `<profile>/minedownloads.json` (ghi nguyên tử qua tmpPath). Khi khởi động lại trình duyệt hoặc aria2, các mục chưa xong được addUri lại cùng GID/dir/out và aria2 tiếp tục nhờ file `.aria2` + `--continue=true`.
- Lý do: session file chứa header (cookie) dạng rõ; tự quản giúp không bao giờ lưu cookie xuống đĩa (header tính lại lúc tiếp tục). Mục ẩn danh không bao giờ được lưu.

## D-004 — Prefs của MineBrowser đặt trong firefox-branding.js (T1.2, 2026-12-10)
- Thực tế: defaults/preferences được nạp theo thứ tự chữ cái ngược nên firefox-branding.js nạp sau firefox.js và thắng (test_branding_prefs.js khẳng định app.normandy.enabled=false ghi đè firefox.js).
- Quyết định: không patch firefox.js; mọi pref mặc định nằm ở src/browser/branding/minebrowser/pref/firefox-branding.js.

## D-003 — Bỏ 6 pref trong 04 vì không tồn tại ở Fx153 (T1.2, 2026-12-10)
- Đã tra source: extensions.pocket.enabled, browser.shopping.experience2023.enabled, network.predictor.enabled, browser.ping-centre.telemetry, browser.newtabpage.activity-stream.feeds.telemetry, browser.low_commit_space_threshold_mb không còn được đọc ở đâu.
- Quyết định: không đặt (pref chết chỉ gây nhầm). docs/04 đã đánh dấu.

## D-002 — Không tự biên dịch lõi Gecko (2026-12-07, người dùng quyết định)
- Quyết định: dùng artifact build (lõi đã biên dịch sẵn của Mozilla). MineBrowser chỉ gồm frontend, branding, tính năng.
- Hệ quả: không PGO/LTO/AVX2 riêng; không sửa C++; đổi tên exe và icon bằng hậu xử lý; dùng cơ chế cập nhật đơn giản. Xem 01 mục 1.1.

## D-001 — Trình tải dùng aria2 sidecar (2026-12-07)
- Quyết định: dùng aria2c.exe qua JSON-RPC, không tự viết bộ tải đa luồng. Trường hợp không chuyển giao được (POST, auth, blob, proxy phức tạp) thì để Firefox tự tải.
- Xem 01 mục 4, 03 mục 4–5.
