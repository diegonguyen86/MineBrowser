# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

## MineDownloads — trình tải xuống tích hợp (bản tiếng Việt)
## Chưa được đóng gói: bản build hiện là en-US. Xem docs/KNOWN-ISSUES.md.

minedownloads-button =
    .label = Tải xuống
    .tooltiptext = Tải xuống (đa luồng)

minedownloads-panel-title = Tải xuống
minedownloads-panel-empty = Chưa có tệp nào được tải.
minedownloads-panel-open-manager = Mở trình quản lý tải xuống
minedownloads-panel-pause-all = Tạm dừng tất cả
minedownloads-resume-all = Tiếp tục tất cả

minedownloads-manager-title = Trình quản lý tải xuống
minedownloads-manager-heading = Tải xuống

minedownloads-filter-all = Tất cả
minedownloads-filter-running = Đang tải
minedownloads-filter-completed = Đã xong
minedownloads-filter-error = Lỗi

minedownloads-category-video = Video
minedownloads-category-audio = Nhạc
minedownloads-category-document = Tài liệu
minedownloads-category-archive = Tệp nén
minedownloads-category-program = Chương trình
minedownloads-category-image = Hình ảnh
minedownloads-category-other = Khác

minedownloads-add-links = Thêm liên kết
minedownloads-add-links-label = Dán một hoặc nhiều liên kết (mỗi dòng một liên kết):
minedownloads-add-links-confirm = Tải xuống
minedownloads-add-links-cancel = Huỷ
minedownloads-add-links-invalid = Không thêm được: { $list }
minedownloads-search =
    .placeholder = Tìm theo tên hoặc liên kết

minedownloads-col-name = Tên
minedownloads-col-size = Dung lượng
minedownloads-col-progress = Tiến độ
minedownloads-col-speed = Tốc độ
minedownloads-col-eta = Còn lại
minedownloads-col-date = Ngày thêm

minedownloads-speed-limit = Giới hạn tốc độ:
minedownloads-speed-unlimited = Không giới hạn

minedownloads-status-active = { $done } / { $total } · { $speed } · còn { $eta }
minedownloads-status-queued = Đang chờ…
minedownloads-status-paused = Đã tạm dừng
minedownloads-status-completed = Hoàn tất · { $size }
minedownloads-status-error = Lỗi
minedownloads-status-removed = Đã xoá

minedownloads-action-pause = Tạm dừng
minedownloads-action-resume = Tiếp tục
minedownloads-action-cancel = Huỷ
minedownloads-action-open = Mở
minedownloads-action-show = Mở thư mục
minedownloads-action-retry = Thử lại
minedownloads-action-remove = Xoá khỏi danh sách
minedownloads-action-copy-link = Sao chép liên kết
minedownloads-action-delete-file = Xoá tệp

minedownloads-alert-completed-title = Đã tải xong
minedownloads-error-aria2-failed = Không khởi động được bộ tải tốc độ cao. { -brand-short-name } sẽ dùng trình tải mặc định.

## about:preferences → Tổng quát → Tải xuống

minedownloads-prefs-header =
    .label = Trình tải nhanh MineDownloads
minedownloads-prefs-enabled =
    .label = Dùng MineDownloads cho tệp lớn
minedownloads-prefs-connections =
    .label = Số kết nối mỗi tệp
minedownloads-prefs-connections-option =
    .label = { $value }
minedownloads-prefs-max-concurrent =
    .label = Số tệp tải cùng lúc
minedownloads-prefs-max-concurrent-option =
    .label = { $value }
minedownloads-prefs-speed-limit =
    .label = Giới hạn tốc độ
minedownloads-prefs-speed-unlimited =
    .label = Không giới hạn
minedownloads-prefs-speed-option =
    .label = { $mb } MB/s
minedownloads-prefs-min-size =
    .label = Chỉ nhận tải tệp lớn hơn
minedownloads-prefs-min-size-any =
    .label = Mọi kích thước
minedownloads-prefs-min-size-option =
    .label = { $mb } MB
minedownloads-prefs-exclude =
    .label = Để { -brand-short-name } tự tải các loại tệp này (cách nhau bằng dấu phẩy)
minedownloads-prefs-categorize =
    .label = Xếp tệp vào thư mục theo loại (Video, Nhạc, Tài liệu…)
minedownloads-prefs-hide-native =
    .label = Ẩn nút tải xuống gốc
minedownloads-prefs-notify =
    .label = Thông báo khi tải xong

minemedia-download = Tải xuống
minemedia-quality-button = Chọn chất lượng
minemedia-queued = Đã thêm lượt tải. Mở Tải xuống để xem tiến độ.
minemedia-stream-pending = Luồng này cần bộ xử lý HLS/DASH, hiện chưa sẵn sàng.
minemedia-failed = Không thể bắt đầu tải video này.
minemedia-proxy-unsupported = Cấu hình proxy này chưa được bộ tải media hỗ trợ.
minemedia-probing = Đang tìm chất lượng…
minemedia-unsupported = Chưa tải được video trên trang này.
minemedia-drm = Video này được bảo vệ (DRM), không tải được.
minemedia-ytdlp-missing = Thiếu bộ tải video (yt-dlp) trong bản cài này.
minemedia-choice-video = MP4 { $height }p
minemedia-choice-best = MP4 chất lượng cao nhất
minemedia-choice-audio = Chỉ âm thanh (MP3)
minemedia-choice-direct = File gốc
minemedia-choice-stream = Luồng { $kind } (chất lượng cao nhất)
minemedia-short-best = Tốt nhất
minemedia-short-audio = MP3
minemedia-short-direct = File
minemedia-timeout = Trang phản hồi quá lâu. Thử lại nhé.
minemedia-error = Không đọc được video: { $message }

## Nút và bảng "Tải video & audio"

minemedia-panel-button =
    .label = Tải video & audio
    .tooltiptext = Tải video & audio trên trang này
minemedia-panel-title = Tải video & audio
minemedia-panel-empty = Chưa thấy video trên trang này. Hãy phát video rồi mở lại.
