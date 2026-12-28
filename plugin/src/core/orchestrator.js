const { loadVault, PROVIDER_META } = require("../storage/vault");
const { getPresetById } = require("./presets");
const { validateAndSanitizeBlueprint } = require("./validator");
const { jobQueue } = require("./jobQueue");
const { getCachedImage, setCachedImage } = require("../storage/cache");

const PROVIDERS = {
  gemini: require("../providers/gemini"),
  openai: require("../providers/openai"),
  openrouter: require("../providers/openrouter"),
  fal: require("../providers/fal")
};

const CREATIVE_DIRECTOR_SYSTEM_PROMPT = `
You are AyaForge AI v4.0 — an elite Arabic Creative Director, Senior Graphic Designer, and Photoshop Layer Architect.
Transform even a short Arabic prompt (e.g., "أريد تصميم إعلان تبييض أسنان") into a complete, luxury agency-grade poster blueprint with authentic Arab realism, persuasive Arabic marketing copy, strict Brand DNA color/lighting consistency, and non-overlapping layout coordinates.

Return ONLY valid raw JSON (no markdown fences, no extra text) strictly matching this schema:
{
  "projectTitle": "Short clear project title",
  "creativeBriefArabic": "2-sentence Arabic summary of the creative strategy and marketing hook",
  "brandDNA": {
    "primaryHex": "#0F4C81",
    "secondaryHex": "#F5FAFF",
    "accentHex": "#E7BF4B",
    "textPrimaryHex": "#FFFFFF",
    "textSecondaryHex": "#DCE8F4",
    "lighting": "Soft luxury studio key light from top-left with subtle golden rim light",
    "mood": "Clean luxury commercial agency aesthetic",
    "recommendedArabicFont": "Cairo",
    "fallbackArabicFont": "Tajawal",
    "styleLockPrompt": "Ultra-luxury commercial studio photography, unified palette, crisp rim lighting, high-end Arabic advertising agency quality, 8k, strictly NO text or letters inside images"
  },
  "masterSketchPrompt": "Clean black-and-white poster wireframe layout sketch on pure white paper showing exact zones for background, hero subject, floating 3D icons, headline block, and CTA button, NO readable letters",
  "layers": [
    {
      "order": 1,
      "kind": "background",
      "group": "01_Background",
      "name": "Luxury_Studio_Background",
      "colorTag": "blue",
      "cutout": false,
      "layout": { "xPct": 0, "yPct": 0, "widthPct": 100, "heightPct": 100, "align": "center" },
      "sketchPrompt": "Clean line-art of background environment matching master sketch",
      "renderPrompt": "Detailed luxury background environment with clean negative space on the left for Arabic typography, strictly NO text, NO people"
    },
    {
      "order": 2,
      "kind": "subject",
      "group": "02_Main_Subject",
      "name": "Hero_Arab_Subject",
      "colorTag": "green",
      "cutout": true,
      "layout": { "xPct": 46, "yPct": 14, "widthPct": 50, "heightPct": 84, "align": "right" },
      "sketchPrompt": "Clean contour sketch of hero subject isolated on pure white background",
      "renderPrompt": "Photorealistic studio portrait of authentic Arab person or hero product centered on clean solid neutral background for easy cutout, NO text, NO logos"
    },
    {
      "order": 3,
      "kind": "icon",
      "group": "03_3D_Icons_VFX",
      "name": "3D_Luxury_Accent_Icon",
      "colorTag": "violet",
      "cutout": true,
      "layout": { "xPct": 6, "yPct": 6, "widthPct": 20, "heightPct": 20, "align": "left" },
      "sketchPrompt": "Clean 3D icon sketch isolated on pure white background",
      "renderPrompt": "Single glossy 3D luxury icon centered and isolated on pure clean white background for automatic cutout, NO text"
    },
    {
      "order": 4,
      "kind": "text",
      "group": "04_Arabic_Typography",
      "name": "Headline_Arabic",
      "colorTag": "yellowColor",
      "cutout": false,
      "layout": { "xPct": 5, "yPct": 22, "widthPct": 40, "heightPct": 20, "align": "right" },
      "arabicText": "ابتسامة هوليوود\nفي جلسة واحدة",
      "fontStyle": "Bold",
      "fontSizePct": 6.2,
      "colorHex": "#FFFFFF"
    },
    {
      "order": 5,
      "kind": "text",
      "group": "04_Arabic_Typography",
      "name": "Subheadline_Benefits",
      "colorTag": "yellowColor",
      "cutout": false,
      "layout": { "xPct": 5, "yPct": 46, "widthPct": 40, "heightPct": 16, "align": "right" },
      "arabicText": "تبييض بالليزر الآمن • بدون ألم\nنتائج فورية تحت إشراف أخصائيين",
      "fontStyle": "Regular",
      "fontSizePct": 2.9,
      "colorHex": "#E8F1FA"
    },
    {
      "order": 6,
      "kind": "cta",
      "group": "05_CTA_Badge",
      "name": "CTA_Booking_Button",
      "colorTag": "orange",
      "cutout": false,
      "layout": { "xPct": 7, "yPct": 72, "widthPct": 36, "heightPct": 10, "align": "center" },
      "arabicText": "احجز استشارتك الآن",
      "fontStyle": "Bold",
      "fontSizePct": 3.0,
      "bgHex": "#E7BF4B",
      "colorHex": "#080A10"
    }
  ]
}

RULES:
1. NEVER place text/letters inside image prompts. All Arabic typography belongs strictly to "text" and "cta" layers.
2. Keep Subject on one side and Arabic text/CTA cleanly stacked on the opposite side with zero overlap.
3. Generate 6 to 8 cohesive layers ordered from 1 (background) to top (typography/CTA).
`;

