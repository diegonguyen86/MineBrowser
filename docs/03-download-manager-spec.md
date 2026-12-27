# 03 — Đặc tả trình tải xuống tích hợp (MineDownloads)

## 1. Phạm vi tính năng

| Mã | Tính năng | Giai đoạn |
|---|---|---|
| F1 | Chặn tải file và giao cho aria2 tải đa luồng (mặc định 8, tối đa 16 kết nối) | MVP |
| F2 | Tạm dừng / tiếp tục / huỷ / thử lại; tiếp tục được sau khi tắt trình duyệt | MVP |
| F3 | Hàng đợi: tối đa N file tải song song (mặc định 3) | MVP |
| F4 | Giới hạn tốc độ toàn cục | MVP |
| F5 | Nút toolbar có vòng tiến độ + panel danh sách | MVP |
| F6 | Trang quản lý đầy đủ (lọc, tìm, sắp xếp, mở file/thư mục, sao chép link) | MVP |
| F7 | Tự xếp file vào thư mục con theo loại (Video, Nhạc, Tài liệu, Nén, Chương trình, Khác) | MVP |
| F8 | Fallback về trình tải gốc của Firefox khi không chuyển giao được | MVP (bắt buộc) |
| F9 | Phát hiện video/audio trên trang, nút nổi "Tải video" | Giai đoạn 2 |
| F10 | Tải luồng HLS (.m3u8) / DASH (.mpd) không DRM → ghép MP4 bằng ffmpeg | Giai đoạn 2 |
| F11 | Torrent / magnet qua aria2 | Giai đoạn 3 (tuỳ chọn, xem pháp lý) |
| F12 | Lên lịch tải, tắt máy khi xong | Giai đoạn 3 |

**Không làm (luật cứng):** vượt DRM (Widevine/EME), xử lý riêng để tải video YouTube/Netflix/Spotify… vi phạm điều khoản dịch vụ, giải mã nội dung mã hoá. Nếu `<video>` có `mediaKeys` khác null → không hiện nút tải.

## 2. Thành phần & file

```
src/browser/components/minedownloads/
├─ moz.build
├─ jar.mn
├─ MineDownloadService.sys.mjs      # singleton: hàng đợi, trạng thái, lưu trữ, sự kiện
├─ MineDownloadInterceptor.sys.mjs  # quyết định chặn hay fallback
├─ Aria2Process.sys.mjs             # spawn/giám sát aria2c.exe
├─ Aria2Client.sys.mjs              # JSON-RPC qua WebSocket
├─ FfmpegRunner.sys.mjs             # (GĐ2) chạy ffmpeg cho HLS/DASH
├─ MineMediaSniffer.sys.mjs         # (GĐ2) observer network bắt media theo tab
├─ MineDownloadUtils.sys.mjs        # tên file, phân loại, định dạng byte/tốc độ, cookie→header
├─ actors/
│   ├─ MineMediaParent.sys.mjs      # (GĐ2)
│   └─ MineMediaChild.sys.mjs       # (GĐ2)
├─ content/
│   ├─ manager.xhtml / manager.js / manager.css   # trang quản lý
│   ├─ panel.inc.xhtml / panel.js                 # panel toolbar
│   └─ overlay.css                                # nút "Tải video" trong trang
├─ (chuỗi en-US: src/browser/locales/en-US/browser/minedownloads.ftl — xem skill gecko-frontend)
├─ (chuỗi vi: src/l10n/vi/browser/minedownloads.ftl)
└─ test/
    ├─ unit/        (xpcshell: utils, client với aria2 giả)
    └─ browser/     (mochitest-browser: UI, chặn tải)
```
Đăng ký vào build: thêm `"minedownloads"` vào `DIRS` của `browser/components/moz.build` (đây là 1 patch nhỏ).

## 3. Mô hình dữ liệu

