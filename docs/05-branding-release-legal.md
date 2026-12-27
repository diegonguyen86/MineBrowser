# 05 — Thương hiệu, pháp lý, đóng gói, cập nhật

## 1. Định danh sản phẩm (đổi tên ở đây, agent đồng bộ mọi nơi)
| Khoá | Giá trị tạm |
|---|---|
| Tên hiển thị | MineBrowser |
| app-name (exe, thư mục profile) | `minebrowser` |
| Vendor | MineBrowser Project |
| Bundle ID / AppUserModelID | `MineBrowser.MineBrowser` |
| Thư mục branding | `browser/branding/minebrowser/` |
| Tiền tố pref | `minebrowser.` |
| URL trang chủ / cập nhật | `https://<tên-miền-của-bạn>/...` (chưa có — để placeholder `https://example.invalid/`) |

## 2. Thương hiệu Firefox — BẮT BUỘC gỡ
Mozilla cho phép dùng **mã nguồn** (MPL 2.0) nhưng **không** cho dùng tên/logo "Firefox", "Mozilla" cho sản phẩm phái sinh.
- Tạo branding riêng bằng cách copy `browser/branding/unofficial/` → `browser/branding/minebrowser/`, rồi thay:
  - `configure.sh` (`MOZ_APP_DISPLAYNAME`, `MOZ_MACBUNDLE_ID`…), `locales/en-US/brand.ftl` + `brand.properties` (tên), các icon (`firefox.ico`, `firefox64.ico`, `default16..256.png`, `document.ico`, `VisualElements_*.png`, `wizHeader.bmp`, `wizWatermark.bmp`…). Danh sách icon chính xác: agent liệt kê từ thư mục `unofficial` của bản đang dùng.
  - Icon: cần thiết kế riêng (SVG gốc 1024px → script xuất các kích thước). Placeholder tạm cũng phải **không** giống logo Firefox.
- Tìm chuỗi "Firefox" còn sót trong UI: `rg -i "firefox" browser/locales/en-US` — chuỗi đi qua `-brand-short-name` thì tự đổi; chuỗi hardcode thì patch.
- Không dùng dịch vụ của Mozilla mà điều khoản cấm bản phái sinh (xem mục 5).

## 3. Giấy phép
| Thành phần | Giấy phép | Nghĩa vụ |
|---|---|---|
| Firefox/Gecko | MPL 2.0 | File MPL đã sửa phải công khai mã nguồn (đưa repo patch lên GitHub public là đạt). Giữ nguyên header giấy phép. File mới của ta có thể chọn giấy phép khác, nhưng **khuyên dùng MPL 2.0** cho đơn giản. |
| aria2 | GPL-2.0-or-later | Phát hành exe riêng (không link) — kèm `LICENSE`, ghi phiên bản, link tải source đúng phiên bản. |
| ffmpeg | LGPL 2.1+ (bản build không GPL) | Kèm LICENSE, link source, ghi cấu hình build. Tránh bản build `--enable-gpl/--enable-nonfree`. |
| Font/icon bên thứ ba | tuỳ | Ghi lại trong `about:license` (patch thêm mục vào `toolkit/content/license.html`). |

Tạo file `THIRD_PARTY_NOTICES.md` ở gốc repo, liệt kê mọi thành phần ngoài + phiên bản + giấy phép + SHA256.

### Rủi ro pháp lý của tính năng tải
- Tải video từ trang web: chỉ hỗ trợ nội dung không DRM, không viết code riêng cho từng nền tảng lớn để lách hạn chế của họ. Ghi điều khoản sử dụng: người dùng tự chịu trách nhiệm bản quyền nội dung tải.
- Torrent (GĐ3): tắt mặc định.
- Không phải tư vấn pháp lý — nếu phát hành thương mại tại Việt Nam, nên hỏi luật sư về SHTT.

