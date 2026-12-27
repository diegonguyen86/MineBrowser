; This Source Code Form is subject to the terms of the Mozilla Public
; License, v. 2.0. If a copy of the MPL was not distributed with this
; file, You can obtain one at http://mozilla.org/MPL/2.0/.
;
; Bộ cài MineBrowser: cài cho người dùng hiện tại, không cần quyền quản trị.
; Chạy qua scripts\installer.ps1 (truyền các !define và sinh danh sách tệp).

Unicode true
ManifestDPIAware true
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 64

!include MUI2.nsh
!include LogicLib.nsh
!include x64.nsh
!include WinVer.nsh
!include FileFunc.nsh
!addplugindir "${PLUGINS}"

!define NAME "MineBrowser"
!define UNINST_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\MineBrowser"
; Lõi Gecko đọc ID thanh tác vụ ở khoá này (widget/windows/WinTaskbar.cpp).
!define TASKBAR_KEY "Software\Mozilla\Firefox\TaskBarIDs"

Name "${NAME}"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\Programs\${NAME}"
InstallDirRegKey HKCU "${UNINST_KEY}" "InstallLocation"
BrandingText "${NAME} ${VERSION}"

VIProductVersion "${VERSION4}"
VIAddVersionKey ProductName "${NAME}"
VIAddVersionKey FileDescription "${NAME} Setup"
VIAddVersionKey CompanyName "MineBrowser Project"
VIAddVersionKey LegalCopyright "MineBrowser Project. Based on Mozilla Firefox (MPL 2.0)."
VIAddVersionKey FileVersion "${VERSION}"
VIAddVersionKey ProductVersion "${VERSION}"

; Mã thoát, dùng chung với installer\ui\Setup.cs: 0 xong, 1 người dùng huỷ, 3 Windows
; không hợp, 4 trình duyệt đang mở, 5 thư mục có tệp khác, 6 không gỡ được bản cũ.

Var AppId
; 1 khi trình duyệt tự gọi bộ cài để cập nhật (/UPDATE): không hỏi gì, chờ trình
; duyệt đóng, cài xong thì mở lại.
Var Updating

!define MUI_ICON "${BRANDING}\firefox.ico"
!define MUI_UNICON "${BRANDING}\firefox.ico"
!define MUI_WELCOMEFINISHPAGE_BITMAP "${BRANDING}\wizWatermark.bmp"
!define MUI_UNWELCOMEFINISHPAGE_BITMAP "${BRANDING}\wizWatermark.bmp"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\minebrowser.exe"

!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipWhenUpdating
!insertmacro MUI_PAGE_WELCOME
!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipWhenUpdating
!insertmacro MUI_PAGE_LICENSE "${LICENSE}"
!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipWhenUpdating
!insertmacro MUI_PAGE_COMPONENTS
!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipWhenUpdating
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipWhenUpdating
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "Vietnamese"
!insertmacro MUI_LANGUAGE "English"

LangString Running ${LANG_VIETNAMESE} "MineBrowser đang mở. Hãy đóng tất cả cửa sổ MineBrowser rồi bấm Retry."
LangString Running ${LANG_ENGLISH} "MineBrowser is running. Close all its windows, then click Retry."
LangString NotEmpty ${LANG_VIETNAMESE} "Thư mục này đã có tệp khác. Hãy chọn một thư mục trống hoặc thư mục đã cài MineBrowser."
LangString NotEmpty ${LANG_ENGLISH} "This folder contains other files. Choose an empty folder or an existing MineBrowser folder."
LangString BadOs ${LANG_VIETNAMESE} "MineBrowser cần Windows 10 hoặc 11 bản 64-bit."
LangString BadOs ${LANG_ENGLISH} "MineBrowser needs 64-bit Windows 10 or 11."
LangString OldFailed ${LANG_VIETNAMESE} "Không gỡ được bản MineBrowser cũ. Chưa có gì được cài."
LangString OldFailed ${LANG_ENGLISH} "The previous MineBrowser could not be removed. Nothing was installed."
LangString SecApp ${LANG_VIETNAMESE} "MineBrowser (bắt buộc)"
LangString SecApp ${LANG_ENGLISH} "MineBrowser (required)"
LangString SecDesktop ${LANG_VIETNAMESE} "Biểu tượng trên màn hình"
LangString SecDesktop ${LANG_ENGLISH} "Desktop shortcut"