### 3.1 DownloadItem (lưu trong `<profile>/minedownloads.json`)
```jsonc
{
  "version": 1,
  "items": [
    {
      "id": "md_1733560000000_ab12",     // id nội bộ, ổn định
      "gid": "2089b05ecca3d829",          // gid của aria2 (đổi được sau khi khởi động lại)
      "kind": "file",                     // file | hls | dash | torrent
      "url": "https://example.com/a.zip",
      "finalUrl": "https://cdn.example.com/a.zip",
      "referrer": "https://example.com/page",
      "pageTitle": "Trang tải",
      "fileName": "a.zip",
      "dir": "D:\\Downloads\\Nén",
      "category": "archive",              // video|audio|document|archive|program|image|other
      "mime": "application/zip",
      "totalBytes": 104857600,            // -1 nếu không rõ
      "completedBytes": 52428800,
      "speedBps": 0,
      "connections": 8,
      "resumable": true,
      "status": "paused",                 // queued|active|paused|completed|error|removed
      "error": null,                      // { "code": "...", "message": "..." }
      "createdAt": 1733560000000,
      "completedAt": null,
      "private": false                    // item từ cửa sổ riêng tư KHÔNG bao giờ được ghi xuống file
    }
  ]
}
```
- Ghi file: `IOUtils.writeJSON(path, data, { tmpPath: path + ".tmp" })` (ghi nguyên tử), **debounce 1 giây**, và ghi ngay khi tắt trình duyệt (`AsyncShutdown.profileBeforeChange.addBlocker`).
- Không lưu cookie/header nhạy cảm vào JSON. Khi resume sau khởi động lại mà cần cookie → lấy lại từ `Services.cookies` lúc đó.
- aria2 cũng được chạy với `--save-session=<profile>/minedownloads.aria2session --save-session-interval=30` để resume ở mức đoạn.

### 3.2 Sự kiện mà Service phát ra (cho UI)
`Services.obs.notifyObservers(null, "minedownloads-changed", JSON.stringify({ type, id }))`
với `type` ∈ `added | updated | removed | completed | error`. UI tự gọi `MineDownloadService.getItem(id)` để lấy dữ liệu mới. Tiến độ (`updated`) gộp, tối đa **2 lần/giây** mỗi item.

### 3.3 API công khai của `MineDownloadService`
```js
init(): Promise<void>                // gọi 1 lần sau cửa sổ đầu tiên mở; khởi động aria2 lười (lazy) khi có download đầu tiên
add(request: DownloadRequest): Promise<string /*id*/>
pause(id), resume(id), cancel(id, { deleteFile }), retry(id), remove(id)
pauseAll(), resumeAll()
openFile(id), showInFolder(id), copyUrl(id)
list({ status?, category?, query? }): DownloadItem[]
getItem(id): DownloadItem
setGlobalSpeedLimit(bytesPerSec /*0 = không giới hạn*/)
shutdown(): Promise<void>
```
```ts
type DownloadRequest = {
  url: string, referrer?: string, fileName?: string, dir?: string, mime?: string,
  totalBytes?: number, headers?: string[],   // ví dụ ["Cookie: a=b", "User-Agent: ..."]
  originAttributes: object,                  // từ channel/browsingContext — để biết private/container
  kind?: "file" | "hls" | "dash" | "torrent", pageTitle?: string
}
```

## 4. Tiến trình aria2

### 4.1 Khởi chạy (`Aria2Process.sys.mjs`)
- Đường dẫn: `Services.dirsvc.get("GreBinD", Ci.nsIFile)` + `aria2c.exe` (file được đóng gói cạnh `minebrowser.exe`).
- Dùng `Subprocess.call({ command, arguments, stderr: "pipe" })`.
- Cổng: chọn cổng trống ngẫu nhiên 49152–65535 (thử bind; nếu aria2 báo lỗi cổng → thử cổng khác, tối đa 5 lần).
- Secret: 32 byte ngẫu nhiên từ `crypto.getRandomValues`, hex, **tạo mới mỗi lần khởi chạy**, chỉ giữ trong bộ nhớ.
- Tham số bắt buộc:
```
--enable-rpc=true --rpc-listen-all=false --rpc-listen-port=<port> --rpc-secret=<secret>
--rpc-allow-origin-all=false
--continue=true --max-concurrent-downloads=<pref maxConcurrent>
--split=<conn> --max-connection-per-server=<conn> --min-split-size=1M
--file-allocation=falloc --auto-file-renaming=true --allow-overwrite=false
--check-certificate=true --ca-certificate=<xem 4.3>
--max-tries=5 --retry-wait=3 --timeout=30 --connect-timeout=15
--save-session=<profile>\minedownloads.aria2session --save-session-interval=30
--input-file=<cùng file session nếu tồn tại>
--disable-ipv6=false --console-log-level=warn --summary-interval=0
--stop-with-process=<PID của trình duyệt>    # aria2 tự thoát nếu trình duyệt crash
--bt-*  (chỉ khi bật torrent, GĐ3)
```
- Giám sát: nếu aria2 thoát bất thường → khởi động lại tối đa 3 lần/5 phút, sau đó báo lỗi trên UI và chuyển sang fallback Firefox cho download mới.
- Tắt: gọi `aria2.saveSession` rồi `aria2.shutdown`; quá 3 giây thì `kill()`.

