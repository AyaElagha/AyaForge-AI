(function () {
  var cs = window.__adobe_cep__ || null;
  var nodeFs = typeof require === "function" ? require("fs") : null;
  var nodeOs = typeof require === "function" ? require("os") : null;
  var nodePath = typeof require === "function" ? require("path") : null;
  var $ = function (id) { return document.getElementById(id); };

  function evalJSX(script) {
    return new Promise(function (resolve) {
      if (!cs) return resolve('{"error":"يعمل هذا الوضع داخل Adobe Photoshop فقط."}');
      cs.evalScript(script, function (res) { resolve(res); });
    });
  }

  function showToast(msg, type) {
    var b = $("toastBar");
    b.textContent = msg;
    b.className = "toast-bar show " + (type || "info");
  }

  $("btnEnterStudio").addEventListener("click", async function () {
    $("dedicationSplash").classList.add("hidden");
    var res = await evalJSX("ayaGetCanvasMeta()");
    try {
      var meta = JSON.parse(res);
      if (meta.width) $("canvasSizeBadge").textContent = meta.width + "×" + meta.height + " px";
    } catch (e) {}
  });

  $("cepApiKey").value = localStorage.getItem("aya_cep_key") || "";
  $("cepProvider").value = localStorage.getItem("aya_cep_prov") || "gemini";

  $("btnSaveCepKey").addEventListener("click", function () {
    localStorage.setItem("aya_cep_key", $("cepApiKey").value.trim());
    localStorage.setItem("aya_cep_prov", $("cepProvider").value);
    showToast("تم حفظ المفتاح بنجاح ✦", "success");
  });

  async function genCloudImage(provider, apiKey, prompt, transparent) {
    if (provider === "openai") {
      var body = { model: "gpt-image-1", prompt: prompt, size: "1024x1024" };
      if (transparent) { body.background = "transparent"; body.output_format = "png"; }
      var r = await fetch("https://api.openai.com/v1/images/generations", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + apiKey },
        body: JSON.stringify(body)
      });
      var d = await r.json();
      return { b64: d.data[0].b64_json, nativeAlpha: Boolean(transparent) };
    } else {
      var url = "https://generativelanguage.googleapis.com/v1beta/models/imagen-3.0-generate-002:predict?key=" + encodeURIComponent(apiKey);
      var r2 = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ instances: [{ prompt: prompt }], parameters: { sampleCount: 1, aspectRatio: "1:1" } })
      });
      var d2 = await r2.json();
      return { b64: d2.predictions[0].bytesBase64Encoded, nativeAlpha: false };
    }
  }

  $("btnCepRun").addEventListener("click", async function () {
    var apiKey = $("cepApiKey").value.trim();
    var provider = $("cepProvider").value;
    var preset = $("cepPreset").value;
    var idea = $("cepIdea").value.trim();
    var doImages = $("cepGenImages").checked;

    if (!apiKey) return showToast("أدخل مفتاح API أولاً.", "error");
    if (!idea) return showToast("اكتب فكرة التصميم أولاً.", "error");

    var btn = $("btnCepRun");
    btn.disabled = true;
    showToast("1/ جاري تحليل الفكرة وهندسة الطبقات...", "info");

    try {
      var sys = "Return ONLY valid JSON: {projectTitle, brandDNA:{primaryHex,accentHex,recommendedArabicFont}, layers:[{order,kind:'background'|'subject'|'icon'|'text'|'cta',group,name,cutout:boolean,layout:{xPct,yPct,widthPct,heightPct,align},arabicText,fontSizePct,colorHex,renderPrompt}]}. Put NO text inside image prompts.";
      var rawText = "";
      if (provider === "gemini") {
        var r = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=" + encodeURIComponent(apiKey), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            system_instruction: { parts: [{ text: sys }] },
            contents: [{ parts: [{ text: "Preset: " + preset + "\nRequest: " + idea }] }],
            generationConfig: { responseMimeType: "application/json" }
          })
        });
        var d = await r.json();
        rawText = d.candidates[0].content.parts[0].text;
      } else {
        var r2 = await fetch("https://api.openai.com/v1/chat/completions", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer " + apiKey },
          body: JSON.stringify({
            model: "gpt-4o-mini",
            response_format: { type: "json_object" },
            messages: [{ role: "system", content: sys }, { role: "user", content: "Preset: " + preset + "\nRequest: " + idea }]
          })
        });
        var d2 = await r2.json();
        rawText = d2.choices[0].message.content;
      }

      var bp = JSON.parse(rawText);

      // 2. توليد الصور وتركيبها إذا كان الخيار مفعلاً
      if (doImages && nodeFs && nodeOs && nodePath) {
        for (var i = 0; i < bp.layers.length; i++) {
          var item = bp.layers[i];
          if (item.kind === "text" || item.kind === "cta") continue;
          showToast("جاري توليد وتركيب: " + item.name + "...", "info");
          var imgRes = await genCloudImage(provider, apiKey, item.renderPrompt, Boolean(item.cutout));
          var tmpFile = nodePath.join(nodeOs.tmpdir(), "ayaforge_cep_" + Date.now() + "_" + i + ".png");
          nodeFs.writeFileSync(tmpFile, Buffer.from(imgRes.b64, "base64"));
          var safePath = tmpFile.replace(/\\/g, "/");
          var isBg = item.kind === "background";
          var doCut = Boolean(item.cutout) && !imgRes.nativeAlpha;
          await evalJSX(
            "ayaPlaceImageFile(" +
              JSON.stringify(safePath) + "," +
              JSON.stringify(item.name) + "," +
              (item.layout.xPct || 0) + "," +
              (item.layout.yPct || 0) + "," +
              (item.layout.widthPct || 100) + "," +
              (item.layout.heightPct || 100) + "," +
              isBg + "," +
              doCut + ")"
          );
        }
      }

      // 3. بناء النصوص العربية فوق الصور
      await evalJSX("ayaBuildStructure(" + JSON.stringify(JSON.stringify(bp)) + ")");
      showToast("اكتمل بناء وتوليد البوستر في Photoshop بنجاح ✦", "success");
    } catch (err) {
      showToast("حدث خطأ: " + err.message, "error");
    } finally {
      btn.disabled = false;
    }
  });
})();
