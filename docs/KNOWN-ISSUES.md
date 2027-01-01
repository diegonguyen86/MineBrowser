# Lỗi và hạn chế đã biết

Agent thêm mục khi phát hiện lỗi/hạn chế chưa sửa trong task hiện tại. Mẫu: `- [Tx.y] <mô tả> — mức độ: cao/trung bình/thấp — hướng xử lý đề xuất`

## Hạn chế theo thiết kế
- File do aria2 tải không qua kiểm tra danh tiếng (application reputation) của Safe Browsing như trình tải gốc của Firefox. — trung bình — GĐ sau xem xét gọi dịch vụ đó thủ công.
- Tải HLS bằng ffmpeg không tạm dừng/tiếp tục được. — thấp.
- Widevine (Netflix…) có thể không dùng được trên bản phái sinh. — trung bình — chưa có cách xử lý.

- [T2.6] Chỉ chuyển cho aria2 khi đã ghi nhận được request (GET, không Authorization) trong 2 phút gần nhất; tải từ blob:, POST, trang cần đăng nhập HTTP vẫn do Firefox tải. — thấp — theo thiết kế D-001.
- [T2.6] Proxy: hỏi Necko proxy cho từng URL (thủ công, PAC, tự dò, hệ thống đều được). Proxy SOCKS/HTTPS → để Firefox tải. Proxy HTTP cần đăng nhập: aria2 không có mật khẩu nên lượt tải sẽ lỗi. — thấp.

