const { shell } = require("uxp");

const CURRENT_VERSION = "3.0.0";

function compareSemver(a, b) {
  const pa = String(a).replace(/^v/i, "").split(".").map((n) => parseInt(n, 10) || 0);
  const pb = String(b).replace(/^v/i, "").split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) > (pb[i] || 0)) return 1;
    if ((pa[i] || 0) < (pb[i] || 0)) return -1;
  }
  return 0;
}

async function checkForUpdates(repoPath) {
  const repo = (repoPath || "Dev-saged/AyaForge-AI").trim();
  const res = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
    headers: { Accept: "application/vnd.github+json" }
  });

  if (res.status === 404) {
    return {
      hasUpdate: false,
      latestVersion: CURRENT_VERSION,
      notes: "لا يوجد إصدار منشور بعد في قسم Releases على هذا المستودع.",
      exeUrl: `https://github.com/${repo}/releases`,
      ccxUrl: `https://github.com/${repo}/releases`
    };
  }
  if (!res.ok) {
    throw new Error(`تعذر الوصول إلى خادم تحديثات GitHub (${res.status}).`);
  }

  const release = await res.json();
  const latestVersion = (release.tag_name || CURRENT_VERSION).replace(/^v/i, "");
  const assets = release.assets || [];
  const exeAsset = assets.find((a) => a.name.toLowerCase().endsWith(".exe"));
  const ccxAsset = assets.find((a) => a.name.toLowerCase().endsWith(".ccx"));

  return {
    hasUpdate: compareSemver(latestVersion, CURRENT_VERSION) > 0,
    latestVersion,
    notes: release.body || "تحسينات عامة في الأداء والاستقرار والواجهة ثلاثية الأبعاد.",
    exeUrl: exeAsset ? exeAsset.browser_download_url : release.html_url,
    ccxUrl: ccxAsset ? ccxAsset.browser_download_url : release.html_url
  };
}

function openDownloadUrl(url) {
  if (url && shell && typeof shell.openExternal === "function") shell.openExternal(url);
}

module.exports = {
  CURRENT_VERSION,
  checkForUpdates,
  openDownloadUrl
};
