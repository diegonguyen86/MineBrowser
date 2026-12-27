# 09 — Ma trận tương thích extension

MineBrowser giữ nền WebExtensions của Firefox. Mục tiêu là chạy extension Firefox bình thường; extension Chrome-only có thể cần bản tương thích riêng.

| Nhóm | Mục tiêu | Kiểm chứng |
|---|---|---|
| AMO WebExtension | Cài, bật, tắt, cập nhật | extension mẫu đã ký + about:addons |
| Temporary extension | Load khi phát triển | about:debugging → This Firefox |
| MV2 | Background page, action, content script | mẫu MV2 nội bộ |
| MV3 | Event page (`background.scripts`), action, scripting. Firefox desktop chưa bật `background.service_worker` | mẫu MV3 nội bộ |
| Download | downloads API | pause/resume/erase |
| Network | webRequest/webNavigation theo quyền | metadata, không log secret |
| UI | popup/options/sidebar/theme | smoke test từng surface |
| Native messaging | chỉ khi người dùng cài host riêng | không đóng gói mặc định |

Tham khảo: [Mozilla Add-ons](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons), [WebExtensions APIs](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API), [Manifest V3 migration](https://extensionworkshop.com/documentation/develop/manifest-v3-migration-guide/).
