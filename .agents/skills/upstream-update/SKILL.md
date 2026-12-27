---
name: upstream-update
description: >-
  Procedure to move MineBrowser onto a newer Firefox release (security updates
  every ~4 weeks, or a new ESR). Use this skill when the user asks to update
  Firefox/the engine/the core, when a Mozilla security advisory is published, or
  when upstream.json must change.
---

# upstream-update — Cập nhật lên bản Firefox mới

Bản vá bảo mật của Firefox là **ưu tiên cao nhất**, cao hơn mọi task tính năng. Cam kết: phát hành bản tương ứng trong ≤ 7 ngày.

## Bước
1. Xác định bản mới: https://whattrainisitnow.com/ và https://www.mozilla.org/security/advisories/. Ghi lại phiên bản + tag/nhánh trên `github.com/mozilla-firefox/firefox`.
2. Tạo nhánh git trong REPO: `git switch -c update/<phiên bản>`.
3. Sửa `upstream.json` (`ref`, `version`, `checkedAt`).
4. `scripts\fetch.ps1` → `scripts\apply.ps1`. Patch lỗi → làm theo skill `patch-workflow` mục "Khi patch không áp được".
5. `scripts\mach.ps1 build` (dev) → chạy toàn bộ test của ta (skill `gecko-testing`) → `run` thử nhanh: mở 3 trang, tải 1 file lớn qua aria2.
6. Kiểm tra mọi pref trong `src/browser/app/profile/minebrowser-prefs.js` vẫn tồn tại trong bản mới (pref bị Mozilla xoá thì bỏ, ghi DECISIONS).
7. Build release + postprocess + package.
8. Báo cáo `reports/update-<phiên bản>.md`, commit `update: Firefox <phiên bản>`.
9. Merge nhánh vào nhánh chính bằng `git merge --no-ff` khi mọi thứ đạt. Không push, việc phát hành để người dùng tự làm.

## Lên ESR mới (đổi số phiên bản chính)
Thay đổi lớn hơn nhiều: coi như một **giai đoạn** riêng. Dừng ở cuối (blocked-protocol) để người dùng kiểm thử kỹ trước khi phát hành.
