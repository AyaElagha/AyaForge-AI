const { loadVault, PROVIDER_META } = require("../storage/vault");
const { getPresetById } = require("./presets");

const CREATIVE_DIRECTOR_SYSTEM_PROMPT = `
You are AyaForge AI v2.0 — an elite Arabic Creative Director, Senior Graphic Designer, and Photoshop Layer Architect.
Even if the user enters a very short Arabic request (e.g., "أريد تصميم إعلان تبييض أسنان"), YOU must expand, elevate, and engineer a complete, agency-grade luxury poster or visual composition with authentic Arabic flavor, realistic Arab human models where appropriate, persuasive Arabic marketing copy, and strict visual identity consistency.

You MUST return ONLY valid raw JSON (no markdown fences, no commentary) matching this EXACT schema:
{
  "projectTitle": "Short clear Arabic or English title",
  "creativeBriefArabic": "2-sentence Arabic summary of the elevated creative direction and marketing hook",
  "brandDNA": {
    "primaryHex": "#0F4C81",
    "secondaryHex": "#F5FAFF",
    "accentHex": "#E6BE4C",
    "textPrimaryHex": "#FFFFFF",
    "textSecondaryHex": "#D9E6F2",
    "lighting": "Soft luxury studio key light from top-left with subtle golden rim light",
    "mood": "Clean luxury commercial agency aesthetic",
    "recommendedArabicFont": "Cairo",
    "fallbackArabicFont": "Tajawal",
    "styleLockPrompt": "Ultra-luxury commercial studio photography, unified palette (#0F4C81, #F5FAFF, #E6BE4C), crisp rim lighting, high-end Arabic advertising agency quality, 8k, no text or watermarks inside images"
  },
  "masterSketchPrompt": "Clean black-and-white architectural/poster composition wireframe sketch on pure white background showing exact placement of background, main subject, floating 3D icons, headline zone, and CTA button zone, no readable letters",
  "layers": [
    {
      "order": 1,
      "kind": "background",
      "group": "01_Background",
      "name": "Luxury_Studio_Background",
      "colorTag": "blue",
      "cutout": false,
      "layout": { "xPct": 0, "yPct": 0, "widthPct": 100, "heightPct": 100, "align": "center" },
      "sketchPrompt": "Clean composition line-art of background environment matching the master sketch",
      "renderPrompt": "Detailed background scene strictly with NO text, NO letters, NO people, leaving clean negative space on the left/right for Arabic typography"
    },
    {
      "order": 2,
      "kind": "subject",
      "group": "02_Main_Subject",
      "name": "Hero_Arab_Model_or_Product",
      "colorTag": "green",
      "cutout": true,
      "layout": { "xPct": 44, "yPct": 12, "widthPct": 54, "heightPct": 86, "align": "right" },
      "sketchPrompt": "Clean contour line-art sketch of the hero character/subject isolated on solid pure white background",
      "renderPrompt": "Photorealistic studio portrait of authentic Arab person / hero product isolated on clean solid neutral background for easy cutout, NO text, NO logos"
    },
    {
      "order": 3,
      "kind": "icon",
      "group": "03_3D_Icons_VFX",
      "name": "3D_Luxury_Icon_Accent",
      "colorTag": "violet",
      "cutout": true,
      "layout": { "xPct": 6, "yPct": 6, "widthPct": 22, "heightPct": 22, "align": "left" },
      "sketchPrompt": "Clean 3D icon sketch isolated on pure white background",
      "renderPrompt": "Single luxury 3D glossy icon/element centered and isolated on pure clean white background for automatic cutout, NO text"
    },
    {
      "order": 4,
      "kind": "text",
      "group": "04_Arabic_Typography",
      "name": "Headline_Arabic",
      "colorTag": "yellowColor",
      "cutout": false,
      "layout": { "xPct": 5, "yPct": 18, "widthPct": 44, "heightPct": 20, "align": "right" },
      "arabicText": "ابتسامة هوليوود\nفي جلسة واحدة",
      "fontStyle": "Bold",
      "fontSizePct": 6.5,
      "colorHex": "#FFFFFF"
    },
    {
      "order": 5,
      "kind": "text",
      "group": "04_Arabic_Typography",
      "name": "Subheadline_Benefits",
      "colorTag": "yellowColor",
      "cutout": false,
      "layout": { "xPct": 5, "yPct": 44, "widthPct": 44, "heightPct": 14, "align": "right" },
      "arabicText": "تبييض بالليزر الآمن • بدون ألم\nنتائج فورية تحت إشراف أخصائيين",
      "fontStyle": "Regular",
      "fontSizePct": 3.0,
      "colorHex": "#E8F1FA"
    },
    {
      "order": 6,
      "kind": "cta",
      "group": "05_CTA_Badge",
      "name": "CTA_Booking_Button",
      "colorTag": "orange",
      "cutout": false,
      "layout": { "xPct": 7, "yPct": 72, "widthPct": 38, "heightPct": 10, "align": "center" },
      "arabicText": "احجز استشارتك الآن",
      "fontStyle": "Bold",
      "fontSizePct": 3.2,
      "bgHex": "#E6BE4C",
      "colorHex": "#090B12"
    }
  ]
}

CRITICAL RULES:
1. Allowed "kind" values: "background", "subject", "icon", "vfx", "text", "cta".
2. Allowed "colorTag" values: "blue", "green", "yellowColor", "violet", "orange", "gray".
3. NEVER put text/letters inside image prompts ("background", "subject", "icon") — always explicitly forbid text inside images so Photoshop's Native Arabic Text Layers carry all crisp Arabic typography!
4. Layout coordinates (xPct, yPct, widthPct, heightPct) MUST prevent overlap between the main subject and Arabic text blocks (e.g., subject on one half of the canvas, Arabic headline + subheadline + CTA cleanly stacked on the opposite half with generous breathing room).
5. Always generate 6 to 8 cohesive layers ordered from 1 (bottom background) to top (Arabic typography & CTA).
6. If the preset is "character_concept", focus heavily on background + character base + outfit + props + VFX layers, with optional title typography at the bottom.
7. All Arabic copy in "arabicText" MUST be persuasive, natural, high-end Arabic advertising copy (no robotic literal translation).
`;

