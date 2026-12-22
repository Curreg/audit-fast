// Audit Fast v1.1.0 - Manifest V3 service worker.
// Strictly on-demand. No network requests. No remote code. No telemetry.

const SCHEMA_VERSION = 1;
const MAX_LOG_ENTRIES = 50;
const CHARS_THRESHOLD = 100000;
const HIGHLIGHT_MS = 3000;
const MAX_FINDINGS = 40;

// ---------------------------------------------------------------------------
// Injected into pages with chrome.scripting.executeScript.
// MUST stay fully self-contained (no closures over this file's variables).
// Read-only: never reads input/password values, never writes to the DOM.
// ---------------------------------------------------------------------------
function auditPage(opts) {
  const PATTERNS = [
    { id: "openai-style", re: /\bsk-[A-Za-z0-9_-]{16,}/g },
    { id: "google-api", re: /\bAIza[0-9A-Za-z_-]{35}\b/g },
    { id: "github-token", re: /\bghp_[A-Za-z0-9]{36}\b/g }
  ];
  const SKIP = { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, TEMPLATE: 1, TEXTAREA: 1 };
  const maxF = opts.maxFindings || 40;
  const mask = function (s) { return s.length <= 12 ? "****" : s.slice(0, 6) + "..." + s.slice(-4); };
  const pathOf = function (el) {
    const parts = [];
    let node = el, depth = 0;
    while (node && node.nodeType === 1 && depth < 10) {
      if (node.id && /^[A-Za-z][\w-]*$/.test(node.id)) { parts.unshift("#" + node.id); break; }
      let part = node.tagName.toLowerCase();
      const parent = node.parentElement;
      if (parent) {
        const same = Array.prototype.filter.call(parent.children, function (c) { return c.tagName === node.tagName; });
        if (same.length > 1) part += ":nth-of-type(" + (same.indexOf(node) + 1) + ")";
      }
      parts.unshift(part);
      node = parent;
      depth++;
    }
    return parts.join(" > ");
  };

  const findings = [];
  let keyHits = 0, chars = 0;
  const body = document.body;
  if (body) {
    chars = (body.innerText || "").length;
    const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT, {
      acceptNode: function (n) {
        const p = n.parentElement;
        return (!p || SKIP[p.tagName]) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
      }
    });
    let n;
    while ((n = walker.nextNode())) {
      const text = n.nodeValue;
      if (!text || text.length < 12) continue;
      for (const pat of PATTERNS) {
        pat.re.lastIndex = 0;
        let m;
        while ((m = pat.re.exec(text)) !== null) {
          keyHits++;
          if (findings.length < maxF) {
            findings.push({ kind: pat.id, masked: mask(m[0]), selector: pathOf(n.parentElement) });
          }
        }
      }
    }
  }
  return {
    ok: true,
    chars: chars,
    scripts: document.scripts.length,
    keyHits: keyHits,
    largeText: chars > opts.threshold,
    findings: findings
  };
}

// Injected into one frame to point at an element. Temporary overlay only.
function highlightSelector(selector, ms) {
  const OLD = "__auditfast_highlight__";
  const prev = document.getElementById(OLD);
  if (prev) prev.remove();
  let el = null;
  try { el = document.querySelector(selector); } catch (e) { return { ok: false, reason: "bad-selector" }; }
  if (!el) return { ok: false, reason: "not-found" };
  el.scrollIntoView({ block: "center", behavior: "smooth" });
  return new Promise(function (resolve) {
    setTimeout(function () {
      const r = el.getBoundingClientRect();
      const box = document.createElement("div");
      box.id = OLD;
      box.title = "Audit Fast - click to dismiss";
      Object.assign(box.style, {
        position: "fixed",
        left: (r.left - 4) + "px",
        top: (r.top - 4) + "px",
        width: (r.width + 8) + "px",
        height: (r.height + 8) + "px",
        border: "3px solid #ff4d6d",
        borderRadius: "8px",
        background: "rgba(255,77,109,0.12)",
        boxSizing: "border-box",
        zIndex: "2147483647",
        pointerEvents: "auto",
        cursor: "pointer",
        transition: "opacity .3s"
      });
      const kill = function () {
        box.style.opacity = "0";
        setTimeout(function () { box.remove(); }, 300);
      };
      box.addEventListener("click", kill);
      (document.documentElement || document.body).appendChild(box);
      setTimeout(kill, ms);
      resolve({ ok: true });
    }, 450);
  });
}

// ---------------------------------------------------------------------------
// Session state (breaker + counters). storage.session survives service-worker
// restarts within a browser session.
// ---------------------------------------------------------------------------
const DEFAULT_BREAKER = { halted: false, failures: 0, lastError: null };
const DEFAULT_STATS = { runs: 0, issues: 0, blockedRetries: 0 };

async function getSession() {
  const d = await chrome.storage.session.get(["breaker", "stats"]);
  return {
    breaker: Object.assign({}, DEFAULT_BREAKER, d.breaker || {}),
    stats: Object.assign({}, DEFAULT_STATS, d.stats || {})
  };
}

async function setSession(s) {
  await chrome.storage.session.set({ breaker: s.breaker, stats: s.stats });
}

// ---------------------------------------------------------------------------
// Persistent local data: audit log (FIFO, max 50) and language setting.
// ---------------------------------------------------------------------------
async function getLog() {
  const d = await chrome.storage.local.get("auditLog");
  const v = d.auditLog;
  return (v && v.schemaVersion === SCHEMA_VERSION && Array.isArray(v.entries)) ? v.entries : [];
}

async function setLog(entries) {
  await chrome.storage.local.set({
    auditLog: { schemaVersion: SCHEMA_VERSION, entries: entries.slice(0, MAX_LOG_ENTRIES) }
  });
}

