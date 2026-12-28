function pickOpenAISize(width, height) {
  const r = width / Math.max(1, height);
  if (r > 1.2) return "1536x1024";
  if (r < 0.82) return "1024x1536";
  return "1024x1024";
}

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

  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    signal,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: "gpt-4o-mini",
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
    throw new Error(`OpenAI Text (${res.status}): ${errText.slice(0, 140)}`);
  }
  const data = await res.json();
  return {
    rawText: data?.choices?.[0]?.message?.content || "",
    estimatedCostUsd: 0.003
  };
}

async function generateImage({ apiKey, prompt, targetW, targetH, transparent = false, quality = "draft", signal }) {
  const body = {
    model: "gpt-image-1",
    prompt,
    size: pickOpenAISize(targetW, targetH),
    quality: quality === "luxury" ? "high" : "medium"
  };
  if (transparent) {
    body.background = "transparent";
    body.output_format = "png";
  }

  const res = await fetch("https://api.openai.com/v1/images/generations", {
    method: "POST",
    signal,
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
  if (!b64) throw new Error("لم يتم استلام صورة من OpenAI.");

  return {
    base64Png: b64,
    hasNativeAlpha: Boolean(transparent),
    estimatedCostUsd: quality === "luxury" ? 0.08 : 0.04
  };
}

async function testKey(apiKey) {
  const res = await fetch("https://api.openai.com/v1/models", {
    headers: { Authorization: `Bearer ${apiKey}` }
  });
  return res.ok;
}

module.exports = { generateTextJSON, generateImage, testKey };
