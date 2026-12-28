const { storage, shell } = require("uxp");

const secureStorage = storage.secureStorage;
const VAULT_STORAGE_KEY = "ayaforge_vault_v4";
const LEGACY_KEYS = ["ayaforge_vault_v3", "ayaforge_vault_v2", "ayaforge_vault_v1"];
const PROMPTS_STORAGE_KEY = "ayaforge_layer_prompts_v4";
const BRAND_KITS_KEY = "ayaforge_brand_kits_v4";

const PROVIDER_META = {
  gemini: {
    name: "Google Gemini",
    portal: "https://aistudio.google.com/app/apikey",
    supportsText: true,
    supportsVision: true,
    guide:
      "<b>خطوات الحصول على مفتاح Google Gemini:</b><br/>" +
      "1. اضغط <b>فتح صفحة المفاتيح</b> للدخول إلى Google AI Studio.<br/>" +
      "2. اضغط <b>Create API Key</b> وانسخ المفتاح.<br/>" +
      "3. الصقه بالأسفل واضغط <b>حفظ وتشفير المفتاح</b>."
  },
  openai: {
    name: "OpenAI",
    portal: "https://platform.openai.com/api-keys",
    supportsText: true,
    supportsVision: true,
    guide:
      "<b>خطوات الحصول على مفتاح OpenAI (الأفضل للتفريغ الشفاف المباشر):</b><br/>" +
      "1. اضغط <b>فتح صفحة المفاتيح</b> للدخول إلى OpenAI Platform.<br/>" +
      "2. اضغط <b>Create new secret key</b> وانسخه فوراً.<br/>" +
      "3. يدعم <b>GPT-4o</b> للتحليل و<b>GPT-Image-1</b> للتوليد الشفاف PNG."
  },
  openrouter: {
    name: "OpenRouter",
    portal: "https://openrouter.ai/keys",
    supportsText: true,
    supportsVision: true,
    guide:
      "<b>خطوات الحصول على مفتاح OpenRouter (مفتاح واحد لعدة نماذج):</b><br/>" +
      "1. اضغط <b>فتح صفحة المفاتيح</b> لفتح OpenRouter Keys.<br/>" +
      "2. أنشئ مفتاحاً جديداً (Create Key) وانسخه.<br/>" +
      "3. يدعم التحليل النصي وتوليد الصور بالصور المرجعية عبر بوابة واحدة!"
  },
  fal: {
    name: "Fal.ai (Flux)",
    portal: "https://fal.ai/dashboard/keys",
    supportsText: false,
    supportsVision: true,
    guide:
      "<b>خطوات الحصول على مفتاح Fal.ai:</b><br/>" +
      "1. اضغط <b>فتح صفحة المفاتيح</b> للدخول إلى لوحة Fal.ai.<br/>" +
      "2. أنشئ مفتاح API جديداً وانسخه.<br/>" +
      "3. يدعم <b>Flux Schnell</b> للمسودة السريعة و<b>Flux Dev</b> للجودة الفخمة."
  }
};

function defaultVault() {
  return {
    keys: [],
    routing: { architectId: null, visionId: null },
    settings: {
      githubRepo: "Dev-saged/AyaForge-AI",
      autoCutout: true,
      generateMasterSketch: true,
      addTextScrim: true,
      cinematicFinish: true,
      qualityMode: "draft"
    }
  };
}

function encodeUTF8(str) {
  if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(str);
  const utf8 = unescape(encodeURIComponent(str));
  const arr = new Uint8Array(utf8.length);
  for (let i = 0; i < utf8.length; i++) arr[i] = utf8.charCodeAt(i);
  return arr;
}

function decodeUTF8(bytes) {
  if (!bytes) return "";
  if (typeof bytes === "string") return bytes;
  const uint8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (typeof TextDecoder !== "undefined") return new TextDecoder().decode(uint8);
  let str = "";
  for (let i = 0; i < uint8.length; i++) str += String.fromCharCode(uint8[i]);
  return decodeURIComponent(escape(str));
}

async function loadVault() {
  try {
    let raw = null;
    if (secureStorage && typeof secureStorage.getItem === "function") {
      raw = await secureStorage.getItem(VAULT_STORAGE_KEY);
      if (!raw) {
        for (const lk of LEGACY_KEYS) {
          raw = await secureStorage.getItem(lk);
          if (raw) break;
        }
      }
    } else {
      raw = localStorage.getItem(VAULT_STORAGE_KEY);
    }
    if (!raw) return defaultVault();
    const parsed = JSON.parse(decodeUTF8(raw));
    return {
      ...defaultVault(),
      ...parsed,
      routing: { ...defaultVault().routing, ...(parsed.routing || {}) },
      settings: { ...defaultVault().settings, ...(parsed.settings || {}) }
    };
  } catch (err) {
    console.warn("AyaForge Vault fallback:", err);
    return defaultVault();
  }
}

