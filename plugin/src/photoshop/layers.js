const { app, core, action } = require("photoshop");
const { storage } = require("uxp");
const { saveLayerPromptEntry } = require("../storage/vault");

const fs = storage.localFileSystem;
const MASTER_SKETCH_NAME = "00_Master_Sketch_Guide";

function getCanvasMeta() {
  const doc = app.activeDocument;
  if (!doc) throw new Error("يرجى فتح مستند تصميم داخل Photoshop أولاً.");
  return {
    id: doc.id,
    title: doc.title,
    width: Math.round(doc.width),
    height: Math.round(doc.height),
    resolution: Math.round(doc.resolution || 72)
  };
}

function getActiveLayerInfo() {
  const doc = app.activeDocument;
  if (!doc || !doc.activeLayers || !doc.activeLayers.length) return null;
  const layer = doc.activeLayers[0];
  return { docId: doc.id, layerId: layer.id, name: layer.name, kind: layer.kind };
}

function hexToRgb(hex, fallback = { r: 255, g: 255, b: 255 }) {
  const clean = String(hex || "").replace("#", "").trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return fallback;
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16)
  };
}

function resolveBestInstalledArabicFont(preferredFamily = "Cairo", style = "Bold") {
  const candidates = [
    preferredFamily,
    "Cairo",
    "Tajawal",
    "Almarai",
    "IBM Plex Sans Arabic",
    "Amiri",
    "Aref Ruqaa",
    "Tahoma"
  ];
  const psMap = {
    Cairo: style === "Bold" ? "Cairo-Bold" : "Cairo-Regular",
    Tajawal: style === "Bold" ? "Tajawal-Bold" : "Tajawal-Regular",
    Almarai: style === "Bold" ? "Almarai-Bold" : "Almarai-Regular",
    "IBM Plex Sans Arabic": style === "Bold" ? "IBMPlexSansArabic-Bold" : "IBMPlexSansArabic-Regular",
    Amiri: style === "Bold" ? "Amiri-Bold" : "Amiri-Regular",
    "Aref Ruqaa": style === "Bold" ? "ArefRuqaa-Bold" : "ArefRuqaa-Regular",
    Tahoma: style === "Bold" ? "Tahoma-Bold" : "Tahoma"
  };

  try {
    if (app.fonts && app.fonts.length) {
      const installed = new Set();
      for (let i = 0; i < app.fonts.length; i++) installed.add(app.fonts[i].postScriptName);
      for (const fam of candidates) {
        const psName = psMap[fam];
        if (psName && installed.has(psName)) return psName;
      }
    }
  } catch {}
  return psMap[preferredFamily] || "Tahoma-Bold";
}

async function setLayerColorTag(colorValue) {
  const validColors = ["blue", "green", "yellowColor", "violet", "orange", "gray", "red"];
  const safeColor = validColors.includes(colorValue) ? colorValue : "blue";
  await action.batchPlay(
    [{
      _obj: "set",
      _target: [{ _ref: "layer", _enum: "ordinal", _value: "targetEnum" }],
      to: { _obj: "layer", color: { _enum: "color", _value: safeColor } }
    }],
    {}
  );
}

async function selectLayerById(layerId) {
  await action.batchPlay(
    [{ _obj: "select", _target: [{ _ref: "layer", _id: layerId }], makeVisible: false }],
    {}
  );
}

async function deleteLayerByIdSafe(layerId) {
  if (!layerId) return;
  try {
    await selectLayerById(layerId);
    await action.batchPlay([{ _obj: "delete", _target: [{ _ref: "layer", _enum: "ordinal", _value: "targetEnum" }] }], {});
  } catch {}
}

async function applyLuxuryDropShadow(opacity = 55, distance = 8, size = 18) {
  try {
    await action.batchPlay(
      [{
        _obj: "set",
        _target: [
          { _ref: "property", _property: "layerEffects" },
          { _ref: "layer", _enum: "ordinal", _value: "targetEnum" }
        ],
        to: {
          _obj: "layerEffects",
          scale: { _unit: "percentUnit", _value: 100 },
          dropShadow: {
            _obj: "dropShadow",
            enabled: true,
            present: true,
            showInDialog: true,
            mode: { _enum: "blendMode", _value: "multiply" },
            color: { _obj: "RGBColor", red: 0, grain: 0, blue: 0 },
            opacity: { _unit: "percentUnit", _value: opacity },
            useGlobalAngle: false,
            localLightingAngle: { _unit: "angleUnit", _value: 120 },
            distance: { _unit: "pixelsUnit", _value: distance },
            chokeMatte: { _unit: "pixelsUnit", _value: 0 },
            blur: { _unit: "pixelsUnit", _value: size },
            noise: { _unit: "percentUnit", _value: 0 }
          }
        }
      }],
      {}
    );
  } catch {}
}

/* ===== محرك التشطيب السينمائي (Cinematic Color Grading + Vignette) ===== */
async function applyCinematicFinishing(brandDNA) {
  await core.executeAsModal(
    async () => {
      const doc = app.activeDocument;
      if (!doc) return;
      const accent = hexToRgb(brandDNA?.accentHex || "#E7BF4B", { r: 231, g: 191, b: 75 });
      const primary = hexToRgb(brandDNA?.primaryHex || "#0F4C81", { r: 15, g: 76, b: 129 });

      const finishGroup = await doc.createLayerGroup({ name: "✦ 06_Cinematic_Color_Grading" });

      // 1. طبقة توحيد المزاج اللوني (Soft Light Tint)
      try {
        await action.batchPlay(
          [{
            _obj: "make",
            _target: [{ _ref: "contentLayer" }],
            using: {
              _obj: "contentLayer",
              type: {
                _obj: "solidColorLayer",
                color: { _obj: "RGBColor", red: accent.r, grain: accent.g, blue: accent.b }
              }
            }
          }],
          {}
        );
        if (doc.activeLayers && doc.activeLayers.length) {
          const tint = doc.activeLayers[0];
          tint.name = "Luxury_Warm_Harmony_Tint";
          tint.opacity = 11;
          await action.batchPlay(
            [{
              _obj: "set",
              _target: [{ _ref: "layer", _enum: "ordinal", _value: "targetEnum" }],
              to: { _obj: "layer", mode: { _enum: "blendMode", _value: "softLight" } }
            }],
            {}
          );
          tint.move(finishGroup, "placeInside");
        }
      } catch {}

      // 2. طبقة Vignette دائرية ناعمة لتركيز العين على البوستر
      try {
        await action.batchPlay(
          [{
            _obj: "make",
            _target: [{ _ref: "contentLayer" }],
            using: {
              _obj: "contentLayer",
              type: {
                _obj: "gradientLayer",
                type: { _enum: "gradientType", _value: "radial" },
                reverse: true,
                scale: { _unit: "percentUnit", _value: 145 },
                gradient: {
                  _obj: "gradientClassEvent",
                  name: "AyaForge Vignette",
                  gradientForm: { _enum: "gradientForm", _value: "customStops" },
                  interfaceIconFrameDimmed: 4096,
                  colors: [
                    { _obj: "colorStop", color: { _obj: "RGBColor", red: primary.r, grain: primary.g, blue: primary.b }, type: { _enum: "colorStopType", _value: "userStop" }, location: 0, midpoint: 50 },
                    { _obj: "colorStop", color: { _obj: "RGBColor", red: 0, grain: 0, blue: 0 }, type: { _enum: "colorStopType", _value: "userStop" }, location: 4096, midpoint: 50 }
                  ],
                  transparency: [
                    { _obj: "transferSpec", opacity: { _unit: "percentUnit", _value: 52 }, location: 0, midpoint: 50 },
                    { _obj: "transferSpec", opacity: { _unit: "percentUnit", _value: 0 }, location: 2400, midpoint: 50 }
                  ]
                }
              }
            }
          }],
          {}
        );
        if (doc.activeLayers && doc.activeLayers.length) {
          const vig = doc.activeLayers[0];
          vig.name = "Studio_Radial_Vignette";
          vig.opacity = 55;
          await action.batchPlay(
            [{
              _obj: "set",
              _target: [{ _ref: "layer", _enum: "ordinal", _value: "targetEnum" }],
              to: { _obj: "layer", mode: { _enum: "blendMode", _value: "multiply" } }
            }],
            {}
          );
          vig.move(finishGroup, "placeInside");
        }
      } catch {}
    },
    { commandName: "AyaForge AI: Cinematic Finishing" }
  );
}

/* ===== طبقة تدرج تباين خلف النصوص ===== */
async function createTextReadabilityScrim(doc, brandDNA, subjectOnRight = true) {
  const rgb = hexToRgb(brandDNA?.primaryHex || "#090E1A", { r: 9, g: 14, b: 26 });
  const angle = subjectOnRight ? 0 : 180;
  try {
    await action.batchPlay(
      [{
        _obj: "make",
        _target: [{ _ref: "contentLayer" }],
        using: {
          _obj: "contentLayer",
          type: {
            _obj: "gradientLayer",
            angle: { _unit: "angleUnit", _value: angle },
            type: { _enum: "gradientType", _value: "linear" },
            gradient: {
              _obj: "gradientClassEvent",
              name: "AyaForge Scrim",
              gradientForm: { _enum: "gradientForm", _value: "customStops" },
              interfaceIconFrameDimmed: 4096,
              colors: [
                { _obj: "colorStop", color: { _obj: "RGBColor", red: rgb.r, grain: rgb.g, blue: rgb.b }, type: { _enum: "colorStopType", _value: "userStop" }, location: 0, midpoint: 50 },
                { _obj: "colorStop", color: { _obj: "RGBColor", red: rgb.r, grain: rgb.g, blue: rgb.b }, type: { _enum: "colorStopType", _value: "userStop" }, location: 2400, midpoint: 50 }
              ],
              transparency: [
                { _obj: "transferSpec", opacity: { _unit: "percentUnit", _value: 72 }, location: 0, midpoint: 50 },
                { _obj: "transferSpec", opacity: { _unit: "percentUnit", _value: 0 }, location: 2600, midpoint: 50 }
              ]
            }
          }
        }
      }],
      {}
    );
    if (doc.activeLayers && doc.activeLayers.length) {
      doc.activeLayers[0].name = "03_Text_Readability_Scrim";
      await setLayerColorTag("gray");
      return doc.activeLayers[0];
    }
  } catch {}
  return null;
}

async function transformActiveLayerToLayout(doc, layout, isBackground = false) {
  if (!layout || !doc.activeLayers || !doc.activeLayers.length) return;
  const active = doc.activeLayers[0];
  const bounds = active.bounds;
  const curW = Math.max(1, bounds.right - bounds.left);
  const curH = Math.max(1, bounds.bottom - bounds.top);
  const curCenterX = (bounds.left + bounds.right) / 2;
  const curCenterY = (bounds.top + bounds.bottom) / 2;

  const targetX = ((layout.xPct || 0) / 100) * doc.width;
  const targetY = ((layout.yPct || 0) / 100) * doc.height;
  const targetW = ((layout.widthPct || 100) / 100) * doc.width;
  const targetH = ((layout.heightPct || 100) / 100) * doc.height;
  const targetCenterX = targetX + targetW / 2;
  const targetCenterY = targetY + targetH / 2;

  const scaleRatio = isBackground
    ? Math.max(targetW / curW, targetH / curH)
    : Math.min(targetW / curW, targetH / curH);
  const scalePct = Math.max(5, Math.min(600, scaleRatio * 100));

  await action.batchPlay(
    [{
      _obj: "transform",
      _target: [{ _ref: "layer", _enum: "ordinal", _value: "targetEnum" }],
      freeTransformCenterState: { _enum: "quadCenterState", _value: "QCSAverage" },
      offset: {
        _obj: "offset",
        horizontal: { _unit: "pixelsUnit", _value: targetCenterX - curCenterX },
        vertical: { _unit: "pixelsUnit", _value: targetCenterY - curCenterY }
      },
      width: { _unit: "percentUnit", _value: scalePct },
      height: { _unit: "percentUnit", _value: scalePct },
      interfaceIconFrameDimmed: { _enum: "interpolationType", _value: "bicubicAutomatic" }
    }],
    {}
  );
}

async function applyAutoCutoutMask() {
  try {
    await action.batchPlay([{ _obj: "autoCutout", sampleAllLayers: false }], {});
    await action.batchPlay(
      [{
        _obj: "make",
        new: { _class: "channel" },
        at: { _ref: "channel", _enum: "channel", _value: "mask" },
        using: { _enum: "userMaskEnabled", _value: "revealSelection" }
      }],
      {}
    );
    return true;
  } catch {
    return false;
  }
}

async function createRoundedCtaShape(doc, layout, bgHex, name) {
  const rgb = hexToRgb(bgHex, { r: 231, g: 191, b: 75 });
  const left = ((layout?.xPct ?? 7) / 100) * doc.width;
  const top = ((layout?.yPct ?? 72) / 100) * doc.height;
  const width = ((layout?.widthPct ?? 36) / 100) * doc.width;
  const height = ((layout?.heightPct ?? 10) / 100) * doc.height;
  const radius = Math.min(30, height * 0.36);

  await action.batchPlay(
    [{
      _obj: "make",
      _target: [{ _ref: "contentLayer" }],
      using: {
        _obj: "contentLayer",
        type: { _obj: "solidColorLayer", color: { _obj: "RGBColor", red: rgb.r, grain: rgb.g, blue: rgb.b } },
        shape: {
          _obj: "rectangle",
          unitValueQuadVersion: 1,
          top: { _unit: "pixelsUnit", _value: top },
          left: { _unit: "pixelsUnit", _value: left },
          bottom: { _unit: "pixelsUnit", _value: top + height },
          right: { _unit: "pixelsUnit", _value: left + width },
          topRight: { _unit: "pixelsUnit", _value: radius },
          topLeft: { _unit: "pixelsUnit", _value: radius },
          bottomLeft: { _unit: "pixelsUnit", _value: radius },
          bottomRight: { _unit: "pixelsUnit", _value: radius }
        }
      }
    }],
    {}
  );

  if (doc.activeLayers && doc.activeLayers.length) {
    const layer = doc.activeLayers[0];
    layer.name = `${name}_Shape`;
    await setLayerColorTag("orange");
    await applyLuxuryDropShadow(45, 6, 16);
    return layer;
  }
  return null;
}

async function createNativeArabicBoxTextLayer(doc, item, brandDNA) {
  const layout = item.layout || { xPct: 5, yPct: 20, widthPct: 42, heightPct: 20, align: "right" };
  const textContent = String(item.arabicText || item.name || "عنوان إعلاني فخم").replace(/\r?\n/g, "\r");
  const rgb = hexToRgb(item.colorHex || brandDNA?.textPrimaryHex || "#FFFFFF");
  const fontSizePx = Math.max(18, Math.round(((item.fontSizePct || 4.8) / 100) * doc.height));
  const fontPostScript = resolveBestInstalledArabicFont(
    brandDNA?.recommendedArabicFont || "Cairo",
    item.fontStyle || "Bold"
  );
  const alignVal =
    layout.align === "center" ? "center" : layout.align === "left" ? "left" : "right";

  const leftPx = ((layout.xPct || 5) / 100) * doc.width;
  const topPx =
    item.kind === "cta"
      ? ((layout.yPct || 72) / 100) * doc.height + (((layout.heightPct || 10) / 100) * doc.height - fontSizePx) * 0.35
      : ((layout.yPct || 20) / 100) * doc.height;
  const boxW = Math.max(120, ((layout.widthPct || 42) / 100) * doc.width);
  const boxH = Math.max(fontSizePx * 1.6, ((layout.heightPct || 20) / 100) * doc.height);

  const makeBoxTextDescriptor = (psFontName) => ({
    _obj: "make",
    _target: [{ _ref: "textLayer" }],
    using: {
      _obj: "textLayer",
      textKey: textContent,
      textShape: [
        {
          _obj: "textShape",
          char: { _enum: "char", _value: "box" },
          orientation: { _enum: "orientation", _value: "horizontal" },
          bounds: {
            _obj: "rectangle",
            top: { _unit: "pixelsUnit", _value: topPx },
            left: { _unit: "pixelsUnit", _value: leftPx },
            bottom: { _unit: "pixelsUnit", _value: topPx + boxH },
            right: { _unit: "pixelsUnit", _value: leftPx + boxW }
          }
        }
      ],
      antiAlias: { _enum: "antiAliasType", _value: "antiAliasSmooth" },
      orientation: { _enum: "orientation", _value: "horizontal" },
      textStyleRange: [
        {
          _obj: "textStyleRange",
          from: 0,
          to: textContent.length,
          textStyle: {
            _obj: "textStyle",
            fontPostScriptName: psFontName,
            size: { _unit: "pixelsUnit", _value: fontSizePx },
            autoLeading: true,
            color: { _obj: "RGBColor", red: rgb.r, grain: rgb.g, blue: rgb.b }
          }
        }
      ],
      paragraphStyleRange: [
        {
          _obj: "paragraphStyleRange",
          from: 0,
          to: textContent.length,
          paragraphStyle: {
            _obj: "paragraphStyle",
            align: { _enum: "alignmentType", _value: alignVal },
            directionType: { _enum: "directionType", _value: "dirRightToLeft" }
          }
        }
      ]
    }
  });

  try {
    await action.batchPlay([makeBoxTextDescriptor(fontPostScript)], {});
  } catch {
    await action.batchPlay([makeBoxTextDescriptor("Tahoma-Bold")], {});
  }

  if (doc.activeLayers && doc.activeLayers.length) {
    const active = doc.activeLayers[0];
    active.name = `${String(item.order || 1).padStart(2, "0")}_${item.name}`;
    await setLayerColorTag(item.colorTag || "yellowColor");
    if (item.kind === "text") await applyLuxuryDropShadow(52, 6, 14);
    return active;
  }
  return null;
}

/* ===== إنشاء مستند جديد لميزة التحويل التلقائي لعدة مقاسات (Story / Square / Banner) ===== */
async function createNewSizedDocument(width, height, title) {
  await core.executeAsModal(
    async () => {
      await app.documents.add({
        width,
        height,
        resolution: 72,
        mode: "RGBColorMode",
        fill: "white",
        name: title || `AyaForge_${width}x${height}`
      });
    },
    { commandName: `AyaForge AI: New Document ${width}x${height}` }
  );
  return getCanvasMeta();
}

async function buildCampaignStructure(blueprint, { addScrim = true } = {}) {
  const createdRecords = [];

  await core.executeAsModal(
    async (executionContext) => {
      const doc = app.activeDocument;
      if (!doc) throw new Error("لا يوجد مستند مفتوح في Photoshop.");

      const hostControl = executionContext.hostControl;
      let suspensionID = null;
      try {
        if (hostControl && typeof hostControl.suspendHistory === "function") {
          suspensionID = await hostControl.suspendHistory({
            documentID: doc.id,
            name: `AyaForge AI: ${blueprint.projectTitle || "Build Poster"}`
          });
        }
      } catch {
        suspensionID = null;
      }

      try {
        const rootGroup = await doc.createLayerGroup({
          name: `✦ ${blueprint.projectTitle || "AyaForge Campaign"}`
        });
        const subGroups = {};
        const ordered = [...blueprint.layers].sort((a, b) => (a.order || 0) - (b.order || 0));

        const subjectLayer = ordered.find((l) => l.kind === "subject");
        const subjectOnRight = subjectLayer
          ? subjectLayer.layout.xPct + subjectLayer.layout.widthPct / 2 >= 50
          : true;
        let scrimInserted = false;

        for (const item of ordered) {
          const groupName = item.group || "01_Layers";
          if (!subGroups[groupName]) {
            const g = await doc.createLayerGroup({ name: groupName });
            g.move(rootGroup, "placeInside");
            subGroups[groupName] = g;
          }

          if (addScrim && !scrimInserted && (item.kind === "text" || item.kind === "cta")) {
            const scrimLayer = await createTextReadabilityScrim(doc, blueprint.brandDNA, subjectOnRight);
            if (scrimLayer) scrimLayer.move(subGroups[groupName], "placeInside");
            scrimInserted = true;
          }

          const layerName = `${String(item.order || 1).padStart(2, "0")}_${item.name}`;
          let createdLayer = null;

          if (item.kind === "text") {
            createdLayer = await createNativeArabicBoxTextLayer(doc, item, blueprint.brandDNA);
            if (createdLayer) createdLayer.move(subGroups[groupName], "placeInside");
          } else if (item.kind === "cta") {
            const shapeLayer = await createRoundedCtaShape(
              doc,
              item.layout,
              item.bgHex || blueprint.brandDNA?.accentHex,
              layerName
            );
            if (shapeLayer) shapeLayer.move(subGroups[groupName], "placeInside");
            createdLayer = await createNativeArabicBoxTextLayer(doc, item, blueprint.brandDNA);
            if (createdLayer) createdLayer.move(subGroups[groupName], "placeInside");
          } else {
            createdLayer = await doc.createLayer({ name: layerName });
            createdLayer.move(subGroups[groupName], "placeInside");
            await setLayerColorTag(item.colorTag || "blue");
          }

          if (createdLayer) {
            saveLayerPromptEntry(doc.id, createdLayer.id, {
              kind: item.kind,
              sketchPrompt: item.sketchPrompt || "",
              renderPrompt: item.renderPrompt || "",
              arabicText: item.arabicText || "",
              brandDNA: blueprint.brandDNA || null,
              layout: item.layout || null,
              cutout: Boolean(item.cutout),
              group: groupName
            });

            createdRecords.push({
              docId: doc.id,
              layerId: createdLayer.id,
              groupId: subGroups[groupName].id,
              layerName,
              item
            });
          }
        }
      } finally {
        if (suspensionID && hostControl && typeof hostControl.resumeHistory === "function") {
          await hostControl.resumeHistory(suspensionID);
        }
      }
    },
    { commandName: "AyaForge AI v4: Build Structured Campaign" }
  );

  return createdRecords;
}

