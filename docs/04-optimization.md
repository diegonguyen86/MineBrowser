# 04 — Tối ưu hoá

> Nguyên tắc: **đo trước, tối ưu sau**. Mọi thay đổi "tối ưu" phải có số liệu trước/sau trong báo cáo task. Không đo được = không được tính là tối ưu.

## 1. Đo lường (task T2.1 làm trước tiên)
Cùng máy, cùng profile mới, cắm sạc, đóng app khác, chạy 3 lần lấy trung vị. So **Firefox gốc cùng phiên bản** với MineBrowser.

| Chỉ số | Công cụ |
|---|---|
| Tốc độ JS / DOM | Speedometer 3 (https://browserbench.org/Speedometer3.0/), JetStream 2 |
| Đồ hoạ | MotionMark |
| Khởi động lạnh | Đo thời gian từ chạy exe tới `about:home` hiển thị (`about:telemetry` tắt → dùng `Services.startup.getStartupInfo()` trong Browser Console) |
| RAM | `about:memory` → "Measure" sau khi mở 10 trang cố định (danh sách để trong `bench/sites.txt`) |
| Kích thước installer | byte |

Lưu kết quả vào `bench/results/<ngày>-<phiên bản>.md`.

## 2. Tối ưu lúc biên dịch — KHÔNG ÁP DỤNG
Dự án dùng lõi đã biên dịch sẵn của Mozilla (01 mục 1.1), nên PGO/LTO/AVX2 là của Mozilla và ta giữ nguyên. Tốc độ engine bằng Firefox cùng phiên bản. Mục tiêu benchmark: **không chậm hơn** Firefox gốc quá 2%; điểm cộng của MineBrowser là khởi động/RAM nhẹ hơn nhờ bỏ tính năng thừa ở mục 3.

## 3. Tối ưu prefs (file `src/browser/app/profile/minebrowser-prefs.js`)
Mỗi pref phải có comment giải thích + agent phải xác minh pref còn tồn tại trong bản đang dùng (`rg "<tên pref>" engine/modules/libpref/init/StaticPrefList.yaml engine/browser/app/profile/firefox.js`). Pref không tồn tại = vô tác dụng → xoá.

### 3.1 Bỏ telemetry & thu thập dữ liệu (riêng tư + bớt việc chạy nền)
```js
pref("datareporting.healthreport.uploadEnabled", false);
pref("datareporting.policy.dataSubmissionEnabled", false);
pref("toolkit.telemetry.enabled", false);
pref("toolkit.telemetry.unified", false);
pref("toolkit.telemetry.archive.enabled", false);
pref("app.shield.optoutstudies.enabled", false);
pref("app.normandy.enabled", false);
pref("browser.discovery.enabled", false);
pref("browser.ping-centre.telemetry", false);  // ĐÃ BỎ: không tồn tại ở Fx153 (D-003)
pref("browser.newtabpage.activity-stream.feeds.telemetry", false);  // ĐÃ BỎ: không tồn tại ở Fx153 (D-003)
pref("browser.newtabpage.activity-stream.telemetry", false);
pref("breakpad.reportURL", "");
pref("browser.tabs.crashReporting.sendReport", false);
```

### 3.2 Debloat giao diện
```js
pref("extensions.pocket.enabled", false);  // ĐÃ BỎ: không tồn tại ở Fx153 (D-003)
pref("browser.newtabpage.activity-stream.showSponsored", false);
pref("browser.newtabpage.activity-stream.showSponsoredTopSites", false);
pref("browser.newtabpage.activity-stream.feeds.section.topstories", false);
pref("browser.urlbar.suggest.quicksuggest.sponsored", false);
pref("browser.urlbar.suggest.quicksuggest.nonsponsored", false);
pref("extensions.htmlaboutaddons.recommendations.enabled", false);
pref("browser.shopping.experience2023.enabled", false);  // ĐÃ BỎ: không tồn tại ở Fx153 (D-003)
pref("identity.fxaccounts.enabled", true); // giữ Sync nếu muốn dùng hạ tầng Mozilla (xem 05 mục 5)
```

### 3.3 Mạng
```js
pref("network.http.max-connections", 1800);             // mặc định 900
pref("network.http.max-persistent-connections-per-server", 10); // mặc định 6
pref("network.dns.disablePrefetch", false);
pref("network.predictor.enabled", true);  // ĐÃ BỎ: không tồn tại ở Fx153 (D-003)
pref("network.http.speculative-parallel-limit", 20);
pref("browser.cache.disk.capacity", 1048576);           // 1 GB (KB)
```
> Tăng kết nối/server quá cao có thể bị site chặn hoặc làm phiền máy chủ nhỏ. Giữ 10, không hơn.

### 3.4 Bộ nhớ & tab
```js
pref("browser.tabs.unloadOnLowMemory", true);           // dỡ tab nền khi RAM thấp
pref("browser.sessionstore.interval", 60000);           // ghi session 60s thay vì 15s → bớt ghi đĩa
pref("browser.low_commit_space_threshold_mb", 2000);  // ĐÃ BỎ: không tồn tại ở Fx153 (D-003)
```

### 3.5 Đồ hoạ
```js
pref("gfx.webrender.all", true);
pref("media.hardware-video-decoding.enabled", true);
```
> Không ép bật các pref GPU "thử nghiệm" — dễ gây crash trên driver lạ. Để mặc định của Mozilla trừ khi có số đo chứng minh.

## 4. Thứ KHÔNG làm
- Không tắt cập nhật bảo mật, Safe Browsing, sandbox, Fission (site isolation), HTTPS-First — tăng tốc vài % không đáng để người dùng bị hack.
- Không tắt multi-process / giảm `dom.ipc.processCount` để "đỡ RAM" — mất cô lập trang, kém ổn định.
- Không dùng các file `user.js` "tăng tốc" chép từ mạng mà không hiểu từng dòng.
- Không đụng C++/Rust của engine để "tối ưu" — chi phí bảo trì khổng lồ, lợi ích không đo được.
