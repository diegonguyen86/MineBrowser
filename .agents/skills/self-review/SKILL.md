---
name: self-review
description: >-
  Adversarial self-review of the current task's changes before marking it done.
  Use this skill at the end of every MineBrowser task, before committing, and
  whenever the user asks to check or review work. Finds bugs, rule violations,
  missing evidence and dishonest reporting.
---

# self-review — Tự review như người lạ khó tính

Đóng vai một reviewer **không tin** người viết code. Mục tiêu là tìm lỗi, không phải xác nhận là ổn.

## 1. Lấy đúng phạm vi
```powershell
git status --short
git diff            # thay đổi chưa stage
git diff --cached   # thay đổi đã stage
```
Kiểm cả `patches/*.patch` mới/đổi trong task: đọc nội dung patch, không chỉ tên file.

## 2. Checklist (trả lời từng dòng trong báo cáo, mục "Self-review")

### Đúng yêu cầu
- [ ] Mọi tiêu chí ✅ của task có bằng chứng thật (output lệnh, đường dẫn file, ảnh) — không phải "chắc là chạy".
- [ ] Không làm thêm việc ngoài task. Không đổi file không liên quan.
- [ ] Mọi API/pref/đường dẫn Firefox đã dùng đều có trong ENGINE (chạy lại `rg` cho 3 cái quan trọng nhất).

### Luật dự án (GEMINI.md)
- [ ] Không file `.cpp/.h/.rs/.idl/.webidl` nào trong `patches/` hoặc `src/`.
- [ ] Không `.jsm`, `Cu.import`, `OS.File`, `eval`, `innerHTML` với dữ liệu ngoài, frame script.
- [ ] Chuỗi hiển thị nằm trong `.ftl`, không hardcode.
- [ ] Không ghi cookie/secret/token ra log hay file. Tìm: `rg -i "cookie|secret|token" <file đã đổi>` và đọc từng chỗ trúng.
- [ ] Chế độ riêng tư: không có đường nào ghi dữ liệu private xuống đĩa.
- [ ] Không commit binary, khoá, objdir. `git diff --cached --stat` phải hợp lý.
- [ ] File mới có header MPL 2.0.

### Lỗi thường gặp ở code Gecko frontend
- [ ] Observer/listener được gỡ khi tắt (`removeObserver`, `AsyncShutdown`).
- [ ] Promise bị bỏ quên (gọi async mà không `await`/`.catch`) → lỗi bị nuốt.
- [ ] Đường dẫn Windows: dùng `PathUtils.join`, không nối chuỗi với `/`.
- [ ] Tên file từ web đi qua `DownloadPaths.sanitize`; không có `..`.
- [ ] Code ở content process không gọi API của parent (IOUtils, Subprocess, Services.cookies).
- [ ] Timer/poll dừng khi không còn việc (không poll mãi).
- [ ] Xử lý lỗi: aria2 chết, mạng mất, đĩa đầy, file đã tồn tại.

### Patch
- [ ] Patch nhỏ, chỉ là "móc" có comment `// MineBrowser:`.
- [ ] `scripts/apply.ps1` áp lại sạch từ đầu (chạy thử nếu task có đổi patch).

### Báo cáo trung thực
- [ ] Mọi chỗ ghi "Đạt" đều có bằng chứng ngay bên cạnh.
- [ ] Giả định và chỗ chưa chắc được liệt kê, không giấu.
- [ ] Lỗi phát hiện nhưng không sửa trong task → đã thêm vào `docs/KNOWN-ISSUES.md`.

## 3. Lint & test lại
```powershell
scripts\mach.ps1 lint -l eslint <các thư mục đã đổi trong ENGINE>
scripts\mach.ps1 test <thư mục test của component>
```
(sau khi chạy `scripts\apply.ps1` để ENGINE khớp REPO)

## 4. Kết quả
Ghi vào báo cáo:
```
## Self-review
- Vấn đề tìm thấy: (liệt kê) → đã sửa / ghi KNOWN-ISSUES
- Checklist: (dòng nào không đạt + lý do)
- Kết luận: SẴN SÀNG COMMIT / CHƯA
```
"CHƯA" thì quay lại sửa, không commit.
