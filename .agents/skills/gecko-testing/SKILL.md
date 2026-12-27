---
name: gecko-testing
description: >-
  How to write and run automated tests (xpcshell unit tests, browser-chrome
  mochitests) and how to do evidence-based manual tests for MineBrowser
  components. Use this skill when a task's acceptance criteria require tests, when
  adding test files, or when a test fails.
---

# gecko-testing — Kiểm thử có bằng chứng

## 1. Bố trí
```
src/browser/components/minedownloads/test/
├─ unit/xpcshell.toml       + test_*.js
└─ browser/browser.toml     + browser_*.js + file hỗ trợ
```
Đăng ký trong `moz.build` của component:
```python
XPCSHELL_TESTS_MANIFESTS += ["test/unit/xpcshell.toml"]
BROWSER_CHROME_MANIFESTS += ["test/browser/browser.toml"]
```
Bản ESR cũ có thể dùng `.ini` thay `.toml`: xem component khác trong ENGINE dùng loại nào.
`release.mozconfig` có `--disable-tests`, nên chỉ chạy test với cấu hình `dev`.

## 2. xpcshell (logic thuần, không giao diện)
`xpcshell.toml`:
```toml
[DEFAULT]

["test_utils.js"]
```
`test_utils.js`:
```js
const { MineDownloadUtils } = ChromeUtils.importESModule(
  "resource:///modules/minedownloads/MineDownloadUtils.sys.mjs"
);

add_task(async function test_sanitize_strips_path_traversal() {
  Assert.equal(MineDownloadUtils.safeFileName("../../evil.exe"), "evil.exe");
});
```
Máy chủ HTTP giả (ví dụ giả lập aria2 JSON-RPC):
```js
const { HttpServer } = ChromeUtils.importESModule("resource://testing-common/httpd.sys.mjs");
const server = new HttpServer();
server.registerPathHandler("/jsonrpc", (req, resp) => { /* đọc req.bodyInputStream, ghi JSON */ });
server.start(-1);
registerCleanupFunction(() => new Promise(r => server.stop(r)));
const port = server.identity.primaryPort;
```
Chạy: `scripts\mach.ps1 test browser/components/minedownloads/test/unit`

## 3. Browser mochitest (có cửa sổ trình duyệt thật)
- File phục vụ qua server test: thêm vào `support-files` trong `browser.toml`; truy cập ở `https://example.com/browser/browser/components/minedownloads/test/browser/<file>`.
- Ép header (ví dụ ép tải xuống): tạo file `<file>^headers^` cạnh file đó, nội dung `Content-Disposition: attachment; filename="test.bin"`.
- Mẫu:
```js
add_task(async function test_large_file_goes_to_aria2() {
  await SpecialPowers.pushPrefEnv({ set: [["minebrowser.downloads.minSizeKB", 1]] });
  await BrowserTestUtils.withNewTab(TEST_URL, async browser => {
    // kích hoạt tải, chờ MineDownloadService phát "completed"
    await TestUtils.topicObserved("minedownloads-changed", (s, data) => JSON.parse(data).type === "completed");
  });
});
```
- Test cần aria2 thật: kiểm tra `aria2c.exe` có trong `GreBinD`; nếu không có thì `todo()` kèm thông báo rõ, **không** cho pass giả.

## 4. Kiểm thử thủ công (khi tự động hoá không được)
Ghi vào báo cáo theo mẫu:
```
### Thủ công: <tên ca>
- Bước: 1… 2… 3…
- Kỳ vọng: …
- Thực tế: …   (bằng chứng: lệnh + output / ảnh reports/img/… / người dùng xác nhận lúc …)
- Kết quả: Đạt / Không đạt / CHƯA KIỂM CHỨNG
```
Ca cần mắt người (giao diện, cảm nhận tốc độ) mà agent không tự xem được → gom lại để người dùng kiểm ở điểm dừng cuối giai đoạn. Trước khi người dùng xác nhận, ghi "CHƯA KIỂM CHỨNG".

## 5. Bằng chứng cho file tải về
```powershell
Get-Item <file> | Select-Object Name, Length, LastWriteTime
Get-FileHash <file> -Algorithm SHA256
Get-Item <file> -Stream * | Select-Object Stream, Length     # có Zone.Identifier?
Get-Content <file> -Stream Zone.Identifier
```

## 6. Test hỏng
Đọc toàn bộ thông báo lỗi trước khi sửa. Không sửa assertion cho khớp kết quả sai. Nếu test sai thật (kỳ vọng sai so với spec) → sửa test và ghi lý do vào báo cáo.