## 4. Đóng gói & phân phối (Windows)
- `./mach build installer` → NSIS installer (`obj-*/dist/install/sea/*.exe`). Đóng gói thêm `aria2c.exe`, `ffmpeg.exe` qua `browser/installer/package-manifest.in` (thêm dòng `@BINPATH@/aria2c.exe`…) + moz.build `FINAL_TARGET_FILES`.
- Bản portable: zip từ `./mach package`.
- **Ký số Authenticode** (code signing certificate, khuyên loại EV hoặc dịch vụ ký đám mây như Azure Trusted Signing): không ký → Windows SmartScreen chặn "Unknown publisher", nhiều antivirus báo sai. Ký: `minebrowser.exe`, mọi `.dll`, `aria2c.exe`, `ffmpeg.exe`, installer. Đây là việc **người dùng phải tự mua và giữ khoá**; agent chỉ viết script ký đọc khoá từ biến môi trường / CI secret, không bao giờ commit khoá.

## 5. Dịch vụ & khoá API
| Dịch vụ | Tình trạng với bản phái sinh | Việc cần làm |
|---|---|---|
| Google Safe Browsing | Không dùng khoá của Mozilla | Đăng ký khoá Safe Browsing API riêng, truyền qua mozconfig `--with-google-safebrowsing-api-keyfile` |
| Vị trí (geolocation) | Mozilla Location Service đã ngừng; Firefox dùng Google | Khoá riêng hoặc tắt (`geo.provider.network.url` rỗng) |
| Widevine (Netflix, Spotify…) | CDM tải về qua GMP của Mozilla; nhiều fork vẫn dùng được nhưng **không có cam kết**. | Ghi rõ là hạn chế đã biết. Thử nghiệm thực tế. |
| Firefox Sync / Mozilla Account | Nhiều fork (Floorp, Zen) vẫn kết nối. Phụ thuộc điều khoản Mozilla. | Giữ mặc định; xem lại điều khoản trước khi phát hành. |
| Add-ons (AMO) | Dùng được | Giữ chữ ký add-on bắt buộc (`xpinstall.signatures.required=true`) |
| Tìm kiếm mặc định | Hợp đồng tìm kiếm là của Mozilla | Cấu hình engine mặc định (Google/Bing/DuckDuckGo/Cốc Cốc search…) qua search config của ta |

## 6. Cập nhật tự động
Hai lựa chọn:
1. **Updater gốc của Firefox (MAR)** — chuẩn nhất: tạo file MAR (complete + partial) bằng `tools/update-packaging/`, ký MAR bằng khoá riêng (thay chứng chỉ MAR trong `toolkit/mozapps/update/updater/` — đây là patch C++ nhỏ: đổi file `.der`), máy chủ trả XML theo định dạng update.xml của Mozilla. Phức tạp hơn nhưng cập nhật nền, không cần quyền admin nhờ Maintenance Service.
2. **Đơn giản (MVP)** — tắt updater gốc (`--disable-updater`), module JS của ta mỗi 24 giờ đọc `https://<domain>/update.json` (`{version, url, sha256, signature}`), nếu có bản mới thì hiện thanh thông báo, tải installer, kiểm SHA256 + chữ ký, chạy installer.

**Chọn (2).** Phương án (1) cần thay chứng chỉ MAR biên dịch trong updater (C++) → trái quyết định không build lõi (01 mục 1.1). Chạy với `--disable-updater` hoặc tắt bằng policy `DisableAppUpdate`.

**Cam kết bảo mật**: mỗi khi Mozilla phát hành bản ESR vá bảo mật (xem https://www.mozilla.org/security/advisories/), phải phát hành bản tương ứng **trong ≤ 7 ngày**. CI nên tự kiểm tra tag mới hằng ngày.

## 7. CI (GitHub Actions, giai đoạn sau)
- Artifact build nhẹ nên runner Windows mặc định của GitHub Actions có thể chạy được (cần kiểm chứng thời gian). Khoá ký số để trong CI secret.
- Pipeline: `fetch` → `apply` → `build` (release) → `test` (xpcshell + mochitest của ta) → `package` → `sign` → `upload` + tạo `update.json`.
- Cache `~/.mozbuild` + sccache để rút ngắn.
