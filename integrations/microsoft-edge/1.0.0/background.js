// Zero telemetry, in-memory session counters only
const stats = {
  auditsRun: 0,
  issuesFound: 0,
  blockedRetries: 0
};

let halted = false;

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.type === "GET_STATS") {
    sendResponse({ ...stats, halted });
    return;
  }

  if (msg.type === "RECORD_AUDIT") {
    stats.auditsRun += 1;
    stats.issuesFound += Number(msg.issues || 0);
    if (msg.failed) halted = true;
    sendResponse({ ...stats, halted });
    return;
  }

  if (msg.type === "RESET_BREAKER") {
    halted = false;
    sendResponse({ ...stats, halted });
  }
});