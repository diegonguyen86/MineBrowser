# 00 — Kế hoạch ban đầu và quy trình chạy agent

> Bộ tài liệu này là **đầu vào cho AI agent (Gemini) thực thi**. Đọc theo thứ tự bên dưới.
> Tên "MineBrowser" là tên tạm — đổi ở một chỗ duy nhất: `docs/05-branding-release-legal.md` mục 1.

## 1. Kết luận khả thi

**KHẢ THI**, với điều kiện hiểu đúng 3 điều:

| # | Sự thật | Hệ quả |
|---|---------|--------|
| 1 | Không ai (kể cả Floorp, Zen, LibreWolf, Waterfox) viết lại engine Gecko. Họ **giữ nguyên engine C++**, chỉ vá (patch) giao diện + cấu hình + cờ biên dịch. | Ta cũng làm vậy. 95% code của ta là JavaScript/CSS/HTML chạy trong "chrome" (giao diện đặc quyền) của Firefox. |
| 2 | **Quyết định của dự án: KHÔNG tự biên dịch lõi.** Dùng nguyên lõi Gecko đã biên dịch sẵn của Mozilla (xul.dll, mozglue.dll, …) qua *artifact build*; MineBrowser chỉ là phần giao diện + tên + icon + tính năng (trình tải) đặt lên trên. Vì vậy "tối ưu" chỉ đến từ: tắt telemetry/tính năng thừa, chỉnh prefs mạng/bộ nhớ, giao diện nhẹ hơn. Tốc độ engine **bằng** Firefox (không hơn, không kém). | Đừng hứa "nhanh hơn Firefox" về engine. Điểm khác biệt là tính năng + gọn gàng. |
| 3 | Gánh nặng lớn nhất **không phải là viết code** mà là **bảo trì**: Firefox ra bản vá bảo mật mỗi ~4 tuần. Một trình duyệt không cập nhật = nguy hiểm cho người dùng. | Bám nhánh **ESR**, tách patch gọn gàng, tự động hoá build bằng CI. |

### Ước lượng công sức (1 người + AI agent)
| Giai đoạn | Thời gian |
|---|---|
| Dựng môi trường build + build được bản Firefox gốc | 2–4 ngày |
| Branding (tên, icon, bỏ thương hiệu Firefox) + prefs tối ưu + debloat | 1–2 tuần |
| Trình tải xuống MVP (đa luồng, tạm dừng/tiếp tục, UI panel + trang quản lý) | 4–8 tuần |
| Bắt video trên trang (nút "Tải video" giống Cốc Cốc), HLS → MP4 | 2–4 tuần |
| Installer, auto-update, ký số, CI | 2–3 tuần |
| **Tổng MVP** | **~3–4 tháng** |
| Bảo trì sau đó | 1–3 ngày mỗi 4 tuần (rebase patch + build + phát hành) |

