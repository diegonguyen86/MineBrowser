---
name: patch-workflow
description: >-
  How MineBrowser keeps its changes outside the Firefox source tree: new files in
  src/, edits to existing Firefox files as numbered patches in patches/, applied by
  scripts/apply.ps1 and exported by scripts/export.ps1. Use this skill whenever a
  change touches D:\mozbuild\engine, when creating or updating a patch, or when a
  patch fails to apply.
---

# patch-workflow — Giữ thay đổi trong REPO

## Nguyên tắc
- ENGINE (`D:\mozbuild\engine`) là **bản sao dùng một lần**. `scripts/apply.ps1` có thể xoá sạch thay đổi trong đó bất cứ lúc nào.
- File **mới** → đặt trong `src/` với cùng đường dẫn tương đối như trong ENGINE. `apply.ps1` copy đè vào.
- File **có sẵn** của Firefox bị sửa → `patches/NNNN-ten-ngan.patch`.
- Một patch = một mục đích. Đánh số: `00xx` branding · `001x–009x` prefs/debloat · `01xx` downloads · `02xx` video · `03xx` UI khác.

## Quy trình sửa một file Firefox có sẵn
1. `scripts\apply.ps1` → ENGINE sạch + mọi patch hiện có.
2. Sửa file trong ENGINE. Chỉ thêm "móc" ngắn, có comment `// MineBrowser: <lý do>`.
3. Build + test.
4. Xuất patch:
   ```powershell
   scripts\export.ps1 -Name 0100-downloads-intercept-hook -Paths toolkit/mozapps/downloads/HelperAppDlg.sys.mjs
   ```
   Nếu patch cùng mục đích đã có thì xuất đè lên đúng tên đó.
5. Kiểm chứng: `scripts\apply.ps1` lần nữa (từ sạch) → patch áp không lỗi, build vẫn chạy.
6. Mở file `.patch` đọc lại: chỉ chứa đúng thay đổi mong muốn, không dính khoảng trắng/CRLF thừa.

## Quy trình thêm file mới
1. Tạo trực tiếp trong `src/<đường dẫn>`. **Không** tạo trong ENGINE rồi quên copy về.
2. `scripts\apply.ps1` → file được copy sang ENGINE.
3. Nhớ đăng ký vào build (`moz.build`, `jar.mn`). Nếu phải sửa `moz.build` có sẵn của Firefox thì đó là một patch.

## Khi patch không áp được (sau khi cập nhật upstream)
1. `apply.ps1` báo patch nào lỗi. Nó dùng `git apply --3way`, nên file sẽ có dấu xung đột.
2. Mở file, hiểu thay đổi phía upstream (`git -C D:\mozbuild\engine log -p -1 -- <file>` nếu có lịch sử), sửa lại móc cho khớp.
3. Xuất lại patch cùng tên (bước 4 ở trên). Ghi `docs/DECISIONS.md` nếu cách móc phải đổi.

## Kiểm tra nhanh (dùng trong self-review)
```powershell
Get-ChildItem patches\*.patch | ForEach-Object { "{0}  {1} dòng" -f $_.Name, (Get-Content $_).Count }
Select-String -Path patches\*.patch -Pattern '^\+\+\+ b/.*\.(cpp|h|rs|idl|webidl)$'   # phải rỗng
```
