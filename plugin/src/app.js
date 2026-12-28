const { DESIGN_PRESETS, getPresetById } = require("./core/presets");
const {
  PROVIDER_META,
  loadVault,
  addApiKey,
  removeApiKey,
  updateRouting,
  updateSettings,
  maskApiKey,
  openExternalUrl,
  openProviderPortal,
  saveLayerPromptEntry,
  getLayerPromptEntry
} = require("./storage/vault");

const {
  generateCampaignBlueprint,
  generateLayerImage,
  testApiKey
} = require("./core/orchestrator");

const {
  getCanvasMeta,
  getActiveLayerInfo,
  buildCampaignStructure,
  placeSmartArtwork,
  toggleMasterSketchVisibility,
  subscribeLayerSelection
} = require("./photoshop/layers");

const {
  CURRENT_VERSION,
  checkForUpdates,
  openDownloadUrl
} = require("./core/updater");

const state = {
  selectedPresetId: DESIGN_PRESETS[0].id,
  blueprint: null,
  createdRecords: [],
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
  }, 5000);
}

function setProgress(visible, text = "", pct = 0) {
  const wrap = $("progressWrap");
  if (!visible) {
    wrap.classList.remove("show");
    return;
  }
  wrap.classList.add("show");
  $("progressText").textContent = text;
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  $("progressPct").textContent = `${clamped}%`;
  $("progressFill").style.width = `${clamped}%`;
}

/* ==================== التنقل وشاشة الإهداء ==================== */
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

function initDedication() {
  const splash = $("dedicationSplash");
  $("btnEnterStudio").addEventListener("click", () => splash.classList.add("hidden"));
  $("btnShowDedication").addEventListener("click", () => splash.classList.remove("hidden"));
}

function refreshCanvasBadge() {
  const badge = $("canvasSizeBadge");
  try {
    const meta = getCanvasMeta();
    badge.textContent = `${meta.width}×${meta.height} px`;
  } catch {
    badge.textContent = "افتح ملف Photoshop";
  }
}

/* ==================== شبكة الأنماط السريعة (Presets) ==================== */
function renderPresetsGrid() {
  const grid = $("presetsGrid");
  grid.innerHTML = "";
  DESIGN_PRESETS.forEach((preset) => {
    const card = document.createElement("div");
    card.className = `preset-card ${preset.id === state.selectedPresetId ? "active" : ""}`;
    card.innerHTML = `
      <span class="preset-title">${preset.title}</span>
      <span class="preset-sub">${preset.subtitle}</span>
    `;
    card.addEventListener("click", () => {
      state.selectedPresetId = preset.id;
      renderPresetsGrid();
      showToast(`تم تفعيل نمط: ${preset.title} (الخط المقترح: ${preset.recommendedFont})`, "info");
    });
    grid.appendChild(card);
  });
}

/* ==================== عرض الهوية البصرية وخريطة الطبقات ==================== */
function renderBrandDNA() {
  const card = $("brandDnaCard");
  if (!state.blueprint || !state.blueprint.brandDNA) {
    card.style.display = "none";
    return;
  }
  const dna = state.blueprint.brandDNA;
  card.style.display = "block";
  $("dnaFontBadge").textContent = dna.recommendedArabicFont || "Cairo";
  $("creativeBriefBox").textContent =
    state.blueprint.creativeBriefArabic || "تم تحليل الفكرة وتصميم هوية بصرية متكاملة.";
  $("dnaLightingText").textContent = `الإضاءة والمزاج: ${dna.lighting || dna.mood || "إضاءة استوديو فخمة"}`;

  const swatches = $("dnaSwatches");
  swatches.innerHTML = "";
  const colors = [
    { label: "أساسي", hex: dna.primaryHex || "#0F4C81" },
    { label: "ثانوي", hex: dna.secondaryHex || "#F5FAFF" },
    { label: "ذهبي/بارز", hex: dna.accentHex || "#E6BE4C" }
  ];
  colors.forEach((c) => {
    const el = document.createElement("div");
    el.className = "swatch-item";
    el.innerHTML = `<span class="swatch-dot" style="background:${c.hex};"></span><span>${c.label} (${c.hex})</span>`;
    swatches.appendChild(el);
  });
}

