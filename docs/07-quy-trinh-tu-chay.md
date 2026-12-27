# 07 — Quy trình tự chạy (không có người review)

Tài liệu này dành cho agent (Gemini trong Antigravity) làm việc **liên tục, một mình**, khi Claude (người review) vắng mặt. Mục tiêu: làm đúng, để lại dấu vết đầy đủ để sau này review lại được, và **dừng đúng lúc** thay vì đoán bừa.

## 1. Vai trò

| Ai | Làm gì |
|---|---|
| **Agent (Gemini)** | Làm task, tự kiểm chứng, tự review, commit, cập nhật tiến độ |
| **Người dùng** | Bấm duyệt lệnh khi Antigravity hỏi, làm các task 👤, chạy thử bản build ở cuối mỗi giai đoạn |
| **Claude (sau này)** | Review lại toàn bộ lịch sử git + `reports/` + `docs/DECISIONS.md` |

## 2. Các file trạng thái (nguồn sự thật)

| File | Ý nghĩa | Ai ghi |
|---|---|---|
| `PROGRESS.md` | Bảng trạng thái mọi task | Agent, sau mỗi task |
| `reports/<task>.md` | Báo cáo chi tiết từng task | Agent |
| `reports/BLOCKED.md` | Việc đang chờ người dùng (chỉ tồn tại khi bị chặn) | Agent tạo, xoá khi đã xử lý |
| `docs/DECISIONS.md` | Nhật ký quyết định kỹ thuật (lựa chọn khác tài liệu, giả định) | Agent |
| `docs/KNOWN-ISSUES.md` | Lỗi/hạn chế đã biết chưa sửa | Agent |
| Lịch sử git | Mỗi task = 1 commit (hoặc vài commit), message có mã task | Agent |

Agent **luôn đọc `PROGRESS.md` đầu tiên** mỗi phiên để biết đang ở đâu. Không dựa vào trí nhớ của phiên chat trước.

## 3. Vòng lặp chính (skill `next-task`)

```
┌─► 1. Đọc PROGRESS.md → chọn task "todo" đầu tiên (theo thứ tự trong 06)
│   2. Có reports/BLOCKED.md chưa xử lý? → dừng, nhắc người dùng
│   3. Task 👤? → làm phần agent làm được, ghi BLOCKED.md hướng dẫn người dùng → DỪNG
│   4. Đánh dấu task "doing" trong PROGRESS.md
│   5. Đọc tài liệu task chỉ định + skill kỹ thuật liên quan
│   6. Lập kế hoạch ngắn (ghi đầu báo cáo) → làm
│   7. Kiểm chứng: chạy build/test/lint, thu bằng chứng cho TỪNG tiêu chí ✅
│   8. Skill `self-review` trên diff của task → sửa mọi lỗi tìm được → lặp lại 7
│   9. Ghi reports/<task>.md, cập nhật PROGRESS.md (done / partial / blocked)
│  10. git add + commit "T0.2: <mô tả>"
│  11. Điều kiện dừng (mục 4)? → dừng và tóm tắt cho người dùng
└── 12. Không dừng → quay lại 1 với task tiếp theo
```

## 4. Điều kiện DỪNG (bắt buộc dừng, không tự xoay sở)

1. Task 👤 hoặc cần người dùng làm bất cứ việc gì: cài phần mềm, tải file, mua chứng chỉ, tạo API key, đổi cài đặt Windows.
2. Một tiêu chí ✅ vẫn không đạt sau **3 lần thử sửa** khác nhau.
3. Muốn làm việc trái luật trong `GEMINI.md`, ví dụ phải sửa C++ thì mới làm được tính năng.
4. Tài liệu mâu thuẫn với source Firefox thật theo cách làm đổi thiết kế, ví dụ API không tồn tại và không có thay thế tương đương rõ ràng.
5. **Kết thúc một giai đoạn** (sau T0.4, T1.3, T2.9, T3.2, T4.4, T5.5): dừng để người dùng tự chạy thử bản build. Chỉ tiếp tục khi người dùng nói "tiếp".
6. Build/test hỏng ở phần task trước đã đánh dấu done → không làm task mới; ghi BLOCKED và sửa nếu nằm trong phạm vi, nếu không thì dừng.
7. Ổ đĩa D: còn dưới 10 GB hoặc lệnh chạy quá 60 phút không có tiến triển.

Khi dừng: ghi `reports/BLOCKED.md` theo mẫu ở skill `blocked-protocol`, rồi nói với người dùng bằng tiếng Việt đơn giản: đang dừng ở đâu, vì sao, họ cần làm gì (từng bước), làm xong thì gõ gì để tiếp tục.

## 5. Được tự quyết định gì (không cần dừng)

- Chọn cách hiện thực **trong phạm vi tài liệu**, ví dụ tên biến, cách chia hàm, CSS.
- Sửa chỗ tài liệu ghi sai tên file/hàm của Firefox **khi tìm được thứ tương đương rõ ràng trong source**. Bắt buộc ghi vào `docs/DECISIONS.md` (tài liệu nói gì, thực tế là gì, đã chọn gì).
- Thêm test, thêm log debug, sửa lỗi lint.
- Cập nhật tài liệu `docs/` cho đúng thực tế. Ghi rõ trong báo cáo đã sửa mục nào.

## 6. Không bao giờ

- Đánh dấu task done khi còn tiêu chí chưa có bằng chứng.
- Xoá/skip/sửa test để test "pass".
- `git push`, `git push --force`, `git reset --hard` trên repo này, xoá lịch sử git.
- Làm nhiều task trong 1 commit.
- Viết lại file tài liệu lớn từ đầu. Chỉ sửa đúng mục cần sửa.

## 7. Chất lượng bằng chứng

| Tiêu chí kiểu | Bằng chứng chấp nhận |
|---|---|
| Build chạy | Lệnh + 10 dòng cuối output + thời gian chạy |
| Test pass | Lệnh + dòng tổng kết (số pass/fail) |
| Giao diện hiển thị đúng | Ảnh chụp màn hình lưu ở `reports/img/<task>-<mô tả>.png` (nếu Antigravity chụp được), hoặc mô tả do **người dùng xác nhận** |
| Hành vi tải file | Đường dẫn file + dung lượng (`Get-Item`) + SHA256 so với nguồn nếu có |
| "Không còn X" | Lệnh `rg`/`Select-String` + output rỗng |

Không có bằng chứng thì ghi "CHƯA KIỂM CHỨNG", không ghi "Đạt".

## 8. Khi Claude quay lại review

Claude sẽ:
1. Đọc `PROGRESS.md`, `docs/DECISIONS.md`, `docs/KNOWN-ISSUES.md`.
2. `git log --oneline`, rồi xem diff từng commit theo task.
3. Đối chiếu `reports/<task>.md` với diff thật, chạy lại build và test.
4. Mở lại task sai bằng cách đổi trạng thái trong `PROGRESS.md` thành `reopen` kèm ghi chú.

Vì vậy commit phải sạch và báo cáo phải trung thực.
