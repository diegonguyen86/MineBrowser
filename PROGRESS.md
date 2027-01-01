# PROGRESS — Trạng thái task

Trạng thái: `todo` · `doing` · `done` · `partial` · `blocked` · `reopen`
Agent cập nhật file này sau mỗi task (xem `docs/07-quy-trinh-tu-chay.md`). Chế độ hiện tại ghi ở dòng dưới.

**Chế độ:** Claude làm trực tiếp (2026-12-11). Đã tái định hướng sản phẩm; tiếp theo là thiết kế shell và tương thích extension.

| Task | Mô tả | Trạng thái | Commit | Ghi chú |
|---|---|---|---|---|
| T0.1 | 👤 Cài môi trường, chọn nhánh upstream | done | 5bee1ad | upstream.json (153.8.0esr) + MozillaBuild đã xác minh |
| T0.2 | Script fetch/apply/export | done | 6518a82 | fetch/apply/export idempotent + -WhatIf đã kiểm chứng |
| T0.3 | Artifact build Firefox gốc | done | 05ee612 | 6,6 phút lần đầu, 0 file C++ — reports/T0.3.md |
| T0.4 | Thử hậu xử lý exe (đổi tên, icon) | done | f900622 | postprocess.ps1: icon + version, minebrowser.exe (D-007); chưa ký số |
| T1.1 | Branding | done | 1895385 | tên/ảnh/exe MineBrowser (exe qua T0.4) |
| T1.2 | Prefs mặc định + debloat | done | 1895385 | test_branding_prefs PASS; D-003/D-004 |
| T1.3 | Benchmark gốc | todo | | ⏸ cuối giai đoạn 1 |
| T2.1 | Khung component minedownloads | done | 3e3d058 | category manifest + 2 patch (D-006) |
| T2.2 | Utils + test | done | 3e3d058 | test_utils PASS |
| T2.3 | 👤 Đóng gói aria2 | done | bd99e39 | aria2 1.37.0, SHA256 kiểm trong apply/postprocess (D-008) |
| T2.4 | Aria2Process + Aria2Client | done | bd99e39 | client + process chạy thật với aria2 |
| T2.5 | MineDownloadService | done | bd99e39 | tải thật, tạm dừng/tiếp tục, tiếp tục sau khởi động lại PASS |
| T2.6 | Interceptor | done | bd99e39 | chuyển giao từ tab thật PASS |
| T2.7 | Nút toolbar + panel | done | 3e3d058 | mochitest PASS |
| T2.8 | Trang quản lý + cài đặt | done | 3e3d058 | trang quản lý + khối cài đặt about:preferences#downloads (mochitest PASS) |
| T2.9 | Nghiệm thu MVP | partial | | test 03 mục 10 PASS; benchmark trong bench/results/2026-12-10-mvp.md; còn so tốc độ tải 1 GB: lượt đo cũ vô hiệu vì MineBrowser trả hết lượt tải về Firefox (lỗi proxy hệ thống, đã sửa), cần đo lại (chờ người dùng đồng ý) |
| T3.0 | Thiết kế shell và component UI | done | pending-local | docs/08 + docs/09 + design wireframe; code shell thuộc T3.1 |
| T3.1 | Browser shell tối giản — pha 1 | partial | | shell CSS/module + test PASS; chưa kiểm 10 tab/phím tắt; cần người dùng mở bản build để kiểm tra cảm quan |
| T3.3 | Giao diện Bé Thuyền + thẻ ngủ tiết kiệm RAM | done | | theme.css, shell.css, newtab.*, MineMemory.sys.mjs, patch 0104/0105 (D-016); mochitest PASS |
| T3.4 | Tự nhường RAM cho game | done | | MineGame*.sys.mjs (D-017); mochitest, xpcshell PASS; đo với cửa sổ toàn màn hình giả, chưa đo FPS game thật |
| T3.6 | Bỏ viền cửa sổ, kéo thả trang ở thẻ mới | done | | D-019; mochitest 277, xpcshell PASS |
| T4.5 | Tải story, video bảng tin Facebook/Instagram | partial | | D-020; test PASS; tải thật 2 video Facebook công khai; chưa thử trên story thật và Instagram (cần đăng nhập) |
| T3.5 | Tiếng Việt, sửa trang ở thẻ mới, kéo/ẩn nút tải | done | | D-018; mochitest 254, xpcshell PASS; thử YouTube thật với trình phát thu nhỏ |
| T3.2 | Extension compatibility baseline | partial | | smoke test MV2/MV3 (background + storage) PASS; chưa test popup/content script/options/sidebar/theme |
| T4.1 | Network sniffer | partial | | response observer + registry theo tab + test PASS; chưa đo ảnh hưởng benchmark (<1%) |
| T4.2 | Actors + nút "Tải video" | partial | | nút trên mọi video không DRM + menu chất lượng; yt-dlp (D-012) cho YouTube/MSE, MP4 trực tiếp qua aria2; mochitest 120/120; chưa thử tay trên site thật |
| T4.3 | 👤 Đóng gói ffmpeg | todo | | kèm JS runtime (deno/node) cho yt-dlp + giấy phép bên thứ ba |
| T4.4 | FfmpegRunner HLS/DASH | todo | | ⏸ cuối giai đoạn 4 |
| T5.1 | Bản release + postprocess | todo | | |
| T5.2 | Installer + portable | partial | | scripts/installer.ps1 (NSIS, theo người dùng) + cửa sổ cài đặt WPF (D-015); chưa làm bản portable, chưa ký số |
| T5.3 | 👤 Ký số | todo | | |
| T5.4 | Cập nhật tự động | done | | MineUpdater.sys.mjs + scripts/release.ps1 (D-014) |
| T5.5 | Third-party notices + công bố mã nguồn | todo | | ⏸ cuối giai đoạn 5 |
