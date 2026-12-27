---
name: blocked-protocol
description: >-
  How to stop and hand over to the user. Use this skill when a MineBrowser task
  needs the user (install software, download a binary, buy a certificate, create
  an API key, change Windows settings, visually confirm UI), when a criterion
  still fails after 3 attempts, when a rule would have to be broken, or at the
  end of a roadmap phase.
---

# blocked-protocol — Dừng đúng cách

## 1. Ghi `reports/BLOCKED.md`
```
# ĐANG DỪNG — <task> — <YYYY-MM-DD HH:mm>

## Lý do
<1–3 câu, tiếng Việt đơn giản, không thuật ngữ khó>

## Bạn cần làm (từng bước)
1. …   (đường link chính thức, nút cần bấm, thư mục đặt file)
2. …

## Cách tôi kiểm tra khi bạn làm xong
- <lệnh hoặc dấu hiệu, ví dụ: Test-Path C:\mozilla-build\start-shell.bat>

## Khi xong
Gõ: "đã xong, tiếp"

## Trạng thái kỹ thuật (cho reviewer sau này)
- Đã thử: …
- Lỗi/Output liên quan: …
- Phương án đề xuất: …
```

## 2. Cập nhật
- `PROGRESS.md`: task → `blocked`, ghi chú trỏ tới `reports/BLOCKED.md`.
- Commit phần việc đã xong (nếu có thay đổi hợp lệ): `<task>: phần 1 — chờ người dùng`.

## 3. Nói với người dùng
Tóm tắt ngắn đúng nội dung "Bạn cần làm". Không dán log dài.

## 4. Những việc KHÔNG được làm thay người dùng
- Tải và chạy file `.exe`/installer (MozillaBuild, aria2, ffmpeg, rcedit…).
- Đổi Defender, firewall, registry, biến môi trường hệ thống.
- Nhập mật khẩu, API key, thông tin thanh toán, mua chứng chỉ.
- Đăng nhập tài khoản bất kỳ.

## 5. Mẫu cho các trường hợp hay gặp
| Trường hợp | Link chính thức để đưa cho người dùng |
|---|---|
| MozillaBuild | https://ftp.mozilla.org/pub/mozilla/libraries/win32/MozillaBuild-Latest.exe (cài vào `C:\mozilla-build`) |
| aria2 | https://github.com/aria2/aria2/releases — bản `aria2-<ver>-win-64bit-build1.zip`, giải nén `aria2c.exe` vào `third_party\aria2\` |
| ffmpeg (LGPL) | https://github.com/BtbN/FFmpeg-Builds/releases — chọn bản có `lgpl` trong tên, `win64`, lấy `bin\ffmpeg.exe` vào `third_party\ffmpeg\` |
| rcedit | https://github.com/electron/rcedit/releases — `rcedit-x64.exe` vào `tools\` |
| Defender exclusion | Windows Security → Virus & threat protection → Manage settings → Exclusions → thêm `D:\mozbuild` |

Sau khi người dùng đặt binary: agent tính SHA256 (`Get-FileHash`) và ghi vào `third_party/<tên>/SHA256SUMS` + `VERSION`.
