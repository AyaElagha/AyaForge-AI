async function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function generateImage({ apiKey, prompt, targetW, targetH, quality = "draft", signal }) {
  const endpoint =
    quality === "luxury"
      ? "https://fal.run/fal-ai/flux/dev"
      : "https://fal.run/fal-ai/flux/schnell";

  const w = Math.min(1280, Math.max(512, Math.round(targetW / 64) * 64));
  const h = Math.min(1280, Math.max(512, Math.round(targetH / 64) * 64));

  const res = await fetch(endpoint, {
    method: "POST",
    signal,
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

  const imgRes = await fetch(imgUrl, { signal });
  const buf = await imgRes.arrayBuffer();
  return {
    base64Png: await arrayBufferToBase64(buf),
    hasNativeAlpha: false,
    estimatedCostUsd: quality === "luxury" ? 0.03 : 0.008
  };
}

async function testKey(apiKey) {
  return String(apiKey || "").trim().length >= 16;
}

module.exports = { generateImage, testKey };
