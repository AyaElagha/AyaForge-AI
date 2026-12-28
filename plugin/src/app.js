const { storage } = require("uxp");
const { DESIGN_PRESETS, getPresetById } = require("./core/presets");
const { jobQueue } = require("./core/jobQueue");
const { adaptBlueprintForAspect } = require("./core/validator");
const { runSelfDiagnostics } = require("./core/diagnostics");
const { loadHistory, saveBlueprintToHistory, deleteHistoryEntry } = require("./storage/cache");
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
  loadBrandKits,
  saveBrandKit,
  deleteBrandKit,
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
  createNewSizedDocument,
  buildCampaignStructure,
  placeSmartArtwork,
  placeBrandLogo,
  applyCinematicFinishing,
  toggleMasterSketchVisibility,
  subscribeLayerSelection
} = require("./photoshop/layers");

const { CURRENT_VERSION, checkForUpdates, openDownloadUrl } = require("./core/updater");

const fs = storage.localFileSystem;

const state = {
  selectedPresetId: DESIGN_PRESETS[0].id,
  selectedBrandKitId: "",
  blueprint: null,
  createdRecords: [],
  activeLayer: null,
  latestUpdate: null,
  clientLogo: null,
  referenceImages: []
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

/* ==================== التنقل والإهداء ==================== */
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
      if (target === "kits") { renderBrandKitsUI(); renderHistoryUI(); }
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

/* ==================== الشعار والمراجع ==================== */
function renderAttachedAssets() {
  const row = $("attachedAssetsRow");
  row.innerHTML = "";
  if (state.clientLogo) {
    const pill = document.createElement("span");
    pill.className = "asset-pill";
    pill.innerHTML = `<span>شعار: ${state.clientLogo.name.slice(0, 16)}</span><button>✕</button>`;
    pill.querySelector("button").addEventListener("click", () => {
      state.clientLogo = null;
      renderAttachedAssets();
    });
    row.appendChild(pill);
  }
  state.referenceImages.forEach((ref, i) => {
    const pill = document.createElement("span");
    pill.className = "asset-pill";
    pill.innerHTML = `<span>مرجع ${i + 1}: ${ref.name.slice(0, 14)}</span><button>✕</button>`;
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
      showToast(`تم إرفاق شعار العميل (${state.clientLogo.name}) ✦`, "success");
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

/* ==================== هويات العملاء والسجل ==================== */
function renderBrandKitsDropdown() {
  const sel = $("activeBrandKitSelect");
  const kits = loadBrandKits();
  sel.innerHTML = `<option value="">— توليد هوية بصرية تلقائية من الذكاء الاصطناعي —</option>`;
  kits.forEach((k) => {
    const opt = document.createElement("option");
    opt.value = k.id;
    opt.textContent = `✦ ${k.name} (${k.arabicFont} • ${k.primaryHex})`;
    if (k.id === state.selectedBrandKitId) opt.selected = true;
    sel.appendChild(opt);
  });
}

function renderBrandKitsUI() {
  renderBrandKitsDropdown();
  const list = $("brandKitsList");
  const kits = loadBrandKits();
  if (!kits.length) {
    list.innerHTML = `<div class="empty-hint">لا توجد هويات عملاء محفوظة بعد.</div>`;
    return;
  }
  list.innerHTML = "";
  kits.forEach((kit) => {
    const el = document.createElement("div");
    el.className = "kit-item";
    el.innerHTML = `
      <div class="key-item-header">
        <strong>${kit.name}</strong>
        <span class="item-badge cyan">${kit.arabicFont}</span>
      </div>
      <div class="swatch-row" style="margin-bottom:7px;">
        <span class="swatch-item"><span class="swatch-dot" style="background:${kit.primaryHex};"></span>${kit.primaryHex}</span>
        <span class="swatch-item"><span class="swatch-dot" style="background:${kit.accentHex};"></span>${kit.accentHex}</span>
      </div>
      <div class="row-gap">
        <button class="btn-outline-3d btn-sm flex-1" data-use-kit="${kit.id}">تفعيل للعمل الآن</button>
        <button class="btn-danger-sm" data-del-kit="${kit.id}">حذف</button>
      </div>
    `;
    el.querySelector("[data-use-kit]").addEventListener("click", () => {
      state.selectedBrandKitId = kit.id;
      if (kit.logo) {
        state.clientLogo = kit.logo;
        renderAttachedAssets();
      }
      renderBrandKitsDropdown();
      showToast(`تم تفعيل هوية العميل (${kit.name}) ✦`, "success");
    });
    el.querySelector("[data-del-kit]").addEventListener("click", () => {
      deleteBrandKit(kit.id);
      if (state.selectedBrandKitId === kit.id) state.selectedBrandKitId = "";
      renderBrandKitsUI();
      showToast("تم حذف الهوية.", "info");
    });
    list.appendChild(el);
  });
}

function renderHistoryUI() {
  const list = $("historyList");
  const items = loadHistory();
  if (!items.length) {
    list.innerHTML = `<div class="empty-hint">لا توجد أعمال محفوظة في السجل بعد.</div>`;
    return;
  }
  list.innerHTML = "";
  items.forEach((entry) => {
    const el = document.createElement("div");
    el.className = "history-item";
    el.innerHTML = `
      <div class="key-item-header">
        <strong>${entry.projectTitle}</strong>
        <span class="item-badge">${entry.timestamp}</span>
      </div>
      <div class="item-sub" style="margin-bottom:7px;">${entry.idea}</div>
      <div class="row-gap">
        <button class="btn-outline-3d btn-sm flex-1" data-load-hist="${entry.id}">استرجاع المخطط الآن</button>
        <button class="btn-danger-sm" data-del-hist="${entry.id}">حذف</button>
      </div>
    `;
    el.querySelector("[data-load-hist]").addEventListener("click", () => {
      state.blueprint = JSON.parse(JSON.stringify(entry.blueprint));
      state.createdRecords = [];
      renderBrandDNA();
      renderBlueprintPreview();
      document.querySelector('[data-tab="architect"]').click();
      showToast(`تم استرجاع مخطط (${entry.projectTitle}) من السجل ✦`, "success");
    });
    el.querySelector("[data-del-hist]").addEventListener("click", () => {
      deleteHistoryEntry(entry.id);
      renderHistoryUI();
    });
    list.appendChild(el);
  });
}

function initBrandKitsAndHistory() {
  $("activeBrandKitSelect").addEventListener("change", () => {
    state.selectedBrandKitId = $("activeBrandKitSelect").value;
  });

  $("btnSaveBrandKit").addEventListener("click", () => {
    const name = $("kitNameInput").value.trim();
    if (!name) return showToast("أدخل اسم العميل أو البراند أولاً.", "error");
    saveBrandKit({
      name,
      primaryHex: $("kitPrimaryHex").value.trim(),
      secondaryHex: $("kitSecondaryHex").value.trim(),
      accentHex: $("kitAccentHex").value.trim(),
      arabicFont: $("kitFontSelect").value,
      tone: $("kitToneInput").value.trim(),
      logo: state.clientLogo || null
    });
    $("kitNameInput").value = "";
    renderBrandKitsUI();
    showToast(`تم حفظ هوية (${name}) بنجاح ✦`, "success");
  });
}

/* ==================== الأنماط والمعماري ==================== */
function renderPresetsGrid() {
  const grid = $("presetsGrid");
  grid.innerHTML = "";
  DESIGN_PRESETS.forEach((preset) => {
    const card = document.createElement("div");
    card.className = `preset-card ${preset.id === state.selectedPresetId ? "active" : ""}`;
    card.innerHTML = `<span class="preset-title">${preset.title}</span><span class="preset-sub">${preset.subtitle}</span>`;
    card.addEventListener("click", () => {
      state.selectedPresetId = preset.id;
      renderPresetsGrid();
      showToast(`تم تفعيل نمط: ${preset.title} (${preset.recommendedFont})`, "info");
    });
    grid.appendChild(card);
  });
}

function renderBrandDNA() {
  const card = $("brandDnaCard");
  if (!state.blueprint || !state.blueprint.brandDNA) {
    card.style.display = "none";
    return;
  }
  const dna = state.blueprint.brandDNA;
  card.style.display = "block";
  $("dnaFontBadge").textContent = dna.recommendedArabicFont || "Cairo";
  $("creativeBriefBox").textContent = state.blueprint.creativeBriefArabic || "";
  $("dnaLightingText").textContent = `الإضاءة والمزاج: ${dna.lighting || dna.mood}`;
  const swatches = $("dnaSwatches");
  swatches.innerHTML = "";
  [
    { label: "أساسي", hex: dna.primaryHex },
    { label: "ثانوي", hex: dna.secondaryHex },
    { label: "ذهبي", hex: dna.accentHex }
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
  const adaptBtns = [$("btnAdaptStory"), $("btnAdaptSquare"), $("btnAdaptBanner")];

  if (!state.blueprint || !state.blueprint.layers || !state.blueprint.layers.length) {
    container.innerHTML = `<div class="empty-hint">اكتب فكرتك واضغط «تحليل وهندسة البوستر» لعرض خريطة الطبقات.</div>`;
    btnOnly.disabled = true;
    btnFull.disabled = true;
    btnResume.style.display = "none";
    adaptBtns.forEach((b) => (b.disabled = true));
    return;
  }

  btnOnly.disabled = false;
  btnFull.disabled = false;
  adaptBtns.forEach((b) => (b.disabled = false));
  btnResume.style.display = state.blueprint.layers.some((l) => l.status === "failed") ? "block" : "none";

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
      ${
        isTextLike
          ? `<input type="text" class="inline-copy-input" data-edit-text="${idx}" value="${(layer.arabicText || "").replace(/"/g, "&quot;")}" />`
          : `<div class="item-sub" style="margin-bottom:5px;"><b>البرومبت:</b> ${(layer.renderPrompt || layer.sketchPrompt || "").slice(0, 96)}...</div>`
      }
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

    const textEdit = el.querySelector("[data-edit-text]");
    if (textEdit) {
      textEdit.addEventListener("input", (e) => {
        state.blueprint.layers[idx].arabicText = e.target.value;
      });
    }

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
  try { canvasMeta = getCanvasMeta(); } catch (err) { return showToast(err.message, "error"); }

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
      quality,
      referenceImages: state.referenceImages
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
    showToast(`تم تركيب (${item.name}) عبر ${usedProvider} ✦`, "success");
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
    const doFinish = $("chkCinematicFinish").checked;
    const quality = $("qualityModeSelect").value;

    const imageLayers = state.blueprint.layers.filter(
      (l) => l.kind !== "text" && l.kind !== "cta" && (!onlyFailed || l.status === "failed")
    );
    const totalSteps =
      imageLayers.length +
      (onlyFailed ? 0 : 1) +
      (doFinish && !onlyFailed ? 1 : 0) +
      (doSketch && !onlyFailed ? 1 : 0) +
      (state.clientLogo && !onlyFailed ? 1 : 0);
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
          quality,
          referenceImages: state.referenceImages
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
        showToast(`فشلت طبقة ${item.name}: ${layerErr.message}`, "error");
      }
      renderBlueprintPreview();
    }

    if (doFinish && !onlyFailed && !jobQueue.isCancelled()) {
      currentStep++;
      setProgress(true, "تطبيق محرك التشطيب السينمائي وتوحيد الألوان...", (currentStep / Math.max(1, totalSteps)) * 100);
      await applyCinematicFinishing(state.blueprint.brandDNA);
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

    setProgress(true, "اكتمل بناء البوستر الفخم بنجاح ✦", 100);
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

async function adaptCurrentCampaign(targetKind) {
  if (!state.blueprint) return;
  const dims =
    targetKind === "story"
      ? { w: 1080, h: 1920, label: "Story_9x16" }
      : targetKind === "banner"
        ? { w: 1920, h: 1080, label: "Banner_16x9" }
        : { w: 1080, h: 1080, label: "Square_1x1" };
  try {
    await createNewSizedDocument(dims.w, dims.h, `${state.blueprint.projectTitle}_${dims.label}`);
    state.blueprint = adaptBlueprintForAspect(state.blueprint, targetKind);
    state.createdRecords = [];
    renderBlueprintPreview();
    refreshCanvasBadge();
    await runCampaignGeneration({ onlyFailed: false });
  } catch (err) {
    showToast(`تعذر التحويل التلقائي للمقاس: ${err.message}`, "error");
  }
}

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
    try { canvasMeta = getCanvasMeta(); } catch (err) { return showToast(err.message, "error"); }

    const brandKit = loadBrandKits().find((k) => k.id === state.selectedBrandKitId) || null;
    jobQueue.startSession();
    const btn = $("btnAnalyze");
    btn.disabled = true;
    btn.textContent = "جاري تشغيل المدير الإبداعي...";
    setProgress(true, "تحليل الفكرة وهندسة الهوية البصرية والنصوص العربية...", 40);

    try {
      const { blueprint, usedProvider } = await generateCampaignBlueprint({
        userIdea: idea,
        presetId: state.selectedPresetId,
        customFont: $("arabicFontSelect").value,
        canvasMeta,
        referenceImages: state.referenceImages,
        brandKit
      });
      state.blueprint = blueprint;
      state.createdRecords = [];
      saveBlueprintToHistory(idea, state.selectedPresetId, blueprint);
      renderBrandDNA();
      renderBlueprintPreview();
      updateCostBadge();
      setProgress(true, "اكتملت هندسة التصميم بنجاح!", 100);
      setTimeout(() => setProgress(false), 1200);
      showToast(`تم بناء خطة إبداعية (${blueprint.layers.length} طبقات) عبر ${usedProvider} ✦`, "success");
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
      state.createdRecords = await buildCampaignStructure(state.blueprint, { addScrim: $("chkTextScrim").checked });
      showToast(`تم بناء ${state.createdRecords.length} طبقة بخطوة Undo واحدة ✦`, "success");
      syncActiveLayerUI();
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  $("btnBuildFullCampaign").addEventListener("click", () => runCampaignGeneration({ onlyFailed: false }));
  $("btnResumeFailed").addEventListener("click", () => runCampaignGeneration({ onlyFailed: true }));
  $("btnAdaptStory").addEventListener("click", () => adaptCurrentCampaign("story"));
  $("btnAdaptSquare").addEventListener("click", () => adaptCurrentCampaign("square"));
  $("btnAdaptBanner").addEventListener("click", () => adaptCurrentCampaign("banner"));

  $("btnToggleMasterSketch").addEventListener("click", async () => {
    try {
      const visible = await toggleMasterSketchVisibility();
      showToast(visible ? "تم إظهار طبقة الاسكتش المرجعية." : "تم إخفاء الاسكتش — يظهر التصميم النهائي الفخم ✦", "success");
    } catch (err) {
      showToast(err.message, "error");
    }
  });
}

/* ==================== الطبقات ==================== */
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
    const prompt = mode === "sketch" ? $("layerSketchPrompt").value.trim() : $("layerRenderPrompt").value.trim();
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
        quality: mode === "render" ? "luxury" : "draft",
        referenceImages: state.referenceImages,
        bypassCache: true
      });

      await placeSmartArtwork({
        base64Png,
        layerName: `${mode === "sketch" ? "Sketch" : "HD"}_${info.name}`,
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
      showToast(`تم ترقية وتركيب الطبقة عبر ${usedProvider} ✦`, "success");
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
  subscribeLayerSelection(() => { refreshCanvasBadge(); syncActiveLayerUI(); });
}

/* ==================== خزنة API ==================== */
async function renderVaultUI() {
  const vault = await loadVault();
  $("githubRepoInput").value = vault.settings.githubRepo || "Dev-saged/AyaForge-AI";
  $("chkAutoCutout").checked = vault.settings.autoCutout !== false;
  $("chkMasterSketch").checked = vault.settings.generateMasterSketch !== false;
  $("chkTextScrim").checked = vault.settings.addTextScrim !== false;
  $("chkCinematicFinish").checked = vault.settings.cinematicFinish !== false;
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
      showToast(ok ? `المفتاح (${entry.alias}) متصل ✦` : `تعذر التحقق من المفتاح.`, ok ? "success" : "error");
    });
    card.querySelector("[data-del-id]").addEventListener("click", async () => {
      await removeApiKey(entry.id);
      await renderVaultUI();
      showToast("تم حذف المفتاح.", "info");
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
      await addApiKey({ provider: providerSelect.value, alias: $("keyAlias").value, apiKey: $("apiKeyInput").value });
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
    showToast("تم حفظ توزيع المهام ✦", "success");
  });
}

/* ==================== الإعدادات والفحص الذاتي ==================== */
function initSettingsAndDiagnostics() {
  $("appVersionBadge").textContent = `v${CURRENT_VERSION}`;

  $("chkAutoCutout").addEventListener("change", () => updateSettings({ autoCutout: $("chkAutoCutout").checked }));
  $("chkMasterSketch").addEventListener("change", () => updateSettings({ generateMasterSketch: $("chkMasterSketch").checked }));
  $("chkTextScrim").addEventListener("change", () => updateSettings({ addTextScrim: $("chkTextScrim").checked }));
  $("chkCinematicFinish").addEventListener("change", () => updateSettings({ cinematicFinish: $("chkCinematicFinish").checked }));
  $("qualityModeSelect").addEventListener("change", () => updateSettings({ qualityMode: $("qualityModeSelect").value }));

  $("btnRunDiagnostics").addEventListener("click", async () => {
    const box = $("diagnosticsBox");
    box.innerHTML = `<div class="empty-hint">جاري فحص النظام...</div>`;
    const report = await runSelfDiagnostics();
    box.innerHTML = "";
    report.forEach((r) => {
      const badgeClass = r.status === "ok" ? "green" : r.status === "warn" ? "" : "red";
      const icon = r.status === "ok" ? "✓" : r.status === "warn" ? "!" : "✕";
      const row = document.createElement("div");
      row.className = "diag-row";
      row.innerHTML = `<div><strong>${r.label}</strong><div class="item-sub">${r.detail}</div></div><span class="item-badge ${badgeClass}">${icon}</span>`;
      box.appendChild(row);
    });
    showToast("اكتمل فحص جاهزية النظام ✦", "success");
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
    btn.textContent = "جاري الفحص...";
    try {
      const info = await checkForUpdates(repo);
      state.latestUpdate = info;
      const notesBox = $("releaseNotesBox");
      notesBox.style.display = "block";
      notesBox.textContent = info.notes;
      $("updateStatusText").innerHTML = info.hasUpdate
        ? `تحديث جديد متاح: <b style="color:#42d99e;">v${info.latestVersion}</b>`
        : `أنت على أحدث إصدار (<b>v${CURRENT_VERSION}</b>).`;
      $("updateDownloadRow").style.display = "flex";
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
  initBrandKitsAndHistory();
  initVault();
  initSettingsAndDiagnostics();
  refreshCanvasBadge();
  syncActiveLayerUI();
  renderBrandKitsUI();
  renderHistoryUI();
  await renderVaultUI();
}

bootstrap();
