const { loadVault, PROVIDER_META } = require("../storage/vault");

const ARCHITECT_SYSTEM_PROMPT = `
You are AyaForge AI, a world-class Photoshop concept architect and art director.
Analyze the user's design concept (which may be in Arabic or English and may contain sequencing tags like [01:BG], [02:POSE], [03:BASE], [04:OUTFIT], [05:PROPS], [06:VFX]).
Decompose the concept into an ordered, cohesive set of Photoshop layers matching the exact canvas dimensions and artistic style.

Return ONLY valid raw JSON (no markdown fences, no commentary) strictly matching this schema:
{
  "projectTitle": "Short clear project title",
  "globalStyle": "Consistent art direction, palette, and lighting description",
  "layers": [
    {
      "order": 1,
      "group": "01_Background",
      "name": "Clean descriptive layer name",
      "colorTag": "blue",
      "sketchPrompt": "Detailed English prompt for a clean line-art architectural/character draft sketch on pure white background, consistent proportion and composition",
      "renderPrompt": "Detailed English prompt for a luxury high-resolution final render with cohesive lighting, materials, and shadows matching the globalStyle"
    }
  ]
}
Allowed colorTag values: "blue", "green", "yellowColor", "violet", "orange", "gray".
Generate between 4 and 7 well-structured layers ordered from background to foreground/VFX.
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
    throw new Error("لم يُرجع المزود بنية JSON صالحة للطبقات.");
  }
  return JSON.parse(cleaned.slice(start, end + 1));
}

async function callGeminiText(apiKey, userPrompt) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: ARCHITECT_SYSTEM_PROMPT }] },
      contents: [{ parts: [{ text: userPrompt }] }],
      generationConfig: {
        temperature: 0.5,
        responseMimeType: "application/json"
      }
    })
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini (${res.status}): ${errText.slice(0, 140)}`);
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
      temperature: 0.5,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: ARCHITECT_SYSTEM_PROMPT },
        { role: "user", content: userPrompt }
      ]
    })
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`API (${res.status}): ${errText.slice(0, 140)}`);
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

async function generateLayerBlueprint(userIdea, style, canvasMeta) {
  const vault = await loadVault();
  const candidates = getOrderedKeys(vault, "architect");
  if (!candidates.length) {
    throw new Error("أضف مفتاح API نصي (Gemini أو OpenAI أو OpenRouter) من تبويب خزنة API أولاً.");
  }

  const prompt =
    `Canvas Dimensions: ${canvasMeta.width}x${canvasMeta.height}px (${canvasMeta.resolution} DPI)\n` +
    `Target Visual Style: ${style}\n` +
    `Designer Concept:\n${userIdea}`;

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
          { "HTTP-Referer": "https://github.com/Dev-saged/AyaForge-AI", "X-Title": "AyaForge AI" }
        );
      }
      if (blueprint && Array.isArray(blueprint.layers) && blueprint.layers.length > 0) {
        return { blueprint, usedProvider: entry.alias };
      }
    } catch (err) {
      errors.push(`${entry.alias}: ${err.message}`);
    }
  }
  throw new Error(`فشل الاتصال بجميع مفاتيح التحليل:\n${errors.join(" | ")}`);
}

/* ==================== محرك توليد الصور السحابي ==================== */
function pickAspectRatio(width, height) {
  const r = width / height;
  if (r > 1.55) return "16:9";
  if (r > 1.15) return "4:3";
  if (r < 0.65) return "9:16";
  if (r < 0.85) return "3:4";
  return "1:1";
}

async function callGeminiImagen(apiKey, prompt, canvasMeta) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/imagen-3.0-generate-002:predict?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      instances: [{ prompt }],
      parameters: {
        sampleCount: 1,
        aspectRatio: pickAspectRatio(canvasMeta.width, canvasMeta.height)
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
  return b64;
}

async function callOpenAIImage(apiKey, prompt) {
  const res = await fetch("https://api.openai.com/v1/images/generations", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: "gpt-image-1",
      prompt,
      size: "1024x1024"
    })
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`OpenAI Image (${res.status}): ${errText.slice(0, 140)}`);
  }
  const data = await res.json();
  const b64 = data?.data?.[0]?.b64_json;
  if (!b64) throw new Error("لم يتم استلام صورة Base64 من OpenAI.");
  return b64;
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

async function callFalFluxImage(apiKey, prompt, canvasMeta) {
  const res = await fetch("https://fal.run/fal-ai/flux/schnell", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Key ${apiKey}`
    },
    body: JSON.stringify({
      prompt,
      image_size: {
        width: Math.min(1024, Math.max(512, Math.round(canvasMeta.width / 64) * 64)),
        height: Math.min(1024, Math.max(512, Math.round(canvasMeta.height / 64) * 64))
      },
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
  return arrayBufferToBase64(buf);
}

async function generateLayerImage(prompt, mode, canvasMeta) {
  const vault = await loadVault();
  const candidates = getOrderedKeys(vault, "vision");
  if (!candidates.length) {
    throw new Error("أضف مفتاح رسم سحابي (Gemini أو OpenAI أو Fal.ai) من خزنة API أولاً.");
  }

  const finalPrompt =
    mode === "sketch"
      ? `Clean professional architectural/concept line-art sketch draft, crisp dark ink lines on pure clean white background, no clutter, accurate proportions: ${prompt}`
      : `Luxury studio-grade high-detail final artwork render, refined lighting and cohesive materials: ${prompt}`;

  const errors = [];
  for (const entry of candidates) {
    try {
      let base64Png;
      if (entry.provider === "gemini") {
        base64Png = await callGeminiImagen(entry.apiKey, finalPrompt, canvasMeta);
      } else if (entry.provider === "openai") {
        base64Png = await callOpenAIImage(entry.apiKey, finalPrompt);
      } else if (entry.provider === "fal") {
        base64Png = await callFalFluxImage(entry.apiKey, finalPrompt, canvasMeta);
      }
      if (base64Png) {
        return { base64Png, usedProvider: entry.alias };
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
  generateLayerBlueprint,
  generateLayerImage,
  testApiKey
};