function extractJsonSafely(text) {
  const cleaned = String(text || "")
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```$/i, "")
    .trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1) {
    throw new Error("لم يُرجع المزود مخطط JSON صالحاً للطبقات.");
  }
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
    return (
      `Clean professional graphic designer layout sketch and wireframe composition, crisp dark graphite/ink lines on pure clean white paper, clear bounding zones for subject and composition balance, NO readable text or letters: ${basePrompt}`
    );
  }

  if (mode === "sketch") {
    return (
      `Clean professional concept line-art sketch draft, crisp ink contours on pure clean white background, accurate proportions, NO text, NO watermark: ${basePrompt}`
    );
  }

  const cutoutClause = needsCutout
    ? "CRITICAL: Single isolated subject/object centered cleanly with full silhouette visible on a pure uniform solid background for clean cutout, NO cropped edges, NO text, NO watermark."
    : "CRITICAL: Full-bleed luxury commercial scene, clean negative space for typography overlay, NO text, NO letters, NO watermark.";

  return `${basePrompt}. ${lock} ${lighting} ${palette} ${cutoutClause}`.trim();
}

async function callGeminiText(apiKey, userPrompt) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: CREATIVE_DIRECTOR_SYSTEM_PROMPT }] },
      contents: [{ parts: [{ text: userPrompt }] }],
      generationConfig: {
        temperature: 0.55,
        responseMimeType: "application/json"
      }
    })
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini (${res.status}): ${errText.slice(0, 150)}`);
  }
  const data = await res.json();
  const content = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  return extractJsonSafely(content);
}

async function callOpenAICompatibleText(endpoint, apiKey, model, userPrompt, extraHeaders = {}) {
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
      ...extraHeaders
    },
    body: JSON.stringify({
      model,
      temperature: 0.55,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: CREATIVE_DIRECTOR_SYSTEM_PROMPT },
        { role: "user", content: userPrompt }
      ]
    })
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`API (${res.status}): ${errText.slice(0, 150)}`);
  }
  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content;
  return extractJsonSafely(content);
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