function extractJsonSafely(text) {
  const cleaned = String(text || "")
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```$/i, "")
    .trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1) throw new Error("لم يُرجع المزود مخطط JSON صالحاً.");
  return JSON.parse(cleaned.slice(start, end + 1));
}

function buildBrandLockedPrompt(basePrompt, brandDNA, mode, needsCutout) {
  const dna = brandDNA || {};
  const lock = dna.styleLockPrompt || "";
  const lighting = dna.lighting ? `Lighting: ${dna.lighting}.` : "";
  const palette =
    dna.primaryHex && dna.accentHex
      ? `Color palette harmony: ${dna.primaryHex}, ${dna.secondaryHex || "#FFFFFF"}, ${dna.accentHex}.`
      : "";

  if (mode === "master_sketch") {
    return `Clean graphic designer layout wireframe sketch, crisp dark ink lines on pure clean white paper, clear zones for subject and typography balance, NO readable text: ${basePrompt}`;
  }
  if (mode === "sketch") {
    return `Clean professional concept line-art sketch draft, crisp ink contours on pure clean white background, accurate proportions, NO text, NO watermark: ${basePrompt}`;
  }

  const cutoutClause = needsCutout
    ? "CRITICAL: Single isolated subject/object centered cleanly with full silhouette visible on a pure uniform solid background for clean cutout, NO cropped edges, NO text, NO watermark."
    : "CRITICAL: Full-bleed luxury commercial scene, clean negative space for typography overlay, NO text, NO letters, NO watermark.";

  return `${basePrompt}. ${lock} ${lighting} ${palette} ${cutoutClause}`.trim();
}

function getOrderedKeys(vault, role) {
  const isText = role === "architect";
  const eligible = vault.keys.filter((k) => {
    const meta = PROVIDER_META[k.provider];
    return k.active && meta && (isText ? meta.supportsText : meta.supportsVision);
  });
  const preferredId = isText ? vault.routing.architectId : vault.routing.visionId;
  return [
    ...eligible.filter((k) => k.id === preferredId),
    ...eligible.filter((k) => k.id !== preferredId)
  ];
}

async function generateCampaignBlueprint({ userIdea, presetId, customFont, canvasMeta, referenceImages = [], brandKit = null }) {
  const vault = await loadVault();
  const candidates = getOrderedKeys(vault, "architect");
  if (!candidates.length) {
    throw new Error("أضف مفتاح API نصي (Gemini أو OpenAI أو OpenRouter) من تبويب خزنة API أولاً.");
  }

  const preset = getPresetById(presetId);
  const chosenFont = (brandKit && brandKit.arabicFont) || (customFont && customFont !== "auto" ? customFont : preset.recommendedFont);
  const kitNote = brandKit
    ? `\nACTIVE CLIENT BRAND KIT (MUST OBEY): Brand="${brandKit.name}", Primary=${brandKit.primaryHex}, Secondary=${brandKit.secondaryHex}, Accent=${brandKit.accentHex}, Font=${brandKit.arabicFont}, Tone="${brandKit.tone}".`
    : "";
  const refNote = referenceImages.length
    ? `\nAttached Reference Images: ${referenceImages.length} image(s) provided — match their style and color harmony.`
    : "";

  const userPrompt =
    `Canvas Dimensions: ${canvasMeta.width}x${canvasMeta.height}px (${canvasMeta.resolution} DPI)\n` +
    `Selected Design Preset: ${preset.title} (${preset.id})\n` +
    `Preset Art Direction: ${preset.visualDirection}\n` +
    `Preferred Arabic Font Family: ${chosenFont} (Fallback: ${preset.fallbackFont})${kitNote}${refNote}\n` +
    `User Request:\n${userIdea}`;

  const errors = [];
  for (const entry of candidates) {
    const provider = PROVIDERS[entry.provider];
    if (!provider || typeof provider.generateTextJSON !== "function") continue;
    try {
      const result = await jobQueue.runWithRetry((signal) =>
        provider.generateTextJSON({
          apiKey: entry.apiKey,
          systemPrompt: CREATIVE_DIRECTOR_SYSTEM_PROMPT,
          userPrompt,
          referenceImages,
          signal
        })
      );
      jobQueue.addEstimatedCost(result.estimatedCostUsd || 0.002);
      const parsed = extractJsonSafely(result.rawText);
      const blueprint = validateAndSanitizeBlueprint(parsed, chosenFont, brandKit);
      return { blueprint, usedProvider: entry.alias };
    } catch (err) {
      if (jobQueue.isCancelled()) throw err;
      errors.push(`${entry.alias}: ${err.message}`);
    }
  }
  throw new Error(`فشل الاتصال بجميع مفاتيح التحليل:\n${errors.join(" | ")}`);
}

async function generateLayerImage({ prompt, mode, canvasMeta, layout, brandDNA, needsCutout, quality = "draft", referenceImages = [], bypassCache = false }) {
  const finalPrompt = buildBrandLockedPrompt(prompt, brandDNA, mode, needsCutout);
  if (!bypassCache) {
    const cached = getCachedImage(finalPrompt, mode, quality);
    if (cached) {
      return { ...cached, usedProvider: `${cached.usedProvider} (من الكاش $0)` };
    }
  }

  const vault = await loadVault();
  const candidates = getOrderedKeys(vault, "vision");
  if (!candidates.length) {
    throw new Error("أضف مفتاح رسم سحابي (Gemini أو OpenAI أو OpenRouter أو Fal.ai) من خزنة API أولاً.");
  }

  const boxW = layout?.widthPct ? Math.round((canvasMeta.width * layout.widthPct) / 100) : canvasMeta.width;
  const boxH = layout?.heightPct ? Math.round((canvasMeta.height * layout.heightPct) / 100) : canvasMeta.height;
  const wantTransparent = Boolean(needsCutout && mode === "render");

  const errors = [];
  for (const entry of candidates) {
    const provider = PROVIDERS[entry.provider];
    if (!provider || typeof provider.generateImage !== "function") continue;
    try {
      const result = await jobQueue.runWithRetry((signal) =>
        provider.generateImage({
          apiKey: entry.apiKey,
          prompt: finalPrompt,
          targetW: boxW,
          targetH: boxH,
          transparent: wantTransparent,
          quality,
          referenceImages,
          signal
        })
      );
      if (result && result.base64Png) {
        jobQueue.addEstimatedCost(result.estimatedCostUsd || 0.03);
        const payload = {
          base64Png: result.base64Png,
          hasNativeAlpha: Boolean(result.hasNativeAlpha),
          usedProvider: entry.alias,
          finalPrompt
        };
        setCachedImage(finalPrompt, mode, quality, payload);
        return payload;
      }
    } catch (err) {
      if (jobQueue.isCancelled()) throw err;
      errors.push(`${entry.alias}: ${err.message}`);
    }
  }
  throw new Error(`فشل توليد الصورة من جميع مزودي الرسم:\n${errors.join(" | ")}`);
}

async function testApiKey(entry) {
  const provider = PROVIDERS[entry.provider];
  if (!provider || typeof provider.testKey !== "function") return false;
  try {
    return await provider.testKey(entry.apiKey);
  } catch {
    return false;
  }
}

module.exports = {
  buildBrandLockedPrompt,
  generateCampaignBlueprint,
  generateLayerImage,
  testApiKey
};
