function pickAspectRatio(width, height) {
  const r = width / Math.max(1, height);
  if (r > 1.55) return "16:9";
  if (r > 1.15) return "4:3";
  if (r < 0.65) return "9:16";
  if (r < 0.85) return "3:4";
  return "1:1";
}

async function generateTextJSON({ apiKey, systemPrompt, userPrompt, referenceImages = [], signal }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
  const parts = [{ text: userPrompt }];
  for (const img of referenceImages.slice(0, 3)) {
    if (img.base64) {
      parts.push({ inline_data: { mime_type: img.mimeType || "image/png", data: img.base64 } });
    }
  }
  const res = await fetch(url, {
    method: "POST",
    signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: systemPrompt }] },
      contents: [{ parts }],
      generationConfig: { temperature: 0.5, responseMimeType: "application/json" }
    })
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini Text (${res.status}): ${errText.slice(0, 140)}`);
  }
  const data = await res.json();
  return { rawText: data?.candidates?.[0]?.content?.parts?.[0]?.text || "", estimatedCostUsd: 0.002 };
}

async function generateImage({ apiKey, prompt, targetW, targetH, quality = "draft", referenceImages = [], signal }) {
  // إذا وُجدت صور مرجعية نستخدم نموذج Gemini Native Image لدعم التوجيه البصري المباشر
  if (referenceImages && referenceImages.length > 0) {
    try {
      const refUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash-exp-image-generation:generateContent?key=${encodeURIComponent(apiKey)}`;
      const parts = [{ text: prompt }];
      for (const img of referenceImages.slice(0, 2)) {
        if (img.base64) {
          parts.push({ inline_data: { mime_type: img.mimeType || "image/png", data: img.base64 } });
        }
      }
      const refRes = await fetch(refUrl, {
        method: "POST",
        signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: { responseModalities: ["IMAGE", "TEXT"] }
        })
      });
      if (refRes.ok) {
        const refData = await refRes.json();
        const outParts = refData?.candidates?.[0]?.content?.parts || [];
        const imgPart = outParts.find((p) => p.inlineData?.data || p.inline_data?.data);
        const b64 = imgPart?.inlineData?.data || imgPart?.inline_data?.data;
        if (b64) {
          return { base64Png: b64, hasNativeAlpha: false, estimatedCostUsd: 0.03 };
        }
      }
    } catch {
      // fallback to Imagen 3 below
    }
  }

  const model = quality === "luxury" ? "imagen-3.0-generate-002" : "imagen-3.0-fast-generate-001";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:predict?key=${encodeURIComponent(apiKey)}`;
  let res = await fetch(url, {
    method: "POST",
    signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      instances: [{ prompt }],
      parameters: { sampleCount: 1, aspectRatio: pickAspectRatio(targetW, targetH) }
    })
  });

  if (!res.ok && model !== "imagen-3.0-generate-002") {
    const fallbackUrl = `https://generativelanguage.googleapis.com/v1beta/models/imagen-3.0-generate-002:predict?key=${encodeURIComponent(apiKey)}`;
    res = await fetch(fallbackUrl, {
      method: "POST",
      signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        instances: [{ prompt }],
        parameters: { sampleCount: 1, aspectRatio: pickAspectRatio(targetW, targetH) }
      })
    });
  }

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini Imagen (${res.status}): ${errText.slice(0, 140)}`);
  }
  const data = await res.json();
  const b64 = data?.predictions?.[0]?.bytesBase64Encoded;
  if (!b64) throw new Error("لم يتم استلام صورة من Google Imagen.");
  return { base64Png: b64, hasNativeAlpha: false, estimatedCostUsd: quality === "luxury" ? 0.035 : 0.02 };
}

async function testKey(apiKey) {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`);
  return res.ok;
}

module.exports = { generateTextJSON, generateImage, testKey };
