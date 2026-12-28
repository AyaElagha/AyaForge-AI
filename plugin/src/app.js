const { storage } = require("uxp");
const { DESIGN_PRESETS, getPresetById } = require("./core/presets");
const { jobQueue } = require("./core/jobQueue");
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
  placeBrandLogo,
  toggleMasterSketchVisibility,
  subscribeLayerSelection
} = require("./photoshop/layers");

const {
  CURRENT_VERSION,
  checkForUpdates,
  openDownloadUrl
} = require("./core/updater");

const fs = storage.localFileSystem;

const state = {
  selectedPresetId: DESIGN_PRESETS[0].id,
  blueprint: null,
  createdRecords: [],
  activeLayer: null,
  latestUpdate: null,
  clientLogo: null,       // { name, base64, mimeType }
  referenceImages: []     // [{ name, base64, mimeType }]
};

const $ = (id) => document.getElementById(id);

function showToast(message, type = "info") {
  const bar = $("toastBar");
  bar.textContent = message;
  bar.className = `toast-bar show ${type}`;
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => {
    bar.className = "toast-bar";
  }, 5200);
}

function updateCostBadge() {
  $("sessionCostBadge").textContent = jobQueue.getEstimatedCostFormatted();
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

async function readUxpFileAsBase64(fileEntry) {
  const buf = await fileEntry.read({ format: storage.formats.binary });
  const bytes = new Uint8Array(buf);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
  }
  const lower = (fileEntry.name || "").toLowerCase();
  const mimeType = lower.endsWith(".jpg") || lower.endsWith(".jpeg") ? "image/jpeg" : "image/png";
  return { name: fileEntry.name, base64: btoa(binary), mimeType };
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
  $("btnCancelJob").addEventListener("click", () => {
    jobQueue.cancel();
    setProgress(false);
    showToast("تم إيقاف المهمة الحالية فوراً.", "error");
  });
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

/* ==================== الشعار والصور المرجعية ==================== */
function renderAttachedAssets() {
  const row = $("attachedAssetsRow");
  row.innerHTML = "";
  if (state.clientLogo) {
    const pill = document.createElement("span");
    pill.className = "asset-pill";
    pill.innerHTML = `<span>شعار: ${state.clientLogo.name.slice(0, 16)}</span><button data-rm="logo">✕</button>`;
    pill.querySelector("button").addEventListener("click", () => {
      state.clientLogo = null;
      renderAttachedAssets();
    });
    row.appendChild(pill);
  }
  state.referenceImages.forEach((ref, i) => {
    const pill = document.createElement("span");
    pill.className = "asset-pill";
    pill.innerHTML = `<span>مرجع ${i + 1}: ${ref.name.slice(0, 14)}</span><button data-rm-ref="${i}">✕</button>`;
    pill.querySelector("button").addEventListener("click", () => {
      state.referenceImages.splice(i, 1);
      renderAttachedAssets();
    });
    row.appendChild(pill);
  });
}

function initAssetPickers() {
  $("btnPickLogo").addEventListener("click", async () => {
    try {
      const file = await fs.getFileForOpening({ types: ["png", "jpg", "jpeg"] });
      if (!file) return;
      state.clientLogo = await readUxpFileAsBase64(file);
      renderAttachedAssets();
      showToast(`تم إرفاق شعار العميل (${state.clientLogo.name}) بنجاح ✦`, "success");
    } catch (err) {
      showToast(`تعذر قراءة الشعار: ${err.message}`, "error");
    }
  });

  $("btnPickRefs").addEventListener("click", async () => {
    try {
      const files = await fs.getFileForOpening({ types: ["png", "jpg", "jpeg"], allowMultiple: true });
      if (!files) return;
      const list = Array.isArray(files) ? files : [files];
      for (const f of list) {
        if (state.referenceImages.length >= 3) break;
        state.referenceImages.push(await readUxpFileAsBase64(f));
      }
      renderAttachedAssets();
      showToast(`تم إرفاق ${state.referenceImages.length} صورة مرجعية للهوية ✦`, "success");
    } catch (err) {
      showToast(`تعذر قراءة الصور المرجعية: ${err.message}`, "error");
    }
  });
}

/* ==================== شبكة الأنماط السريعة ==================== */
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

/* ==================== الهوية البصرية وخريطة الطبقات ==================== */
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
  $("dnaLightingText").textContent = `الإضاءة والمزاج: ${dna.lighting || dna.mood}`;

  const swatches = $("dnaSwatches");
  swatches.innerHTML = "";
  [
    { label: "أساسي", hex: dna.primaryHex },
    { label: "ثانوي", hex: dna.secondaryHex },
    { label: "ذهبي/بارز", hex: dna.accentHex }
  ].forEach((c) => {
    const el = document.createElement("div");
    el.className = "swatch-item";
    el.innerHTML = `<span class="swatch-dot" style="background:${c.hex};"></span><span>${c.label} (${c.hex})</span>`;
    swatches.appendChild(el);
  });
}

