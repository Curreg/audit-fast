// Audit Fast v1.1.0 - popup UI. Uses textContent only (no innerHTML), no inline handlers.
(function () {
  "use strict";

  const LANGS = [
    ["en", "English"], ["id", "Bahasa Indonesia"], ["zh_CN", "简体中文"], ["zh_TW", "繁體中文"],
    ["es", "Español"], ["hi", "हिन्दी"], ["pt_BR", "Português (Brasil)"], ["ru", "Русский"],
    ["ja", "日本語"], ["de", "Deutsch"], ["fr", "Français"], ["fil", "Filipino"],
    ["sv", "Svenska"], ["ko", "한국어"], ["nl", "Nederlands"]
  ];
  const KIND_KEY = {
    "openai-style": "kindOpenai", "google-api": "kindGoogle",
    "github-token": "kindGithub", "large-text": "kindLarge"
  };

  const $ = function (id) { return document.getElementById(id); };
  let dict = {}, fallback = {}, lang = "en", state = null, lastEntry = null, resetArmedAt = 0;

  function t(key, vars) {
    let s = (dict[key] !== undefined) ? dict[key] : (fallback[key] !== undefined ? fallback[key] : key);
    if (vars) Object.keys(vars).forEach(function (k) { s = s.split("{" + k + "}").join(String(vars[k])); });
    return s;
  }

  async function loadDict(code) {
    try {
      const r = await fetch("_locales/" + code + "/messages.json");
      const j = await r.json();
      const out = {};
      Object.keys(j).forEach(function (k) { out[k] = j[k].message; });
      return out;
    } catch (e) { return {}; }
  }

  function pickLang(stored) {
    const codes = LANGS.map(function (l) { return l[0]; });
    if (stored && codes.indexOf(stored) !== -1) return stored;
    const nav = (navigator.language || "en").replace("-", "_");
    if (codes.indexOf(nav) !== -1) return nav;
    const base = nav.split("_")[0];
    const alias = { zh: "zh_CN", pt: "pt_BR", tl: "fil" };
    if (base === "zh" && /TW|HK|MO/.test(nav)) return "zh_TW";
    if (alias[base]) return alias[base];
    if (codes.indexOf(base) !== -1) return base;
    return "en";
  }

  function send(msg) {
    return new Promise(function (resolve) {
      chrome.runtime.sendMessage(msg, function (res) {
        if (chrome.runtime.lastError || !res) {
          resolve({ status: "error", message: (chrome.runtime.lastError && chrome.runtime.lastError.message) || "no response" });
        } else resolve(res);
      });
    });
  }

  function applyI18n() {
    document.documentElement.lang = lang.replace("_", "-");
    document.querySelectorAll("[data-i18n]").forEach(function (el) {
      el.textContent = t(el.getAttribute("data-i18n"));
    });
    $("langSelect").setAttribute("aria-label", t("langLabel"));
  }

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }

  let toastTimer = null;
  function toast(text) {
    const box = $("toast");
    box.textContent = text;
    box.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { box.classList.add("hidden"); }, 2600);
  }

  function statusLabel(status) {
    const map = { ok: ["statusOk", "b-ok"], warning: ["statusWarning", "b-warn"],
      error: ["statusError", "b-bad"], blocked: ["statusBlocked", "b-muted"],
      unsupported: ["statusUnsupported", "b-muted"] };
    return map[status] || ["statusError", "b-bad"];
  }

  function frameLabel(frameId) {
    return frameId === 0 ? t("frameMain") : t("frameChild", { n: frameId });
  }

  function renderBreaker(b) {
    const tripped = !!(b && b.halted);
    $("statusPill").className = "pill " + (tripped ? "bad" : "ok");
    $("statusText").textContent = tripped ? t("statusTripped") : t("statusActive");
    $("breakerTitle").textContent = tripped ? t("breakerTripped") : t("breakerArmed");
    $("breakerMsg").textContent = tripped
      ? t("breakerMsgTripped", { stage: (b.lastError && b.lastError.stage) || "-", message: (b.lastError && b.lastError.message) || "-" })
      : t("breakerMsgArmed");
    $("breakerFailures").textContent = "failures: " + ((b && b.failures) || 0);
    $("resetBtn").disabled = !tripped;
  }

  function renderStats(s) {
    $("sRuns").textContent = (s && s.runs) || 0;
    $("sIssues").textContent = (s && s.issues) || 0;
    $("sBlocked").textContent = (s && s.blockedRetries) || 0;
  }

  function renderResult(entry, stats) {
    lastEntry = entry;
    if (!entry) { $("result").classList.add("hidden"); return; }
    $("result").classList.remove("hidden");
    $("mChars").textContent = entry.chars;
    $("mScripts").textContent = entry.scripts;
    $("mKeys").textContent = entry.keyHits;
    $("mFrames").textContent = entry.frames;
    const st = stats || (state && state.stats) || { runs: 0, issues: 0 };
    const lines = entry.error
      ? "[audit-fast] error | stage=" + entry.error.stage
      : "[audit-fast] " + entry.status + " | chars=" + entry.chars.toLocaleString("en-US") +
        " | scripts=" + entry.scripts + " | key_hits=" + entry.keyHits +
        "\nframes=" + entry.frames + " (audited)";
    $("receipt").textContent = lines + "\nsession: runs=" + st.runs + " | issues=" + st.issues;
    const sl = statusLabel(entry.status);
    const badge = $("resultBadge");
    badge.textContent = t(sl[0]);
    badge.className = "badge " + sl[1];
    const list = $("findings");
    list.replaceChildren();
    if (!entry.findings || !entry.findings.length) {
      list.appendChild(el("li", "item", t("noFindings")));
    }
    (entry.findings || []).forEach(function (f) {
      list.appendChild(findingItem(entry, f));
    });
  }

  function findingItem(entry, f) {
    const li = el("li", "item");
    const head = el("div", "head");
    head.appendChild(el("span", "kind", t(KIND_KEY[f.kind] || "kindOpenai")));
    const jump = el("button", "link jump", t("jump"));
    jump.addEventListener("click", async function () {
      const r = await send({ type: "jump", entryId: entry.id, findingId: f.id });
      if (r.status === "ok") toast(t("jumpDone"));
      else if (r.status === "notFound") toast(t("jumpNotFound"));
      else toast(t("jumpStale"));
    });
    head.appendChild(jump);
    li.appendChild(head);
    li.appendChild(el("code", null, f.masked));
    li.appendChild(el("div", "muted", frameLabel(f.frameId)));
    li.appendChild(el("code", null, f.selector));
    return li;
  }

  function renderLog(entries) {
    const list = $("logList");
    list.replaceChildren();
    $("logCount").textContent = (entries || []).length + "/50";
    if (!entries || !entries.length) {
      list.appendChild(el("li", "item muted", t("logEmpty")));
      return;
    }
    entries.forEach(function (e) {
      const li = el("li", "item");
      const head = el("div", "head");
      const sl = statusLabel(e.status);
      head.appendChild(el("span", "badge " + sl[1], t(sl[0])));
      head.appendChild(el("span", "kind", e.host || "-"));
      const time = new Date(e.at);
      head.appendChild(el("span", "muted", time.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })));
      li.appendChild(head);
      const more = el("button", "link", t("seeMore"));
      const box = el("ul", "list hidden");
      more.addEventListener("click", function () {
        const open = box.classList.toggle("hidden") === false;
        more.textContent = open ? t("seeLess") : t("seeMore");
        if (open && !box.childElementCount) {
          (e.findings || []).forEach(function (f) { box.appendChild(findingItem(e, f)); });
          if (!e.findings || !e.findings.length) box.appendChild(el("li", "item muted", t("noFindings")));
        }
      });
      li.appendChild(more);
      li.appendChild(box);
      list.appendChild(li);
    });
  }

  function renderAll(s) {
    state = s;
    renderBreaker(s.breaker);
    renderStats(s.stats);
    renderLog(s.log);
  }

  async function refresh() {
    const s = await send({ type: "state" });
    if (s.status === "ok") renderAll(s);
    return s;
  }

  async function onRun() {
    const btn = $("runBtn");
    btn.disabled = true;
    $("hint").textContent = t("hintRunning");
    const r = await send({ type: "audit" });
    btn.disabled = false;
    $("hint").textContent = t("hintIdle");
    if (r.status === "blocked") { toast(t("blockedMsg")); }
    else if (r.status === "unsupported") { toast(t("unsupportedMsg")); }
    else if (r.status === "error") { toast(t("errorGeneric", { message: r.message })); }
    else if (r.entry) { renderResult(r.entry, r.stats); if (r.status === "tripped") toast(t("statusTripped")); }
    await refresh();
  }

  async function onReset() {
    if (Date.now() - resetArmedAt > 4000) {
      resetArmedAt = Date.now();
      $("resetBtn").textContent = t("resetConfirm");
      setTimeout(function () { $("resetBtn").textContent = t("resetBreaker"); }, 4000);
      return;
    }
    resetArmedAt = 0;
    $("resetBtn").textContent = t("resetBreaker");
    await send({ type: "reset" });
    await refresh();
  }

  function buildCopyMenu() {
    const menu = $("copyMenu");
    menu.replaceChildren();
    window.AFReport.formats.forEach(function (f) {
      const b = el("button", null, f.label);
      b.setAttribute("role", "menuitem");
      b.addEventListener("click", function () { copyAs(f.id); });
      menu.appendChild(b);
    });
  }

  function toggleMenu(force) {
    const menu = $("copyMenu");
    const open = (typeof force === "boolean") ? force : menu.classList.contains("hidden");
    menu.classList.toggle("hidden", !open);
    $("copyBtn").setAttribute("aria-expanded", String(open));
  }

  async function copyAs(id) {
    toggleMenu(false);
    const entry = lastEntry || (state && state.log && state.log[0]);
    if (!entry) { toast(t("copyNone")); return; }
    const out = window.AFReport.format(entry, id);
    try {
      await navigator.clipboard.writeText(out.text);
      toast(t("copied", { format: id.toUpperCase() }));
    } catch (e) {
      toast(t("errorGeneric", { message: "clipboard" }));
    }
  }

  async function setLang(code) {
    lang = code;
    dict = await loadDict(code);
    applyI18n();
    if (state) renderAll(state);
    renderResult(lastEntry);
    await send({ type: "setLang", lang: code });
  }

  async function init() {
    buildCopyMenu();
    const sel = $("langSelect");
    LANGS.forEach(function (l) {
      const o = el("option", null, l[1]);
      o.value = l[0];
      sel.appendChild(o);
    });
    const s = await send({ type: "state" });
    lang = pickLang(s.lang);
    fallback = await loadDict("en");
    dict = (lang === "en") ? fallback : await loadDict(lang);
    sel.value = lang;
    applyI18n();
    if (s.status === "ok") {
      renderAll(s);
      const last = (s.log || [])[0];
      if (last) renderResult(last);
    }
    $("runBtn").addEventListener("click", onRun);
    $("resetBtn").addEventListener("click", onReset);
    $("clearLog").addEventListener("click", async function () {
      const r = await send({ type: "clearLog" });
      lastEntry = null;
      $("result").classList.add("hidden");
      if (r.status === "ok") renderAll(r);
      toast(t("clearDone"));
    });
    $("seeMore").addEventListener("click", function () {
      const list = $("findings");
      const open = list.classList.toggle("hidden") === false;
      $("seeMore").textContent = open ? t("seeLess") : t("seeMore");
    });
    $("copyBtn").addEventListener("click", function (e) { e.stopPropagation(); toggleMenu(); });
    document.addEventListener("click", function (e) {
      if (!e.target.closest || !e.target.closest(".menuWrap")) toggleMenu(false);
    });
    sel.addEventListener("change", function () { setLang(sel.value); });
  }

  init();
})();