### 4.2 Client (`Aria2Client.sys.mjs`)
- `new WebSocket("ws://127.0.0.1:<port>/jsonrpc")` trong chrome (có sẵn trong hiddenDOMWindow hoặc dùng global `WebSocket` của module nếu có; nếu không, dùng `fetch` HTTP POST tới `http://127.0.0.1:<port>/jsonrpc` + polling 500ms — **phương án fetch đơn giản hơn, ưu tiên cho MVP**).
- Mọi call: `{"jsonrpc":"2.0","id":<n>,"method":"aria2.xxx","params":["token:<secret>", ...]}`.
- Phương thức dùng:

| Việc | Method |
|---|---|
| Thêm | `aria2.addUri(token, [url], options)` → gid |
| Trạng thái | `aria2.tellStatus(token, gid, keys)`, `aria2.tellActive`, `aria2.tellWaiting(offset,num)`, `aria2.tellStopped(offset,num)` |
| Điều khiển | `aria2.pause`, `aria2.unpause`, `aria2.remove`, `aria2.forcePause`, `aria2.removeDownloadResult` |
| Toàn cục | `aria2.changeGlobalOption(token, {"max-overall-download-limit":"500K"})` |
| Lưu | `aria2.saveSession`, `aria2.shutdown` |

- Cách gọi gộp: `system.multicall` để lấy trạng thái nhiều gid một lần mỗi 500 ms (chỉ poll khi có item `active`; không có thì dừng poll).
- Options khi `addUri`: `dir`, `out`, `header` (mảng), `referer`, `split`, `max-connection-per-server`, `user-agent`.

### 4.3 Chứng chỉ / proxy
- aria2 trên Windows (bản build dùng WinTLS) dùng kho chứng chỉ của Windows. Kiểm tra bản build aria2 đang đóng gói; nếu dùng OpenSSL thì phải trỏ `--ca-certificate` tới file CA bundle đóng gói kèm.
- Proxy: hỏi `nsIProtocolProxyService.asyncResolve` cho URL tải (áp dụng mọi kiểu cấu hình). DIRECT → không proxy; HTTP → option `all-proxy=http://host:port` cho riêng lượt tải đó (sửa 2026-12-21, trước đây chỉ đọc `network.proxy.type` = 1 nên proxy hệ thống mặc định làm mọi lượt tải rơi về Firefox). Proxy SOCKS/HTTPS hoặc không phân giải được → **fallback Firefox**. Proxy HTTP cần auth: chưa phát hiện được, lượt tải sẽ lỗi (KNOWN-ISSUES).

## 5. Chặn tải (`MineDownloadInterceptor`)

### 5.1 Điểm móc
Patch `toolkit/mozapps/downloads/HelperAppDlg.sys.mjs`: ở đầu `show()` (và/hoặc `promptForSaveToFileAsync`), gọi:
```js
const { MineDownloadInterceptor } = ChromeUtils.importESModule(
  "resource:///modules/MineDownloadInterceptor.sys.mjs");
if (await MineDownloadInterceptor.maybeTakeOver(aLauncher, aContext)) {
  return; // đã giao cho aria2, launcher đã bị cancel
}
// ... code gốc chạy tiếp (fallback)
```
`aLauncher` (`nsIHelperAppLauncher`) cung cấp `source` (nsIURI), `suggestedFileName`, `contentLength`, `MIMEInfo`, `browsingContextId`. Lấy channel/referrer/originAttributes qua `BrowsingContext.get(browsingContextId)` và (nếu có) `aLauncher.QueryInterface(Ci.nsIChannel)`/thuộc tính liên quan — agent kiểm tra IDL `uriloader/exthandler/nsIExternalHelperAppService.idl` của bản đang dùng.

> Nếu móc ở HelperAppDlg không bắt được trường hợp "tải tự động không hỏi" (`browser.download.useDownloadDir=true` & Firefox ≥98 tự lưu không hiện dialog), thì móc bổ sung ở `DownloadLegacyTransfer.init()` trong `toolkit/components/downloads/DownloadLegacy.sys.mjs`. Agent phải kiểm chứng cả hai luồng bằng test.