async function pushLog(entry) {
  const entries = await getLog();
  await setLog([entry].concat(entries));
}

async function getLang() {
  const d = await chrome.storage.local.get("settings");
  const v = d.settings || {};
  return (typeof v.lang === "string") ? v.lang : null;
}

function safeHost(url) {
  try { return new URL(url).host; } catch (e) { return ""; }
}

function newId() {
  return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
}

async function activeTab() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  return tabs && tabs[0] ? tabs[0] : null;
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------
async function snapshot() {
  const s = await getSession();
  return {
    status: "ok",
    lang: await getLang(),
    breaker: s.breaker,
    stats: s.stats,
    log: await getLog()
  };
}

async function runAudit() {
  const s = await getSession();

  if (s.breaker.halted) {
    s.stats.blockedRetries += 1;
    await setSession(s);
    return { status: "blocked", breaker: s.breaker, stats: s.stats };
  }

  const tab = await activeTab();
  if (!tab || !tab.url || !/^https?:\/\//i.test(tab.url)) {
    return { status: "unsupported", breaker: s.breaker, stats: s.stats };
  }

  const base = { schemaVersion: SCHEMA_VERSION, id: newId(), at: Date.now(), tabId: tab.id, host: safeHost(tab.url) };
  let results;
  try {
    results = await chrome.scripting.executeScript({
      target: { tabId: tab.id, allFrames: true },
      func: auditPage,
      args: [{ threshold: CHARS_THRESHOLD, maxFindings: MAX_FINDINGS }]
    });
  } catch (err) {
    const message = String((err && err.message) || err).slice(0, 160);
    s.breaker = {
      halted: true,
      failures: s.breaker.failures + 1,
      lastError: { stage: "executeScript", message: message, at: Date.now() }
    };
    s.stats.runs += 1;
    s.stats.issues += 1;
    await setSession(s);
    const entry = Object.assign({}, base, {
      status: "error", chars: 0, scripts: 0, keyHits: 0, frames: 0,
      findings: [], error: { stage: "executeScript", message: message }
    });
    await pushLog(entry);
    return { status: "tripped", entry: entry, breaker: s.breaker, stats: s.stats };
  }

  // Silent skip: frames that returned nothing (blocked cross-origin, etc.) are
  // counted but never shown as errors and never trip the breaker.
  const all = results || [];
  const good = all.filter(function (r) { return r && r.result && r.result.ok; });
  const main = good.find(function (r) { return r.frameId === 0; });

  const findings = [];
  if (main && main.result.largeText) {
    findings.push({ kind: "large-text", masked: main.result.chars + " chars", selector: "body", frameId: 0 });
  }
  good.forEach(function (r) {
    (r.result.findings || []).forEach(function (f) {
      if (findings.length < MAX_FINDINGS) {
        findings.push({ kind: f.kind, masked: f.masked, selector: f.selector, frameId: r.frameId });
      }
    });
  });
  findings.forEach(function (f, i) { f.id = "f" + i; });

  const keyHits = good.reduce(function (a, r) { return a + r.result.keyHits; }, 0);
  const scripts = good.reduce(function (a, r) { return a + r.result.scripts; }, 0);
  const chars = main ? main.result.chars : 0;
  const status = (keyHits > 0 || (main && main.result.largeText)) ? "warning" : "ok";

  s.stats.runs += 1;
  if (status === "warning") s.stats.issues += 1;
  await setSession(s);

  const entry = Object.assign({}, base, {
    status: status, chars: chars, scripts: scripts, keyHits: keyHits,
    frames: good.length, findings: findings, error: null
  });
  await pushLog(entry);
  return { status: status, entry: entry, breaker: s.breaker, stats: s.stats };
}

async function jumpTo(entryId, findingId) {
  const entry = (await getLog()).find(function (e) { return e.id === entryId; });
  if (!entry) return { status: "stale" };
  const f = (entry.findings || []).find(function (x) { return x.id === findingId; });
  if (!f) return { status: "notFound" };

  // Only jump when the same tab is still the active one on the same host.
  const tab = await activeTab();
  if (!tab || tab.id !== entry.tabId || safeHost(tab.url || "") !== entry.host) {
    return { status: "stale" };
  }
  try {
    const res = await chrome.scripting.executeScript({
      target: { tabId: entry.tabId, frameIds: [f.frameId] },
      func: highlightSelector,
      args: [f.selector, HIGHLIGHT_MS]
    });
    const r = res && res[0] && res[0].result;
    return (r && r.ok) ? { status: "ok" } : { status: "notFound" };
  } catch (e) {
    return { status: "stale" };
  }
}

async function resetBreaker() {
  const s = await getSession();
  s.breaker = Object.assign({}, s.breaker, { halted: false, lastError: null });
  await setSession(s);
  return { status: "ok", breaker: s.breaker, stats: s.stats };
}

async function handle(msg) {
  switch (msg && msg.type) {
    case "state": return snapshot();
    case "audit": return runAudit();
    case "reset": return resetBreaker();
    case "jump": return jumpTo(msg.entryId, msg.findingId);
    case "clearLog":
      await setLog([]);
      return snapshot();
    case "setLang":
      if (typeof msg.lang === "string" && /^[A-Za-z_]{2,8}$/.test(msg.lang)) {
        await chrome.storage.local.set({ settings: { schemaVersion: SCHEMA_VERSION, lang: msg.lang } });
        return { status: "ok" };
      }
      return { status: "error", message: "invalid language" };
    default:
      return { status: "error", message: "unknown message" };
  }
}

chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
  handle(msg).then(sendResponse, function (err) {
    sendResponse({ status: "error", message: String((err && err.message) || err) });
  });
  return true; // keep the channel open for the async response
});
