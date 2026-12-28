async function generateTextJSON({ apiKey, systemPrompt, userPrompt, referenceImages = [], signal }) {
  const userContent = [{ type: "text", text: userPrompt }];
  for (const img of referenceImages.slice(0, 3)) {
    if (img.base64) {
      userContent.push({
        type: "image_url",
        image_url: { url: `data:${img.mimeType || "image/png"};base64,${img.base64}` }
      });
    }
  }
  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    signal,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
      "HTTP-Referer": "https://github.com/Dev-saged/AyaForge-AI",
      "X-Title": "AyaForge AI Studio v4"
    },
    body: JSON.stringify({
      model: "google/gemini-2.5-flash",
      temperature: 0.5,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userContent }
      ]
    })
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`OpenRouter Text (${res.status}): ${errText.slice(0, 140)}`);
  }
  const data = await res.json();
  return { rawText: data?.choices?.[0]?.message?.content || "", estimatedCostUsd: 0.002 };
}

async function generateImage({ apiKey, prompt, referenceImages = [], signal }) {
  const content = [{ type: "text", text: prompt }];
  for (const img of referenceImages.slice(0, 2)) {
    if (img.base64) {
      content.push({
        type: "image_url",
        image_url: { url: `data:${img.mimeType || "image/png"};base64,${img.base64}` }
      });
    }
  }
  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    signal,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
      "HTTP-Referer": "https://github.com/Dev-saged/AyaForge-AI",
      "X-Title": "AyaForge AI Studio v4"
    },
    body: JSON.stringify({
      model: "google/gemini-2.5-flash-image-preview",
      modalities: ["image", "text"],
      messages: [{ role: "user", content }]
    })
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`OpenRouter Image (${res.status}): ${errText.slice(0, 140)}`);
  }
  const data = await res.json();
  const imgUrl = data?.choices?.[0]?.message?.images?.[0]?.image_url?.url || "";
  if (imgUrl.startsWith("data:")) {
    return { base64Png: imgUrl.split(",")[1], hasNativeAlpha: false, estimatedCostUsd: 0.03 };
  }
  throw new Error("لم يُرجع OpenRouter صورة صالحة.");
}

async function testKey(apiKey) {
  const res = await fetch("https://openrouter.ai/api/v1/models", { headers: { Authorization: `Bearer ${apiKey}` } });
  return res.ok;
}

module.exports = { generateTextJSON, generateImage, testKey };
