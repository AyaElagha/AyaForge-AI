#target photoshop

/* AyaForge AI Studio v4.0 — ExtendScript Host (Photoshop 2020–2026+ & Windows 8.1+) */

function ayaGetCanvasMeta() {
    if (!app.documents.length) {
        return JSON.stringify({ error: "يرجى فتح مستند تصميم داخل Photoshop أولاً." });
    }
    var doc = app.activeDocument;
    var oldUnits = app.preferences.rulerUnits;
    app.preferences.rulerUnits = Units.PIXELS;
    var meta = {
        id: doc.id,
        title: doc.name,
        width: Math.round(doc.width.as("px")),
        height: Math.round(doc.height.as("px")),
        resolution: Math.round(doc.resolution)
    };
    app.preferences.rulerUnits = oldUnits;
    return JSON.stringify(meta);
}

function ayaHexToSolidColor(hex) {
    var clean = String(hex || "#FFFFFF").replace("#", "");
    if (clean.length !== 6) clean = "FFFFFF";
    var c = new SolidColor();
    c.rgb.red = parseInt(clean.substring(0, 2), 16);
    c.rgb.green = parseInt(clean.substring(2, 4), 16);
    c.rgb.blue = parseInt(clean.substring(4, 6), 16);
    return c;
}

var __ayaTempBP = null;

function ayaBuildStructure(jsonStr) {
    if (!app.documents.length) return JSON.stringify({ error: "لا يوجد مستند مفتوح." });
    __ayaTempBP = JSON.parse(jsonStr);
    var doc = app.activeDocument;
    var oldUnits = app.preferences.rulerUnits;
    app.preferences.rulerUnits = Units.PIXELS;
    doc.suspendHistory("AyaForge AI: Build Poster", "ayaBuildStructureInner()");
    app.preferences.rulerUnits = oldUnits;
    return JSON.stringify({ ok: true, count: __ayaTempBP.layers.length });
}

function ayaBuildStructureInner() {
    var bp = __ayaTempBP;
    var doc = app.activeDocument;
    var rootGroup = doc.layerSets.add();
    rootGroup.name = "✦ " + (bp.projectTitle || "AyaForge Campaign");
    var w = doc.width.as("px");
    var h = doc.height.as("px");

    for (var i = 0; i < bp.layers.length; i++) {
        var item = bp.layers[i];
        var g = rootGroup.layerSets.add();
        g.name = item.group || ("0" + (i + 1) + "_Group");

        if (item.kind === "text" || item.kind === "cta") {
            var tLayer = g.artLayers.add();
            tLayer.kind = LayerKind.TEXT;
            tLayer.name = item.name || "Arabic_Text";
            var ti = tLayer.textItem;
            ti.kind = TextType.PARAGRAPHTEXT;
            ti.width = new UnitValue(Math.max(120, (item.layout.widthPct / 100) * w), "px");
            ti.height = new UnitValue(Math.max(60, (item.layout.heightPct / 100) * h), "px");
            ti.position = [
                new UnitValue((item.layout.xPct / 100) * w, "px"),
                new UnitValue((item.layout.yPct / 100) * h, "px")
            ];
            ti.contents = String(item.arabicText || item.name).replace(/\r?\n/g, "\r");
            ti.size = new UnitValue(Math.max(18, (item.fontSizePct / 100) * h), "px");
            ti.color = ayaHexToSolidColor(item.colorHex || "#FFFFFF");
            ti.justification = item.layout.align === "center"
                ? Justification.CENTER
                : (item.layout.align === "left" ? Justification.LEFT : Justification.RIGHT);
            try {
                ti.font = (bp.brandDNA && bp.brandDNA.recommendedArabicFont)
                    ? bp.brandDNA.recommendedArabicFont + "-Bold"
                    : "Tahoma-Bold";
            } catch (e) {
                try { ti.font = "Tahoma-Bold"; } catch (e2) {}
            }
        }
    }
}

function ayaPlaceImageFile(filePath, layerName, xPct, yPct, wPct, hPct, isBg, doCutout) {
    if (!app.documents.length) return JSON.stringify({ error: "لا يوجد مستند مفتوح." });
    var doc = app.activeDocument;
    var oldUnits = app.preferences.rulerUnits;
    app.preferences.rulerUnits = Units.PIXELS;

    var desc = new ActionDescriptor();
    desc.putPath(charIDToTypeID("null"), new File(filePath));
    desc.putEnumerated(charIDToTypeID("FTcs"), charIDToTypeID("QCSt"), charIDToTypeID("Qcsa"));
    executeAction(charIDToTypeID("Plc "), desc, DialogModes.NO);

    var active = doc.activeLayer;
    if (layerName) active.name = layerName;

    var b = active.bounds;
    var curW = Math.max(1, b[2].as("px") - b[0].as("px"));
    var curH = Math.max(1, b[3].as("px") - b[1].as("px"));
    var docW = doc.width.as("px");
    var docH = doc.height.as("px");
    var targetW = (wPct / 100) * docW;
    var targetH = (hPct / 100) * docH;
    var ratio = isBg ? Math.max(targetW / curW, targetH / curH) : Math.min(targetW / curW, targetH / curH);
    active.resize(ratio * 100, ratio * 100, AnchorPosition.MIDDLECENTER);

    var nb = active.bounds;
    var curCX = (nb[0].as("px") + nb[2].as("px")) / 2;
    var curCY = (nb[1].as("px") + nb[3].as("px")) / 2;
    var targetCX = ((xPct / 100) * docW) + targetW / 2;
    var targetCY = ((yPct / 100) * docH) + targetH / 2;
    active.translate(targetCX - curCX, targetCY - curCY);

    if (doCutout) {
        try {
            executeAction(stringIDToTypeID("autoCutout"), new ActionDescriptor(), DialogModes.NO);
            var mDesc = new ActionDescriptor();
            mDesc.putClass(charIDToTypeID("Nw  "), charIDToTypeID("Chnl"));
            var ref = new ActionReference();
            ref.putEnumerated(charIDToTypeID("Chnl"), charIDToTypeID("Chnl"), charIDToTypeID("Msk "));
            mDesc.putReference(charIDToTypeID("At  "), ref);
            mDesc.putEnumerated(charIDToTypeID("Usng"), charIDToTypeID("UsrM"), charIDToTypeID("RvlS"));
            executeAction(charIDToTypeID("Mk  "), mDesc, DialogModes.NO);
        } catch (e) {}
    }

    app.preferences.rulerUnits = oldUnits;
    return JSON.stringify({ ok: true });
}
