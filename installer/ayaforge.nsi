Unicode True
!include "MUI2.nsh"

!define APP_NAME "AyaForge AI Studio"
!define APP_VERSION "1.0.0"
!define APP_PUBLISHER "Eng. Sajed Al-Abadla"
!define PLUGIN_ID "com.ayaforge.ai.studio"

Name "${APP_NAME} v${APP_VERSION}"
OutFile "AyaForge-Setup.exe"
InstallDir "$APPDATA\Adobe\UXP\Plugins\External\${PLUGIN_ID}"
RequestExecutionLevel user
SetCompressor /SOLID lzma

!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "مرحباً بك في مثبّت AyaForge AI Studio"
!define MUI_WELCOMEPAGE_TEXT "إهداء إلى المهندسة آية ناصر كامل الأغا$\r$\nتطوير: المهندس ساجد العبادلة$\r$\n$\r$\nسيقوم هذا المعالج بتثبيت إضافة AyaForge AI السحابية مباشرة في Adobe Photoshop."
!define MUI_FINISHPAGE_TITLE "اكتمل التثبيت بنجاح!"
!define MUI_FINISHPAGE_TEXT "أعد تشغيل Adobe Photoshop ثم افتح الإضافة من قائمة Plugins -> AyaForge AI Studio."

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "Arabic"
!insertmacro MUI_LANGUAGE "English"

Section "Install AyaForge AI"
  SetOutPath "$INSTDIR"
  File /r "..\plugin\*.*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"

  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${PLUGIN_ID}" "DisplayName" "${APP_NAME}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${PLUGIN_ID}" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${PLUGIN_ID}" "Publisher" "${APP_PUBLISHER}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${PLUGIN_ID}" "UninstallString" "$INSTDIR\Uninstall.exe"
SectionEnd

Section "Uninstall"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${PLUGIN_ID}"
SectionEnd
