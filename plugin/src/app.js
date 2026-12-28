const {
  PROVIDER_META,
  loadVault,
  addApiKey,
  removeApiKey,
  updateRouting,
  updateGithubRepo,
  maskApiKey,
  openExternalUrl,
  openProviderPortal,
  saveLayerPromptEntry,
  getLayerPromptEntry
} = require("./storage/vault");

const {
  generateLayerBlueprint,
  generateLayerImage,
  testApiKey
} = require("./core/orchestrator");

const {
  getCanvasMeta,
  getActiveLayerInfo,
  buildStructuredLayers,
  placeBase64AsSmartObject,
  subscribeLayerSelection
} = require("./photoshop/layers");

const {
  CURRENT_VERSION,
  checkForUpdates,
  openDownloadUrl
} = require("./core/updater");

/* ==================== حالة التطبيق ==================== */
const state = {
  blueprint: null,
  activeLayer: null,
  latestUpdate: null
};

const $ = (id) => document.getElementById(id);

function showToast(message, type = "info") {
  const bar = $("toastBar");
  bar.textContent = message;
  bar.className = `toast-bar show ${type}`;
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => {
    bar.className = "toast-bar";
  }, 4500);
}

/* ==================== التنقل بين التبويبات ==================== */
function initTabs() {
  const buttons = document.querySelectorAll(".tab-btn");
  buttons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.getAttribute("data-tab");
      buttons.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
      const panel = $(`tab-${target}`);
      if (panel) panel.classList.add("active");
      if (target === "inspector") syncActiveLayerUI();
      if (target === "architect") refreshCanvasBadge();
    });
  });
}

/* ==================== شاشة الإهداء ==================== */
function initDedication() {
  const splash = $("dedicationSplash");
  $("btnEnterStudio").addEventListener("click", () => {
    splash.classList.add("hidden");
  });
  $("btnShowDedication").addEventListener("click", () => {
    splash.classList.remove("hidden");
  });
}

/* ==================== قراءة أبعاد اللوحة ==================== */
function refreshCanvasBadge() {
  const badge = $("canvasSizeBadge");
  try {
    const meta = getCanvasMeta();
    badge.textContent = `${meta.width}×${meta.height} px`;
  } catch {
    badge.textContent = "لا يوجد مستند مفتوح";
  }
}

/* ==================== تبويب المعماري ==================== */
function renderBlueprintPreview() {
  const container = $("blueprintPreview");
  const btnOnly = $("btnBuildLayersOnly");
  const btnSketch = $("btnBuildAndSketch");

  if (!state.blueprint || !state.blueprint.layers || !state.blueprint.layers.length) {
    container.innerHTML = `<div class="empty-hint">أدخل فكرتك واضغط «تحليل وهندسة الطبقات» لعرض شجرة الطبقات هنا.</div>`;
    btnOnly.disabled = true;
    btnSketch.disabled = true;
    return;
  }

  btnOnly.disabled = false;
  btnSketch.disabled = false;

  container.innerHTML = "";
  state.blueprint.layers.forEach((layer, idx) => {
    const el = document.createElement("div");
    el.className = "blueprint-item";
    el.innerHTML = `
      <div class="blueprint-item-header">
        <strong>${idx + 1}. ${layer.name}</strong>
        <div class="row-gap">
          <span class="item-badge">${layer.group || "Layer"}</span>
          <button class="btn-danger-sm" data-del-idx="${idx}">حذف</button>
        </div>
      </div>
      <div class="item-sub"><b>سكتش:</b> ${(layer.sketchPrompt || "").slice(0, 95)}...</div>
    `;
    el.querySelector("[data-del-idx]").addEventListener("click", () => {
      state.blueprint.layers.splice(idx, 1);
      renderBlueprintPreview();
    });
    container.appendChild(el);
  });
}

