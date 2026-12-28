const VALID_KINDS = ["background", "subject", "icon", "vfx", "text", "cta"];
const VALID_COLORS = ["blue", "green", "yellowColor", "violet", "orange", "gray", "red"];

function clamp(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeHex(hex, fallback) {
  const clean = String(hex || "").trim();
  if (/^#[0-9a-fA-F]{6}$/.test(clean)) return clean.toUpperCase();
  if (/^[0-9a-fA-F]{6}$/.test(clean)) return `#${clean.toUpperCase()}`;
  return fallback;
}

function boxesOverlap(a, b, margin = 2) {
  return !(
    a.xPct + a.widthPct <= b.xPct + margin ||
    b.xPct + b.widthPct <= a.xPct + margin ||
    a.yPct + a.heightPct <= b.yPct + margin ||
    b.yPct + b.heightPct <= a.yPct + margin
  );
}

function validateAndSanitizeBlueprint(raw, preferredFont = "Cairo", brandKitOverride = null) {
  if (!raw || typeof raw !== "object") {
    throw new Error("المخطط المرجع من الذكاء الاصطناعي فارغ أو غير صالح.");
  }

  const rawDna = raw.brandDNA || {};
  const kit = brandKitOverride || {};
  const brandDNA = {
    primaryHex: sanitizeHex(kit.primaryHex || rawDna.primaryHex, "#0F4C81"),
    secondaryHex: sanitizeHex(kit.secondaryHex || rawDna.secondaryHex, "#F5FAFF"),
    accentHex: sanitizeHex(kit.accentHex || rawDna.accentHex, "#E7BF4B"),
    textPrimaryHex: sanitizeHex(rawDna.textPrimaryHex, "#FFFFFF"),
    textSecondaryHex: sanitizeHex(rawDna.textSecondaryHex, "#E2ECF5"),
    lighting: String(rawDna.lighting || "Soft luxury studio key light with subtle golden rim light"),
    mood: String(kit.tone || rawDna.mood || "Luxury commercial advertising agency style"),
    recommendedArabicFont: String(kit.arabicFont || rawDna.recommendedArabicFont || preferredFont || "Cairo"),
    fallbackArabicFont: String(rawDna.fallbackArabicFont || "Tajawal"),
    styleLockPrompt: String(
      rawDna.styleLockPrompt ||
        "Ultra-luxury commercial studio quality, cohesive lighting and color grading, 8k, strictly no text inside images"
    )
  };

  const rawLayers = Array.isArray(raw.layers) ? raw.layers : [];
  if (!rawLayers.length) {
    throw new Error("لم يتم توليد أي طبقات صالحة في المخطط.");
  }

  const layers = rawLayers.map((item, idx) => {
    const kind = VALID_KINDS.includes(item.kind) ? item.kind : "icon";
    const isBg = kind === "background";
    const rawLayout = item.layout || {};
    const layout = {
      xPct: isBg ? 0 : clamp(rawLayout.xPct, 2, 85, kind === "subject" ? 46 : 6),
      yPct: isBg ? 0 : clamp(rawLayout.yPct, 2, 88, 12 + idx * 10),
      widthPct: isBg ? 100 : clamp(rawLayout.widthPct, 12, 96, kind === "subject" ? 50 : 44),
      heightPct: isBg ? 100 : clamp(rawLayout.heightPct, 6, 96, kind === "cta" ? 9 : 18),
      align: ["right", "center", "left"].includes(rawLayout.align)
        ? rawLayout.align
        : kind === "cta"
          ? "center"
          : "right"
    };

    if (!isBg) {
      if (layout.xPct + layout.widthPct > 98) layout.widthPct = Math.max(12, 98 - layout.xPct);
      if (layout.yPct + layout.heightPct > 98) layout.heightPct = Math.max(6, 98 - layout.yPct);
    }

    return {
      order: clamp(item.order, 1, 30, idx + 1),
      kind,
      group: String(item.group || `${String(idx + 1).padStart(2, "0")}_Group`),
      name: String(item.name || `Layer_${idx + 1}`).replace(/[^\w\u0600-\u06FF\-\s]/g, "_").trim(),
      colorTag: VALID_COLORS.includes(item.colorTag) ? item.colorTag : "blue",
      cutout: kind === "subject" || kind === "icon" ? item.cutout !== false : Boolean(item.cutout),
      layout,
      sketchPrompt: String(item.sketchPrompt || ""),
      renderPrompt: String(item.renderPrompt || item.sketchPrompt || ""),
      arabicText: String(item.arabicText || ""),
      fontStyle: item.fontStyle === "Regular" ? "Regular" : "Bold",
      fontSizePct: clamp(item.fontSizePct, 1.8, 12, kind === "cta" ? 3.0 : 5.2),
      colorHex: sanitizeHex(item.colorHex, kind === "cta" ? "#080A10" : brandDNA.textPrimaryHex),
      bgHex: sanitizeHex(item.bgHex, brandDNA.accentHex),
      status: "pending"
    };
  });

  // Anti-Overlap Guard between Hero Subject & Arabic Typography
  const subjectLayer = layers.find((l) => l.kind === "subject");
  const textLayers = layers.filter((l) => l.kind === "text" || l.kind === "cta");

  if (subjectLayer && textLayers.length) {
    const subjCenter = subjectLayer.layout.xPct + subjectLayer.layout.widthPct / 2;
    const subjectOnRight = subjCenter >= 50;

    let stackY = 14;
    for (const tl of textLayers) {
      if (boxesOverlap(tl.layout, subjectLayer.layout, 3)) {
        if (subjectOnRight) {
          tl.layout.xPct = 5;
          tl.layout.widthPct = Math.min(43, Math.max(30, subjectLayer.layout.xPct - 7));
        } else {
          tl.layout.xPct = Math.min(54, subjectLayer.layout.xPct + subjectLayer.layout.widthPct + 3);
          tl.layout.widthPct = Math.max(30, 95 - tl.layout.xPct);
        }
        tl.layout.yPct = clamp(stackY, 10, 82, stackY);
      }
      stackY = Math.max(stackY, tl.layout.yPct + tl.layout.heightPct + 5);
    }
  }

  layers.sort((a, b) => a.order - b.order);

  return {
    projectTitle: String(raw.projectTitle || "AyaForge Luxury Poster"),
    creativeBriefArabic: String(raw.creativeBriefArabic || "تصميم إعلاني احترافي متكامل الطبقات والهوية."),
    brandDNA,
    masterSketchPrompt: String(
      raw.masterSketchPrompt ||
        "Clean graphic designer wireframe layout sketch showing balanced placement of subject, headline zone, and CTA button"
    ),
    layers
  };
}

/**
 * إعادة هندسة إحداثيات المخطط لمقاس جديد (Story 9:16 أو Square 1:1 أو Banner 16:9)
 */
function adaptBlueprintForAspect(blueprint, targetPreset) {
  const clone = JSON.parse(JSON.stringify(blueprint));
  let idxText = 0;

  for (const layer of clone.layers) {
    if (layer.kind === "background") {
      layer.layout = { xPct: 0, yPct: 0, widthPct: 100, heightPct: 100, align: "center" };
    } else if (targetPreset === "story") {
      // Story 1080x1920: نصوص في الأعلى، شخصية في المنتصف-الأسفل، CTA في الأسفل
      if (layer.kind === "subject") {
        layer.layout = { xPct: 10, yPct: 42, widthPct: 80, heightPct: 44, align: "center" };
      } else if (layer.kind === "icon") {
        layer.layout = { xPct: 74, yPct: 6, widthPct: 20, heightPct: 12, align: "right" };
      } else if (layer.kind === "cta") {
        layer.layout = { xPct: 18, yPct: 88, widthPct: 64, heightPct: 7, align: "center" };
      } else if (layer.kind === "text") {
        const y = idxText === 0 ? 12 : 26;
        layer.layout = { xPct: 8, yPct: y, widthPct: 84, heightPct: 13, align: "center" };
        idxText++;
      }
    } else if (targetPreset === "banner") {
      // Wide Banner 1920x1080: شخصية يمين 42%، نصوص يسار 48%
      if (layer.kind === "subject") {
        layer.layout = { xPct: 54, yPct: 8, widthPct: 42, heightPct: 88, align: "right" };
      } else if (layer.kind === "icon") {
        layer.layout = { xPct: 4, yPct: 6, widthPct: 12, heightPct: 20, align: "left" };
      } else if (layer.kind === "cta") {
        layer.layout = { xPct: 6, yPct: 74, widthPct: 30, heightPct: 12, align: "center" };
      } else if (layer.kind === "text") {
        const y = idxText === 0 ? 18 : 44;
        layer.layout = { xPct: 6, yPct: y, widthPct: 44, heightPct: 22, align: "right" };
        idxText++;
      }
    } else {
      // Square 1080x1080
      if (layer.kind === "subject") {
        layer.layout = { xPct: 48, yPct: 14, widthPct: 48, heightPct: 82, align: "right" };
      } else if (layer.kind === "icon") {
        layer.layout = { xPct: 6, yPct: 6, widthPct: 18, heightPct: 18, align: "left" };
      } else if (layer.kind === "cta") {
        layer.layout = { xPct: 6, yPct: 75, widthPct: 38, heightPct: 10, align: "center" };
      } else if (layer.kind === "text") {
        const y = idxText === 0 ? 20 : 46;
        layer.layout = { xPct: 5, yPct: y, widthPct: 41, heightPct: 20, align: "right" };
        idxText++;
      }
    }
  }
  return clone;
}

module.exports = {
  validateAndSanitizeBlueprint,
  adaptBlueprintForAspect,
  sanitizeHex,
  clamp
};