### 5.2 Quy tắc quyết định (theo thứ tự, gặp điều kiện nào trả `false` = fallback)
1. Pref `minebrowser.downloads.enabled` = false → fallback.
2. Scheme không phải `http`/`https` (blob:, data:, file:, ftp:) → fallback.
3. Request gốc là POST hoặc có body → fallback (aria2 không phát lại được).
4. Trang dùng HTTP auth (header `Authorization` trên request) → fallback.
5. `contentLength` đã biết và < `minebrowser.downloads.minSizeKB` (mặc định 1024 KB) → fallback (file nhỏ tải gốc nhanh hơn).
6. Phần mở rộng/mime nằm trong danh sách loại trừ (`.pdf` mở inline, `.xpi`, `.json`…) → fallback.
7. Proxy SOCKS/HTTPS (mục 4.3) → fallback.
8. aria2 không khởi động được → fallback + log.
9. Còn lại → **giao cho aria2**:
   - Lấy cookie: `Services.cookies.getCookiesFromHost(host, originAttributes)`, lọc theo path, `isSecure` (chỉ gửi nếu https), hết hạn; ghép thành `Cookie: k=v; k2=v2`.
   - Header: `User-Agent` (từ `navigator.userAgent` của chrome / `Cc["@mozilla.org/network/protocol;1?name=http"].getService(Ci.nsIHttpProtocolHandler).userAgent`), `Referer`, `Accept-Language`.
   - Thư mục: `Downloads.getPreferredDownloadsDirectory()` + thư mục con theo loại nếu bật F7.
   - Tên file: `DownloadPaths.sanitize(suggestedFileName)`; nếu trùng → aria2 tự đổi tên (`auto-file-renaming`).
   - Gọi `aLauncher.cancel(Cr.NS_BINDING_ABORTED)` **sau khi** `addUri` thành công (nếu addUri lỗi → không cancel, để fallback chạy).
10. Nếu pref `minebrowser.downloads.askWhereToSave` = true → hiện hộp thoại nhỏ của ta (tên, thư mục, số kết nối) trước khi giao.

### 5.3 Cửa sổ riêng tư
- Cookie lấy với `originAttributes.privateBrowsingId = 1`.
- Item gắn `private: true`: không ghi vào JSON, không vào session aria2 (`aria2.removeDownloadResult` khi xong), bị xoá khỏi danh sách khi cửa sổ riêng tư cuối cùng đóng (observer `last-pb-context-exited`). File đã tải xong vẫn giữ trên đĩa (giống Firefox).

## 6. An toàn file tải về (bắt buộc)
- **Mark of the Web**: sau khi hoàn tất, ghi alternate data stream `<file>:Zone.Identifier` với nội dung
  ```
  [ZoneTransfer]
  ZoneId=3
  ReferrerUrl=<referrer>
  HostUrl=<url>
  ```
  (bỏ qua với private browsing: chỉ ghi `ZoneId=3`). Cách ghi: `IOUtils.writeUTF8(path + ":Zone.Identifier", text)` — agent kiểm chứng ADS ghi được qua IOUtils; nếu không, dùng cơ chế mà `DownloadIntegration`/`DownloadPlatform` của Firefox đang dùng.
- Gọi kiểm tra bảo mật Windows như Firefox (Attachment Execution Service) nếu có API trong `DownloadPlatform`.
- Giữ cảnh báo của Firefox với file thực thi (`.exe`, `.msi`, `.bat`…) từ trang không tin cậy: hiện hộp xác nhận trước khi mở.
- Safe Browsing (application reputation) của Firefox không áp dụng cho file aria2 tải → ghi rõ trong báo cáo hạn chế; GĐ2 cân nhắc gọi `ApplicationReputationService` thủ công.
- Không bao giờ cho phép `dir`/`out` chứa `..` hoặc đường dẫn tuyệt đối do trang web cung cấp.

## 7. Giao diện

### 7.1 Nút toolbar `minedownloads-button`
- Tạo bằng `CustomizableUI.createWidget({ id, type: "view", viewId: "minedownloads-panelview", ... })`, mặc định đặt ở `nav-bar` thay vị trí nút tải gốc (`downloads-button` → ẩn bằng pref `minebrowser.downloads.hideNativeButton`).
- Trạng thái: không có gì / đang tải (vòng tiến độ tổng, số item) / vừa xong (chấm xanh 3 giây) / lỗi (chấm đỏ).