function initArchitect() {
  document.querySelectorAll(".seq-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      const input = $("ideaInput");
      const tag = chip.getAttribute("data-tag");
      input.value = `${input.value}${input.value && !input.value.endsWith(" ") ? " " : ""}${tag}`;
      input.focus();
    });
  });

  $("btnAddManualLayer").addEventListener("click", () => {
    if (!state.blueprint) {
      state.blueprint = { projectTitle: "AyaForge Custom", globalStyle: $("styleSelect").value, layers: [] };
    }
    const nextOrder = state.blueprint.layers.length + 1;
    state.blueprint.layers.push({
      order: nextOrder,
      group: `0${Math.min(6, nextOrder)}_Custom`,
      name: `Custom_Layer_${nextOrder}`,
      colorTag: "violet",
      sketchPrompt: "Clean line-art design element matching the scene composition",
      renderPrompt: "Detailed luxury render matching the scene lighting and materials"
    });
    renderBlueprintPreview();
  });

  $("btnAnalyze").addEventListener("click", async () => {
    const idea = $("ideaInput").value.trim();
    if (!idea) return showToast("اكتب وصف الفكرة أو الشخصية أولاً.", "error");

    let canvasMeta;
    try {
      canvasMeta = getCanvasMeta();
    } catch (err) {
      return showToast(err.message, "error");
    }

    const btn = $("btnAnalyze");
    btn.disabled = true;
    btn.textContent = "جاري التحليل وهندسة الطبقات...";
    try {
      const style = $("styleSelect").value;
      const { blueprint, usedProvider } = await generateLayerBlueprint(idea, style, canvasMeta);
      state.blueprint = blueprint;
      renderBlueprintPreview();
      showToast(`تم بناء مخطط (${blueprint.layers.length} طبقات) عبر ${usedProvider} ✦`, "success");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      btn.disabled = false;
      btn.textContent = "✦ تحليل وهندسة الطبقات ذكياً";
    }
  });

  $("btnBuildLayersOnly").addEventListener("click", async () => {
    if (!state.blueprint) return;
    try {
      const records = await buildStructuredLayers(state.blueprint);
      showToast(`تم إنشاء ${records.length} طبقة منظمة ومربوطة بالبرومبتات في Photoshop ✦`, "success");
      syncActiveLayerUI();
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  $("btnBuildAndSketch").addEventListener("click", async () => {
    if (!state.blueprint) return;
    const btn = $("btnBuildAndSketch");
    btn.disabled = true;
    try {
      const canvasMeta = getCanvasMeta();
      await buildStructuredLayers(state.blueprint);
      let successCount = 0;
      for (const item of state.blueprint.layers) {
        btn.textContent = `جاري رسم سكتش: ${item.name}...`;
        const { base64Png } = await generateLayerImage(item.sketchPrompt, "sketch", canvasMeta);
        await placeBase64AsSmartObject(base64Png, `Sketch_${item.name}`, item.colorTag, {
          sketchPrompt: item.sketchPrompt,
          renderPrompt: item.renderPrompt,
          group: item.group
        });
        successCount++;
      }
      showToast(`تم بناء الهيكل وتوليد ${successCount} سكتش كـ Smart Objects بنجاح ✦`, "success");
      syncActiveLayerUI();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      btn.disabled = false;
      btn.textContent = "بناء + توليد السكتشات";
    }
  });
}

/* ==================== تبويب الطبقات ==================== */
function syncActiveLayerUI() {
  const info = getActiveLayerInfo();
  state.activeLayer = info;
  if (!info) {
    $("activeLayerName").textContent = "لا توجد طبقة محددة";
    return;
  }
  $("activeLayerName").textContent = info.name;
  const saved = getLayerPromptEntry(info.docId, info.layerId);
  $("layerSketchPrompt").value = saved?.sketchPrompt || "";
  $("layerRenderPrompt").value = saved?.renderPrompt || "";
}

function initInspector() {
  $("btnSyncLayer").addEventListener("click", () => {
    syncActiveLayerUI();
    showToast("تمت مزامنة الطبقة النشطة.", "info");
  });

  $("btnSaveLayerPrompts").addEventListener("click", () => {
    const info = getActiveLayerInfo();
    if (!info) return showToast("اختر طبقة داخل Photoshop أولاً.", "error");
    saveLayerPromptEntry(info.docId, info.layerId, {
      sketchPrompt: $("layerSketchPrompt").value.trim(),
      renderPrompt: $("layerRenderPrompt").value.trim()
    });
    showToast(`تم ربط البرومبتات بالطبقة (${info.name}) بنجاح ✦`, "success");
  });

  async function runLayerGen(mode) {
    const info = getActiveLayerInfo();
    if (!info) return showToast("اختر طبقة داخل Photoshop أولاً.", "error");
    const prompt =
      mode === "sketch"
        ? $("layerSketchPrompt").value.trim()
        : $("layerRenderPrompt").value.trim();
    if (!prompt) return showToast("اكتب برومبت الطبقة أولاً.", "error");

    const btn = mode === "sketch" ? $("btnGenLayerSketch") : $("btnGenLayerRender");
    const originalText = btn.textContent;
    btn.disabled = true;
    btn.textContent = "جاري التوليد السحابي...";

    try {
      const canvasMeta = getCanvasMeta();
      const { base64Png, usedProvider } = await generateLayerImage(prompt, mode, canvasMeta);
      const prefix = mode === "sketch" ? "Sketch" : "Render";
      await placeBase64AsSmartObject(base64Png, `${prefix}_${info.name}`, mode === "sketch" ? "blue" : "yellowColor", {
        sketchPrompt: $("layerSketchPrompt").value.trim(),
        renderPrompt: $("layerRenderPrompt").value.trim()
      });
      showToast(`تم توليد وإدراج الطبقة عبر ${usedProvider} كـ Smart Object ✦`, "success");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      btn.disabled = false;
      btn.textContent = originalText;
    }
  }

  $("btnGenLayerSketch").addEventListener("click", () => runLayerGen("sketch"));
  $("btnGenLayerRender").addEventListener("click", () => runLayerGen("render"));

  subscribeLayerSelection(() => {
    refreshCanvasBadge();
    syncActiveLayerUI();
  });
}

/* ==================== تبويب خزنة API ==================== */
async function renderVaultUI() {
  const vault = await loadVault();
  $("githubRepoInput").value = vault.settings.githubRepo || "Dev-saged/AyaForge-AI";

  const archSelect = $("roleArchitectKey");
  const visSelect = $("roleVisionKey");
  archSelect.innerHTML = "";
  visSelect.innerHTML = "";

  const textKeys = vault.keys.filter((k) => PROVIDER_META[k.provider]?.supportsText);
  const visKeys = vault.keys.filter((k) => PROVIDER_META[k.provider]?.supportsVision);

  if (!textKeys.length) {
    archSelect.innerHTML = `<option value="">— أضف مفتاح Gemini / OpenAI / OpenRouter —</option>`;
  } else {
    textKeys.forEach((k) => {
      const opt = document.createElement("option");
      opt.value = k.id;
      opt.textContent = `${k.alias} (${PROVIDER_META[k.provider].name})`;
      if (k.id === vault.routing.architectId) opt.selected = true;
      archSelect.appendChild(opt);
    });
  }

  if (!visKeys.length) {
    visSelect.innerHTML = `<option value="">— أضف مفتاح Gemini / OpenAI / Fal.ai —</option>`;
  } else {
    visKeys.forEach((k) => {
      const opt = document.createElement("option");
      opt.value = k.id;
      opt.textContent = `${k.alias} (${PROVIDER_META[k.provider].name})`;
      if (k.id === vault.routing.visionId) opt.selected = true;
      visSelect.appendChild(opt);
    });
  }

  const list = $("savedKeysList");
  if (!vault.keys.length) {
    list.innerHTML = `<div class="empty-hint">لا توجد مفاتيح محفوظة بعد.</div>`;
    return;
  }

  list.innerHTML = "";
  vault.keys.forEach((entry) => {
    const meta = PROVIDER_META[entry.provider] || { name: entry.provider };
    const card = document.createElement("div");
    card.className = "key-item";
    card.innerHTML = `
      <div class="key-item-header">
        <strong>${entry.alias}</strong>
        <span class="item-badge">${meta.name}</span>
      </div>
      <div class="item-sub" style="margin-bottom:7px;">${maskApiKey(entry.apiKey)}</div>
      <div class="row-gap">
        <button class="btn-outline-3d btn-sm flex-1" data-test-id="${entry.id}">اختبار الاتصال</button>
        <button class="btn-danger-sm" data-del-id="${entry.id}">حذف</button>
      </div>
    `;

    card.querySelector("[data-test-id]").addEventListener("click", async (e) => {
      const b = e.target;
      b.textContent = "جاري الفحص...";
      const ok = await testApiKey(entry);
      b.textContent = ok ? "متصل ✓" : "فشل ✕";
      showToast(ok ? `المفتاح (${entry.alias}) يعمل بنجاح ✦` : `تعذر التحقق من المفتاح (${entry.alias}).`, ok ? "success" : "error");
    });

    card.querySelector("[data-del-id]").addEventListener("click", async () => {
      await removeApiKey(entry.id);
      await renderVaultUI();
      showToast("تم حذف المفتاح من الخزنة.", "info");
    });

    list.appendChild(card);
  });
}

function initVault() {
  const providerSelect = $("providerSelect");
  const updateGuide = () => {
    const meta = PROVIDER_META[providerSelect.value] || PROVIDER_META.gemini;
    $("providerGuideBox").innerHTML = meta.guide;
  };
  providerSelect.addEventListener("change", updateGuide);
  updateGuide();

  $("btnOpenProviderPortal").addEventListener("click", () => {
    openProviderPortal(providerSelect.value);
  });

  $("btnSaveKey").addEventListener("click", async () => {
    try {
      await addApiKey({
        provider: providerSelect.value,
        alias: $("keyAlias").value,
        apiKey: $("apiKeyInput").value
      });
      $("keyAlias").value = "";
      $("apiKeyInput").value = "";
      await renderVaultUI();
      showToast("تم حفظ وتشفير المفتاح في الخزنة بنجاح ✦", "success");
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  $("btnSaveRouting").addEventListener("click", async () => {
    await updateRouting($("roleArchitectKey").value, $("roleVisionKey").value);
    showToast("تم حفظ توزيع المهام بين المزودين بنجاح ✦", "success");
  });
}

/* ==================== تبويب الإعدادات والتحديثات ==================== */
function initSettingsAndUpdates() {
  $("appVersionBadge").textContent = `v${CURRENT_VERSION}`;

  $("btnOpenGithub").addEventListener("click", async () => {
    const repo = $("githubRepoInput").value.trim() || "Dev-saged/AyaForge-AI";
    openExternalUrl(`https://github.com/${repo}`);
  });

  $("btnCheckUpdate").addEventListener("click", async () => {
    const repo = $("githubRepoInput").value.trim() || "Dev-saged/AyaForge-AI";
    await updateGithubRepo(repo);

    const btn = $("btnCheckUpdate");
    btn.disabled = true;
    btn.textContent = "جاري الفحص عبر GitHub...";
    try {
      const info = await checkForUpdates(repo);
      state.latestUpdate = info;
      const notesBox = $("releaseNotesBox");
      notesBox.style.display = "block";
      notesBox.textContent = info.notes;

      if (info.hasUpdate) {
        $("updateStatusText").innerHTML = `تحديث جديد متاح: <b style="color:#46d39a;">v${info.latestVersion}</b> (الحالي v${CURRENT_VERSION})`;
        $("updateDownloadRow").style.display = "flex";
        showToast(`يتوفر إصدار جديد v${info.latestVersion} جاهز للتحميل ✦`, "success");
      } else {
        $("updateStatusText").innerHTML = `أنت تستخدم أحدث إصدار بالفعل (<b>v${CURRENT_VERSION}</b>).`;
        $("updateDownloadRow").style.display = "flex";
        showToast("أنت على أحدث إصدار من AyaForge AI.", "info");
      }
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      btn.disabled = false;
      btn.textContent = "فحص التحديثات الآن";
    }
  });

  $("btnDownloadExe").addEventListener("click", () => {
    if (state.latestUpdate?.exeUrl) openDownloadUrl(state.latestUpdate.exeUrl);
  });

  $("btnDownloadCcx").addEventListener("click", () => {
    if (state.latestUpdate?.ccxUrl) openDownloadUrl(state.latestUpdate.ccxUrl);
  });
}

/* ==================== الإقلاع ==================== */
async function bootstrap() {
  initDedication();
  initTabs();
  initArchitect();
  initInspector();
  initVault();
  initSettingsAndUpdates();
  refreshCanvasBadge();
  syncActiveLayerUI();
  await renderVaultUI();
}

bootstrap();