function getKindMeta(kind) {
  switch (kind) {
    case "background": return { label: "خلفية", badgeClass: "", cardClass: "" };
    case "subject": return { label: "شخصية مفرّغة", badgeClass: "green", cardClass: "kind-subject" };
    case "icon": return { label: "أيقونة 3D", badgeClass: "purple", cardClass: "kind-cta" };
    case "text": return { label: "صندوق نص عربي", badgeClass: "cyan", cardClass: "kind-text" };
    case "cta": return { label: "زر حجز CTA", badgeClass: "purple", cardClass: "kind-cta" };
    default: return { label: "مؤثرات VFX", badgeClass: "", cardClass: "" };
  }
}

function renderBlueprintPreview() {
  const container = $("blueprintPreview");
  const btnOnly = $("btnBuildStructureOnly");
  const btnFull = $("btnBuildFullCampaign");
  const btnResume = $("btnResumeFailed");

  if (!state.blueprint || !state.blueprint.layers || !state.blueprint.layers.length) {
    container.innerHTML = `<div class="empty-hint">اكتب فكرتك واضغط «تحليل وهندسة البوستر» لعرض خريطة الطبقات.</div>`;
    btnOnly.disabled = true;
    btnFull.disabled = true;
    btnResume.style.display = "none";
    return;
  }

  btnOnly.disabled = false;
  btnFull.disabled = false;
  const hasFailed = state.blueprint.layers.some((l) => l.status === "failed");
  btnResume.style.display = hasFailed ? "block" : "none";

  container.innerHTML = "";
  state.blueprint.layers.forEach((layer, idx) => {
    const km = getKindMeta(layer.kind);
    const isTextLike = layer.kind === "text" || layer.kind === "cta";
    const loc = `X:${layer.layout.xPct}% Y:${layer.layout.yPct}% (${layer.layout.widthPct}%×${layer.layout.heightPct}%)`;
    const statusBadge =
      layer.status === "done"
        ? `<span class="item-badge green">مكتمل ✓</span>`
        : layer.status === "failed"
          ? `<span class="item-badge red">فشل ✕</span>`
          : "";

    const previewText = isTextLike
      ? `<b>النص العربي:</b> ${layer.arabicText || ""}`
      : `<b>البرومبت:</b> ${(layer.renderPrompt || layer.sketchPrompt || "").slice(0, 100)}...`;

    const el = document.createElement("div");
    el.className = `blueprint-item ${km.cardClass} ${layer.status === "failed" ? "status-failed" : layer.status === "done" ? "status-done" : ""}`;
    el.innerHTML = `
      <div class="blueprint-item-header">
        <strong>${idx + 1}. ${layer.name}</strong>
        <div class="row-gap">
          ${statusBadge}
          <span class="item-badge ${km.badgeClass}">${km.label}</span>
          <button class="btn-danger-sm" data-del-idx="${idx}">حذف</button>
        </div>
      </div>
      <div class="item-sub" style="margin-bottom:5px;">${previewText}</div>
      <div class="row-gap" style="justify-content:space-between;">
        <span class="item-sub" style="font-size:10px;">الموقع: ${loc}</span>
        ${
          !isTextLike
            ? `<button class="btn-outline-3d btn-sm" data-gen-single="${idx}">توليد هذه الطبقة</button>`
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
      singleBtn.addEventListener("click", () => generateSingleLayer(idx, singleBtn));
    }
    container.appendChild(el);
  });
}

async function generateSingleLayer(idx, buttonEl) {
  const item = state.blueprint?.layers?.[idx];
  if (!item) return;
  let canvasMeta;
  try {
    canvasMeta = getCanvasMeta();
  } catch (err) {
    return showToast(err.message, "error");
  }

  jobQueue.startSession();
  const orig = buttonEl.textContent;
  buttonEl.disabled = true;
  buttonEl.textContent = "جاري التوليد...";

  try {
    const quality = $("qualityModeSelect").value;
    const autoCutout = $("chkAutoCutout").checked && Boolean(item.cutout);
    const { base64Png, hasNativeAlpha, usedProvider } = await generateLayerImage({
      prompt: item.renderPrompt || item.sketchPrompt,
      mode: "render",
      canvasMeta,
      layout: item.layout,
      brandDNA: state.blueprint.brandDNA,
      needsCutout: autoCutout,
      quality
    });

    const record = state.createdRecords.find((r) => r.item.name === item.name);
    const placed = await placeSmartArtwork({
      base64Png,
      layerName: `${String(item.order || idx + 1).padStart(2, "0")}_${item.name}`,
      colorTag: item.colorTag,
      layout: item.layout,
      isBackground: item.kind === "background",
      applyCutout: autoCutout && !hasNativeAlpha,
      targetLayerId: record?.layerId || null,
      replaceTargetPlaceholder: Boolean(record?.layerId),
      promptData: {
        kind: item.kind,
        sketchPrompt: item.sketchPrompt,
        renderPrompt: item.renderPrompt,
        brandDNA: state.blueprint.brandDNA,
        layout: item.layout,
        cutout: autoCutout
      }
    });

    if (record) record.layerId = placed.layerId;
    item.status = "done";
    updateCostBadge();
    renderBlueprintPreview();

    const cutoutWarn = autoCutout && !hasNativeAlpha && !placed.cutoutApplied
      ? " (ملاحظة: تعذر التفريغ التلقائي، يمكنك تنقيح القناع يدوياً)"
      : "";
    showToast(`تم تركيب (${item.name}) عبر ${usedProvider} ✦${cutoutWarn}`, "success");
  } catch (err) {
    item.status = "failed";
    renderBlueprintPreview();
    showToast(err.message, "error");
  } finally {
    jobQueue.finishSession();
    buttonEl.disabled = false;
    buttonEl.textContent = orig;
  }
}

async function runCampaignGeneration({ onlyFailed = false } = {}) {
  if (!state.blueprint) return;
  const btn = $("btnBuildFullCampaign");
  btn.disabled = true;
  jobQueue.startSession();

  try {
    const canvasMeta = getCanvasMeta();
    const doSketch = $("chkMasterSketch").checked;
    const doCutout = $("chkAutoCutout").checked;
    const doScrim = $("chkTextScrim").checked;
    const quality = $("qualityModeSelect").value;

    const imageLayers = state.blueprint.layers.filter(
      (l) => l.kind !== "text" && l.kind !== "cta" && (!onlyFailed || l.status === "failed")
    );
    const totalSteps = imageLayers.length + (onlyFailed ? 0 : 1) + (doSketch && !onlyFailed ? 1 : 0) + (state.clientLogo && !onlyFailed ? 1 : 0);
    let currentStep = 0;

    if (!onlyFailed) {
      currentStep++;
      setProgress(true, "بناء الهيكل والنصوص العربية الأصلية والـ Scrim...", (currentStep / Math.max(1, totalSteps)) * 100);
      state.createdRecords = await buildCampaignStructure(state.blueprint, { addScrim: doScrim });
    }

    for (const item of imageLayers) {
      if (jobQueue.isCancelled()) throw new Error("تم إلغاء العملية.");
      currentStep++;
      setProgress(true, `جاري توليد وتركيب: ${item.name}...`, (currentStep / Math.max(1, totalSteps)) * 100);

      try {
        const needCut = doCutout && Boolean(item.cutout);
        const { base64Png, hasNativeAlpha } = await generateLayerImage({
          prompt: item.renderPrompt || item.sketchPrompt,
          mode: "render",
          canvasMeta,
          layout: item.layout,
          brandDNA: state.blueprint.brandDNA,
          needsCutout: needCut,
          quality
        });

        const rec = state.createdRecords.find((r) => r.item.name === item.name);
        const placed = await placeSmartArtwork({
          base64Png,
          layerName: `${String(item.order || 1).padStart(2, "0")}_${item.name}`,
          colorTag: item.colorTag,
          layout: item.layout,
          isBackground: item.kind === "background",
          applyCutout: needCut && !hasNativeAlpha,
          targetLayerId: rec?.layerId || null,
          replaceTargetPlaceholder: Boolean(rec?.layerId),
          promptData: {
            kind: item.kind,
            sketchPrompt: item.sketchPrompt,
            renderPrompt: item.renderPrompt,
            brandDNA: state.blueprint.brandDNA,
            layout: item.layout,
            cutout: needCut
          }
        });
        if (rec) rec.layerId = placed.layerId;
        item.status = "done";
        updateCostBadge();
      } catch (layerErr) {
        if (jobQueue.isCancelled()) throw layerErr;
        item.status = "failed";
        showToast(`فشلت طبقة ${item.name} — يمكنك استئنافها لاحقاً: ${layerErr.message}`, "error");
      }
      renderBlueprintPreview();
    }

    if (state.clientLogo && !onlyFailed && !jobQueue.isCancelled()) {
      currentStep++;
      setProgress(true, "إدراج شعار العميل في الزاوية...", (currentStep / Math.max(1, totalSteps)) * 100);
      await placeBrandLogo(state.clientLogo.base64, "top-right");
    }

    if (doSketch && !onlyFailed && state.blueprint.masterSketchPrompt && !jobQueue.isCancelled()) {
      currentStep++;
      setProgress(true, "توليد طبقة الاسكتش المرجعية...", (currentStep / Math.max(1, totalSteps)) * 100);
      const { base64Png } = await generateLayerImage({
        prompt: state.blueprint.masterSketchPrompt,
        mode: "master_sketch",
        canvasMeta,
        layout: { xPct: 0, yPct: 0, widthPct: 100, heightPct: 100 },
        brandDNA: state.blueprint.brandDNA,
        needsCutout: false,
        quality: "draft"
      });
      await placeSmartArtwork({
        base64Png,
        isMasterSketch: true,
        layout: { xPct: 0, yPct: 0, widthPct: 100, heightPct: 100 }
      });
      updateCostBadge();
    }

    setProgress(true, "اكتمل بناء التصميم بنجاح ✦", 100);
    setTimeout(() => setProgress(false), 1600);
    showToast("اكتمل التصميم! اضغط «إخفاء / إظهار الاسكتش» لعرض النتيجة الفخمة ✦", "success");
    syncActiveLayerUI();
  } catch (err) {
    setProgress(false);
    showToast(err.message, "error");
  } finally {
    jobQueue.finishSession();
    btn.disabled = false;
  }
}

/* ==================== منطق تبويب المعماري ==================== */
function initArchitect() {
  renderPresetsGrid();
  initAssetPickers();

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
        brandDNA: { recommendedArabicFont: "Cairo", primaryHex: "#0F4C81", secondaryHex: "#F5FAFF", accentHex: "#E7BF4B" },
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
      layout: { xPct: 10, yPct: 10, widthPct: 28, heightPct: 28, align: "center" },
      sketchPrompt: "Clean line-art accent element isolated on white background",
      renderPrompt: "Luxury 3D glossy accent element matching the brand identity",
      status: "pending"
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

    jobQueue.startSession();
    const btn = $("btnAnalyze");
    btn.disabled = true;
    btn.textContent = "جاري تشغيل المدير الإبداعي...";
    setProgress(true, "تحليل الفكرة وفحص منع التداخل وبناء الهوية البصرية...", 40);

    try {
      const { blueprint, usedProvider } = await generateCampaignBlueprint({
        userIdea: idea,
        presetId: state.selectedPresetId,
        customFont: $("arabicFontSelect").value,
        canvasMeta,
        referenceImages: state.referenceImages
      });
      state.blueprint = blueprint;
      state.createdRecords = [];
      renderBrandDNA();
      renderBlueprintPreview();
      updateCostBadge();
      setProgress(true, "اكتملت هندسة التصميم بنجاح!", 100);
      setTimeout(() => setProgress(false), 1200);
      showToast(`تم بناء خطة إبداعية محمية ضد التداخل (${blueprint.layers.length} طبقات) عبر ${usedProvider} ✦`, "success");
    } catch (err) {
      setProgress(false);
      showToast(err.message, "error");
    } finally {
      jobQueue.finishSession();
      btn.disabled = false;
      btn.textContent = "✦ تحليل وهندسة البوستر بالذكاء الاصطناعي";
    }
  });

  $("btnBuildStructureOnly").addEventListener("click", async () => {
    if (!state.blueprint) return;
    try {
      state.createdRecords = await buildCampaignStructure(state.blueprint, {
        addScrim: $("chkTextScrim").checked
      });
      showToast(`تم بناء ${state.createdRecords.length} طبقة بخطوة Undo واحدة في Photoshop ✦`, "success");
      syncActiveLayerUI();
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  $("btnBuildFullCampaign").addEventListener("click", () => runCampaignGeneration({ onlyFailed: false }));
  $("btnResumeFailed").addEventListener("click", () => runCampaignGeneration({ onlyFailed: true }));

  $("btnToggleMasterSketch").addEventListener("click", async () => {
    try {
      const visible = await toggleMasterSketchVisibility();
      showToast(
        visible ? "تم إظهار طبقة الاسكتش المرجعية." : "تم إخفاء الاسكتش — يظهر التصميم النهائي الفخم ✦",
        "success"
      );
    } catch (err) {
      showToast(err.message, "error");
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
  $("chkLayerCutout").checked = Boolean(saved?.cutout);
}

function initInspector() {
  $("btnSyncLayer").addEventListener("click", () => {
    syncActiveLayerUI();
    showToast("تمت مزامنة الطبقة النشطة.", "info");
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
    showToast(`تم حفظ برومبتات الطبقة (${info.name}) ✦`, "success");
  });

  async function runActiveLayerGen(mode) {
    const info = getActiveLayerInfo();
    if (!info) return showToast("اختر طبقة داخل Photoshop أولاً.", "error");
    const prompt =
      mode === "sketch"
        ? $("layerSketchPrompt").value.trim()
        : $("layerRenderPrompt").value.trim();
    if (!prompt) return showToast("اكتب برومبت الطبقة أولاً.", "error");

    jobQueue.startSession();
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
        needsCutout: needCut,
        quality: mode === "render" ? "luxury" : "draft"
      });

      const prefix = mode === "sketch" ? "Sketch" : "HD";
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
      updateCostBadge();
      showToast(`تم ترقية وتركيب الطبقة عبر ${usedProvider} كـ Smart Object ✦`, "success");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      jobQueue.finishSession();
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
  $("chkTextScrim").checked = vault.settings.addTextScrim !== false;
  $("qualityModeSelect").value = vault.settings.qualityMode || "draft";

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
    visSelect.innerHTML = `<option value="">— أضف مفتاح Gemini / OpenAI / OpenRouter / Fal.ai —</option>`;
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

  $("btnOpenProviderPortal").addEventListener("click", () => openProviderPortal(providerSelect.value));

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
    showToast("تم حفظ توزيع المهام بين المزودين ✦", "success");
  });
}

/* ==================== الإعدادات والتحديثات ==================== */
function initSettingsAndUpdates() {
  $("appVersionBadge").textContent = `v${CURRENT_VERSION}`;

  $("chkAutoCutout").addEventListener("change", () => updateSettings({ autoCutout: $("chkAutoCutout").checked }));
  $("chkMasterSketch").addEventListener("change", () => updateSettings({ generateMasterSketch: $("chkMasterSketch").checked }));
  $("chkTextScrim").addEventListener("change", () => updateSettings({ addTextScrim: $("chkTextScrim").checked }));
  $("qualityModeSelect").addEventListener("change", () => updateSettings({ qualityMode: $("qualityModeSelect").value }));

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
        $("updateStatusText").innerHTML = `تحديث جديد متاح: <b style="color:#42d99e;">v${info.latestVersion}</b> (الحالي v${CURRENT_VERSION})`;
        $("updateDownloadRow").style.display = "flex";
        showToast(`يتوفر إصدار جديد v${info.latestVersion} ✦`, "success");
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