; Tệp đang chạy hoặc đang nạp thì không mở để ghi được. $1 = 1 nếu còn tệp bận.
!macro CheckBusy FILE
  ${If} ${FileExists} "$INSTDIR\${FILE}"
    ClearErrors
    FileOpen $0 "$INSTDIR\${FILE}" a
    ${If} ${Errors}
      StrCpy $1 1
    ${Else}
      FileClose $0
    ${EndIf}
  ${EndIf}
!macroend

!macro WaitClosed
  StrCpy $2 0
  ${Do}
    StrCpy $1 0
    !insertmacro CheckBusy "minebrowser.exe"
    !insertmacro CheckBusy "firefox.exe"
    !insertmacro CheckBusy "xul.dll"
    !insertmacro CheckBusy "browser\aria2c.exe"
    !insertmacro CheckBusy "browser\yt-dlp.exe"
    ${If} $1 == 0
      ${ExitDo}
    ${EndIf}
    ; Khi cập nhật, trình duyệt đang tự đóng: chờ tối đa 60 giây rồi mới hỏi.
    ${If} $Updating == 1
    ${AndIf} $2 < 120
      IntOp $2 $2 + 1
      Sleep 500
      ${Continue}
    ${EndIf}
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(Running)" /SD IDCANCEL IDRETRY +3
    SetErrorLevel 4
    Quit
    Nop
  ${Loop}
!macroend

Function SkipWhenUpdating
  ${If} $Updating == 1
    Abort
  ${EndIf}
FunctionEnd

; Giao diện chính của bộ cài (installer\ui). Nó gọi lại tệp này với /S để cài.
; Máy không chạy được giao diện đó thì dùng các trang MUI ở trên.
Function ShowSetupWindow
  InitPluginsDir
  File "/oname=$PLUGINSDIR\MineSetupUI.exe" "${UI}"
  ClearErrors
  ExecWait `"$PLUGINSDIR\MineSetupUI.exe" "$EXEPATH" ${VERSION} ${SIZE_KB} "$INSTDIR"` $0
  ${If} ${Errors}
    Return
  ${EndIf}
  ${If} $0 == 0
  ${OrIf} $0 == 1
    SetErrorLevel $0
    Quit
  ${EndIf}
FunctionEnd

Function .onInit
  ${IfNot} ${RunningX64}
  ${OrIfNot} ${AtLeastWin10}
    MessageBox MB_OK|MB_ICONSTOP "$(BadOs)" /SD IDOK
    SetErrorLevel 3
    Quit
  ${EndIf}
  ${GetParameters} $0
  ClearErrors
  ${GetOptions} "$0" "/UPDATE" $1
  ${IfNot} ${Errors}
    StrCpy $Updating 1
    SetAutoClose true
  ${ElseIfNot} ${Silent}
    Call ShowSetupWindow
  ${EndIf}
FunctionEnd

Function .onInstSuccess
  ${If} $Updating == 1
    Exec '"$INSTDIR\minebrowser.exe"'
  ${EndIf}
FunctionEnd

