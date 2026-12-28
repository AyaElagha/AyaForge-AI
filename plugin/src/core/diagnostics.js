const { app } = require("photoshop");
const { loadVault } = require("../storage/vault");

const ARABIC_FONTS_TO_CHECK = [
  { name: "Cairo", ps: "Cairo-Bold" },
  { name: "Tajawal", ps: "Tajawal-Bold" },
  { name: "Almarai", ps: "Almarai-Bold" },
  { name: "IBM Plex Sans Arabic", ps: "IBMPlexSansArabic-Bold" },
  { name: "Amiri", ps: "Amiri-Bold" },
  { name: "Aref Ruqaa", ps: "ArefRuqaa-Bold" },
  { name: "Tahoma", ps: "Tahoma-Bold" }
];

async function runSelfDiagnostics() {
  const report = [];

  // 1. Photoshop Host Version
  const hostVersion = app.version || "غير معروف";
  report.push({
    label: "إصدار Adobe Photoshop",
    status: "ok",
    detail: `v${hostVersion}`
  });

  // 2. Active Document
  const doc = app.activeDocument;
  report.push({
    label: "مستند التصميم المفتوح",
    status: doc ? "ok" : "warn",
    detail: doc ? `${doc.title} (${Math.round(doc.width)}×${Math.round(doc.height)}px)` : "لا يوجد مستند مفتوح حالياً"
  });

  // 3. Installed Arabic Fonts
  let installedArabic = [];
  try {
    if (app.fonts && app.fonts.length) {
      const set = new Set();
      for (let i = 0; i < app.fonts.length; i++) set.add(app.fonts[i].postScriptName);
      installedArabic = ARABIC_FONTS_TO_CHECK.filter((f) => set.has(f.ps)).map((f) => f.name);
    }
  } catch {}
  report.push({
    label: "الخطوط العربية المثبتة",
    status: installedArabic.length > 0 ? "ok" : "warn",
    detail: installedArabic.length ? installedArabic.join("، ") : "Tahoma الافتراضي (يُنصح بتثبيت Cairo و Tajawal)"
  });

  // 4. API Keys Vault
  const vault = await loadVault();
  report.push({
    label: "مفاتيح الذكاء الاصطناعي المحفوظة",
    status: vault.keys.length > 0 ? "ok" : "error",
    detail: vault.keys.length ? `${vault.keys.length} مفتاح مشفّر جاهز` : "لم يتم إضافة أي مفتاح API بعد"
  });

  // 5. World-Ready Arabic Reminder
  report.push({
    label: "محرك النصوص العربية",
    status: "ok",
    detail: "تأكد من تفعيل World-Ready Layout في Preferences → Type"
  });

  return report;
}

module.exports = { runSelfDiagnostics };
