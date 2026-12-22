const out = document.getElementById("out");

async function runPageAudit() {
  const state = await chrome.runtime.sendMessage({ type: "GET_STATS" });
  if (state.halted) {
    out.textContent = "[audit-fast] BREAKER TRIPPED — click Reset Breaker first.";
    return;
  }

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !tab.url?.startsWith("http")) {
    out.textContent = "[audit-fast] Skipped: only http/https tabs supported.";
    return;
  }

  try {
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => {
        const textLen = (document.body?.innerText || "").length;
        const scripts = document.scripts.length;
        const possibleKeys = (document.body?.innerText || "").match(
          /\b(sk-[A-Za-z0-9]{16,}|AIza[0-9A-Za-z_-]{30,})\b/g
        );
        return {
          textLen,
          scripts,
          keyHits: possibleKeys ? possibleKeys.length : 0
        };
      }
    });

    const issues = result.keyHits + (result.textLen > 100000 ? 1 : 0);
    const updated = await chrome.runtime.sendMessage({
      type: "RECORD_AUDIT",
      issues,
      failed: false
    });

    out.textContent =
      `[audit-fast] ok | chars=${result.textLen} | scripts=${result.scripts} | key_hits=${result.keyHits}\n` +
      `session: runs=${updated.auditsRun} | issues=${updated.issuesFound}`;
  } catch (err) {
    await chrome.runtime.sendMessage({ type: "RECORD_AUDIT", issues: 1, failed: true });
    out.textContent = `[audit-fast] FAIL-FAST: ${err.message}`;
  }
}

document.getElementById("run").addEventListener("click", runPageAudit);
document.getElementById("reset").addEventListener("click", async () => {
  await chrome.runtime.sendMessage({ type: "RESET_BREAKER" });
  out.textContent = "[audit-fast] Breaker reset. Ready.";
});