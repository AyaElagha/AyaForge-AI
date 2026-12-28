const { app, core, action } = require("photoshop");
const { storage } = require("uxp");
const { saveLayerPromptEntry } = require("../storage/vault");

const fs = storage.localFileSystem;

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
    name: layer.name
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

async function buildStructuredLayers(blueprint) {
  const createdRecords = [];

  await core.executeAsModal(
    async () => {
      const doc = app.activeDocument;
      if (!doc) throw new Error("لا يوجد مستند مفتوح في Photoshop.");

      const rootGroup = await doc.createLayerGroup({
        name: `✦ ${blueprint.projectTitle || "AyaForge Project"}`
      });
      const subGroups = {};

      // ننشئ الطبقات بالترتيب العكسي لتظهر الخلفية في الأسفل والإضاءة في الأعلى
      const ordered = [...blueprint.layers].sort((a, b) => (a.order || 0) - (b.order || 0));

      for (const item of ordered) {
        const groupName = item.group || "01_Layers";
        if (!subGroups[groupName]) {
          const g = await doc.createLayerGroup({ name: groupName });
          g.move(rootGroup, "placeInside");
          subGroups[groupName] = g;
        }

        const layerName = `${String(item.order || 1).padStart(2, "0")}_${item.name}`;
        const layer = await doc.createLayer({ name: layerName });
        layer.move(subGroups[groupName], "placeInside");

        await setLayerColorTag(item.colorTag || "blue");

        saveLayerPromptEntry(doc.id, layer.id, {
          sketchPrompt: item.sketchPrompt || "",
          renderPrompt: item.renderPrompt || "",
          group: groupName
        });

        createdRecords.push({
          docId: doc.id,
          layerId: layer.id,
          layerName,
          item
        });
      }
    },
    { commandName: "AyaForge AI: Build Layer Blueprint" }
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

async function placeBase64AsSmartObject(base64Png, layerName, colorTag, promptData) {
  const tempFolder = await fs.getTemporaryFolder();
  const fileName = `ayaforge_${Date.now()}.png`;
  const tempFile = await tempFolder.createFile(fileName, { overwrite: true });
  await tempFile.write(base64ToArrayBuffer(base64Png), { format: storage.formats.binary });
  const token = fs.createSessionToken(tempFile);

  let placedLayerId = null;
  let docId = null;

  await core.executeAsModal(
    async () => {
      const doc = app.activeDocument;
      if (!doc) throw new Error("لا يوجد مستند مفتوح في Photoshop.");
      docId = doc.id;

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
        if (layerName) active.name = layerName;
        placedLayerId = active.id;
        if (colorTag) await setLayerColorTag(colorTag);
        if (promptData) {
          saveLayerPromptEntry(doc.id, active.id, promptData);
        }
      }
    },
    { commandName: `AyaForge AI: Place ${layerName || "Artwork"}` }
  );

  return { docId, layerId: placedLayerId };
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
  getCanvasMeta,
  getActiveLayerInfo,
  buildStructuredLayers,
  placeBase64AsSmartObject,
  subscribeLayerSelection
};
