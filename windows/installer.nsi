; PixelWarna — installer.nsi  (dibangun oleh tools/build-windows.sh dari build/win/)
; Pemasang per-pengguna (tanpa hak admin), bahasa Indonesia, x64.
; Memasang: peluncur PixelWarna.exe (JNI) + host Kotlin/JVM + runtime Java (jlink) + pwwebview2.dll
; + WebView2Loader.dll + www/ (aplikasi web) + bootstrapper WebView2 bila Runtime belum ada.
;
; Penulis: zdn_gg
Target amd64-unicode
Unicode true
!define APPNAME "PixelWarna"
!define APPVERSION "1.0.0"
!define APPAUTHOR "zdn_gg"
!define APPEXE "PixelWarna.exe"
!define WV2KEY "Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-814D-6996D0C198FD}"
!include "MUI2.nsh"
!include "x64.nsh"
!include "FileFunc.nsh"

Name "${APPNAME}"
OutFile "..\..\dist\${APPNAME}-${APPVERSION}-windows-x64-setup.exe"
InstallDir "$LOCALAPPDATA\Programs\PixelWarna"
InstallDirRegKey HKCU "Software\PixelWarna" "InstallDir"
RequestExecutionLevel user
SetCompressor /SOLID lzma
BrandingText "PixelWarna · ${APPAUTHOR}"

VIProductVersion "1.0.0.0"
VIAddVersionKey /LANG=1057 "ProductName" "${APPNAME}"
VIAddVersionKey /LANG=1057 "CompanyName" "${APPAUTHOR}"
VIAddVersionKey /LANG=1057 "FileDescription" "Pemasang PixelWarna — game mewarnai pixel art menurut nomor"
VIAddVersionKey /LANG=1057 "FileVersion" "${APPVERSION}.0"
VIAddVersionKey /LANG=1057 "LegalCopyright" "${APPAUTHOR}"
VIAddVersionKey /LANG=1057 "ProductVersion" "${APPVERSION}"
VIAddVersionKey /LANG=1033 "ProductName" "${APPNAME}"
VIAddVersionKey /LANG=1033 "CompanyName" "${APPAUTHOR}"
VIAddVersionKey /LANG=1033 "FileDescription" "PixelWarna setup — color-by-number pixel art game"
VIAddVersionKey /LANG=1033 "FileVersion" "${APPVERSION}.0"
VIAddVersionKey /LANG=1033 "LegalCopyright" "${APPAUTHOR}"
VIAddVersionKey /LANG=1033 "ProductVersion" "${APPVERSION}"

!define MUI_ICON "native\app.ico"
!define MUI_UNICON "native\app.ico"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\${APPEXE}"
!define MUI_FINISHPAGE_RUN_TEXT "Jalankan PixelWarna sekarang"
!define MUI_WELCOMEPAGE_TEXT "Program ini memasang $(^Name) versi ${APPVERSION} — game mewarnai pixel art menurut nomor — hanya untuk akun Windows Anda (tanpa hak admin).$\r$\n$\r$\nAntarmukanya memakai Microsoft Edge WebView2; bila Runtime-nya belum ada, pemasang mengunduhnya dari Microsoft (perlu internet).$\r$\n$\r$\nDibuat oleh ${APPAUTHOR}."

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_LICENSE "native\license-notice.txt"
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Indonesian"
!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_RESERVEFILE_LANGDLL

; Ringkasan fitur (tampil di panel kiri halaman komponen)
LangString DESC_SecMain ${LANG_INDONESIAN} "Program, runtime Java, dan antarmuka WebView2 (wajib)."
LangString DESC_SecDesktop ${LANG_INDONESIAN} "Pintasan PixelWarna di desktop."
LangString DESC_SecMain ${LANG_ENGLISH} "Program, Java runtime and WebView2 interface (required)."
LangString DESC_SecDesktop ${LANG_ENGLISH} "PixelWarna shortcut on the desktop."
LangString TEXT_WEBV2MISSING ${LANG_INDONESIAN} "WebView2 Runtime belum terpasang — memasang dari bootstrapper…"
LangString TEXT_WEBV2OK ${LANG_INDONESIAN} "WebView2 Runtime sudah ada — melewati."
LangString TEXT_WEBV2MISSING ${LANG_ENGLISH} "WebView2 Runtime not found — installing from the bundled bootstrapper…"
LangString TEXT_WEBV2OK ${LANG_ENGLISH} "WebView2 Runtime is already installed — skipping."
LangString TEXT_RUNNING ${LANG_INDONESIAN} "PixelWarna sedang berjalan. Tutup dulu untuk memperbarui, lalu lanjutkan?"
LangString TEXT_RUNNING ${LANG_ENGLISH} "PixelWarna is running. Close it to update, then continue?"
LangString TEXT_NEEDSWIN11 ${LANG_INDONESIAN} "PixelWarna dirancang untuk Windows 11 (10 versi 1809+ juga berjalan). Sistem ini lebih lama; lanjutkan saja?"
LangString TEXT_NEEDSWIN11 ${LANG_ENGLISH} "PixelWarna targets Windows 11 (Windows 10 1809+ works too). This system is older; continue anyway?"

Var WV2BOOT