## Lỗi phát sinh
- [T3.4] `browser_mine_game.js` từng treo một lần ở bước mở trang thử đầu tiên khi chạy cả bộ; năm lượt sau đều qua, chưa rõ nguyên nhân. — thấp.
- [D-018] Khoảng 2% chuỗi của Firefox chưa có tiếng Việt, chủ yếu ở trang kỹ thuật (about:webauthn, about:webrtc) và thông báo cho lập trình viên. — thấp.
- [D-018] Việc nhận ra video trong trình phát thu nhỏ của YouTube chỉ được thử tay trên trang thật, chưa có test tự động. — trung bình.
- [D-018] Ở góc mặc định, nút tải che nút đóng của trình phát thu nhỏ YouTube; kéo nút đi chỗ khác. — thấp.
- [D-017] Chỉ nhận ra game chạy toàn màn hình. Game trong cửa sổ thường không được nhường; ngược lại, chương trình khác toàn màn hình (trình chiếu, trình phát video) cũng được nhường như game. — thấp.
- [D-017] Chưa đo FPS trong game thật, mới đo RAM với cửa sổ giả. Trên máy có hai card đồ hoạ, game web chạy bằng card tích hợp kể cả khi trang xin card mạnh. — trung bình.
- [D-016] Lúc vừa mở, MineBrowser vẫn tốn RAM hơn Cốc Cốc khoảng 140 MB; phần lớn là tiến trình đồ hoạ (khoảng 230 MB; card tích hợp lấy bộ nhớ từ RAM). — trung bình.
- [test] Mochitest cần cửa sổ được chọn và không bị che: nút tải video không nhận cú bấm khi cửa sổ bị che. Chạy có cửa sổ với `--setpref=widget.windows.window_occlusion_tracking.enabled=false`. `--headless` dùng được cho mọi tệp trừ browser_minedownloads_aria2.js (bài tải bằng form bị treo). AdGuard có thể chèn mã vào trang test làm trình duyệt tự dừng. — thấp.
- [T5.4] Bản cập nhật chỉ được bảo vệ bằng HTTPS và SHA-256 do GitHub công bố. Ai chiếm được tài khoản GitHub thì phát được bản giả; ký số (T5.3) mới chặn được. — trung bình.
- [T5.4] Tệp updater.exe và maintenanceservice của Mozilla vẫn nằm trong bản đóng gói nhưng không được dùng. — thấp.
- [T2.7] Mochitest browser_minedownloads_aria2.js thỉnh thoảng (1/3 lần) báo "vsync remained enabled" ở cuối test; 20/20 kiểm tra chức năng vẫn qua. Không thấy CSS animation nào (document.getAnimations() rỗng), chạy riêng từng test thì sạch. — thấp — nghi do máy tải nặng; theo dõi tiếp.
- [T5.1] browser/installer/package-manifest.in không có aria2c.exe nên `mach package` bỏ nó; scripts/postprocess.ps1 chép lại. Installer (T5.2, scripts/installer.ps1) lấy từ dist\MineBrowser. — thấp.
- [T5.2] Hồ sơ Firefox gắn với thư mục cài: bản cài mới dùng hồ sơ mới, không tự lấy dấu trang của bản chạy từ dist. Chọn lại hồ sơ cũ trong about:profiles. — trung bình.
- [T0.4] Exe chưa ký số (chờ chứng chỉ T5.3); SmartScreen sẽ cảnh báo. private_browsing.exe mới kiểm icon/version, chưa chạy thử. — trung bình.
- [upstream] "Failed to import bookmarks" khi chạy --headless --screenshot: có cả ở firefox.exe gốc chưa sửa → không do MineBrowser.
- [T2.8] Pref `minebrowser.downloads.askWhereToSave` chưa được service dùng nên không có trên trang cài đặt; muốn hỏi nơi lưu thì hiện phải tắt MineDownloads. — thấp.
- [T2.8] Khối cài đặt chỉ hiện ở pane Tải xuống của giao diện cài đặt mới (mặc định Fx153). Ở giao diện cũ (`browser.settings-redesign.enabled`=false) nó nằm dưới mục Tải xuống của Tổng quát, nhưng chưa có test cho chế độ đó. — thấp.
- [T2.9] AdGuard trên máy lọc theo tên exe: `firefox.exe` được lọc, `minebrowser.exe` thì không (không chặn quảng cáo, không chèn script). Người dùng AdGuard cần tự thêm minebrowser.exe vào danh sách ứng dụng được lọc. Bản đóng gói vẫn có firefox.exe (cho private_browsing.exe), nên cùng một trình duyệt có thể bị lọc hay không tuỳ exe dùng để mở. — trung bình — cân nhắc ghi vào hướng dẫn cài đặt (T4.2).
- [T2.9] RAM rảnh cao hơn Firefox gốc khoảng 48 MB (trung vị 576 so với 528 MB, hai khoảng dao động chồng nhau). Chưa tìm nguồn; xem about:memory trước T5.1. — thấp.
- [T2.9] Speedometer 3.1 headless thấp hơn Firefox gốc 3% (trung vị 15,6 so với 16,1, 3 lượt), nằm trong biên dao động giữa các lượt. Cần đo lại có cửa sổ, trên máy rảnh, nhiều lượt hơn để đối chiếu ngưỡng 2% của T4.1. — thấp.
- [T2.9] Chưa so tốc độ tải file 1 GB với Firefox gốc (cần đồng ý tải từ máy chủ speedtest công khai). Chưa chạy JetStream 2, MotionMark. — trung bình.
- [T4.2] Test: server httpd.js thỉnh thoảng reset kết nối ngay sau khi test kill aria2 (NS_ERROR_NET_RESET). Test crash/POST đã chịu được trường hợp này; nếu thấy "No URI available" ở test_aria2_killed_restarts_and_continues thì chạy lại. — thấp.
- [T4.2] stylelint: content/browser.css và content/manager.css còn 87 lỗi `use-design-tokens` (màu/khoảng cách viết cứng). ESLint toàn component đã sạch. — thấp.
- [T4.2] Thử thật 2026-12-27 trên bản đóng gói: YouTube (cả video nhúng), TikTok, Facebook, HLS, mp4 đều tải được. Vimeo 76979871 báo DRM; Dailymotion chưa thử được vì trang đòi đăng nhập. — trung bình.
- [T4.2] Dung lượng MP3 trong menu là của âm thanh gốc, tệp MP3 thật lớn hơn (13 MB so với 26 MB). — thấp.
- [T4.2] Một số mức chất lượng YouTube chỉ có VP9 trong MP4; máy phát cũ có thể không mở được. — thấp.
- [T4.3] yt-dlp cần ffmpeg (ghép hình + tiếng, MP3) và JS runtime deno/node (YouTube); hiện dùng bản trên PATH của máy dev. Bản phát hành công khai chưa kèm hai thứ này, chỉ ghi rõ trong ghi chú phát hành. — cao.
- [T4.2] YouTube đổi cơ chế thường xuyên: cần cơ chế cập nhật yt-dlp (chưa làm; tạm thời thay file trong third_party + SHA2-256SUMS). Tải video từ YouTube trái điều khoản dịch vụ của YouTube. — trung bình.
- [T4.2] Mochitest không chạy được yt-dlp với httpd.js qua proxy test (kết nối bị reset) → test menu dùng stub, test tải thật dùng trang `file://`. — thấp.
- [T4.5] Story Facebook và Instagram chưa thử trên trang thật vì cần đăng nhập; cách lấy video mới thử với video Facebook công khai (ép yt-dlp báo lỗi). Facebook đổi tham số `efg` hoặc dữ liệu React thì hỏng. — trung bình.
