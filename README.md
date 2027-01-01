<p align="center"><img src="design/brand/logo.svg" width="128" alt="Logo MineBrowser: thuyền giấy trên sóng"></p>

# MineBrowser

> **Dự án đã dừng từ 01/01/2027.** Không còn bản vá bảo mật mới, nên không dùng trình duyệt này để lướt web hằng ngày. Mã nguồn giữ lại để tham khảo.

Trình duyệt cho Windows dùng lõi Firefox (Gecko), có sẵn trình tải xuống đa luồng và nút tải video ngay trên trang.

> Dự án cá nhân, đang phát triển. Không liên kết với Mozilla. "Firefox" là thương hiệu của Mozilla Foundation.

## Cài đặt
Tải `MineBrowser-Setup-….exe` ở [bản phát hành mới nhất](https://github.com/diegonguyen86/MineBrowser/releases/latest) rồi chạy. Cần Windows 10 hoặc 11 bản 64-bit, không cần quyền quản trị. Trình duyệt tự báo khi có bản mới.

<p align="center"><img src="docs/images/setup.png" width="560" alt="Cửa sổ cài đặt MineBrowser"></p>

<p align="center"><img src="docs/images/newtab.png" width="820" alt="Trang thẻ mới ở chế độ sáng và tối"></p>

## Tính năng
- **Tải video và audio:** rê chuột lên video để hiện nút Download và chọn chất lượng, hoặc mở bảng "Tải video & audio" trên thanh công cụ. Có xuất MP3. Dùng [yt-dlp](https://github.com/yt-dlp/yt-dlp).
- **Bắt luồng HLS/DASH** mà trang đang phát, khi yt-dlp không biết trang đó.
- **Tải tệp đa luồng** bằng [aria2](https://github.com/aria2/aria2): tạm dừng, tải tiếp, kể cả sau khi mở lại trình duyệt.
- **Nhẹ RAM:** thẻ không xem trong 15 phút tự ngủ và tải lại khi mở. Thẻ đã ghim, đang phát tiếng hoặc có chữ đang gõ thì luôn thức. Đổi thời gian hoặc bật **Super saver** ở Settings → Tabs and browsing → Memory.
- **Nhường máy cho game:** khi có game chạy toàn màn hình, thẻ không dùng đi ngủ và RAM được trả lại cho Windows ([số đo](bench/results/2026-12-30-game.md)). Thẻ có game web thì luôn thức.
- **Tiếng Việt** sẵn có, đổi sang tiếng Anh trong Cài đặt → Ngôn ngữ.
- Trang thẻ mới riêng, tự thêm trang hay dùng, không quảng cáo, không tin tức.
- Tắt sẵn telemetry và một số tính năng thừa. Vẫn cài được tiện ích của Firefox.

## Giới hạn
- Không tải nội dung có DRM (Netflix, một số video Vimeo...).
- Cần `ffmpeg` trên PATH để ghép hình với tiếng và xuất MP3, và `deno` hoặc `node` để tải từ YouTube.
- Exe chưa ký số nên Windows SmartScreen có thể cảnh báo.
- Danh sách đầy đủ: [docs/KNOWN-ISSUES.md](docs/KNOWN-ISSUES.md).

## Build trên Windows
Dự án không biên dịch lõi: `mach` tải lõi Gecko dựng sẵn của Mozilla rồi đóng gói giao diện của MineBrowser lên trên.

Cần có: [MozillaBuild](https://firefox-source-docs.mozilla.org/setup/windows_build.html) ở `C:\mozilla-build`, Git, PowerShell 7 và khoảng 25 GB trống. Mã nguồn Firefox mặc định nằm ở `D:\mozbuild\engine` (đổi bằng tham số `-Engine`).

Tải ba tệp exe sau, không có trong repo. Script sẽ kiểm SHA256 trước khi dùng:

| Tệp | Nguồn và phiên bản |
|---|---|
| `third_party\aria2\aria2c.exe` | [VERSION](third_party/aria2/VERSION) |
| `third_party\yt-dlp\yt-dlp.exe` | [VERSION](third_party/yt-dlp/VERSION) |
| `tools\rcedit-x64.exe` | [RCEDIT-VERSION](tools/RCEDIT-VERSION) |

```powershell
scripts\fetch.ps1                 # lấy mã nguồn Firefox theo upstream.json
scripts\mach.ps1 bootstrap --no-system-changes   # lần đầu: chọn "Firefox for Desktop Artifact Mode"
scripts\apply.ps1                 # chép src/ và áp patches/
scripts\mach.ps1 build
scripts\mach.ps1 package-multi-locale --locales en-US vi
scripts\postprocess.ps1           # tạo dist\MineBrowser\minebrowser.exe
scripts\installer.ps1             # tạo bộ cài dist\MineBrowser-Setup-<phiên bản>.exe
```

Phát hành bản mới: tăng `minebrowser.version` trong `src/browser/branding/minebrowser/pref/firefox-branding.js`, build lại như trên, commit, push, rồi chạy:

```powershell
scripts\release.ps1 -Notes docs\releases\<phiên bản>.md
```

Chạy test:

```powershell
scripts\mach.ps1 test browser/components/minedownloads/test/browser
scripts\mach.ps1 xpcshell-test browser/components/minedownloads/test/unit
```

## Cấu trúc
| Thư mục | Nội dung |
|---|---|
| `src/` | Mã của MineBrowser; phần chính ở `src/browser/components/minedownloads/` |
| `patches/` | Các bản vá nhỏ lên mã Firefox |
| `scripts/` | Lấy mã, áp bản vá, build, đóng gói |
| `installer/` | Bộ cài NSIS, cửa sổ cài đặt ở `installer/ui/` (WPF) |
| `docs/` | Thiết kế, quyết định kỹ thuật, lỗi đã biết |
| `design/` | Logo và bộ nhận diện "Bé Thuyền" |

`GEMINI.md`, `PROGRESS.md`, `reports/` và `.agents/` là quy tắc và nhật ký làm việc của AI agent trong dự án.

## Bảo mật
- aria2 chỉ nghe trên `127.0.0.1`, cổng và khóa ngẫu nhiên mỗi lần chạy. Cookie không được lưu cùng danh sách tải.
- Mỗi ngày trình duyệt đọc GitHub Releases của dự án một lần (tắt được trong Settings). Bộ cài tải về phải khớp SHA-256 mà GitHub công bố, và chỉ chạy khi bạn đồng ý. Bộ cài chưa ký số, nên độ an toàn của bản cập nhật dựa vào tài khoản GitHub của dự án.
- Khi Firefox ESR có bản vá, cần đổi `upstream.json`, build lại và phát hành.
- Phát hiện lỗ hổng: đừng mở issue công khai, hãy [báo riêng tại đây](https://github.com/diegonguyen86/MineBrowser/security/advisories/new).

## Sử dụng có trách nhiệm
Chỉ tải nội dung bạn có quyền tải. Một số trang, trong đó có YouTube, cấm tải trong điều khoản dịch vụ. Người dùng tự chịu trách nhiệm về bản quyền.

## Giấy phép
[Mozilla Public License 2.0](LICENSE), trừ tệp có ghi khác ở đầu tệp. Thành phần bên thứ ba: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
