Unicode true
RequestExecutionLevel user
SetCompressor /SOLID lzma
!include "MUI2.nsh"
!include "LogicLib.nsh"
!define APP_NAME "AP 演習ノート"
!define APP_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\APNote"

Name "${APP_NAME}"
OutFile "${APP_OUT}"
InstallDir "$LOCALAPPDATA\Programs\${APP_NAME}"
InstallDirRegKey HKCU "${APP_KEY}" "InstallLocation"
!define MUI_ICON "..\..\icons\ap-note.ico"
!define MUI_UNICON "..\..\icons\ap-note.ico"
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_FUNCTION LaunchApp
!define MUI_FINISHPAGE_RUN_TEXT "AP 演習ノートを起動する"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Japanese"

Function LaunchApp
  Exec '"$INSTDIR\.launcher\APNoteLauncher.exe" "$INSTDIR" "$INSTDIR\node.exe"'
FunctionEnd

Function .onInit
  SetShellVarContext current
  ReadRegStr $0 HKCU "${APP_KEY}" "InstallLocation"
  ${If} $0 == ""
    ${If} ${FileExists} "$INSTDIR\*.*"
      MessageBox MB_ICONSTOP|MB_OK "既存のフォルダーを上書きできません。$INSTDIR を確認してください。" /SD IDOK
      Abort
    ${EndIf}
  ${ElseIf} $0 != $INSTDIR
  ${OrIfNot} ${FileExists} "$INSTDIR\APNote.install"
    MessageBox MB_ICONSTOP|MB_OK "以前のインストール先を確認できません。" /SD IDOK
    Abort
  ${EndIf}
FunctionEnd

Section
  SetOutPath "$INSTDIR"
  File /r "${STAGE_DIR}\*"
  FileOpen $0 "$INSTDIR\APNote.install" w
  FileWrite $0 "${APP_VERSION}"
  FileClose $0
  WriteUninstaller "$INSTDIR\uninstall.exe"
  WriteRegStr HKCU "${APP_KEY}" "DisplayName" "${APP_NAME}"
  WriteRegStr HKCU "${APP_KEY}" "DisplayIcon" "$INSTDIR\.launcher\APNoteLauncher.exe"
  WriteRegStr HKCU "${APP_KEY}" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKCU "${APP_KEY}" "Publisher" "AP Note contributors"
  WriteRegStr HKCU "${APP_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${APP_KEY}" "UninstallString" '"$INSTDIR\uninstall.exe"'
  WriteRegDWORD HKCU "${APP_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${APP_KEY}" "NoRepair" 1

  ClearErrors
  ExecWait '"$INSTDIR\.launcher\APNoteLauncher.exe" --install "$INSTDIR" "$INSTDIR\node.exe" "$SMPROGRAMS\${APP_NAME}"' $0
  ${If} ${Errors}
  ${OrIf} $0 != 0
    MessageBox MB_ICONSTOP|MB_OK "スタートメニューに登録できませんでした。インストール済みアプリから削除できます。" /SD IDOK
    Abort
  ${EndIf}
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  ReadRegStr $0 HKCU "${APP_KEY}" "InstallLocation"
  ${If} $0 != $INSTDIR
  ${OrIfNot} ${FileExists} "$INSTDIR\APNote.install"
    MessageBox MB_ICONSTOP|MB_OK "インストール先が一致しないため、削除を中止します。" /SD IDOK
    Abort
  ${EndIf}
  ExecWait '"$INSTDIR\.launcher\APNoteLauncher.exe" --remove-shortcut "$SMPROGRAMS\${APP_NAME}\${APP_NAME}.lnk" "$INSTDIR\.launcher\APNoteLauncher.exe"'
  RMDir "$SMPROGRAMS\${APP_NAME}"
  !include "${REMOVE_LIST}"
  DeleteRegKey HKCU "${APP_KEY}"
  Delete "$INSTDIR\APNote.install"
  Delete "$INSTDIR\uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd
