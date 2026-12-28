Unicode True
!include "MUI2.nsh"

!define APP_NAME "AyaForge AI Studio"
!define APP_VERSION "4.0.0"
!define APP_PUBLISHER "Eng. Sajed Al-Abadla"
!define PLUGIN_ID "com.ayaforge.ai.studio"
!define CEP_ID "com.ayaforge.ai.studio.cep"

Name "${APP_NAME} v${APP_VERSION}"
OutFile "AyaForge-Setup.exe"
InstallDir "$APPDATA\Adobe\UXP\Plugins\External\${PLUGIN_ID}"
RequestExecutionLevel user
SetCompressor /SOLID lzma

!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "المثبّت الشامل بنقرة واحدة — AyaForge AI Studio v4.0"
!define MUI_WELCOMEPAGE_TEXT "إهداء إلى زوجتي العزيزة المهندسة آية ناصر كامل الأغا$\r$\nتطوير وهندسة: المهندس ساجد العبادلة$\r$\n$\r$\nسيقوم هذا المثبّت الذكي تلقائياً بكل شيء في خطوة واحدة:$\r$\n1. تثبيت نسخة UXP الحديثة (Photoshop 2022–2026+).$\r$\n2. تثبيت نسخة CEP الشاملة (Photoshop 2020–2021 و Windows 8.1+).$\r$\n3. تفعيل صلاحيات التشغيل في الريجستري تلقائياً.$\r$\n4. تثبيت خطي Cairo و Tajawal العربيين تلقائياً إن لم يكونا مثبتين."
!define MUI_FINISHPAGE_TITLE "تم تثبيت كل شيء بنجاح! جاهز للانطلاق"
!define MUI_FINISHPAGE_TEXT "الآن افتح Adobe Photoshop فقط وستجد الأداة جاهزة للعمل فوراً:$\r$\n• Photoshop 2022–2026+: Plugins -> AyaForge AI Studio$\r$\n• Photoshop 2020–2021: Window -> Extensions -> AyaForge AI Studio"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "Arabic"
!insertmacro MUI_LANGUAGE "English"

Section "AyaForge AI All-in-One Setup"
  ; 1. تثبيت نسخة UXP الحديثة (Photoshop 2022–2026+)
  DetailPrint "جاري تثبيت نسخة UXP الحديثة..."
  SetOutPath "$APPDATA\Adobe\UXP\Plugins\External\${PLUGIN_ID}"
  File /r "..\plugin\*.*"
  WriteUninstaller "$APPDATA\Adobe\UXP\Plugins\External\${PLUGIN_ID}\Uninstall.exe"

  ; 2. تثبيت نسخة CEP الشاملة (Photoshop 2020–2026+ & Windows 8.1 / 10 / 11)
  DetailPrint "جاري تثبيت نسخة التوافق الشامل (PS 2020-2026 & Win 8.1+)..."
  SetOutPath "$APPDATA\Adobe\CEP\extensions\${CEP_ID}"
  File /r "..\cep-legacy\*.*"

  ; 3. تفعيل صلاحيات التشغيل الفوري في الريجستري لجميع نسخ CSXS
  DetailPrint "جاري تفعيل صلاحيات التشغيل التلقائي..."
  WriteRegStr HKCU "Software\Adobe\CSXS.9" "PlayerDebugMode" "1"
  WriteRegStr HKCU "Software\Adobe\CSXS.10" "PlayerDebugMode" "1"
  WriteRegStr HKCU "Software\Adobe\CSXS.11" "PlayerDebugMode" "1"
  WriteRegStr HKCU "Software\Adobe\CSXS.12" "PlayerDebugMode" "1"

  ; 4. تثبيت خطي Cairo و Tajawal العربيين تلقائياً للمستخدم الحالي إن كان الإنترنت متاحاً (صامت وسريع)
  DetailPrint "جاري فحص وتثبيت الخطوط العربية الاحترافية (Cairo & Tajawal)..."
  nsExec::ExecToLog 'powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -Command "$fDir = Join-Path $env:LOCALAPPDATA ''Microsoft\Windows\Fonts''; New-Item -ItemType Directory -Force -Path $fDir | Out-Null; $fonts = @{''Cairo-Bold.ttf''=''https://github.com/google/fonts/raw/main/ofl/cairo/static/Cairo-Bold.ttf''; ''Tajawal-Bold.ttf''=''https://github.com/google/fonts/raw/main/ofl/tajawal/Tajawal-Bold.ttf''}; foreach ($k in $fonts.Keys) { $dest = Join-Path $fDir $k; if (-not (Test-Path $dest)) { try { Invoke-WebRequest -Uri $fonts[$k] -OutFile $dest -UseBasicParsing -TimeoutSec 12; New-ItemProperty -Path ''HKCU:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Fonts'' -Name $k -Value $dest -PropertyType String -Force | Out-Null } catch {} } }"'

  ; 5. تسجيل الإضافة في لوحة تحكم ويندوز للإزالة النظيفة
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