### 7.2 Panel
- Danh sách 10 item gần nhất: icon theo loại, tên file (cắt giữa nếu dài), thanh tiến độ, `12.3 MB / 100 MB · 5.2 MB/s · còn 17 giây`, nút tạm dừng/tiếp tục/huỷ, khi xong: mở / mở thư mục.
- Chân panel: "Mở trình quản lý tải xuống" (Ctrl+J cũng mở trang này — ghi đè phím tắt gốc), "Tạm dừng tất cả".

### 7.3 Trang quản lý `chrome://browser/content/minedownloads/manager.xhtml`
- Mở trong tab. Sidebar lọc: Tất cả, Đang tải, Đã xong, Lỗi, và theo loại (Video, Nhạc, Tài liệu, Nén, Chương trình).
- Ô tìm kiếm theo tên/URL. Bảng: Tên, Kích thước, Tiến độ, Tốc độ, Thời gian còn lại, Ngày, Trạng thái.
- Menu chuột phải: Mở, Mở thư mục, Sao chép liên kết, Tải lại, Xoá khỏi danh sách, Xoá file.
- Nút "+ Thêm liên kết" (dán URL thủ công, nhiều dòng = nhiều file).
- Thanh trạng thái dưới: tổng tốc độ, giới hạn tốc độ nhanh (Không giới hạn / 1 / 5 / 10 MB/s).
- Dùng HTML chuẩn + `moz-*` web components nếu có trong bản Firefox đang dùng; style tông theo theme hệ thống (`prefers-color-scheme`). Không dùng framework ngoài (React…).

### 7.4 Cài đặt (about:preferences → mục "Tải xuống" thêm khối "MineDownloads")
Chuyển các pref ở mục 8 thành control.

### 7.5 Nút "Tải video" (GĐ2)
- Child actor theo dõi `<video>`/`<audio>` (MutationObserver + sự kiện `loadedmetadata`). Khi hover video ≥ 200×120 px, hiện nút nổi góc trên phải (CSS trong shadow DOM của ta để không bị CSS trang ảnh hưởng; hoặc dùng `AnonymousContent`/`insertAnonymousContent` nếu khả dụng — an toàn hơn vì trang không đọc được).
- Click → gửi `{ pageUrl, mediaSrc, currentSrc, duration }` lên parent. Parent tra danh sách media bắt từ mạng của tab đó (mục 7.6), chọn nguồn tốt nhất, hiện menu chọn chất lượng nếu có nhiều biến thể HLS.
- `src` là `blob:` (MSE) → không tải được trực tiếp; dùng nguồn từ network sniffer (manifest m3u8/mpd). Không có → hiện thông báo "Không hỗ trợ video này".
- EME/DRM (`video.mediaKeys !== null`) → không hiện nút.

### 7.6 Network sniffer (GĐ2)
- Observer `http-on-examine-response` (và `http-on-examine-cached-response`) ở parent.
- Ghi nhận nếu `Content-Type` ∈ `video/*`, `audio/*`, `application/vnd.apple.mpegurl`, `application/x-mpegurl`, `application/dash+xml`, hoặc URL kết thúc `.m3u8`/`.mpd`/`.mp4`/`.webm`/`.mp3`/`.m4a`.
- Bỏ qua: phân đoạn (`.ts`, `.m4s`, request có `Range` bắt đầu ≠ 0 nhỏ), file < 512 KB trừ manifest.
- Gắn theo tab: `channel.loadInfo.browsingContextID` → `BrowsingContext.get(id).top.id`. Lưu tối đa 50 mục/tab, xoá khi tab điều hướng trang mới hoặc đóng.
- **Hiệu năng**: observer này chạy cho MỌI response → chỉ đọc header, không giữ tham chiếu channel, thoát sớm ngay khi không khớp. Chỉ đăng ký khi pref sniffer bật.

