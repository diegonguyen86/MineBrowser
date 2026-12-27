# Thành phần bên thứ ba

Các tệp exe dưới đây không nằm trong repo. SHA256 được kiểm khi build.

| Thành phần | Phiên bản | Giấy phép | Mã nguồn |
|---|---|---|---|
| Mozilla Firefox (Gecko) | 153.8.0esr | MPL 2.0 (chi tiết: `about:license`) | https://github.com/mozilla-firefox/firefox, tag `FIREFOX_153_8_0esr_RELEASE` |
| aria2 (`aria2c.exe`) | 1.37.0 | GPL-2.0-or-later, có ngoại lệ OpenSSL ([COPYING](third_party/aria2/COPYING), [LICENSE.OpenSSL](third_party/aria2/LICENSE.OpenSSL)) | https://github.com/aria2/aria2/tree/release-1.37.0 |
| yt-dlp (`yt-dlp.exe`) | 2026.12.12 | Unlicense; exe còn gói Python và thư viện theo giấy phép riêng, có cả GPL-3.0 ([danh sách](third_party/yt-dlp/THIRD_PARTY_LICENSES.txt)) | https://github.com/yt-dlp/yt-dlp/tree/2026.12.12 |
| rcedit (chỉ dùng khi build) | 2.0.0 | MIT | https://github.com/electron/rcedit |

aria2 và yt-dlp chạy như chương trình riêng, không liên kết vào trình duyệt.

SHA256:
- `aria2c.exe`: `be2099c214f63a3cb4954b09a0becd6e2e34660b886d4c898d260febfe9d70c2`
- `yt-dlp.exe`: `4ecf269cf8d492df9a1e5c8b52658a2b531bb18cb7739045229707fa3d8c76b6`
- `rcedit-x64.exe`: `3e7801db1a5edbec91b49a24a094aad776cb4515488ea5a4ca2289c400eade2a`

Bản cài đặt để các giấy phép này trong thư mục `licenses`.