async function saveVault(vaultObj) {
  const serialized = JSON.stringify(vaultObj);
  if (secureStorage && typeof secureStorage.setItem === "function") {
    await secureStorage.setItem(VAULT_STORAGE_KEY, encodeUTF8(serialized));
  } else {
    localStorage.setItem(VAULT_STORAGE_KEY, serialized);
  }
}

async function addApiKey({ provider, alias, apiKey }) {
  const cleanKey = (apiKey || "").trim();
  if (!cleanKey) throw new Error("يرجى لصق مفتاح API صالح قبل الحفظ.");
  const vault = await loadVault();
  const id = `${provider}_${Date.now()}`;
  const meta = PROVIDER_META[provider] || PROVIDER_META.gemini;
  vault.keys.push({
    id,
    provider,
    alias: (alias || "").trim() || `${meta.name} #${vault.keys.length + 1}`,
    apiKey: cleanKey,
    active: true,
    createdAt: new Date().toISOString()
  });
  if (!vault.routing.architectId && meta.supportsText) vault.routing.architectId = id;
  if (!vault.routing.visionId && meta.supportsVision) vault.routing.visionId = id;
  await saveVault(vault);
  return vault;
}

async function removeApiKey(id) {
  const vault = await loadVault();
  vault.keys = vault.keys.filter((k) => k.id !== id);
  if (vault.routing.architectId === id) {
    const nextText = vault.keys.find((k) => PROVIDER_META[k.provider]?.supportsText);
    vault.routing.architectId = nextText ? nextText.id : null;
  }
  if (vault.routing.visionId === id) {
    const nextVis = vault.keys.find((k) => PROVIDER_META[k.provider]?.supportsVision);
    vault.routing.visionId = nextVis ? nextVis.id : null;
  }
  await saveVault(vault);
  return vault;
}

async function updateRouting(architectId, visionId) {
  const vault = await loadVault();
  vault.routing.architectId = architectId || null;
  vault.routing.visionId = visionId || null;
  await saveVault(vault);
  return vault;
}

async function updateSettings(partialSettings) {
  const vault = await loadVault();
  vault.settings = { ...vault.settings, ...partialSettings };
  await saveVault(vault);
  return vault;
}

function maskApiKey(key) {
  if (!key || key.length < 10) return "••••••••";
  return `${key.slice(0, 5)}••••••${key.slice(-4)}`;
}

function openExternalUrl(url) {
  if (shell && typeof shell.openExternal === "function") shell.openExternal(url);
}

function openProviderPortal(provider) {
  const meta = PROVIDER_META[provider] || PROVIDER_META.gemini;
  openExternalUrl(meta.portal);
}

/* ==================== هويات العملاء المحفوظة (Saved Brand Kits) ==================== */
function loadBrandKits() {
  try {
    const raw = localStorage.getItem(BRAND_KITS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveBrandKit(kit) {
  const kits = loadBrandKits();
  const entry = {
    id: kit.id || `kit_${Date.now()}`,
    name: (kit.name || "هوية عميل").trim(),
    primaryHex: (kit.primaryHex || "#0F4C81").trim(),
    secondaryHex: (kit.secondaryHex || "#F5FAFF").trim(),
    accentHex: (kit.accentHex || "#E7BF4B").trim(),
    arabicFont: kit.arabicFont || "Cairo",
    tone: (kit.tone || "فخم واحترافي").trim(),
    logo: kit.logo || null
  };
  const existingIdx = kits.findIndex((k) => k.id === entry.id);
  if (existingIdx >= 0) kits[existingIdx] = entry;
  else kits.unshift(entry);
  localStorage.setItem(BRAND_KITS_KEY, JSON.stringify(kits.slice(0, 20)));
  return kits;
}

function deleteBrandKit(id) {
  const kits = loadBrandKits().filter((k) => k.id !== id);
  localStorage.setItem(BRAND_KITS_KEY, JSON.stringify(kits));
  return kits;
}

/* ==================== برومبتات الطبقات ==================== */
function loadLayerPromptsMap() {
  try {
    const raw = localStorage.getItem(PROMPTS_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveLayerPromptEntry(docId, layerId, data) {
  const map = loadLayerPromptsMap();
  map[`${docId}_${layerId}`] = {
    kind: data.kind || "image",
    sketchPrompt: data.sketchPrompt || "",
    renderPrompt: data.renderPrompt || "",
    arabicText: data.arabicText || "",
    brandDNA: data.brandDNA || null,
    layout: data.layout || null,
    cutout: Boolean(data.cutout),
    group: data.group || "",
    updatedAt: Date.now()
  };
  localStorage.setItem(PROMPTS_STORAGE_KEY, JSON.stringify(map));
}

function getLayerPromptEntry(docId, layerId) {
  const map = loadLayerPromptsMap();
  return map[`${docId}_${layerId}`] || null;
}

module.exports = {
  PROVIDER_META,
  loadVault,
  saveVault,
  addApiKey,
  removeApiKey,
  updateRouting,
  updateSettings,
  maskApiKey,
  openExternalUrl,
  openProviderPortal,
  loadBrandKits,
  saveBrandKit,
  deleteBrandKit,
  saveLayerPromptEntry,
  getLayerPromptEntry
};
