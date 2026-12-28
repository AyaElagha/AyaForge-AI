# ✦ AyaForge AI Studio `v3.0.0` (Universal Edition)

> **إهداء إلى زوجتي العزيزة المهندسة آية ناصر كامل الأغا**
>
> **تطوير وهندسة:** المهندس ساجد العبادلة (`Eng. Sajed Al-Abadla` • `Dev-saged`)

إضافة سحابية فخمة وفائقة الخفة لبرنامج **Adobe Photoshop** متوافقة بالكامل مع **جميع إصدارات الفوتوشوب من 2020 وحتى 2026+** ومع أنظمة **Windows 8.1 / Windows 10 / Windows 11**.

---

## ✦ الجديد في الإصدار الفائق `v3.0.0`

### 1. التوافق الشامل (Dual-Engine Architecture)
* **نسخة UXP الحديثة (`plugin/`):** مخصصة لإصدارات **Photoshop 2022 (v23.3) حتى 2026+** على Windows 10/11 بأقصى سرعة وأحدث واجهات BatchPlay و`suspendHistory`.
* **نسخة CEP الشاملة (`cep-legacy/`):** مخصصة لإصدارات **Photoshop 2020 (v21.0) و 2021** وأجهزة **Windows 8.1**، وتُثبّت تلقائياً مع تفعيل `PlayerDebugMode` بضغطة واحدة عبر المثبّت `AyaForge-Setup.exe`.

### 2. جودة الوكالات الفخمة (Agency-Level Output)
* **صناديق نصوص عربية أصلية (`Paragraph Box Text`):** تمنع خروج أي كلمة عن حدود البوستر، مع **فحص تلقائي للخطوط العربية المثبتة فعلياً على جهازك** (`app.fonts`) وإضافة **ظل سينمائي ناعم (`Drop Shadow`)** و**تدرج تباين (`Gradient Scrim`)** خلف النصوص تلقائياً.
* **مدير الشعار والصور المرجعية:** إرفاق شعار العميل لإدراجه تلقائياً في الزاوية، بالإضافة إلى حتى **3 صور مرجعية** لضبط الهوية البصرية.
* **دقة المسودة ثم الترقية الفخمة (`Draft 1K → Luxury HD`):** وفر تكلفتك بالمعاينة السريعة أولاً ثم رقِّ الطبقات المعتمدة لأعلى دقة مع **عداد تكلفة تقديري حي**.
* **7 أنماط سريعة جاهزة (Quick Presets):** الطبي والتجميلي، السوشيال ميديا، المطاعم، العقارات، العطور والمنتجات، الشخصيات، والفعاليات.

### 3. الاستقرار والهيكلة البرمجية المتينة (Rock-Solid Stability)
* **طبقة التحقق ومنع التداخل (`validator.js`):** تفحص كل إحداثي ولون Hex قبل لمس Photoshop وتمنع تداخل النصوص مع الشخصية تلقائياً.
* **طابور المهام والاسترداد (`jobQueue.js`):** زر **إيقاف فوري (`AbortController`)**، إعادة محاولة ذكية عند ضغط السيرفر (`Auto-Retry`)، زر **استئناف الطبقات الفاشلة فقط**، وتنظيف تلقائي يمنع بقاء أي طبقات فارغة.
* **فصل المزودين (`src/providers/`):** ملف مستقل لكل مزوّد (`Gemini`، `OpenAI`، `OpenRouter` نص+صور، `Fal.ai`) مع دعم **التراجع بخطوة واحدة (`Ctrl+Z`)** عبر `suspendHistory`.

---

## 📥 دليل التثبيت المضمون (Photoshop 2020–2026 & Windows 8.1+)

### الطريقة الأولى: المثبّت الشامل `AyaForge-Setup.exe` (يعمل على كل الأجهزة والنسخ)
1. حمّل **`AyaForge-Setup.exe`** من قسم **[Releases](https://github.com/Dev-saged/AyaForge-AI/releases)**.
2. أغلق **Adobe Photoshop** بالكامل.
3. شغّل المثبّت واضغط **التالي (Next)** — سيقوم تلقائياً بتثبيت نسختي **UXP** و**CEP** وتفعيل صلاحيات التشغيل.
   > *(إذا ظهرت رسالة Windows SmartScreen اضغط **More info** ثم **Run anyway**).*
4. افتح Photoshop:
   * في **Photoshop 2022–2026+**: افتحها من **`Plugins` ← `AyaForge AI Studio`**.
   * في **Photoshop 2020–2021 (أو Windows 8.1)**: افتحها من **`Window` ← `Extensions (Legacy)` ← `AyaForge AI Studio`**.

### الطريقة الثانية: حزمة `AyaForge-AI.ccx` (لـ Creative Cloud)
حمّل **`AyaForge-AI.ccx`** واضغط عليه نقرتين لتثبيته عبر Creative Cloud Desktop.

---

## ⚙️ إعداد مهم للنصوص العربية داخل Photoshop
1. افتح **`Edit` ← `Preferences` ← `Type`**.
2. اختر **`World-Ready Layout`** (أو `Middle Eastern and South Asian` في PS 2020) ثم اضغط **OK** وأعد تشغيل Photoshop.
3. ثبّت خطي **Cairo** و **Tajawal** المجانيين من Google Fonts لتحصل على أفخم طباعة عربية.
