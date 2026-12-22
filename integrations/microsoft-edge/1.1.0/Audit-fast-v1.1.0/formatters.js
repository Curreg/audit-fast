// Audit Fast v1.1.0 - Copy Report formatters. Zero dependencies, plain text only.
// Each formatter receives one log entry and returns a string. Add new formats
// by adding one function and one line in FORMATS.
(function () {
  "use strict";

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c];
    });
  }
  function csvCell(v) { return "\"" + String(v).replace(/"/g, "\"\"") + "\""; }
  function yamlStr(v) { return JSON.stringify(String(v)); }

  function model(e) {
    return {
      tool: "Audit Fast",
      toolVersion: "1.1.0",
      schemaVersion: 1,
      host: e.host,
      status: e.status,
      generatedAt: new Date(e.at).toISOString(),
      metrics: {
        characters: e.chars,
        scripts: e.scripts,
        keyHits: e.keyHits,
        frames: e.frames
      },
      error: e.error || null,
      findings: (e.findings || []).map(function (f) {
        return { kind: f.kind, masked: f.masked, frameId: f.frameId, selector: f.selector };
      })
    };
  }

  const FORMATS = {
    md: {
      label: "Markdown (.md)", ext: "md", mime: "text/markdown",
      run: function (e) {
        const m = model(e), L = [];
        L.push("# Audit Fast report", "");
        L.push("- Host: " + m.host, "- Status: " + m.status, "- Generated: " + m.generatedAt, "");
        L.push("| Metric | Value |", "|---|---|");
        L.push("| Characters | " + m.metrics.characters + " |");
        L.push("| Scripts | " + m.metrics.scripts + " |");
        L.push("| Key hits | " + m.metrics.keyHits + " |");
        L.push("| Frames audited | " + m.metrics.frames + " |", "");
        L.push("## Findings", "");
        if (!m.findings.length) L.push("No findings.");
        m.findings.forEach(function (f, i) {
          L.push((i + 1) + ". **" + f.kind + "** - `" + f.masked + "` - frame " + f.frameId + " - `" + f.selector + "`");
        });
        if (m.error) L.push("", "## Error", "", "- Stage: " + m.error.stage, "- Message: " + m.error.message);
        return L.join("\n") + "\n";
      }
    },
    txt: {
      label: "Plain Text (.txt)", ext: "txt", mime: "text/plain",
      run: function (e) {
        const m = model(e), L = [];
        L.push("Audit Fast report");
        L.push("Host: " + m.host, "Status: " + m.status, "Generated: " + m.generatedAt);
        L.push("Characters: " + m.metrics.characters, "Scripts: " + m.metrics.scripts,
          "Key hits: " + m.metrics.keyHits, "Frames audited: " + m.metrics.frames);
        if (!m.findings.length) L.push("Findings: none");
        m.findings.forEach(function (f, i) {
          L.push("Finding " + (i + 1) + ": " + f.kind + " | " + f.masked + " | frame " + f.frameId + " | " + f.selector);
        });
        if (m.error) L.push("Error (" + m.error.stage + "): " + m.error.message);
        return L.join("\n") + "\n";
      }
    },
    json: {
      label: "JSON (.json)", ext: "json", mime: "application/json",
      run: function (e) { return JSON.stringify(model(e), null, 2) + "\n"; }
    },
    csv: {
      label: "CSV (.csv)", ext: "csv", mime: "text/csv",
      run: function (e) {
        const m = model(e), L = [];
        L.push(["kind", "masked", "frameId", "selector"].map(csvCell).join(","));
        m.findings.forEach(function (f) {
          L.push([f.kind, f.masked, f.frameId, f.selector].map(csvCell).join(","));
        });
        return L.join("\n") + "\n";
      }
    },
    yaml: {
      label: "YAML (.yaml)", ext: "yaml", mime: "text/yaml",
      run: function (e) {
        const m = model(e), L = [];
        L.push("tool: " + yamlStr(m.tool), "toolVersion: " + yamlStr(m.toolVersion));
        L.push("schemaVersion: " + m.schemaVersion, "host: " + yamlStr(m.host));
        L.push("status: " + yamlStr(m.status), "generatedAt: " + yamlStr(m.generatedAt));
        L.push("metrics:");
        L.push("  characters: " + m.metrics.characters, "  scripts: " + m.metrics.scripts);
        L.push("  keyHits: " + m.metrics.keyHits, "  framesAudited: " + m.metrics.frames);
        if (!m.findings.length) L.push("findings: []");
        else {
          L.push("findings:");
          m.findings.forEach(function (f) {
            L.push("  - kind: " + yamlStr(f.kind), "    masked: " + yamlStr(f.masked));
            L.push("    frameId: " + f.frameId, "    selector: " + yamlStr(f.selector));
          });
        }
        return L.join("\n") + "\n";
      }
    },
    html: {
      label: "HTML (.html)", ext: "html", mime: "text/html",
      run: function (e) {
        const m = model(e);
        const rows = m.findings.map(function (f, i) {
          return "<tr><td>" + (i + 1) + "</td><td>" + esc(f.kind) + "</td><td><code>" + esc(f.masked) +
            "</code></td><td>" + f.frameId + "</td><td><code>" + esc(f.selector) + "</code></td></tr>";
        }).join("");
        return "<!doctype html>\n<html lang=\"en\"><head><meta charset=\"utf-8\"><title>Audit Fast report</title>" +
          "<style>body{font-family:system-ui,sans-serif;margin:24px;color:#1b2130}table{border-collapse:collapse;width:100%}" +
          "td,th{border:1px solid #e1e6ef;padding:6px 8px;text-align:left;font-size:13px}code{font-size:12px}</style></head><body>" +
          "<h1>Audit Fast report</h1><p>Host: " + esc(m.host) + "<br>Status: " + esc(m.status) +
          "<br>Generated: " + esc(m.generatedAt) + "</p><p>Characters: " + m.metrics.characters +
          " &middot; Scripts: " + m.metrics.scripts + " &middot; Key hits: " + m.metrics.keyHits +
          " &middot; Frames audited: " + m.metrics.frames + "</p>" +
          "<table><tr><th>#</th><th>Kind</th><th>Masked</th><th>Frame</th><th>Selector</th></tr>" + rows + "</table>" +
          "</body></html>\n";
      }
    }
  };

  window.AFReport = {
    formats: Object.keys(FORMATS).map(function (id) {
      return { id: id, label: FORMATS[id].label, ext: FORMATS[id].ext };
    }),
    format: function (entry, id) {
      const f = FORMATS[id];
      if (!f) throw new Error("unknown format");
      return { text: f.run(entry), mime: f.mime, ext: f.ext };
    }
  };
})();
