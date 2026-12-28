/* AyaForge AI CEP - Hardened Runtime (v4.0.0-patched) */
(function () {
  "use strict";

  const csInterface = typeof CSInterface !== "undefined" ? new CSInterface() : null;

  const state = {
    isBusy: false,
    provider: "gemini",
    apiKey: "",
  };

  const els = {
    errorBox: document.querySelector(".error-banner, #errorBox, [data-error]"),
    providerSelect: document.querySelector("#providerSelect, select[name='provider']"),
    apiKeyInput: document.querySelector("#apiKeyInput, input[type='password'], input[name='apiKey']"),
    saveKeyBtn: document.querySelector("#saveKeyBtn, [data-action='save-key']"),
    presetSelect: document.querySelector("#presetSelect, select[name='preset']"),
    promptInput: document.querySelector("#promptInput, textarea"),
    autoCompositeCheckbox: document.querySelector("#autoComposite, input[type='checkbox']"),
    generateBtn: document.querySelector("#generateBtn, [data-action='generate'], button.primary"),
    statusBadge: document.querySelector("#statusBadge, .status-badge, [data-status]"),
  };

  function showError(message) {
    const text = String(message || "حدث خطأ غير متوقع.");
    if (els.errorBox) {
      els.errorBox.textContent = `حدث خطأ: ${text}`;
      els.errorBox.style.display = "block";
    }
    console.error("[AyaForge CEP]", text);
  }

  function clearError() {
    if (els.errorBox) {
      els.errorBox.textContent = "";
      els.errorBox.style.display = "none";
    }
  }

  function setBusy(busy, label) {
    state.isBusy = busy;
    if (els.generateBtn) {
      els.generateBtn.disabled = busy;
      if (label) els.generateBtn.dataset.prevText = els.generateBtn.dataset.prevText || els.generateBtn.textContent;
      if (busy && label) els.generateBtn.textContent = label;
      if (!busy && els.generateBtn.dataset.prevText) {
        els.generateBtn.textContent = els.generateBtn.dataset.prevText;
      }
    }
    if (els.statusBadge && label) {
      els.statusBadge.textContent = label;
    }
  }

  function safeJsonParse(rawText) {
    if (typeof rawText !== "string") return null;
    const cleaned = rawText
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();
    try {
      return JSON.parse(cleaned);
    } catch (_) {
      return null;
    }
  }

  function evalJSX(script) {
    return new Promise((resolve, reject) => {
      if (!csInterface) {
        reject(new Error("واجهة CSInterface غير متوفرة داخل CEP."));
        return;
      }
      csInterface.evalScript(script, (res) => {
        if (res === undefined || res === null || res === "EvalScript error.") {
          reject(new Error("فشل تنفيذ أمر ExtendScript داخل فوتوشوب."));
          return;
        }
        const parsed = safeJsonParse(res);
        if (parsed && parsed.error) {
          reject(new Error(parsed.error));
          return;
        }
        resolve(parsed || res);
      });
    });
  }

  async function ensureDocumentReady() {
    const info = await evalJSX(`
      (function () {
        if (!app.documents || app.documents.length === 0) {
          return JSON.stringify({ error: "افتحي مستنداً في فوتوشوب أولاً." });
        }
        var doc = app.activeDocument;
        var layers = doc.layers;
        var activeName = "";
        try { activeName = doc.activeLayer ? doc.activeLayer.name : ""; } catch (e) {}
        return JSON.stringify({
          ok: true,
          name: doc.name,
          width: doc.width.as("px"),
          height: doc.height.as("px"),
          layersCount: layers ? layers.length : 0,
          activeLayer: activeName
        });
      })();
    `);
    if (!info || !info.ok) {
      throw new Error((info && info.error) || "تعذر قراءة حالة المستند.");
    }
    return info;
  }

  function extractGeminiOutput(payload) {
    if (!payload || typeof payload !== "object") {
      throw new Error("استجابة Gemini فارغة أو غير صالحة.");
    }
    if (payload.error) {
      throw new Error(payload.error.message || "رفضت خدمة Gemini الطلب.");
    }
    const candidates = Array.isArray(payload.candidates) ? payload.candidates : [];
    if (candidates.length === 0) {
      const reason = payload.promptFeedback && payload.promptFeedback.blockReason;
      throw new Error(reason ? `تم حظر الطلب من Gemini (${reason}).` : "لم تُرجِع Gemini أي نتائج.");
    }
    const first = candidates[0] || {};
    const parts = first.content && Array.isArray(first.content.parts) ? first.content.parts : [];
    if (parts.length === 0) {
      throw new Error("محتوى رد Gemini فارغ (parts غير موجودة).");
    }

    let text = "";
    let inlineImage = null;

    for (const part of parts) {
      if (!part || typeof part !== "object") continue;
      if (typeof part.text === "string") text += part.text;
      const inline = part.inlineData || part.inline_data;
      if (inline && inline.data) {
        inlineImage = {
          mimeType: inline.mimeType || inline.mime_type || "image/png",
          base64: inline.data,
        };
      }
    }

    return { text: text.trim(), image: inlineImage };
  }

  async function callGeminiPlan(apiKey, prompt, preset) {
    const endpoint =
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=" +
      encodeURIComponent(apiKey);

    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [
              {
                text:
                  `أنت مصمم إعلانات محترف. النمط: ${preset || "بوستر سوشيال ميديا"}. ` +
                  `اكتب خطة تصميم مختصرة بصيغة JSON تحتوي على headline و subheadline و visualPrompt بالإنجليزية: ${prompt}`,
              },
            ],
          },
        ],
      }),
    });

    const rawText = await response.text();
    const json = safeJsonParse(rawText);

    if (!response.ok) {
      const msg = (json && json.error && json.error.message) || `HTTP ${response.status}`;
      throw new Error(`خطأ من Gemini API: ${msg}`);
    }

    return extractGeminiOutput(json);
  }

  function loadSavedSettings() {
    try {
      const savedKey = localStorage.getItem("ayaforge_api_key") || "";
      const savedProvider = localStorage.getItem("ayaforge_provider") || "gemini";
      state.apiKey = savedKey;
      state.provider = savedProvider;
      if (els.apiKeyInput && savedKey) els.apiKeyInput.value = savedKey;
      if (els.providerSelect) els.providerSelect.value = savedProvider;
    } catch (_) {
      // تجاهل أخطاء التخزين المحلي في بعض نسخ CEP
    }
  }

  function bindEvents() {
    if (els.saveKeyBtn) {
      els.saveKeyBtn.addEventListener("click", () => {
        clearError();
        const key = (els.apiKeyInput && els.apiKeyInput.value || "").trim();
        const provider = (els.providerSelect && els.providerSelect.value) || "gemini";
        if (!key) {
          showError("يرجى إدخال مفتاح API قبل الحفظ.");
          return;
        }
        state.apiKey = key;
        state.provider = provider;
        try {
          localStorage.setItem("ayaforge_api_key", key);
          localStorage.setItem("ayaforge_provider", provider);
        } catch (_) {}
        if (els.statusBadge) els.statusBadge.textContent = "جاهز";
      });
    }

    if (els.generateBtn) {
      els.generateBtn.addEventListener("click", async () => {
        if (state.isBusy) return;
        clearError();

        const apiKey = ((els.apiKeyInput && els.apiKeyInput.value) || state.apiKey || "").trim();
        const prompt = (els.promptInput && els.promptInput.value || "").trim();
        const preset = (els.presetSelect && els.presetSelect.value) || "";

        if (!apiKey) {
          showError("مفتاح API غير موجود.");
          return;
        }
        if (!prompt) {
          showError("اكتبي فكرة التصميم أولاً.");
          return;
        }

        try {
          setBusy(true, "جاري فحص المستند...");
          const docInfo = await ensureDocumentReady();

          setBusy(true, "جاري التحليل...");
          const plan = await callGeminiPlan(apiKey, prompt, preset);

          console.log("[AyaForge CEP] Doc:", docInfo, "Plan:", plan);
          setBusy(false, "تم التحليل بنجاح");
        } catch (err) {
          setBusy(false, "خطأ");
          showError(err && err.message ? err.message : "Cannot read property '0' of undefined");
        }
      });
    }
  }

  window.addEventListener("error", (ev) => {
    showError(ev && ev.message ? ev.message : "خطأ غير متوقع في الواجهة.");
  });

  window.addEventListener("unhandledrejection", (ev) => {
    const reason = ev && ev.reason && (ev.reason.message || ev.reason);
    showError(reason || "فشل وعد غير متزامن (Promise).");
  });

  loadSavedSettings();
  bindEvents();
})();
