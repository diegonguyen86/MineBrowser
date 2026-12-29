# 08 — Thiết kế sản phẩm, giao diện và extension

## 1. Định vị sản phẩm

MineBrowser là desktop browser dùng Gecko làm lõi. Người dùng nhìn thấy một browser riêng, nhẹ và tập trung vào video downloader; giao diện Firefox hiện tại chỉ là nền kỹ thuật chuyển tiếp.

Ba nguyên tắc: duyệt web phải tự nhiên; media phải hiện rõ chất lượng và quyền tải; WebExtension Firefox phải cài và chạy được trong phạm vi API của engine mục tiêu.

## 2. Shell chính

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│ ←  →  ⟳   [ 🔒 example.com/video                 ]  ☆  ⬇  🧩  ⋮              │
├──────────────────────────────────────────────────────────────────────────────┤
│ +  [Video title                         ][Video title             ]  +         │
├──────────────────────────────────────────────────────────────────────────────┤
│                              nội dung trang web                              │
│                                                        ┌──────────────┐      │
│                                                        │ ⬇ Tải video  │      │
│                                                        └──────────────┘      │
└──────────────────────────────────────────────────────────────────────────────┘
```

- Thanh địa chỉ là vùng nhập URL và tìm kiếm duy nhất.
- Nút tải xuống hiển thị số task đang hoạt động.
- Nút media chỉ xuất hiện khi tab có candidate hợp lệ.
- Nút extension mở panel chuẩn của Firefox.
- Menu chứa lịch sử, cài đặt, tiện ích, giao diện và thông tin browser.

## 3. Ngôn ngữ hình ảnh

- Màu Bé Thuyền (design/brand/README.md), khai báo một chỗ ở `content/theme.css`: nhấn `#6a52b8` (sáng) / `#b9a2f5` (tối), chữ `#3e3560` / `#f3eeff`, lỗi `#b3304f` / `#ff9db0`.
- Khung cửa sổ dùng kiểu bo tròn sẵn có của Gecko (`browser.nova.enabled`), `shell.css` chỉ đổi màu. Người dùng cài theme thì theme đó thắng.
- Trang thẻ mới (`content/newtab.*`): Bé Thuyền trên biển, ban ngày ở chế độ sáng, ban đêm ở chế độ tối. Hiệu ứng chạy một lần rồi dừng để thẻ mở sẵn không tốn CPU.
- Panel bo 16px, nút dạng viên; dùng system UI, không đóng gói font ngoài.
- Mọi control có focus ring; icon phát hành dùng SVG nội bộ hoặc icon Firefox đã kiểm tra license.
- Chuỗi nằm trong Fluent en-US và vi; dữ liệu web chỉ gán bằng `textContent`.

## 4. Panel tải xuống

```text
┌──────────────────────────────────────┐
│ Tải xuống                    ⚙  Mở tất cả │
├──────────────────────────────────────┤
│ ▶ 1080p · video.mp4                  │
│   42%  6.8 MB/s · còn 00:31     ⋮   │
│   [Tạm dừng]                         │
├──────────────────────────────────────┤
│ ✓ podcast.mp3     Đã lưu         ⋮   │
├──────────────────────────────────────┤
│ ⚠ video DRM · Trang không cho phép tải│
└──────────────────────────────────────┘
```

Panel có các trạng thái đang tải, chờ, hoàn tất, lỗi và protected. Không hiển thị URL dài ở dòng chính. Người dùng phải bấm tải; detector không tự tải.

## 5. Media picker

```text
┌────────────────────────────────────────────────┐
│ Media tìm thấy trên tab                    ×   │
├────────────────────────────────────────────────┤
│ Video chính                                    │
│ ○ 1080p  HLS  2.1 GB  AVC + AAC          [Tải] │
│ ○ 720p   HLS  1.0 GB  AVC + AAC          [Tải] │
│                                                │
│ Audio  ○ Vietnamese 128 kbps              [Tải]│
│ Phụ đề □ vi.vtt  □ en.vtt                 [Tải]│
├────────────────────────────────────────────────┤
│ Ghép thành: [MP4 ▾]  Lưu vào: [Videos ▾]       │
│ [Tải lựa chọn]       [Không hỏi lại trên site] │
└────────────────────────────────────────────────┘
```

Candidate trực tiếp hiển thị URL đã rút gọn, mime và dung lượng. HLS/DASH hiển thị representation. DRM hoặc manifest mã hóa được phân loại `protected`, không hiện nút vượt DRM.

## 6. Trang quản lý và cài đặt

Mục tiêu URL nội bộ là `mine://downloads`; giai đoạn đầu có thể dùng `chrome://browser/content/minedownloads/manager.xhtml`. Trang có hàng đợi, hoàn tất, lỗi, media theo tab, lọc, tìm kiếm, thư mục và menu mở/tạm dừng/tiếp tục/xóa.

Cài đặt chia thành Media, Output, Downloader, Privacy, Extensions và Appearance. Có lựa chọn định dạng, thư mục video, ghép audio/video, phụ đề, số kết nối, task đồng thời, tốc độ, cửa sổ riêng tư, theme và mật độ tab.

## 7. Kiến trúc media

```text
Web page → MineMediaChild → MineMediaParent → MediaResolver
                                      ├─ direct → aria2
                                      └─ HLS/DASH → aria2 segments → ffmpeg
```

Actor chỉ gửi structured clone gồm URL, mime, size, codecs, width, height, bitrate, manifest type, tab id và timestamp. Không gửi DOM, cookie, Authorization hoặc DRM key.

Resolver có ba kết quả: `supported`, `unsupported`, `protected`. `blob:` và MSE chỉ được đưa vào candidate khi có đủ bằng chứng từ metadata mạng. Không tìm khóa hoặc vượt cơ chế DRM.

## 8. Extension compatibility

- Hỗ trợ WebExtensions Firefox từ AMO và temporary extension qua `about:debugging`.
- Hỗ trợ MV2/MV3 theo phiên bản ESR đang bám.
- Smoke test cho popup, options, content script, sidebar, theme, commands, storage, tabs, downloads, cookies, webNavigation và webRequest khi API tồn tại.
- Toolbar extension dùng cơ chế palette của Firefox; sidebar dùng `sidebar_action`; không ép Chrome `side_panel`.
- Extension không gọi module privileged nội bộ. Nếu cần khả năng media riêng, thêm API opt-in `browser.mineMedia` chỉ trả metadata candidate đã lọc.
- Extension cũ kiểu overlay/XUL và Chrome-only API không nằm trong cam kết tương thích.

Firefox dùng WebExtensions; MV3 đã có từ Firefox 109 nhưng API và manifest key vẫn có khác biệt so với Chromium. Agent phải kiểm tra engine thật trước khi kết luận một API được hỗ trợ.

## 9. Tiêu chí nghiệm thu UI

- Shell mở 20 tab, back/forward/reload, URL bar, phím tắt và dark/light hoạt động.
- Panel không che video; mọi nút có focus và accessible name.
- Media picker phân biệt direct, HLS, DASH, unsupported và protected.
- Extension mẫu MV2/MV3 có popup, content script, options, sidebar và theme chạy được.
- Private window không ghi candidate vào store; extension chỉ nhận quyền đã khai báo.