function getKindMeta(kind) {
  switch (kind) {
    case "background":
      return { label: "خلفية", badgeClass: "", cardClass: "" };
    case "subject":
      return { label: "شخصية/عنصر مفرّغ", badgeClass: "green", cardClass: "kind-subject" };
    case "icon":
      return { label: "أيقونة 3D مفرّغة", badgeClass: "purple", cardClass: "kind-cta" };
    case "text":
      return { label: "نص عربي أصلي", badgeClass: "cyan", cardClass: "kind-text" };
    case "cta":
      return { label: "زر حجز CTA", badgeClass: "purple", cardClass: "kind-cta" };
    default:
      return { label: "مؤثرات VFX", badgeClass: "", cardClass: "" };
  }
}

function renderBlueprintPreview() {
  const container = $("blueprintPreview");
  const btnOnly = $("btnBuildStructureOnly");
  const btnFull = $("btnBuildFullCampaign");

  if (!state.blueprint || !state.blueprint.layers || !state.blueprint.layers.length) {
    container.innerHTML = `<div class="empty-hint">اكتب فكرتك واضغط «تحليل وهندسة البوستر» لعرض خريطة الطبقات هنا.</div>`;
    btnOnly.disabled = true;
    btnFull.disabled = true;
    return;
  }

  btnOnly.disabled = false;
  btnFull.disabled = false;
  container.innerHTML = "";

  state.blueprint.layers.forEach((layer, idx) => {
    const km = getKindMeta(layer.kind);
    const isTextLike = layer.kind === "text" || layer.kind === "cta";
    const loc = layer.layout
      ? `X:${layer.layout.xPct}% Y:${layer.layout.yPct}% (${layer.layout.widthPct}%×${layer.layout.heightPct}%)`
      : "100%";

    const previewText = isTextLike
      ? `<b>النص العربي:</b> ${layer.arabicText || ""}`
      : `<b>البرومبت:</b> ${(layer.renderPrompt || layer.sketchPrompt || "").slice(0, 105)}...`;

    const el = document.createElement("div");
    el.className = `blueprint-item ${km.cardClass}`;
    el.innerHTML = `
      <div class="blueprint-item-header">
        <strong>${idx + 1}. ${layer.name}</strong>
        <div class="row-gap">
          <span class="item-badge ${km.badgeClass}">${km.label}</span>
          <button class="btn-danger-sm" data-del-idx="${idx}">حذف</button>
        </div>
      </div>
      <div class="item-sub" style="margin-bottom:5px;">${previewText}</div>
      <div class="row-gap" style="justify-content:space-between;">
        <span class="item-sub" style="font-size:10px;">الموقع: ${loc}</span>
        ${
          !isTextLike
            ? `<button class="btn-outline-3d btn-sm" data-gen-single="${idx}">توليد هذه الطبقة فقط</button>`
            : `<span class="item-badge cyan">خط ${state.blueprint.brandDNA?.recommendedArabicFont || "Cairo"}</span>`
        }
      </div>
    `;

    el.querySelector("[data-del-idx]").addEventListener("click", () => {
      state.blueprint.layers.splice(idx, 1);
      renderBlueprintPreview();
    });

    const singleBtn = el.querySelector("[data-gen-single]");
    if (singleBtn) {
      singleBtn.addEventListener("click", () => generateSingleBlueprintLayer(idx, singleBtn));
    }

    container.appendChild(el);
  });
}

async function generateSingleBlueprintLayer(idx, buttonEl) {
  const item = state.blueprint?.layers?.[idx];
  if (!item) return;
  let canvasMeta;
  try {
    canvasMeta = getCanvasMeta();
  } catch (err) {
    return showToast(err.message, "error");
  }

  const orig = buttonEl.textContent;
  buttonEl.disabled = true;
  buttonEl.textContent = "جاري التوليد...";

  try {
    const autoCutout = $("chkAutoCutout").checked && Boolean(item.cutout);
    const { base64Png, hasNativeAlpha, usedProvider } = await generateLayerImage({
      prompt: item.renderPrompt || item.sketchPrompt,
      mode: "render",
      canvasMeta,
      layout: item.layout,
      brandDNA: state.blueprint.brandDNA,
      needsCutout: autoCutout
    });

    const record = state.createdRecords.find((r) => r.item.name === item.name);
    await placeSmartArtwork({
      base64Png,
      layerName: `${String(item.order || idx + 1).padStart(2, "0")}_${item.name}`,
      colorTag: item.colorTag,
      layout: item.layout,
      isBackground: item.kind === "background",
      applyCutout: autoCutout && !hasNativeAlpha,
      targetLayerId: record?.layerId || null,
      promptData: {
        kind: item.kind,
        sketchPrompt: item.sketchPrompt,
        renderPrompt: item.renderPrompt,
        brandDNA: state.blueprint.brandDNA,
        layout: item.layout,
        cutout: autoCutout
      }
    });
    showToast(`تم توليد وتركيب (${item.name}) عبر ${usedProvider} ✦`, "success");
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    buttonEl.disabled = false;
    buttonEl.textContent = orig;
  }
}