### 7.7 HLS/DASH → MP4 (GĐ2, `FfmpegRunner`)
```
ffmpeg -hide_banner -nostdin -loglevel error -progress pipe:1
       -headers "Cookie: ...\r\nReferer: ...\r\n" -user_agent "<UA>"
       -i "<manifest url>" -map 0:v:0? -map 0:a:0? -c copy -bsf:a aac_adtstoasc
       -movflags +faststart "<out>.mp4"
```
- Đọc `out_time_ms` từ stdout để tính tiến độ (so với duration từ manifest/actor).
- Tạm dừng HLS = huỷ + tải lại từ đầu (ffmpeg không resume) → UI ghi rõ "Không hỗ trợ tạm dừng".
- Manifest có `#EXT-X-KEY:METHOD=SAMPLE-AES` hoặc DASH `ContentProtection` → từ chối (DRM).
- Giấy phép: dùng bản build ffmpeg **LGPL** (không `--enable-gpl --enable-nonfree`) nếu có thể; kèm LICENSE + link source.

## 8. Prefs (đặt mặc định trong `src/browser/app/profile/minebrowser-prefs.js` hoặc patch `firefox.js`)

| Pref | Kiểu | Mặc định | Ý nghĩa |
|---|---|---|---|
| `minebrowser.downloads.enabled` | bool | true | Bật trình tải tích hợp |
| `minebrowser.downloads.connections` | int | 8 | Số kết nối mỗi file (1–16) |
| `minebrowser.downloads.maxConcurrent` | int | 3 | Số file tải đồng thời |
| `minebrowser.downloads.speedLimitKBps` | int | 0 | 0 = không giới hạn |
| `minebrowser.downloads.minSizeKB` | int | 1024 | Nhỏ hơn → để Firefox tải |
| `minebrowser.downloads.askWhereToSave` | bool | false | Hỏi trước khi tải |
| `minebrowser.downloads.categorize` | bool | true | Xếp vào thư mục con theo loại |
| `minebrowser.downloads.excludeExtensions` | string | "pdf,xpi,json,txt" | Không chặn các loại này |
| `minebrowser.downloads.hideNativeButton` | bool | true | Ẩn nút tải gốc |
| `minebrowser.downloads.showCompletedNotification` | bool | true | Thông báo hệ thống khi xong |
| `minebrowser.mediaSniffer.enabled` | bool | true | (GĐ2) |
| `minebrowser.mediaSniffer.minVideoSizePx` | int | 200 | (GĐ2) |
| `minebrowser.torrent.enabled` | bool | false | (GĐ3) |
| `minebrowser.downloads.debug` | bool | false | Log chi tiết ra Browser Console |

Đọc pref bằng `XPCOMUtils.defineLazyPreferenceGetter` để tự cập nhật khi đổi.

## 9. Bản địa hoá
Mọi chuỗi giao diện nằm trong `minedownloads.ftl` (en-US + vi). Không hardcode chuỗi trong JS/XHTML. Ví dụ:
```ftl
minedownloads-panel-open-manager = Mở trình quản lý tải xuống
minedownloads-status-remaining = { $done } / { $total } · { $speed }/s · còn { $eta }
minedownloads-error-aria2-failed = Không khởi động được bộ tải tốc độ cao. Đang dùng trình tải mặc định.
```

## 10. Kiểm thử bắt buộc

| Loại | Nội dung |
|---|---|
| xpcshell | `MineDownloadUtils`: sanitize tên file, phân loại theo mime/đuôi, định dạng byte/tốc độ/ETA, ghép cookie (path, secure, hết hạn) |
| xpcshell | `Aria2Client` với máy chủ JSON-RPC giả (`HttpServer` từ `httpd.sys.mjs`) |
| xpcshell | `MineDownloadService` lưu/đọc JSON, item private không được ghi |
| mochitest-browser | Click link tải file 5 MB từ server test → item xuất hiện trong panel, status `completed`, file tồn tại, dung lượng đúng |
| mochitest-browser | File 10 KB → đi đường Firefox gốc (fallback) |
| mochitest-browser | Form POST tải file → fallback |
| Thủ công | File 1 GB từ mirror công khai (ví dụ file test của Hetzner/OVH speedtest): so sánh tốc độ với Firefox gốc; tạm dừng, tắt trình duyệt, mở lại, tiếp tục được |
| Thủ công | Kill aria2 trong Task Manager khi đang tải → tự khởi động lại, item tiếp tục |
| Thủ công | Tải trong cửa sổ riêng tư → đóng cửa sổ → item biến khỏi danh sách, không có trong `minedownloads.json` |
| Thủ công | File tải về có Zone.Identifier (`Get-Item file -Stream *` trong PowerShell) |
