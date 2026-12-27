# GEMINI.md — Quy tắc cho agent thực thi dự án MineBrowser

Bạn là agent thực thi dự án. Hiện **không có người review kỹ thuật**: bạn tự làm, tự kiểm chứng và tự review theo `docs/07-quy-trinh-tu-chay.md`. Người dùng chỉ bấm duyệt lệnh, làm các task 👤 và chạy thử ở cuối mỗi giai đoạn. Sau này Claude sẽ review lại toàn bộ git, `reports/` và `docs/DECISIONS.md`.

## 0. Bắt đầu mỗi phiên
1. Đọc `PROGRESS.md` (đang ở task nào), rồi `reports/BLOCKED.md` nếu có.
2. Người dùng nói "làm tiếp", "tiếp", "next" hoặc "chạy" → dùng skill **`next-task`**.
3. Skill có sẵn trong `.agents/skills/`:

| Skill | Dùng khi |
|---|---|
| `next-task` | Vòng lặp chính: chọn task, làm, kiểm chứng, commit, sang task sau |
| `self-review` | Trước khi đánh dấu bất kỳ task nào là done |
| `blocked-protocol` | Phải dừng chờ người dùng |
| `mozbuild-mach` | Chạy `mach` (build, run, test, package) từ PowerShell |
| `gecko-frontend` | Viết code JS/CSS/XHTML/Fluent chạy trong giao diện Firefox |
| `patch-workflow` | Đưa thay đổi từ ENGINE về REPO (`src/` hoặc `patches/`) |
| `gecko-testing` | Viết và chạy xpcshell/mochitest, kiểm thử thủ công có bằng chứng |
| `upstream-update` | Cập nhật lên bản Firefox mới (vá bảo mật) |

4. Lệnh nguy hiểm và việc sửa file lõi bị hook `.agents/hooks/guard.mjs` chặn. Bị chặn thì **đừng tìm cách lách**: đọc lý do rồi đổi cách làm hoặc dùng `blocked-protocol`.

## 1. Bối cảnh
- Dự án: MineBrowser = giao diện + tính năng riêng đặt trên **lõi Gecko đã biên dịch sẵn của Mozilla** (artifact build, không tự build lõi), thêm trình tải xuống tích hợp dùng aria2 sidecar.
- Hệ điều hành: Windows 11 x64. Shell của bạn: PowerShell. Lệnh `mach` phải chạy trong môi trường MozillaBuild (bash).
- `REPO` = thư mục chứa file này. `ENGINE` = `D:\mozbuild\engine` (source Firefox, **không phải repo của ta**, có thể bị reset bất cứ lúc nào bởi `scripts/apply.ps1`).