/* ==================== منطق تبويب المعماري ==================== */
function initArchitect() {
  renderPresetsGrid();

  document.querySelectorAll(".seq-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      const input = $("ideaInput");
      const tag = chip.getAttribute("data-tag");
      input.value = `${input.value}${input.value && !input.value.endsWith(" ") ? " " : ""}${tag}`;
      input.focus();
    });
  });

  $("btnFillExample").addEventListener("click", () => {
    const preset = getPresetById(state.selectedPresetId);
    $("ideaInput").value = preset.exampleIdea;
    showToast(`تم إدراج مثال جاهز لنمط: ${preset.title}`, "info");
  });

  $("btnAddManualLayer").addEventListener("click", () => {
    if (!state.blueprint) {
      state.blueprint = {
        projectTitle: "AyaForge Custom Poster",
        brandDNA: { recommendedArabicFont: "Cairo", primaryHex: "#0F4C81", accentHex: "#E6BE4C" },
        layers: []
      };
    }
    const nextOrder = state.blueprint.layers.length + 1;
    state.blueprint.layers.push({
      order: nextOrder,
      kind: "icon",
      group: "03_3D_Icons_VFX",
      name: `Custom_Element_${nextOrder}`,
      colorTag: "violet",
      cutout: true,
      layout: { xPct: 10, yPct: 10, widthPct: 30, heightPct: 30, align: "center" },
      sketchPrompt: "Clean line-art accent element isolated on white background",
      renderPrompt: "Luxury 3D glossy accent element matching the brand identity"
    });
    renderBrandDNA();
    renderBlueprintPreview();
  });

  $("btnAnalyze").addEventListener("click", async () => {
    const idea = $("ideaInput").value.trim();
    if (!idea) return showToast("اكتب فكرتك أولاً (أو اضغط «مثال جاهز»).", "error");

    let canvasMeta;
    try {
      canvasMeta = getCanvasMeta();
    } catch (err) {
      return showToast(err.message, "error");
    }

    const btn = $("btnAnalyze");
    btn.disabled = true;
    btn.textContent = "جاري تشغيل المدير الإبداعي وهندسة الطبقات...";
    setProgress(true, "تحليل الفكرة وتوليد الهوية البصرية والنصوص العربية...", 35);

    try {
      const fontPref = $("arabicFontSelect").value;
      const { blueprint, usedProvider } = await generateCampaignBlueprint(
        idea,
        state.selectedPresetId,
        fontPref,
        canvasMeta
      );
      state.blueprint = blueprint;
      state.createdRecords = [];
      renderBrandDNA();
      renderBlueprintPreview();
      setProgress(true, "اكتملت هندسة التصميم بنجاح!", 100);
      setTimeout(() => setProgress(false), 1200);
      showToast(`تم بناء خطة إبداعية (${blueprint.layers.length} طبقات + هوية بصرية) عبر ${usedProvider} ✦`, "success");
    } catch (err) {
      setProgress(false);
      showToast(err.message, "error");
    } finally {
      btn.disabled = false;
      btn.textContent = "✦ تحليل وهندسة البوستر بالذكاء الاصطناعي";
    }
  });

  $("btnBuildStructureOnly").addEventListener("click", async () => {
    if (!state.blueprint) return;
    try {
      state.createdRecords = await buildCampaignStructure(state.blueprint);
      showToast(`تم بناء ${state.createdRecords.length} طبقة منظمة (مع النصوص العربية والأزرار) في Photoshop ✦`, "success");
      syncActiveLayerUI();
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  $("btnBuildFullCampaign").addEventListener("click", async () => {
    if (!state.blueprint) return;
    const btn = $("btnBuildFullCampaign");
    btn.disabled = true;

    try {
      const canvasMeta = getCanvasMeta();
      const doSketch = $("chkMasterSketch").checked;
      const doCutout = $("chkAutoCutout").checked;
      const imageLayers = state.blueprint.layers.filter((l) => l.kind !== "text" && l.kind !== "cta");
      const totalSteps = imageLayers.length + (doSketch ? 2 : 1);
      let currentStep = 0;

      // 1. بناء هيكل المجموعات والنصوص العربية الأصلية وأزرار CTA
      currentStep++;
      setProgress(true, "1/ بناء المجموعات والنصوص العربية الأصلية وأزرار CTA...", (currentStep / totalSteps) * 100);
      state.createdRecords = await buildCampaignStructure(state.blueprint);

      // 2. توليد وتركيب وتفريغ كل طبقة مصورة في مكانها الصحيح
      for (const item of imageLayers) {
        currentStep++;
        setProgress(
          true,
          `جاري توليد وتركيب: ${item.name}...`,
          (currentStep / totalSteps) * 100
        );
        const needCut = doCutout && Boolean(item.cutout);
        const { base64Png, hasNativeAlpha } = await generateLayerImage({
          prompt: item.renderPrompt || item.sketchPrompt,
          mode: "render",
          canvasMeta,
          layout: item.layout,
          brandDNA: state.blueprint.brandDNA,
          needsCutout: needCut
        });

        const rec = state.createdRecords.find((r) => r.item.name === item.name);
        await placeSmartArtwork({
          base64Png,
          layerName: `${String(item.order || 1).padStart(2, "0")}_${item.name}`,
          colorTag: item.colorTag,
          layout: item.layout,
          isBackground: item.kind === "background",
          applyCutout: needCut && !hasNativeAlpha,
          targetLayerId: rec?.layerId || null,
          promptData: {
            kind: item.kind,
            sketchPrompt: item.sketchPrompt,
            renderPrompt: item.renderPrompt,
            brandDNA: state.blueprint.brandDNA,
            layout: item.layout,
            cutout: needCut
          }
        });
      }

      // 3. توليد طبقة الاسكتش المرجعية في الأعلى (قابلة للإخفاء بضغطة زر)
      if (doSketch && state.blueprint.masterSketchPrompt) {
        currentStep++;
        setProgress(true, "توليد طبقة الاسكتش المرجعية للمطابقة...", (currentStep / totalSteps) * 100);
        const { base64Png } = await generateLayerImage({
          prompt: state.blueprint.masterSketchPrompt,
          mode: "master_sketch",
          canvasMeta,
          layout: { xPct: 0, yPct: 0, widthPct: 100, heightPct: 100 },
          brandDNA: state.blueprint.brandDNA,
          needsCutout: false
        });
        await placeSmartArtwork({
          base64Png,
          isMasterSketch: true,
          layout: { xPct: 0, yPct: 0, widthPct: 100, heightPct: 100 }
        });
      }

      setProgress(true, "اكتمل بناء التصميم الفخم بنجاح ✦", 100);
      setTimeout(() => setProgress(false), 1800);
      showToast("اكتمل التصميم بالكامل! اضغط «إخفاء الاسكتش» لمشاهدة النتيجة النهائية ✦", "success");
      syncActiveLayerUI();
    } catch (err) {
      setProgress(false);
      showToast(err.message, "error");
    } finally {
      btn.disabled = false;
    }
  });

  $("btnToggleMasterSketch").addEventListener("click", async () => {
    try {
      const visible = await toggleMasterSketchVisibility();
      showToast(
        visible ? "تم إظهار طبقة الاسكتش المرجعية للمراجعة." : "تم إخفاء طبقة الاسكتش — يظهر التصميم النهائي الفخم ✦",
        "success"
      );
    } catch (err) {
      showToast(err.message, "error");
    }
  });
}

/* ==================== تبويب مفتّش الطبقات ==================== */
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
  $("chkLayerCutout").checked = Boolean(saved?.cutout);
}

function initInspector() {
  $("btnSyncLayer").addEventListener("click", () => {
    syncActiveLayerUI();
    showToast("تمت مزامنة بيانات الطبقة النشطة.", "info");
  });

  $("btnSaveLayerPrompts").addEventListener("click", () => {
    const info = getActiveLayerInfo();
    if (!info) return showToast("اختر طبقة داخل Photoshop أولاً.", "error");
    const existing = getLayerPromptEntry(info.docId, info.layerId) || {};
    saveLayerPromptEntry(info.docId, info.layerId, {
      ...existing,
      sketchPrompt: $("layerSketchPrompt").value.trim(),
      renderPrompt: $("layerRenderPrompt").value.trim(),
      cutout: $("chkLayerCutout").checked
    });
    showToast(`تم حفظ برومبتات الطبقة (${info.name}) بنجاح ✦`, "success");
  });

  async function runActiveLayerGen(mode) {
    const info = getActiveLayerInfo();
    if (!info) return showToast("اختر طبقة داخل Photoshop أولاً.", "error");
    const prompt =
      mode === "sketch"
        ? $("layerSketchPrompt").value.trim()
        : $("layerRenderPrompt").value.trim();
    if (!prompt) return showToast("اكتب برومبت الطبقة أولاً.", "error");

    const btn = mode === "sketch" ? $("btnGenLayerSketch") : $("btnGenLayerRender");
    const orig = btn.textContent;
    btn.disabled = true;
    btn.textContent = "جاري التوليد...";

    try {
      const canvasMeta = getCanvasMeta();
      const saved = getLayerPromptEntry(info.docId, info.layerId) || {};
      const needCut = mode === "render" && $("chkLayerCutout").checked;
      const { base64Png, hasNativeAlpha, usedProvider } = await generateLayerImage({
        prompt,
        mode,
        canvasMeta,
        layout: saved.layout || null,
        brandDNA: saved.brandDNA || state.blueprint?.brandDNA || null,
        needsCutout: needCut
      });

      const prefix = mode === "sketch" ? "Sketch" : "Render";
      await placeSmartArtwork({
        base64Png,
        layerName: `${prefix}_${info.name}`,
        colorTag: mode === "sketch" ? "blue" : "green",
        layout: saved.layout || null,
        isBackground: saved.kind === "background",
        applyCutout: needCut && !hasNativeAlpha,
        targetLayerId: info.layerId,
        promptData: {
          ...saved,
          sketchPrompt: $("layerSketchPrompt").value.trim(),
          renderPrompt: $("layerRenderPrompt").value.trim(),
          cutout: $("chkLayerCutout").checked
        }
      });
      showToast(`تم توليد وتركيب الطبقة عبر ${usedProvider} كـ Smart Object ✦`, "success");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      btn.disabled = false;
      btn.textContent = orig;
    }
  }

  $("btnGenLayerSketch").addEventListener("click", () => runActiveLayerGen("sketch"));
  $("btnGenLayerRender").addEventListener("click", () => runActiveLayerGen("render"));

  subscribeLayerSelection(() => {
    refreshCanvasBadge();
    syncActiveLayerUI();
  });
}

/* ==================== تبويب خزنة API ==================== */
async function renderVaultUI() {
  const vault = await loadVault();
  $("githubRepoInput").value = vault.settings.githubRepo || "Dev-saged/AyaForge-AI";
  $("chkAutoCutout").checked = vault.settings.autoCutout !== false;
  $("chkMasterSketch").checked = vault.settings.generateMasterSketch !== false;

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
      showToast(ok ? `المفتاح (${entry.alias}) متصل ويعمل بنجاح ✦` : `تعذر التحقق من المفتاح (${entry.alias}).`, ok ? "success" : "error");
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
      showToast("تم حفظ وتشفير المفتاح بنجاح ✦", "success");
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  $("btnSaveRouting").addEventListener("click", async () => {
    await updateRouting($("roleArchitectKey").value, $("roleVisionKey").value);
    showToast("تم حفظ توزيع المهام بين المزودين بنجاح ✦", "success");
  });
}

/* ==================== الإعدادات والتحديثات ==================== */
function initSettingsAndUpdates() {
  $("appVersionBadge").textContent = `v${CURRENT_VERSION}`;

  $("chkAutoCutout").addEventListener("change", () => {
    updateSettings({ autoCutout: $("chkAutoCutout").checked });
  });
  $("chkMasterSketch").addEventListener("change", () => {
    updateSettings({ generateMasterSketch: $("chkMasterSketch").checked });
  });

  $("btnOpenGithub").addEventListener("click", () => {
    const repo = $("githubRepoInput").value.trim() || "Dev-saged/AyaForge-AI";
    openExternalUrl(`https://github.com/${repo}`);
  });

  $("btnCheckUpdate").addEventListener("click", async () => {
    const repo = $("githubRepoInput").value.trim() || "Dev-saged/AyaForge-AI";
    await updateSettings({ githubRepo: repo });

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
        $("updateStatusText").innerHTML = `تحديث جديد متاح: <b style="color:#42d69c;">v${info.latestVersion}</b> (الحالي v${CURRENT_VERSION})`;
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