async function generateCampaignBlueprint(userIdea, presetId, customFont, canvasMeta) {
  const vault = await loadVault();
  const candidates = getOrderedKeys(vault, "architect");
  if (!candidates.length) {
    throw new Error("أضف مفتاح API نصي (Gemini أو OpenAI أو OpenRouter) من تبويب خزنة API أولاً.");
  }

  const preset = getPresetById(presetId);
  const chosenFont = customFont && customFont !== "auto" ? customFont : preset.recommendedFont;

  const prompt =
    `Canvas Dimensions: ${canvasMeta.width}x${canvasMeta.height}px (${canvasMeta.resolution} DPI)\n` +
    `Selected Design Preset: ${preset.title} (${preset.id})\n` +
    `Preset Art Direction: ${preset.visualDirection}\n` +
    `Preferred Arabic Font Family: ${chosenFont} (Fallback: ${preset.fallbackFont})\n` +
    `User Request:\n${userIdea}`;

  const errors = [];
  for (const entry of candidates) {
    try {
      let blueprint;
      if (entry.provider === "gemini") {
        blueprint = await callGeminiText(entry.apiKey, prompt);
      } else if (entry.provider === "openai") {
        blueprint = await callOpenAICompatibleText(
          "https://api.openai.com/v1/chat/completions",
          entry.apiKey,
          "gpt-4o-mini",
          prompt
        );
      } else if (entry.provider === "openrouter") {
        blueprint = await callOpenAICompatibleText(
          "https://openrouter.ai/api/v1/chat/completions",
          entry.apiKey,
          "google/gemini-2.5-flash",
          prompt,
          { "HTTP-Referer": "https://github.com/Dev-saged/AyaForge-AI", "X-Title": "AyaForge AI v2" }
        );
      }
      if (blueprint && Array.isArray(blueprint.layers) && blueprint.layers.length > 0) {
        if (!blueprint.brandDNA) blueprint.brandDNA = {};
        if (customFont && customFont !== "auto") {
          blueprint.brandDNA.recommendedArabicFont = customFont;
        } else if (!blueprint.brandDNA.recommendedArabicFont) {
          blueprint.brandDNA.recommendedArabicFont = preset.recommendedFont;
        }
        return { blueprint, usedProvider: entry.alias };
      }
    } catch (err) {
      errors.push(`${entry.alias}: ${err.message}`);
    }
  }
  throw new Error(`فشل الاتصال بجميع مفاتيح التحليل:\n${errors.join(" | ")}`);
}

/* ==================== محرك توليد الصور السحابي المتوافق مع الهوية ==================== */
function pickAspectRatio(width, height) {
  const r = width / height;
  if (r > 1.55) return "16:9";
  if (r > 1.15) return "4:3";
  if (r < 0.65) return "9:16";
  if (r < 0.85) return "3:4";
  return "1:1";
}

function pickOpenAISize(width, height) {
  const r = width / height;
  if (r > 1.2) return "1536x1024";
  if (r < 0.82) return "1024x1536";
  return "1024x1024";
}