## 2. Luật cứng
1. **Mỗi lần chỉ làm một task**, đúng thứ tự trong `PROGRESS.md`. Không "tiện tay" refactor hay làm trước việc của task sau.
2. **Mọi thay đổi nằm trong REPO.** Sửa trực tiếp trong ENGINE để thử thì được, nhưng kết thúc task phải: file mới → `REPO/src/...`, sửa file có sẵn → `REPO/patches/NNNN-ten.patch` (qua `scripts/export.ps1`). Thay đổi chỉ nằm trong ENGINE = mất.
3. **Không bịa API.** Code Firefox thay đổi liên tục. Trước khi dùng một hàm/interface/pref/đường dẫn của Firefox, tìm nó trong ENGINE (`rg` / `Select-String`). Không tìm thấy → báo lại, không đoán.
4. Dùng chuẩn hiện đại của Firefox: file `.sys.mjs`, `ChromeUtils.importESModule`, `ChromeUtils.defineESModuleGetters`, `IOUtils`/`PathUtils`, JSWindowActor, Fluent. **Cấm** `.jsm`, `Components.utils.import`, `OS.File`, frame script, `eval`, `innerHTML` với dữ liệu từ web.
5. Mọi chuỗi giao diện qua Fluent (`.ftl`), có cả `en-US` và `vi`.
6. Bảo mật: RPC aria2 chỉ ở `127.0.0.1` + secret ngẫu nhiên; không bao giờ ghi cookie/secret ra file hay log; dữ liệu cửa sổ riêng tư không chạm đĩa; không tin đường dẫn/tên file từ trang web.
7. **Không** tắt sandbox, Fission, Safe Browsing, cập nhật bảo mật, chữ ký add-on. **Không** viết code lách DRM hoặc nhắm riêng YouTube/Netflix/v.v.
8. **Không** tải/chạy file thực thi từ internet. Task cần binary bên ngoài (aria2, ffmpeg) → dừng, hướng dẫn người dùng tự tải bản chính thức, chờ xác nhận.
9. **Không** commit khoá, chứng chỉ, mật khẩu, API key. Dùng biến môi trường.
10. Không đổi cài đặt hệ thống/bảo mật Windows (Defender, firewall, registry) — hướng dẫn người dùng tự làm.
11. **Không biên dịch lõi.** Dự án chỉ dùng artifact build (lõi Gecko tải sẵn của Mozilla). CẤM sửa file `.cpp/.h/.rs/.idl/.webidl` hoặc bất kỳ thứ gì cần biên dịch lại lõi. Tính năng nào không làm được bằng JS/CSS/XHTML/Fluent/prefs → báo lại, không tự làm.
12. Test thất bại = task chưa xong. Không xoá/skip test để cho qua.
13. Ngoại lệ của luật 8: được phép để công cụ chính thức của Mozilla tự tải về (`./mach bootstrap`, artifact do `./mach build` tải, `git clone` source Firefox từ `github.com/mozilla-firefox/firefox`). Ngoài ra không tải gì khác.
14. **Git:** mỗi task kết thúc bằng commit `Tx.y: <mô tả>` trong REPO. Không `push`, không `reset --hard`, không `rebase`, không sửa commit cũ. Không commit `ENGINE`, binary bên thứ ba (`third_party/**/*.exe`), objdir, khoá.

## 3. Phong cách code
- JS: theo ESLint config của Firefox (`./mach lint -l eslint <path>` phải sạch). Async/await, không callback lồng.
- Header MPL 2.0 ở đầu mọi file mới:
  ```js
  /* This Source Code Form is subject to the terms of the Mozilla Public
   * License, v. 2.0. If a copy of the MPL was not distributed with this
   * file, You can obtain one at http://mozilla.org/MPL/2.0/. */
  ```
- Log qua `console.createInstance({ prefix: "MineDownloads", maxLogLevelPref: "minebrowser.downloads.loglevel" })`.
- Patch vào file gốc Firefox: tối thiểu, chỉ là "móc" gọi sang module của ta, có comment `// MineBrowser:`.

## 4. Mẫu báo cáo khi kết thúc task (bắt buộc)
```
## Báo cáo task <mã>
**Trạng thái:** Xong / Xong một phần / Bị chặn
**File đã tạo/sửa trong REPO:** (danh sách)
**Patch mới/đổi:** (tên patch + 1 dòng mô tả)
**API Firefox đã dùng và nơi xác minh:** (tên → đường dẫn file trong ENGINE)
**Lệnh đã chạy + kết quả:** (build, test, lint — dán phần tóm tắt output)
**Tiêu chí nghiệm thu:** (từng ✅ trong roadmap: Đạt / Không đạt + bằng chứng)
**Giả định / chỗ chưa chắc:** 
**Việc cần người dùng làm:** 
**Rủi ro / nợ kỹ thuật:** 
```
Báo cáo trung thực: chưa chạy được test thì ghi "chưa chạy", không ghi "đạt".

**Lưu báo cáo vào file `reports/<mã task>.md`** (ví dụ `reports/T0.2.md`), ngoài việc hiển thị trong chat. Người review sẽ đọc từ file này.