Section "$(SecApp)" S_APP
  SectionIn RO
  !insertmacro WaitClosed

  ${If} ${FileExists} "$INSTDIR\uninstall.exe"
  ${AndIf} ${FileExists} "$INSTDIR\minebrowser.exe"
    ; Nâng cấp: gỡ tệp của bản cũ trước, hồ sơ người dùng nằm chỗ khác.
    ExecWait '"$INSTDIR\uninstall.exe" /S /UPGRADE _?=$INSTDIR' $0
    ${If} $0 != 0
      MessageBox MB_OK|MB_ICONSTOP "$(OldFailed)" /SD IDOK
      SetErrorLevel 6
      Quit
    ${EndIf}
    Delete "$INSTDIR\uninstall.exe"
  ${Else}
    ; Không trộn vào thư mục có sẵn tệp của người khác.
    FindFirst $0 $1 "$INSTDIR\*.*"
    ${DoWhile} $1 != ""
      ${If} $1 != "."
      ${AndIf} $1 != ".."
        FindClose $0
        MessageBox MB_OK|MB_ICONSTOP "$(NotEmpty)" /SD IDOK
        SetErrorLevel 5
        Quit
      ${EndIf}
      FindNext $0 $1
    ${Loop}
    FindClose $0
  ${EndIf}

  SetOutPath "$INSTDIR"
  File /r "${SOURCE}\*.*"
  WriteUninstaller "$INSTDIR\uninstall.exe"

  ; Cùng ID với cửa sổ trình duyệt thì biểu tượng ghim mới gộp làm một.
  CityHash::GetCityHash64 "$INSTDIR"
  Pop $AppId
  ${If} $AppId != "error"
    WriteRegStr HKCU "${TASKBAR_KEY}" "$INSTDIR" "$AppId"
  ${EndIf}

  CreateShortcut "$SMPROGRAMS\${NAME}.lnk" "$INSTDIR\minebrowser.exe"
  ${If} $AppId != "error"
    ApplicationID::Set "$SMPROGRAMS\${NAME}.lnk" "$AppId"
    Pop $0
  ${EndIf}

  WriteRegStr HKCU "${UNINST_KEY}" "DisplayName" "${NAME}"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayIcon" "$INSTDIR\minebrowser.exe,0"
  WriteRegStr HKCU "${UNINST_KEY}" "Publisher" "MineBrowser Project"
  WriteRegStr HKCU "${UNINST_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINST_KEY}" "UninstallString" '"$INSTDIR\uninstall.exe"'
  WriteRegStr HKCU "${UNINST_KEY}" "QuietUninstallString" '"$INSTDIR\uninstall.exe" /S'
  WriteRegDWORD HKCU "${UNINST_KEY}" "EstimatedSize" ${SIZE_KB}
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoRepair" 1
SectionEnd

Section "$(SecDesktop)" S_DESKTOP
  ; Người dùng đã bỏ biểu tượng thì cập nhật không tạo lại.
  ${If} $Updating == 1
  ${AndIfNot} ${FileExists} "$DESKTOP\${NAME}.lnk"
    Return
  ${EndIf}
  ${GetParameters} $0
  ClearErrors
  ${GetOptions} "$0" "/NODESKTOP" $1
  ${IfNot} ${Errors}
    Return
  ${EndIf}
  CreateShortcut "$DESKTOP\${NAME}.lnk" "$INSTDIR\minebrowser.exe"
  ${If} $AppId != "error"
    ApplicationID::Set "$DESKTOP\${NAME}.lnk" "$AppId"
    Pop $0
  ${EndIf}
SectionEnd

; Chỉ xoá lối tắt trỏ vào bản đang gỡ.
!macro DeleteOwnShortcut PATH
  ${If} ${FileExists} "${PATH}"
    ShellLink::GetShortCutTarget "${PATH}"
    Pop $1
    StrLen $2 "$INSTDIR\"
    StrCpy $1 $1 $2
    ${If} $1 == "$INSTDIR\"
      Delete "${PATH}"
    ${EndIf}
  ${EndIf}
!macroend

Section "Uninstall"
  !insertmacro WaitClosed

  ; Danh sách tệp do scripts\installer.ps1 sinh: không bao giờ xoá đệ quy,
  ; tệp lạ trong thư mục cài được giữ lại.
  !include "${FILELIST}"

  ${GetParameters} $0
  ${GetOptions} "$0" "/UPGRADE" $1
  ${IfNot} ${Errors}
    SetErrorLevel 0
    Return
  ${EndIf}

  !insertmacro DeleteOwnShortcut "$SMPROGRAMS\${NAME}.lnk"
  !insertmacro DeleteOwnShortcut "$SMPROGRAMS\${NAME} Private Browsing.lnk"
  !insertmacro DeleteOwnShortcut "$DESKTOP\${NAME}.lnk"

  ReadRegStr $AppId HKCU "${TASKBAR_KEY}" "$INSTDIR"
  ${If} $AppId != ""
    ; Đăng ký "trình duyệt mặc định" mà uninstall\helper.exe có thể đã tạo.
    DeleteRegKey HKCU "Software\Classes\FirefoxHTML-$AppId"
    DeleteRegKey HKCU "Software\Classes\FirefoxPDF-$AppId"
    DeleteRegKey HKCU "Software\Classes\FirefoxURL-$AppId"
    DeleteRegKey HKCU "Software\Clients\StartMenuInternet\Firefox-$AppId"
    DeleteRegValue HKCU "Software\RegisteredApplications" "Firefox-$AppId"
    DeleteRegValue HKCU "${TASKBAR_KEY}" "$INSTDIR"
  ${EndIf}
  DeleteRegKey HKCU "${UNINST_KEY}"

  Delete "$INSTDIR\uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd
