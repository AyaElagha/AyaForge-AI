const { app, core, action } = require("photoshop");
const { storage } = require("uxp");
const { saveLayerPromptEntry } = require("../storage/vault");

const fs = storage.localFileSystem;
const MASTER_SKETCH_NAME = "00_Master_Sketch_Guide";

function getCanvasMeta() {
  const doc = app.activeDocument;
  if (!doc) {
    throw new Error("يرجى فتح مستند تصميم داخل Photoshop أولاً.");
  }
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
  if (!doc || !doc.activeLayers || !doc.activeLayers.length) {
    return null;
  }
  const layer = doc.activeLayers[0];
  return {
    docId: doc.id,
    layerId: layer.id,
    name: layer.name,
    kind: layer.kind
  };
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

async function setLayerColorTag(colorValue) {
  const validColors = ["blue", "green", "yellowColor", "violet", "orange", "gray", "red"];
  const safeColor = validColors.includes(colorValue) ? colorValue : "blue";
  await action.batchPlay(
    [
      {
        _obj: "set",
        _target: [{ _ref: "layer", _enum: "ordinal", _value: "targetEnum" }],
        to: {
          _obj: "layer",
          color: { _enum: "color", _value: safeColor }
        }
      }
    ],
    {}
  );
}

async function selectLayerById(layerId) {
  await action.batchPlay(
    [
      {
        _obj: "select",
        _target: [{ _ref: "layer", _id: layerId }],
        makeVisible: false
      }
    ],
    {}
  );
}

/* ===== التحجيم والمحاذاة التلقائية لتطابق إحداثيات الاسكتش بدقة ===== */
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

  // للخلفية: نغطي كامل المساحة (cover)، للعناصر والشخصيات: نحتوي داخل الإطار (contain)
  const scaleRatio = isBackground
    ? Math.max(targetW / curW, targetH / curH)
    : Math.min(targetW / curW, targetH / curH);
  const scalePct = Math.max(5, Math.min(600, scaleRatio * 100));

  const dx = targetCenterX - curCenterX;
  const dy = targetCenterY - curCenterY;

  await action.batchPlay(
    [
      {
        _obj: "transform",
        _target: [{ _ref: "layer", _enum: "ordinal", _value: "targetEnum" }],
        freeTransformCenterState: { _enum: "quadCenterState", _value: "QCSAverage" },
        offset: {
          _obj: "offset",
          horizontal: { _unit: "pixelsUnit", _value: dx },
          vertical: { _unit: "pixelsUnit", _value: dy }
        },
        width: { _unit: "percentUnit", _value: scalePct },
        height: { _unit: "percentUnit", _value: scalePct },
        interfaceIconFrameDimmed: { _enum: "interpolationType", _value: "bicubicAutomatic" }
      }
    ],
    {}
  );
}

/* ===== التفريغ التلقائي الاحترافي عبر Photoshop Select Subject + Layer Mask ===== */
async function applyAutoCutoutMask() {
  try {
    await action.batchPlay(
      [
        {
          _obj: "autoCutout",
          sampleAllLayers: false
        }
      ],
      {}
    );
    await action.batchPlay(
      [
        {
          _obj: "make",
          new: { _class: "channel" },
          at: { _ref: "channel", _enum: "channel", _value: "mask" },
          using: { _enum: "userMaskEnabled", _value: "revealSelection" }
        }
      ],
      {}
    );
    return true;
  } catch (err) {
    console.warn("Auto cutout skipped safely:", err);
    return false;
  }
}

/* ===== إنشاء شكل مستطيل دائري لزر الدعوة لاتخاذ إجراء (CTA Button) ===== */
async function createRoundedCtaShape(doc, layout, bgHex, name) {
  const rgb = hexToRgb(bgHex, { r: 230, g: 190, b: 76 });
  const left = ((layout?.xPct ?? 8) / 100) * doc.width;
  const top = ((layout?.yPct ?? 72) / 100) * doc.height;
  const width = ((layout?.widthPct ?? 36) / 100) * doc.width;
  const height = ((layout?.heightPct ?? 10) / 100) * doc.height;
  const radius = Math.min(28, height * 0.35);

  await action.batchPlay(
    [
      {
        _obj: "make",
        _target: [{ _ref: "contentLayer" }],
        using: {
          _obj: "contentLayer",
          type: {
            _obj: "solidColorLayer",
            color: {
              _obj: "RGBColor",
              red: rgb.r,
              grain: rgb.g,
              blue: rgb.b
            }
          },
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
      }
    ],
    {}
  );

  if (doc.activeLayers && doc.activeLayers.length) {
    doc.activeLayers[0].name = `${name}_Shape`;
    await setLayerColorTag("orange");
    return doc.activeLayers[0];
  }
  return null;
}

/* ===== إنشاء طبقة نص عربي أصلية قابلة للتعديل داخل Photoshop ===== */
function resolveArabicFontPostScript(fontFamily, style = "Bold") {
  const map = {
    Cairo: style === "Bold" ? "Cairo-Bold" : "Cairo-Regular",
    Tajawal: style === "Bold" ? "Tajawal-Bold" : "Tajawal-Regular",
    Almarai: style === "Bold" ? "Almarai-Bold" : "Almarai-Regular",
    "IBM Plex Sans Arabic": style === "Bold" ? "IBMPlexSansArabic-Bold" : "IBMPlexSansArabic-Regular",
    Amiri: style === "Bold" ? "Amiri-Bold" : "Amiri-Regular",
    "Aref Ruqaa": style === "Bold" ? "ArefRuqaa-Bold" : "ArefRuqaa-Regular",
    Tahoma: style === "Bold" ? "Tahoma-Bold" : "Tahoma"
  };
  return map[fontFamily] || "Tahoma-Bold";
}

async function createNativeArabicTextLayer(doc, item, brandDNA) {
  const layout = item.layout || { xPct: 6, yPct: 18, widthPct: 44, heightPct: 18, align: "right" };
  const textContent = String(item.arabicText || item.name || "عنوان إعلاني فخم").replace(/\r?\n/g, "\r");
  const rgb = hexToRgb(item.colorHex || brandDNA?.textPrimaryHex || "#FFFFFF");
  const fontSizePx = Math.max(
    18,
    Math.round(((item.fontSizePct || 4.8) / 100) * doc.height)
  );
  const fontFamily = brandDNA?.recommendedArabicFont || "Cairo";
  const fontPostScript = resolveArabicFontPostScript(fontFamily, item.fontStyle || "Bold");
  const alignVal =
    layout.align === "center" ? "center" : layout.align === "left" ? "left" : "right";

  // نحسب النقطة الابتدائية للنص بدقة داخل اللوحة
  const anchorXPct =
    alignVal === "right"
      ? (layout.xPct || 6) + (layout.widthPct || 44)
      : alignVal === "center"
        ? (layout.xPct || 6) + (layout.widthPct || 44) / 2
        : layout.xPct || 6;
  const anchorYPct =
    item.kind === "cta"
      ? (layout.yPct || 72) + (layout.heightPct || 10) * 0.68
      : (layout.yPct || 18) + (item.fontSizePct || 4.8);

  const makeTextDescriptor = (psFontName) => ({
    _obj: "make",
    _target: [{ _ref: "textLayer" }],
    using: {
      _obj: "textLayer",
      textKey: textContent,
      textClickPoint: {
        _obj: "paint",
        horizontal: { _unit: "percentUnit", _value: Math.min(96, Math.max(4, anchorXPct)) },
        vertical: { _unit: "percentUnit", _value: Math.min(95, Math.max(6, anchorYPct)) }
      },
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
            color: {
              _obj: "RGBColor",
              red: rgb.r,
              grain: rgb.g,
              blue: rgb.b
            }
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
    await action.batchPlay([makeTextDescriptor(fontPostScript)], {});
  } catch {
    // في حال لم يكن الخط العربي مثبتاً على ويندوز، نستخدم خط Tahoma الداعم للعربية تلقائياً
    await action.batchPlay([makeTextDescriptor("Tahoma-Bold")], {});
  }

  if (doc.activeLayers && doc.activeLayers.length) {
    const active = doc.activeLayers[0];
    active.name = `${String(item.order || 1).padStart(2, "0")}_${item.name}`;
    await setLayerColorTag(item.colorTag || "yellowColor");
    return active;
  }
  return null;
}

/* ===== بناء شجرة الطبقات + النصوص العربية + أزرار CTA دفعة واحدة ===== */
async function buildCampaignStructure(blueprint) {
  const createdRecords = [];

  await core.executeAsModal(
    async () => {
      const doc = app.activeDocument;
      if (!doc) throw new Error("لا يوجد مستند مفتوح في Photoshop.");

      const rootGroup = await doc.createLayerGroup({
        name: `✦ ${blueprint.projectTitle || "AyaForge Campaign"}`
      });
      const subGroups = {};
      const ordered = [...blueprint.layers].sort((a, b) => (a.order || 0) - (b.order || 0));

      for (const item of ordered) {
        const groupName = item.group || "01_Layers";
        if (!subGroups[groupName]) {
          const g = await doc.createLayerGroup({ name: groupName });
          g.move(rootGroup, "placeInside");
          subGroups[groupName] = g;
        }

        const layerName = `${String(item.order || 1).padStart(2, "0")}_${item.name}`;
        let createdLayer = null;

        if (item.kind === "text") {
          createdLayer = await createNativeArabicTextLayer(doc, item, blueprint.brandDNA);
          if (createdLayer) createdLayer.move(subGroups[groupName], "placeInside");
        } else if (item.kind === "cta") {
          const shapeLayer = await createRoundedCtaShape(
            doc,
            item.layout,
            item.bgHex || blueprint.brandDNA?.accentHex,
            layerName
          );
          if (shapeLayer) shapeLayer.move(subGroups[groupName], "placeInside");
          createdLayer = await createNativeArabicTextLayer(doc, item, blueprint.brandDNA);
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
    },
    { commandName: "AyaForge AI v2: Build Structured Campaign" }
  );

  return createdRecords;
}

function base64ToArrayBuffer(base64) {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

/* ===== استيراد الصورة كـ Smart Object + ضبط أبعادها وموقعها + تفريغها تلقائياً ===== */
async function placeSmartArtwork({
  base64Png,
  layerName,
  colorTag,
  layout,
  isBackground = false,
  applyCutout = false,
  isMasterSketch = false,
  targetLayerId = null,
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
        try {
          await selectLayerById(targetLayerId);
        } catch {
          // نتابع في الموقع الحالي
        }
      }

      await action.batchPlay(
        [
          {
            _obj: "placeEvent",
            null: { _path: token, _kind: "local" },
            freeTransformCenterState: { _enum: "quadCenterState", _value: "QCSAverage" },
            offset: {
              _obj: "offset",
              horizontal: { _unit: "pixelsUnit", _value: 0 },
              vertical: { _unit: "pixelsUnit", _value: 0 }
            }
          }
        ],
        {}
      );

      if (doc.activeLayers && doc.activeLayers.length) {
        const active = doc.activeLayers[0];
        active.name = isMasterSketch ? MASTER_SKETCH_NAME : layerName || "AyaForge_Artwork";
        placedLayerId = active.id;

        if (layout) {
          await transformActiveLayerToLayout(doc, layout, isBackground || isMasterSketch);
        }

        if (isMasterSketch) {
          active.opacity = 38;
          await action.batchPlay(
            [
              {
                _obj: "set",
                _target: [{ _ref: "layer", _enum: "ordinal", _value: "targetEnum" }],
                to: {
                  _obj: "layer",
                  mode: { _enum: "blendMode", _value: "multiply" }
                }
              }
            ],
            {}
          );
          await setLayerColorTag("gray");
        } else {
          if (colorTag) await setLayerColorTag(colorTag);
          if (applyCutout) {
            cutoutApplied = await applyAutoCutoutMask();
          }
        }

        if (promptData) {
          saveLayerPromptEntry(doc.id, active.id, promptData);
        }
      }
    },
    { commandName: `AyaForge AI: Place ${layerName || "Artwork"}` }
  );

  return { docId, layerId: placedLayerId, cutoutApplied };
}

/* ===== إخفاء / إظهار طبقة الاسكتش المرجعية بضغطة زر ===== */
function findLayerRecursive(layers, targetName) {
  for (const layer of layers) {
    if (layer.name === targetName || layer.name.startsWith("00_Master_Sketch")) {
      return layer;
    }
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
      if (!sketchLayer) {
        throw new Error("لم يتم العثور على طبقة الاسكتش المرجعية (00_Master_Sketch_Guide).");
      }
      sketchLayer.visible = !sketchLayer.visible;
      newVisibleState = sketchLayer.visible;
    },
    { commandName: "AyaForge AI: Toggle Master Sketch" }
  );
  return newVisibleState;
}

function subscribeLayerSelection(onChange) {
  try {
    action.addNotificationListener(["select", "make", "delete"], () => {
      onChange(getActiveLayerInfo());
    });
  } catch (err) {
    console.warn("Notification listener skipped:", err);
  }
}

module.exports = {
  MASTER_SKETCH_NAME,
  getCanvasMeta,
  getActiveLayerInfo,
  buildCampaignStructure,
  placeSmartArtwork,
  toggleMasterSketchVisibility,
  subscribeLayerSelection
};