function base64ToArrayBuffer(base64) {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

async function placeSmartArtwork({
  base64Png,
  layerName,
  colorTag,
  layout,
  isBackground = false,
  applyCutout = false,
  isMasterSketch = false,
  targetLayerId = null,
  replaceTargetPlaceholder = false,
  promptData = null
}) {
  const tempFolder = await fs.getTemporaryFolder();
  const fileName = `ayaforge_${Date.now()}.png`;
  const tempFile = await tempFolder.createFile(fileName, { overwrite: true });
  await tempFile.write(base64ToArrayBuffer(base64Png), { format: storage.formats.binary });
  const token = fs.createSessionToken(tempFile);

  let placedLayerId = null;
  let docId = null;
  let cutoutApplied = false;

  await core.executeAsModal(
    async () => {
      const doc = app.activeDocument;
      if (!doc) throw new Error("لا يوجد مستند مفتوح في Photoshop.");
      docId = doc.id;

      if (targetLayerId) {
        try { await selectLayerById(targetLayerId); } catch {}
      }

      await action.batchPlay(
        [{
          _obj: "placeEvent",
          null: { _path: token, _kind: "local" },
          freeTransformCenterState: { _enum: "quadCenterState", _value: "QCSAverage" },
          offset: {
            _obj: "offset",
            horizontal: { _unit: "pixelsUnit", _value: 0 },
            vertical: { _unit: "pixelsUnit", _value: 0 }
          }
        }],
        {}
      );

      if (doc.activeLayers && doc.activeLayers.length) {
        const active = doc.activeLayers[0];
        active.name = isMasterSketch ? MASTER_SKETCH_NAME : layerName || "AyaForge_Artwork";
        placedLayerId = active.id;

        if (layout) await transformActiveLayerToLayout(doc, layout, isBackground || isMasterSketch);

        if (isMasterSketch) {
          active.opacity = 36;
          await action.batchPlay(
            [{
              _obj: "set",
              _target: [{ _ref: "layer", _enum: "ordinal", _value: "targetEnum" }],
              to: { _obj: "layer", mode: { _enum: "blendMode", _value: "multiply" } }
            }],
            {}
          );
          await setLayerColorTag("gray");
        } else {
          if (colorTag) await setLayerColorTag(colorTag);
          if (applyCutout) cutoutApplied = await applyAutoCutoutMask();
        }

        if (promptData) saveLayerPromptEntry(doc.id, active.id, promptData);
      }

      if (replaceTargetPlaceholder && targetLayerId && targetLayerId !== placedLayerId) {
        await deleteLayerByIdSafe(targetLayerId);
        if (placedLayerId) {
          try { await selectLayerById(placedLayerId); } catch {}
        }
      }
    },
    { commandName: `AyaForge AI: Place ${layerName || "Artwork"}` }
  );

  return { docId, layerId: placedLayerId, cutoutApplied };
}

async function placeBrandLogo(base64Png, corner = "top-right") {
  const layout =
    corner === "top-left"
      ? { xPct: 5, yPct: 4, widthPct: 18, heightPct: 12 }
      : { xPct: 77, yPct: 4, widthPct: 18, heightPct: 12 };
  return placeSmartArtwork({
    base64Png,
    layerName: "00_Client_Brand_Logo",
    colorTag: "yellowColor",
    layout,
    isBackground: false,
    applyCutout: false
  });
}

function findLayerRecursive(layers, targetName) {
  for (const layer of layers) {
    if (layer.name === targetName || layer.name.startsWith("00_Master_Sketch")) return layer;
    if (layer.layers && layer.layers.length) {
      const found = findLayerRecursive(layer.layers, targetName);
      if (found) return found;
    }
  }
  return null;
}

async function toggleMasterSketchVisibility() {
  let newVisibleState = null;
  await core.executeAsModal(
    async () => {
      const doc = app.activeDocument;
      if (!doc) throw new Error("لا يوجد مستند مفتوح في Photoshop.");
      const sketchLayer = findLayerRecursive(doc.layers, MASTER_SKETCH_NAME);
      if (!sketchLayer) throw new Error("لم يتم العثور على طبقة الاسكتش المرجعية.");
      sketchLayer.visible = !sketchLayer.visible;
      newVisibleState = sketchLayer.visible;
    },
    { commandName: "AyaForge AI: Toggle Master Sketch" }
  );
  return newVisibleState;
}

function subscribeLayerSelection(onChange) {
  try {
    action.addNotificationListener(["select", "make", "delete"], () => onChange(getActiveLayerInfo()));
  } catch {}
}

module.exports = {
  MASTER_SKETCH_NAME,
  getCanvasMeta,
  getActiveLayerInfo,
  createNewSizedDocument,
  buildCampaignStructure,
  placeSmartArtwork,
  placeBrandLogo,
  applyCinematicFinishing,
  toggleMasterSketchVisibility,
  subscribeLayerSelection
};