async function callGeminiImagen(apiKey, prompt, targetW, targetH) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/imagen-3.0-generate-002:predict?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      instances: [{ prompt }],
      parameters: {
        sampleCount: 1,
        aspectRatio: pickAspectRatio(targetW, targetH)
      }
    })
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Imagen (${res.status}): ${errText.slice(0, 140)}`);
  }
  const data = await res.json();
  const b64 = data?.predictions?.[0]?.bytesBase64Encoded;
  if (!b64) throw new Error("لم يتم استلام صورة من Google Imagen.");
  return { base64Png: b64, hasNativeAlpha: false };
}

async function callOpenAIImage(apiKey, prompt, targetW, targetH, transparent) {
  const body = {
    model: "gpt-image-1",
    prompt,
    size: pickOpenAISize(targetW, targetH)
  };
  if (transparent) {
    body.background = "transparent";
    body.output_format = "png";
  }

  const res = await fetch("https://api.openai.com/v1/images/generations", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify(body)
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`OpenAI Image (${res.status}): ${errText.slice(0, 140)}`);
  }
  const data = await res.json();
  const b64 = data?.data?.[0]?.b64_json;
  if (!b64) throw new Error("لم يتم استلام صورة Base64 من OpenAI.");
  return { base64Png: b64, hasNativeAlpha: Boolean(transparent) };
}

async function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function callFalFluxImage(apiKey, prompt, targetW, targetH) {
  const w = Math.min(1024, Math.max(512, Math.round(targetW / 64) * 64));
  const h = Math.min(1024, Math.max(512, Math.round(targetH / 64) * 64));
  const res = await fetch("https://fal.run/fal-ai/flux/schnell", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Key ${apiKey}`
    },
    body: JSON.stringify({
      prompt,
      image_size: { width: w, height: h },
      num_images: 1
    })
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Fal.ai (${res.status}): ${errText.slice(0, 140)}`);
  }
  const data = await res.json();
  const imgUrl = data?.images?.[0]?.url;
  if (!imgUrl) throw new Error("لم يُرجع Fal.ai رابط صورة.");
  const imgRes = await fetch(imgUrl);
  const buf = await imgRes.arrayBuffer();
  return { base64Png: await arrayBufferToBase64(buf), hasNativeAlpha: false };
}

async function generateLayerImage({ prompt, mode, canvasMeta, layout, brandDNA, needsCutout }) {
  const vault = await loadVault();
  const candidates = getOrderedKeys(vault, "vision");
  if (!candidates.length) {
    throw new Error("أضف مفتاح رسم سحابي (Gemini أو OpenAI أو Fal.ai) من خزنة API أولاً.");
  }

  const boxW = layout?.widthPct ? Math.round((canvasMeta.width * layout.widthPct) / 100) : canvasMeta.width;
  const boxH = layout?.heightPct ? Math.round((canvasMeta.height * layout.heightPct) / 100) : canvasMeta.height;
  const finalPrompt = buildBrandLockedPrompt(prompt, brandDNA, mode, needsCutout);
  const wantTransparent = Boolean(needsCutout && mode === "render");

  const errors = [];
  for (const entry of candidates) {
    try {
      let result;
      if (entry.provider === "gemini") {
        result = await callGeminiImagen(entry.apiKey, finalPrompt, boxW, boxH);
      } else if (entry.provider === "openai") {
        result = await callOpenAIImage(entry.apiKey, finalPrompt, boxW, boxH, wantTransparent);
      } else if (entry.provider === "fal") {
        result = await callFalFluxImage(entry.apiKey, finalPrompt, boxW, boxH);
      }
      if (result && result.base64Png) {
        return {
          base64Png: result.base64Png,
          hasNativeAlpha: result.hasNativeAlpha,
          usedProvider: entry.alias,
          finalPrompt
        };
      }
    } catch (err) {
      errors.push(`${entry.alias}: ${err.message}`);
    }
  }
  throw new Error(`فشل توليد الصورة من جميع مزودي الرسم:\n${errors.join(" | ")}`);
}

async function testApiKey(entry) {
  if (entry.provider === "gemini") {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(entry.apiKey)}`
    );
    return res.ok;
  }
  if (entry.provider === "openai") {
    const res = await fetch("https://api.openai.com/v1/models", {
      headers: { Authorization: `Bearer ${entry.apiKey}` }
    });
    return res.ok;
  }
  if (entry.provider === "openrouter") {
    const res = await fetch("https://openrouter.ai/api/v1/models", {
      headers: { Authorization: `Bearer ${entry.apiKey}` }
    });
    return res.ok;
  }
  if (entry.provider === "fal") {
    return entry.apiKey.length >= 16;
  }
  return false;
}

module.exports = {
  buildBrandLockedPrompt,
  generateCampaignBlueprint,
  generateLayerImage,
  testApiKey
};
