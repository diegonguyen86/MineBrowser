# 02 — Môi trường build trên Windows

> Tài liệu chính thức (agent PHẢI đối chiếu, vì chi tiết thay đổi theo thời gian):
> https://firefox-source-docs.mozilla.org/setup/windows_build.html

## 0. Nguyên tắc
Dự án **chỉ dùng artifact build**: lõi Gecko (C++/Rust) tải sẵn từ CI của Mozilla, ta chỉ đóng gói giao diện. Xem 01 mục 1.1. Không cài Visual Studio, không build C++.

## 1. Yêu cầu
- Windows 10/11 x64, ≥8 GB RAM, ~15–25 GB trống (source + objdir), ổ **D:**.
- Nên thêm exclusion Windows Defender cho `D:\mozbuild` (người dùng tự làm; agent không đổi cài đặt bảo mật).

## 2. Cài đặt
1. **MozillaBuild** (bản mới nhất) từ https://ftp.mozilla.org/pub/mozilla/libraries/win32/MozillaBuild-Latest.exe → cài vào `C:\mozilla-build`. Cung cấp bash + python cho `mach`.
   - Lệnh `mach` chạy trong `C:\mozilla-build\start-shell.bat`, không chạy trong PowerShell.
2. Git for Windows (máy đã có).
3. `./mach bootstrap` → chọn **"Firefox for Desktop Artifact Mode"**. Bootstrap chỉ cài Python, Node và vài công cụ nhỏ, không cài compiler.

## 3. Lấy source
```bash
mkdir -p /d/mozbuild && cd /d/mozbuild
git clone --branch <NHÁNH_HOẶC_TAG trong upstream.json> https://github.com/mozilla-firefox/firefox.git engine
cd engine
./mach bootstrap    # chọn Artifact Mode
```
> Artifact mode cần biết commit hiện tại tương ứng bản build nào của Mozilla. Clone `--depth 1` có thể làm việc này thất bại; nếu `mach build` báo không tìm thấy artifact, thử clone sâu hơn (`--depth 200`) trước khi kết luận nhánh đó không có artifact.

## 4. mozconfig

### `mozconfigs/dev.mozconfig`
```sh
ac_add_options --enable-application=browser
ac_add_options --enable-artifact-builds
ac_add_options --with-branding=browser/branding/minebrowser
mk_add_options MOZ_OBJDIR=@TOPSRCDIR@/obj-dev
```

### `mozconfigs/release.mozconfig`
```sh
ac_add_options --enable-application=browser
ac_add_options --enable-artifact-builds
ac_add_options --with-branding=browser/branding/minebrowser
ac_add_options --disable-tests
ac_add_options --enable-update-channel=release
mk_add_options MOZ_OBJDIR=@TOPSRCDIR@/obj-release
export MOZ_TELEMETRY_REPORTING=
export MOZ_REQUIRE_SIGNING=
export MOZ_DATA_REPORTING=
```
> Nhiều option (`--with-app-name`, `--disable-crashreporter`, khoá API…) ảnh hưởng tới phần đã biên dịch nên **không có tác dụng hoặc bị từ chối** ở artifact mode. Agent kiểm tra bằng `./mach configure`; option nào lỗi thì bỏ và ghi chú. Những gì không làm được qua mozconfig thì làm ở `scripts/postprocess.ps1` (01 mục 1.1) hoặc bằng prefs (ví dụ khoá Safe Browsing và URL dịch vụ đặt thẳng trong file prefs của ta).

## 5. Lệnh thường dùng
```bash
export MOZCONFIG=/c/duong-dan-toi/MineBrowser/mozconfigs/dev.mozconfig   # hoặc release
./mach build                 # build (artifact: vài phút)
./mach run                   # chạy với profile tạm
./mach run -- --jsconsole    # mở Browser Console để debug
./mach build faster          # chỉ build lại phần frontend (JS/CSS/jar.mn) — rất nhanh
./mach lint -l eslint <đường dẫn>   # lint JS của ta
./mach test <đường dẫn test>        # chạy mochitest/xpcshell test
./mach package               # tạo bản zip trong obj-*/dist
./mach build installer       # tạo installer NSIS (setup.exe)
```

## 6. Debug giao diện
- `about:config` → bật `devtools.chrome.enabled=true`, `devtools.debugger.remote-enabled=true`.
- Ctrl+Shift+Alt+I = **Browser Toolbox** (debug code chrome của ta).
- Ctrl+Shift+J = Browser Console (log của `console.log` trong module chrome).

## 7. Lỗi hay gặp
| Triệu chứng | Xử lý |
|---|---|
| Đường dẫn quá dài / ký tự lạ | Source phải ở `D:\mozbuild\engine` (ngắn, không dấu, không khoảng trắng) |
| Build chậm bất thường | Defender đang quét objdir; thêm exclusion |
| Sửa JS không thấy thay đổi | Chạy `./mach build faster`; xoá startupCache: chạy với `-purgecaches` |