; apakah WebView2 Runtime terpasang (cek semua tampilan registry: 64/32-bit, HKLM/HKCU)
!macro _WV2READ ROOT VIEW OUT
  SetRegView ${VIEW}
  ReadRegStr ${OUT} ${ROOT} "${WV2KEY}" "pv"
  ${if} ${OUT} == ""
  ${orif} ${OUT} == "0.0.0.0"
    StrCpy ${OUT} ""
  ${else}
    StrCpy ${OUT} "yes"
  ${endif}
!macroend

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_OK|MB_ICONSTOP "PixelWarna membutuhkan Windows 64-bit." /SD IDOK
    Abort
  ${EndIf}
  StrCpy $WV2BOOT "$INSTDIR\redist\MicrosoftEdgeWebview2Setup.exe"
  ; Windows lama (build < 17763): WebView2 tak tersedia — peringatkan, jangan paksakan
  ReadRegStr $0 HKLM "SOFTWARE\Microsoft\Windows NT\CurrentVersion" "CurrentBuildNumber"
  IntOp $1 0 + $0
  ${If} $1 < 17763
    MessageBox MB_OKCANCEL|MB_ICONEXCLAMATION $(TEXT_NEEDSWIN11) IDOK +2
    Abort
  ${EndIf}
FunctionEnd

Section "${APPNAME} (wajib)" SecMain
  SectionIn RO
  ; instans lama masih berjalan? tutup agar berkas bisa ditimpa
  FindWindow $0 "PixelWarnaWindow" ""
  StrCmp $0 0 +5
    MessageBox MB_OKCANCEL|MB_ICONEXCLAMATION $(TEXT_RUNNING) IDOK +2
    Abort
  ExecWait '"$SYSDIR\taskkill.exe" /F /IM ${APPEXE}' $1
  Sleep 900
  SetOutPath "$INSTDIR"
  File /r "payload\*.*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateDirectory "$SMPROGRAMS"
  CreateShortCut "$SMPROGRAMS\${APPNAME}.lnk" "$INSTDIR\${APPEXE}" "" "$INSTDIR\${APPEXE}" 0
  WriteRegStr HKCU "Software\PixelWarna" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "Software\PixelWarna" "Version" "${APPVERSION}"
  !define UNINST "Software\Microsoft\Windows\CurrentVersion\Uninstall\PixelWarna"
  WriteRegStr HKCU "${UNINST}" "DisplayName" "${APPNAME}"
  WriteRegStr HKCU "${UNINST}" "DisplayVersion" "${APPVERSION}"
  WriteRegStr HKCU "${UNINST}" "Publisher" "${APPAUTHOR}"
  WriteRegStr HKCU "${UNINST}" "DisplayIcon" "$INSTDIR\${APPEXE}"
  WriteRegStr HKCU "${UNINST}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINST}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${UNINST}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINST}" "NoRepair" 1
  SetRegView 64
  ${GetSize} "$INSTDIR" "/S=0K" $1 $2 $3
  WriteRegDWORD HKCU "${UNINST}" "EstimatedSize" "$1"
  SetRegView 32
SectionEnd

Section "-WebView2 Runtime" SecWebView2
  StrCpy $2 ""
  !insertmacro _WV2READ HKLM 64 $2
  ${If} $2 == "yes"
    DetailPrint $(TEXT_WEBV2OK)
    Goto wv2done
  ${EndIf}
  !insertmacro _WV2READ HKCU 64 $2
  ${If} $2 == "yes"
    DetailPrint $(TEXT_WEBV2OK)
    Goto wv2done
  ${EndIf}
  !insertmacro _WV2READ HKLM 32 $2
  ${If} $2 == "yes"
    DetailPrint $(TEXT_WEBV2OK)
    Goto wv2done
  ${EndIf}
  !insertmacro _WV2READ HKCU 32 $2
  ${If} $2 == "yes"
    DetailPrint $(TEXT_WEBV2OK)
    Goto wv2done
  ${EndIf}
  IfFileExists "$WV2BOOT" 0 wv2done
    DetailPrint $(TEXT_WEBV2MISSING)
    ExecWait '"$WV2BOOT" /silent' $1
    DetailPrint "WebView2 bootstrapper: kode keluar $1"
  wv2done:
SectionEnd

Section "Pintasan di desktop" SecDesktop
  CreateShortCut "$DESKTOP\${APPNAME}.lnk" "$INSTDIR\${APPEXE}" "" "$INSTDIR\${APPEXE}" 0
SectionEnd

!insertmacro MUI_FUNCTION_DESCRIPTION_BEGIN
  !insertmacro MUI_DESCRIPTION_TEXT ${SecMain} $(DESC_SecMain)
  !insertmacro MUI_DESCRIPTION_TEXT ${SecDesktop} $(DESC_SecDesktop)
!insertmacro MUI_FUNCTION_DESCRIPTION_END

Section "Uninstall"
  ; karya & pengaturan (IndexedDB) disimpan di %LOCALAPPDATA%\PixelWarna dan TIDAK dihapus
  ExecWait '"$SYSDIR\taskkill.exe" /F /IM ${APPEXE}' $1
  Sleep 500
  Delete "$SMPROGRAMS\${APPNAME}.lnk"
  Delete "$DESKTOP\${APPNAME}.lnk"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\PixelWarna"
  DeleteRegKey HKCU "Software\PixelWarna"
  RMDir /r "$INSTDIR"
  ; hapus folder induk bila kosong (pemasangan lama ke "%LOCALAPPDATA%\Programs")
  RMDir "$INSTDIR"
SectionEnd
