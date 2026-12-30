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
# Accessible name of the ✕ next to the Download button.
minemedia-hide-button = Ẩn nút này
minemedia-hide-video = Ẩn ở video này
minemedia-hide-site = Ẩn ở trang web này
minemedia-hide-always = Luôn ẩn
minemedia-no-video = Địa chỉ trang này không phải là một video. Hãy mở trang riêng của video rồi thử lại.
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
# Shown when the user hid the button over the videos of this site.
minemedia-panel-show-button = Hiện lại nút Tải xuống trên video
minemedia-prefs-button =
    .label = Hiện nút Tải xuống trên video
    .description = Kéo nút tới chỗ bạn muốn trên video. Nút trên thanh công cụ luôn dùng được.
minemedia-panel-empty = Chưa thấy video trên trang này. Hãy phát video rồi mở lại.

## Cập nhật MineBrowser, đọc từ GitHub Releases của dự án

mineupdate-version = { -brand-short-name } { $version }
mineupdate-checking = Đang kiểm tra bản cập nhật…
mineupdate-current = { -brand-short-name } đang ở bản mới nhất.
mineupdate-available = Đã có { -brand-short-name } { $version }.
mineupdate-downloading = Đang tải { -brand-short-name } { $version }… { $percent }%
mineupdate-ready = { -brand-short-name } { $version } đã sẵn sàng. Các thẻ sẽ mở lại sau khi khởi động lại.
mineupdate-error = Không cập nhật được. Kiểm tra kết nối rồi thử lại.
mineupdate-button-check =
    .label = Kiểm tra cập nhật
mineupdate-button-update =
    .label = Tải bản cập nhật
mineupdate-button-page =
    .label = Mở trang tải về
mineupdate-button-restart =
    .label = Khởi động lại để cập nhật
mineupdate-button-retry =
    .label = Thử lại
mineupdate-button-notes =
    .label = Có gì mới
mineupdate-busy-title = Đang có lượt tải
mineupdate-busy-text = Một số tệp đang tải dở. Khởi động lại sẽ làm gián đoạn. Khởi động lại ngay?
mineupdate-prefs-header =
    .label = Cập nhật { -brand-short-name }
mineupdate-prefs-auto =
    .label = Kiểm tra bản cập nhật mỗi ngày
    .description = Đọc trang phát hành của dự án trên GitHub. Không tự cài khi chưa hỏi bạn.
mineupdate-prefs-check =
    .label = Kiểm tra cập nhật ngay

## New tab page

minenewtab-title = Thẻ mới
minenewtab-greeting-morning = Chào buổi sáng, hôm nay mình ra khơi đâu nào?
minenewtab-greeting-afternoon = Chào buổi chiều, mình đi đâu tiếp nhé?
minenewtab-greeting-evening = Buổi tối êm đềm, dạo một vòng nữa nhé?
minenewtab-search = Tìm kiếm hoặc nhập địa chỉ
minenewtab-downloads = Tải xuống
minenewtab-history = Lịch sử
minenewtab-settings = Cài đặt
minenewtab-add-site = Thêm trang
# $name: name of the site
minenewtab-edit-site =
    .title = Sửa { $name }
    .aria-label = Sửa { $name }
minenewtab-editor-add = Thêm trang
minenewtab-editor-edit = Sửa trang
minenewtab-editor-name = Tên
minenewtab-editor-address = Địa chỉ
minenewtab-editor-bad-address = Hãy nhập một địa chỉ web, ví dụ youtube.com
minenewtab-editor-remove = Xoá
minenewtab-editor-cancel = Huỷ
minenewtab-editor-save = Lưu
# $count: number of tabs that are not using memory
minenewtab-asleep = { $count } thẻ đang ngủ để nhẹ máy

## Memory settings

minememory-prefs-header =
    .label = Bộ nhớ
minememory-prefs-sleep =
    .label = Cho thẻ không dùng đi ngủ
    .description = Thẻ ngủ gần như không tốn RAM và tải lại khi bạn mở. Thẻ đã ghim, thẻ đang phát âm thanh, thẻ có chữ bạn đang gõ và trang được phép gửi thông báo luôn thức.
minememory-prefs-sleep-never =
    .label = Không bao giờ
# $value: minutes without opening the tab
minememory-prefs-sleep-option =
    .label = Sau { $value } phút
minememory-prefs-saver =
    .label = Siêu tiết kiệm
    .description = Thẻ ngủ sau 2 phút, các thẻ cùng một trang dùng chung tiến trình. Hợp với máy ít RAM; quay lại thẻ cũ sẽ chờ lâu hơn một chút.
minememory-prefs-game =
    .label = Nhường máy cho game
    .description = Khi game hay chương trình khác chạy toàn màn hình, thẻ không dùng sẽ ngủ và MineBrowser trả bộ nhớ lại cho Windows. Cuộc gọi và nhạc vẫn chạy tiếp.
