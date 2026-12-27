---
name: mozbuild-mach
description: >-
  How to run Mozilla's mach tool (bootstrap, build, run, test, lint, package) for
  MineBrowser from PowerShell through MozillaBuild, using artifact builds only.
  Use this skill whenever a task needs to build, launch, test or package the
  browser, or when a mach command fails.
---

# mozbuild-mach — Chạy mach

## Sự thật cố định
- Source Firefox: `D:\mozbuild\engine` (bash: `/d/mozbuild/engine`). REPO: thư mục gốc của repo này.
- **Chỉ artifact build** (lõi tải sẵn). Log build mà có dòng biên dịch `.cpp` (clang-cl, `cl.exe`) → sai cấu hình: dừng lại và kiểm tra mozconfig.
- `mach` cần môi trường MozillaBuild (bash + python). Dùng helper `scripts/mach.ps1` (xem dưới).

## Helper `scripts/mach.ps1`
File này có trong REPO dưới dạng **bản nháp**. Task T0.3 phải chạy thử và sửa cho đúng. Cách hoạt động mong muốn:
```powershell
scripts\mach.ps1 build                 # MOZCONFIG mặc định: mozconfigs\dev.mozconfig
scripts\mach.ps1 -Config release build
scripts\mach.ps1 run
scripts\mach.ps1 test browser/components/minedownloads/test/unit
```
Nếu helper chưa chạy được: mở `C:\mozilla-build\start-shell.bat` bằng trình soạn thảo, xem các biến môi trường nó đặt (MOZILLABUILD, PATH, MSYSTEM…) và cách gọi bash, rồi làm lại y hệt trong helper. Ghi lại cách làm đúng vào `docs/DECISIONS.md`.

## Lệnh chạy lâu
Antigravity có thể cắt lệnh chạy quá lâu. Với `bootstrap`, `build` lần đầu, `package`:
- Ghi log ra file: helper tự ghi vào `logs\mach-<lệnh>-<thời gian>.log` (thư mục `logs/` đã nằm trong `.gitignore`).
- Nếu lệnh bị cắt: đọc 50 dòng cuối log (`Get-Content <log> -Tail 50`) để biết đã tới đâu, rồi chạy lại. Artifact build chạy lại sẽ nhanh hơn nhờ cache.

## Lệnh hay dùng
| Mục đích | Lệnh mach |
|---|---|
| Cài công cụ (1 lần) | `bootstrap` → chọn **Firefox for Desktop Artifact Mode**. Nếu nó hỏi tương tác thì dừng, nhờ người dùng tự chạy trong `start-shell.bat` |
| Build | `build` |
| Chỉ build lại JS/CSS/jar.mn | `build faster` |
| Chạy | `run` (profile tạm), `run -- --jsconsole`, `run -purgecaches` |
| Lint | `lint -l eslint <đường dẫn>` |
| Test | `test <đường dẫn>` (`xpcshell-test`, `mochitest` cũng được) |
| Đóng gói | `package` → `obj-*/dist/*.zip` |
| Installer | `build installer` (kiểm chứng có hoạt động ở artifact mode không) |

## Lỗi hay gặp
| Triệu chứng | Xử lý |
|---|---|
| `Could not find artifacts` / không có artifact cho revision | Clone sâu hơn (`git fetch --deepen 200`), thử lại. Vẫn lỗi → nhánh không có artifact: ghi DECISIONS, đề xuất bám kênh Release (cập nhật `upstream.json`) |
| Sửa JS không thấy thay đổi | `build faster` rồi `run -purgecaches` |
| `moz.build` lỗi cú pháp | Đọc dòng lỗi; `moz.build` là Python sandbox, chỉ dùng biến được phép |
| Option mozconfig không hợp lệ ở artifact mode | Bỏ option, ghi DECISIONS |
| Đường dẫn quá dài | Không đổi vị trí ENGINE; báo người dùng nếu cần bật long paths (việc của họ) |
