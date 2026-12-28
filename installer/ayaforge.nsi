Unicode True
!include "MUI2.nsh"

!define APP_NAME "AyaForge AI Studio"
!define APP_VERSION "3.0.0"
!define APP_PUBLISHER "Eng. Sajed Al-Abadla"
!define PLUGIN_ID "com.ayaforge.ai.studio"
!define CEP_ID "com.ayaforge.ai.studio.cep"

Name "${APP_NAME} v${APP_VERSION}"
OutFile "AyaForge-Setup.exe"
InstallDir "$APPDATA\Adobe\UXP\Plugins\External\${PLUGIN_ID}"
RequestExecutionLevel user
SetCompressor /SOLID lzma

!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "مرحباً بك في مثبّت AyaForge AI Studio v3.0"
!define MUI_WELCOMEPAGE_TEXT "إهداء إلى زوجتي العزيزة المهندسة آية ناصر كامل الأغا$\r$\nتطوير وهندسة: المهندس ساجد العبادلة$\r$\n$\r$\nمثبّت شامل متوافق مع Windows 8.1 / 10 / 11 وجميع إصدارات Adobe Photoshop من 2020 وحتى 2026+ (يثبّت نسختي UXP و CEP تلقائياً)."
!define MUI_FINISHPAGE_TITLE "اكتمل التثبيت الشامل بنجاح!"
!define MUI_FINISHPAGE_TEXT "أعد تشغيل Adobe Photoshop ثم افتح الإضافة:$\r$\n• في PS 2022–2026+: Plugins -> AyaForge AI Studio$\r$\n• في PS 2020–2021: Window -> Extensions -> AyaForge AI Studio"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "Arabic"
!insertmacro MUI_LANGUAGE "English"

Section "Install AyaForge AI (UXP + CEP Universal)"
  ; 1. تثبيت نسخة UXP الحديثة (Photoshop 2022–2026+)
  SetOutPath "$APPDATA\Adobe\UXP\Plugins\External\${PLUGIN_ID}"
  File /r "..\plugin\*.*"
  WriteUninstaller "$APPDATA\Adobe\UXP\Plugins\External\${PLUGIN_ID}\Uninstall.exe"

  ; 2. تثبيت نسخة CEP الشاملة (Photoshop 2020–2026+ & Windows 8.1+)
  SetOutPath "$APPDATA\Adobe\CEP\extensions\${CEP_ID}"
  File /r "..\cep-legacy\*.*"

  ; 3. تفعيل PlayerDebugMode لتشغيل إضافة CEP تلقائياً في PS 2020 / 2021 / 2022+ دون قيود
  WriteRegStr HKCU "Software\Adobe\CSXS.9" "PlayerDebugMode" "1"
  WriteRegStr HKCU "Software\Adobe\CSXS.10" "PlayerDebugMode" "1"
  WriteRegStr HKCU "Software\Adobe\CSXS.11" "PlayerDebugMode" "1"
  WriteRegStr HKCU "Software\Adobe\CSXS.12" "PlayerDebugMode" "1"

  ; 4. تسجيل الإضافة في لوحة تحكم ويندوز (Windows 8.1 / 10 / 11)
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${PLUGIN_ID}" "DisplayName" "${APP_NAME} v${APP_VERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${PLUGIN_ID}" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${PLUGIN_ID}" "Publisher" "${APP_PUBLISHER}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${PLUGIN_ID}" "UninstallString" "$APPDATA\Adobe\UXP\Plugins\External\${PLUGIN_ID}\Uninstall.exe"
SectionEnd

Section "Uninstall"
  RMDir /r "$APPDATA\Adobe\UXP\Plugins\External\${PLUGIN_ID}"
  RMDir /r "$APPDATA\Adobe\CEP\extensions\${CEP_ID}"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${PLUGIN_ID}"
SectionEnd