### Máy hiện tại (đã kiểm tra)
- CPU: AMD Ryzen 7 7840H (8 nhân / 16 luồng) — **đạt**
- RAM: 32 GB — **đạt** (artifact build chỉ cần ~8 GB)
- Ổ đĩa: D: còn 420 GB — **đạt** (cần ~15–25 GB cho source + objdir). **Đặt source ở `D:\mozbuild\`**, đường dẫn ngắn, không dấu, không khoảng trắng.
- **Artifact build** (lõi tải sẵn từ Mozilla, chỉ đóng gói giao diện của ta): ~5–15 phút. Đây là cách build **duy nhất** của dự án. Không cần Visual Studio/clang, không cần build C++ nhiều giờ.

## 2. Kiến trúc tóm tắt

```
┌────────────────────────── MineBrowser (Gecko, không sửa engine) ─────────────────────────┐
│  Giao diện (chrome JS/CSS)                                                                │
│   ├─ Nút toolbar "Tải xuống" + panel          ← browser/components/minedownloads/        │
│   ├─ Trang quản lý chrome://minebrowser/...                                               │
│   ├─ Nút "Tải video" nổi trên <video>  (JSWindowActor Parent/Child)                       │
│   └─ Mục cài đặt trong about:preferences                                                  │
│  Lớp chặn tải (interceptor) ← hook vào HelperAppDlg / DownloadLegacyTransfer              │
│  DownloadService (ESM, process cha) — hàng đợi, lưu trạng thái, cookie/header            │
│          │ JSON-RPC qua WebSocket 127.0.0.1 + secret ngẫu nhiên                           │
│          ▼                                                                                 │
│  aria2c.exe (sidecar, đa kết nối, resume, torrent)   ffmpeg.exe (sidecar, HLS/DASH → MP4) │
└───────────────────────────────────────────────────────────────────────────────────────────┘
```

Lý do chọn sidecar `aria2c` thay vì tự viết bộ tải đa luồng bằng JS: aria2 đã giải quyết sẵn chia đoạn (segment), resume, thử lại, giới hạn tốc độ, BitTorrent, Metalink — ổn định hơn 10 năm. Tự viết lại = nhiều tháng + nhiều lỗi. Chi tiết và phương án thay thế ở `docs/01-architecture.md`.

## 3. Bộ tài liệu

| File | Nội dung |
|---|---|
| `GEMINI.md` | **Quy tắc bắt buộc cho agent** (đọc đầu tiên mỗi phiên) |
| `docs/01-architecture.md` | Kiến trúc, quyết định kỹ thuật, cấu trúc repo, quy trình patch |
| `docs/02-build-environment.md` | Cài môi trường Windows, lấy source, mozconfig, lệnh build |
| `docs/03-download-manager-spec.md` | Đặc tả đầy đủ trình tải xuống (dữ liệu, API, UI, prefs, bảo mật) |
| `docs/04-optimization.md` | Tối ưu: cờ biên dịch, prefs, debloat |
| `docs/05-branding-release-legal.md` | Thương hiệu, giấy phép, đóng gói, cập nhật, ký số |
| `docs/06-roadmap-tasks.md` | **Danh sách task chia nhỏ cho agent**, mỗi task có tiêu chí nghiệm thu |
| `docs/08-product-ui-and-extension-spec.md` | Định vị sản phẩm, shell, media picker, downloader video và UI |
| `docs/09-extension-compatibility.md` | Ma trận WebExtension MV2/MV3 và giới hạn tương thích |
| `design/minebrowser-ui-wireframe.svg` | Wireframe shell và media picker |

## 4. Chạy tự động bằng Antigravity (không cần người review)

Quy trình đầy đủ: `docs/07-quy-trinh-tu-chay.md`. Tiến độ: `PROGRESS.md`.

### Lần đầu
1. Mở **đúng thư mục `MineBrowser`** trong Antigravity (File → Open Folder).
2. Kiểm tra Antigravity đã nhận cấu hình dự án (mục Customizations / Skills trong phần cài đặt agent):
   - 8 skill: `next-task`, `self-review`, `blocked-protocol`, `mozbuild-mach`, `gecko-frontend`, `patch-workflow`, `gecko-testing`, `upstream-update`.
   - Hook `minebrowser-guard` (file `.agents/hooks.json`). Nếu Antigravity hỏi có tin/bật hook không → chọn bật.
3. Mở cuộc trò chuyện agent mới, gõ:
   ```
   Đọc GEMINI.md rồi dùng skill next-task để làm tiếp dự án.
   ```

### Hằng ngày
- Gõ **"tiếp"** để agent chạy tiếp. Agent tự làm nhiều task liên tiếp, tự kiểm tra, tự review, tự commit.
- Agent **dừng** khi: cần bạn làm gì đó (cài phần mềm, tải file…), hết một giai đoạn (để bạn chạy thử), hoặc làm hỏng 3 lần liền. Việc bạn cần làm luôn nằm trong `reports/BLOCKED.md`.
- Làm xong việc được nhờ → gõ **"đã xong, tiếp"**.
- Nên mở cuộc trò chuyện **mới** sau mỗi giai đoạn (hoặc khi agent bắt đầu chậm/lú). Agent không cần nhớ gì, vì mọi thứ nằm trong `PROGRESS.md` và `reports/`.

### Bạn duyệt lệnh thế nào
Hook đã tự cho qua các lệnh an toàn (xem trạng thái git, chạy script build của dự án) và chặn các lệnh nguy hiểm. Lệnh nào Antigravity vẫn hỏi thì đọc qua:
- **Đồng ý:** git, `scripts\*.ps1`, lệnh đọc file, lệnh `mach`.
- **Từ chối và hỏi lại agent:** tải file `.exe`/`.zip` từ internet, xoá thư mục ngoài `D:\mozbuild\engine`, đổi cài đặt Windows, chạy với quyền Admin.

### Khi Claude quay lại
Nói với Claude: *"review lại các task đã làm từ lúc bạn vắng"*. Claude sẽ đọc `PROGRESS.md`, `git log`, `reports/`, `docs/DECISIONS.md` và chạy lại test (07 mục 8).
