import { createInterface } from "node:readline";
import { readFile } from "node:fs/promises";

const send = (msg) => process.stdout.write(JSON.stringify(msg) + "\n");
const log = (...a) => console.error("[audit-fast]", ...a); // stderr, muncul di log

const TOOLS = [{
  name: "audit_files",
  description: "Read-only audit file. Input: path. Output: temuan ringkas.",
  inputSchema: {
    type: "object",
    properties: { path: { type: "string" } },
    required: ["path"]
  }
}];

async function handle(method, params) {
  switch (method) {
    case "initialize":
      return {
        protocolVersion: params?.protocolVersion ?? "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: { name: "audit-fast", version: "0.1.1" }
      };
    case "ping":
      return {};
    case "tools/list":
      return { tools: TOOLS };
    case "tools/call": {
      if (params?.name !== "audit_files") throw Object.assign(new Error("Unknown tool"), { code: -32602 });
      try {
        const text = await readFile(params.arguments.path, "utf8"); // read-only
        return { content: [{ type: "text", text: `Lines: ${text.split("\n").length}` }] };
      } catch (e) {
        return { isError: true, content: [{ type: "text", text: String(e.message) }] };
      }
    }
    default:
      throw Object.assign(new Error(`Method not found: ${method}`), { code: -32601 });
  }
}

const rl = createInterface({ input: process.stdin });
rl.on("line", async (line) => {
  let req;
  try { req = JSON.parse(line); } catch { return; }
  if (req.id === undefined) return; // notifications (example notifications/initialized)
  try {
    send({ jsonrpc: "2.0", id: req.id, result: await handle(req.method, req.params) });
  } catch (e) {
    send({ jsonrpc: "2.0", id: req.id, error: { code: e.code ?? -32603, message: e.message } });
  }
});

rl.on("close", () => process.exit(0));
log("started");