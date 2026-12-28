const HISTORY_KEY = "ayaforge_blueprint_history_v4";
const MAX_HISTORY = 10;

// ذاكرة مؤقتة للصور المولدة في الجلسة لتجنب إعادة الدفع عند التبديل بين المقاسات أو إعادة التركيب
const imageMemoryCache = new Map();

function simpleHash(str) {
  let h = 0;
  const s = String(str || "");
  for (let i = 0; i < s.length; i++) {
    h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  }
  return `img_${h >>> 0}`;
}

function getCachedImage(prompt, mode, quality) {
  const key = simpleHash(`${mode}|${quality}|${prompt}`);
  return imageMemoryCache.get(key) || null;
}

function setCachedImage(prompt, mode, quality, payload) {
  const key = simpleHash(`${mode}|${quality}|${prompt}`);
  if (imageMemoryCache.size > 35) {
    const firstKey = imageMemoryCache.keys().next().value;
    imageMemoryCache.delete(firstKey);
  }
  imageMemoryCache.set(key, payload);
}

function loadHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveBlueprintToHistory(idea, presetId, blueprint) {
  const list = loadHistory();
  const entry = {
    id: `hist_${Date.now()}`,
    timestamp: new Date().toLocaleString("ar-EG"),
    idea: String(idea || "").slice(0, 120),
    presetId,
    projectTitle: blueprint.projectTitle || "AyaForge Poster",
    blueprint
  };
  list.unshift(entry);
  const trimmed = list.slice(0, MAX_HISTORY);
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore storage quota
  }
  return trimmed;
}

function deleteHistoryEntry(id) {
  const list = loadHistory().filter((item) => item.id !== id);
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(list));
  } catch {}
  return list;
}

module.exports = {
  getCachedImage,
  setCachedImage,
  loadHistory,
  saveBlueprintToHistory,
  deleteHistoryEntry
};
