---
name: next-task
description: >-
  Main work loop of the MineBrowser project. Use this skill when the user says
  "làm tiếp", "tiếp", "next", "chạy", "bắt đầu", or asks to continue the roadmap.
  It picks the next task from PROGRESS.md, executes it, verifies it, self-reviews,
  commits, and continues until a stop condition is reached.
---

# next-task — Vòng lặp làm task

Quy trình đầy đủ: `docs/07-quy-trinh-tu-chay.md`. Skill này là bản thao tác.

## Bước 0 — Định hướng (mỗi lần gọi)
1. Đọc `PROGRESS.md`. Đọc `reports/BLOCKED.md` nếu tồn tại.
   - Có BLOCKED và người dùng **chưa** xác nhận đã xử lý → nhắc lại ngắn gọn họ cần làm gì. Sau đó được làm tiếp task `todo` kế tiếp **nếu task đó không cần thứ đang chờ** (ví dụ T0.2 viết script chỉ cần git, không cần MozillaBuild). Ghi rõ trong báo cáo task đó: phần nào chưa chạy thử được vì đang chờ. Nếu không còn task nào làm được → dừng.
   - Người dùng xác nhận đã xử lý → kiểm chứng (ví dụ `Test-Path C:\mozilla-build`), xoá `reports/BLOCKED.md`, tiếp tục.
2. `git status`. Có thay đổi chưa commit không rõ nguồn gốc → **không xoá**. Ghi vào báo cáo task hiện tại và hỏi người dùng.
3. Repo chưa có commit nào → `git add -A` rồi `git commit -m "chore: baseline tài liệu và cấu hình agent"`.

## Bước 1 — Chọn task
- Task có trạng thái `reopen`, nếu có, được ưu tiên trước. Không có thì lấy task `doing` (phiên trước bị ngắt); không có nữa thì lấy task `todo` đầu tiên.
- Đọc mục task trong `docs/06-roadmap-tasks.md` + mọi tài liệu ở dòng "Đọc:".
- Đổi trạng thái thành `doing` trong `PROGRESS.md`.

## Bước 2 — Lập kế hoạch
Tạo `reports/<task>.md` với phần đầu:
```
## Kế hoạch
- Mục tiêu: …
- File dự kiến tạo/sửa: …
- API Firefox dự kiến dùng (sẽ xác minh): …
- Cách kiểm chứng từng tiêu chí ✅: …
- Rủi ro: …
```

## Bước 3 — Làm
- Task 👤: làm hết phần không cần người dùng, sau đó dùng skill `blocked-protocol`.
- Dùng skill kỹ thuật phù hợp: `mozbuild-mach`, `gecko-frontend`, `patch-workflow`, `gecko-testing`.
- Mỗi API Firefox dùng tới phải được xác minh tồn tại trong `D:\mozbuild\engine`, ghi vào báo cáo dạng `tên → đường dẫn:dòng`.
- Tài liệu sai so với thực tế → ghi `docs/DECISIONS.md` (mục 5 của 07) và sửa đúng đoạn tài liệu đó.

## Bước 4 — Kiểm chứng
Với **từng** tiêu chí ✅ của task, thu bằng chứng theo bảng ở 07 mục 7. Tiêu chí nào không đạt thì sửa rồi kiểm lại, tối đa 3 vòng. Sau 3 vòng vẫn không đạt → `blocked-protocol`.

## Bước 5 — Tự review
Chạy skill `self-review`. Sửa mọi vấn đề nó tìm ra, rồi quay lại Bước 4 cho phần bị ảnh hưởng.

## Bước 6 — Đóng task
1. Hoàn thiện `reports/<task>.md` theo mẫu báo cáo trong `GEMINI.md`.
2. `PROGRESS.md`: trạng thái `done` (hoặc `partial`/`blocked`), ghi chú 1 dòng.
3. `git add` đúng các file của task (xem kỹ `git status`, không thêm file rác), rồi `git commit -m "<task>: <mô tả ngắn>"`.
4. Cột Commit của `PROGRESS.md`: một commit không tự chứa được hash của chính nó, nên ở Bước 1 của task **kế tiếp**, điền hash của task trước (`git log -1 --format=%h`). Thay đổi này đi chung commit của task kế tiếp. Không dùng `--amend`.

## Bước 7 — Tiếp hay dừng?
Dừng nếu gặp bất kỳ điều kiện nào ở 07 mục 4, đặc biệt là **task có ⏸ (cuối giai đoạn)**. Khi đó tóm tắt cho người dùng bằng tiếng Việt:
- Đã xong những task nào (kèm commit).
- Cách tự chạy thử, ví dụ lệnh `scripts\mach.ps1 run`.
- Cần họ kiểm tra gì bằng mắt.
- Gõ "tiếp" để sang giai đoạn sau.

Không dừng → quay lại Bước 1. Giữa hai task, in 1 dòng: `✔ Tx.y xong (commit abc123) → bắt đầu Tx.z`.
