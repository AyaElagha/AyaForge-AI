(function () {
  var cs = window.__adobe_cep__ || null;
  var $ = function (id) { return document.getElementById(id); };

  function evalJSX(script, cb) {
    if (!cs) {
      if (cb) cb('{"error":"يعمل هذا الوضع داخل Adobe Photoshop فقط."}');
      return;
    }
    cs.evalScript(script, cb || function () {});
  }

  function showToast(msg, type) {
    var b = $("toastBar");
    b.textContent = msg;
    b.className = "toast-bar show " + (type || "info");
  }

  $("btnEnterStudio").addEventListener("click", function () {
    $("dedicationSplash").classList.add("hidden");
    evalJSX("ayaGetCanvasMeta()", function (res) {
      try {
        var meta = JSON.parse(res);
        if (meta.width) $("canvasSizeBadge").textContent = meta.width + "×" + meta.height + " px";
      } catch (e) {}
    });
  });

  $("cepApiKey").value = localStorage.getItem("aya_cep_key") || "";
  $("cepProvider").value = localStorage.getItem("aya_cep_prov") || "gemini";

  $("btnSaveCepKey").addEventListener("click", function () {
    localStorage.setItem("aya_cep_key", $("cepApiKey").value.trim());
    localStorage.setItem("aya_cep_prov", $("cepProvider").value);
    showToast("تم حفظ المفتاح بنجاح ✦", "success");
  });

  $("btnCepRun").addEventListener("click", async function () {
    var apiKey = $("cepApiKey").value.trim();
    var provider = $("cepProvider").value;
    var idea = $("cepIdea").value.trim();
    if (!apiKey) return showToast("أدخل مفتاح API أولاً.", "error");
    if (!idea) return showToast("اكتب فكرة التصميم أولاً.", "error");

    showToast("جاري تحليل الفكرة وهندسة الطبقات...", "info");
    try {
      var sys = "Return ONLY valid JSON: {projectTitle, brandDNA:{primaryHex,accentHex,recommendedArabicFont}, layers:[{order,kind:'background'|'subject'|'text'|'cta',group,name,layout:{xPct,yPct,widthPct,heightPct,align},arabicText,fontSizePct,colorHex,renderPrompt}]}";
      var rawText = "";
      if (provider === "gemini") {
        var r = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=" + encodeURIComponent(apiKey), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            system_instruction: { parts: [{ text: sys }] },
            contents: [{ parts: [{ text: idea }] }],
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
            messages: [{ role: "system", content: sys }, { role: "user", content: idea }]
          })
        });
        var d2 = await r2.json();
        rawText = d2.choices[0].message.content;
      }
      var safeJson = JSON.stringify(rawText);
      evalJSX("ayaBuildStructure(" + safeJson + ")", function (res) {
        showToast("تم بناء الطبقات والنصوص العربية في Photoshop بنجاح ✦", "success");
      });
    } catch (err) {
      showToast("حدث خطأ: " + err.message, "error");
    }
  });
})();
