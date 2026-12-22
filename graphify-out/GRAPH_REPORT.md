# Graph Report - audit-fast  (2026-12-21)

## Corpus Check
- 60 files · ~25,991 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 21 file(s) not represented in the graph (top: .zip 11, (none) 8, .mcpb 1)
- WARNING: 21 of 102 files seen (21%) have no supported extractor and are missing from this graph entirely. It may look complete while representing only part of the codebase.

## Summary
- 427 nodes · 510 edges · 40 communities (30 shown, 10 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 3 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- audit-fast-(VSCode)/package.json
- Publish Audit Fast to GitHub & Share With Others (No CLI Required)
- guard.test.mjs
- audit.js
- interface
- guard.mjs
- audit-fast (claude)/manifest.json
- extension.js
- attributes
- dsh-audit-fast (Deepseek)/package.json
- body
- Audit-fast (Microsoft Edge)/manifest.json
- Set Up Audit Fast for Zed
- audit-fast (claude)/package.json
- Audit Fast (Devin plugin)
- Audit Fast
- Audit Fast — Agent Instructions (`AGENTS.md`)
- Audit Fast for VS Code
- audit-fast (Claude Plugin)
- Audit Fast — Consolidated Reference (Gem Knowledge File)
- Part 1 — Use Audit Fast on Desktop (3 Ways)
- Ready-to-Use Audit Fast Prompt Templates
- Sterilized Benchmark Template (Before vs After)
- Compact Receipt Format (`[audit-fast]`)
- [1.0.0] - 2026-12-20
- Contributing
- pull_request_template.md
- Audit Fast (`@curreg/dsh-audit-fast`)
- Copy-Paste Instructions for Gemini Desktop (Gem / Custom Instructions)
- Audit Fast Skill
- popup.js
- Changelog
- audit-fast(ChatGPT)/skills/audit-fast/SKILL.md
- audit-fast (Devin)/AGENTS.md
- GEMINI.md
- background.js
- audit-fast (Antigravity CLI)/scripts/guard.mjs
- Audit Fast (Antigravity CLI)
- Audit Fast
- rules/AGENTS.md

## God Nodes (most connected - your core abstractions)
1. `handleHookPayload()` - 17 edges
2. `analyzeFiles()` - 15 edges
3. `interface` - 12 edges
4. `runAudit()` - 9 edges
5. `Audit Fast (Antigravity CLI)` - 7 edges
6. `Audit Fast (Devin plugin)` - 7 edges
7. `Audit Fast` - 7 edges
8. `Audit Fast — Agent Instructions (`AGENTS.md`)` - 7 edges
9. `audit-fast-gemini-desktop` - 7 edges
10. `Publish Audit Fast to GitHub & Share With Others (No CLI Required)` - 7 edges

## Surprising Connections (you probably didn't know these)
- `runAudit()` --calls--> `isSupportedTextFile()`  [EXTRACTED]
  audit-fast (VSCode)/src/extension.js → audit-fast (VSCode)/src/audit.js
- `runAudit()` --calls--> `analyzeFiles()`  [EXTRACTED]
  audit-fast (VSCode)/src/extension.js → audit-fast (VSCode)/src/audit.js
- `showReport()` --calls--> `formatReport()`  [EXTRACTED]
  audit-fast (VSCode)/src/extension.js → audit-fast (VSCode)/src/audit.js

## Import Cycles
- None detected.

## Communities (40 total, 10 thin omitted)

### Community 0 - "audit-fast-(VSCode)/package.json"
Cohesion: 0.06
Nodes (38): activationEvents, bugs, url, categories, contributes, commands, languageModelTools, dependencies (+30 more)

### Community 1 - "Publish Audit Fast to GitHub & Share With Others (No CLI Required)"
Cohesion: 0.06
Nodes (30): Publish Audit Fast to GitHub & Share With Others (No CLI Required), Step 1 — Clean Check Before Uploading, Step 2 — Upload Repository via GitHub Web UI (No Git CLI), Step 3 — Attach Ready-to-Use `.zip` in GitHub Releases, Step 4 — Add GitHub Topics for Discovery, Step 5 — Optional: Add a Shareable Gem Link, Step 6 — Build Trust With Real Proof, Limitations & Honesty Matrix: Gemini Desktop vs Runtime Hooks (+22 more)

### Community 2 - "guard.test.mjs"
Cohesion: 0.08
Nodes (17): tempDirs, rl, TOOLS, GUARD, ok, post(), pre(), prompt() (+9 more)

### Community 3 - "audit.js"
Cohesion: 0.22
Nodes (19): addIssue(), analyzeFiles(), checkExposures(), collectPathValues(), compareSiblingKeys(), flattenKeys(), inventoryKey(), isLocalPathLike() (+11 more)

### Community 4 - "interface"
Cohesion: 0.09
Nodes (22): author, name, interface, description, extensions, com.openai, brandColor, capabilities (+14 more)

### Community 5 - "guard.mjs"
Cohesion: 0.20
Nodes (16): block(), COUNTERS, failed(), isMutating(), load(), MAX_OUTPUT_CHARS, MAX_OUTPUT_TOKENS, onPost() (+8 more)

### Community 6 - "audit-fast (claude)/manifest.json"
Cohesion: 0.12
Nodes (15): author, name, description, display_name, icon, manifest_version, args, command (+7 more)

### Community 7 - "extension.js"
Cohesion: 0.23
Nodes (11): formatReport(), activate(), AuditWorkspaceTool, ensureAuditAllowed(), localWorkspaceFolders(), output, relativePathFor(), runAudit() (+3 more)

### Community 8 - "attributes"
Cohesion: 0.13
Nodes (14): description, label, options, placeholder, value, body, attributes, id (+6 more)

### Community 9 - "dsh-audit-fast (Deepseek)/package.json"
Cohesion: 0.14
Nodes (13): patch, description, dsh, bundle, exports, ./icon, ./locale/*.json, ./package.json (+5 more)

### Community 10 - "body"
Cohesion: 0.17
Nodes (11): description, label, body, attributes, id, type, validations, description (+3 more)

### Community 11 - "Audit-fast (Microsoft Edge)/manifest.json"
Cohesion: 0.18
Nodes (10): action, default_popup, default_title, background, service_worker, description, manifest_version, name (+2 more)

### Community 12 - "Set Up Audit Fast for Zed"
Cohesion: 0.15
Nodes (12): 1. Choose and extract the ZIP files, 2. Choose an installation method, 3. Optional: Add `AGENTS.md` guidance, macOS or Linux (bash or zsh): complete kit, Method A — Configure `settings.json`, Method B — Install Dev Extension, Method C — Ask the Zed Agent Panel, Prerequisites (+4 more)

### Community 13 - "audit-fast (claude)/package.json"
Cohesion: 0.25
Nodes (7): author, description, license, main, name, type, version

### Community 14 - "Audit Fast (Devin plugin)"
Cohesion: 0.25
Nodes (7): Audit Fast (Devin plugin), Environment (optional), Guard behavior, Install, Layout, Limits, State and privacy

### Community 15 - "Audit Fast"
Cohesion: 0.25
Nodes (7): 1. No Computer use, 2. Tool order (mandatory), 3. Shell rules (fail-fast), 4. Audit scope (v1), 5. Execution boundary, 6. Response style, Audit Fast

### Community 16 - "Audit Fast — Agent Instructions (`AGENTS.md`)"
Cohesion: 0.25
Nodes (7): 1. No GUI / Computer Use Actions, 2. Strict Read Order & Parallel Batching, 3. Fail-Fast Shell / Command Discipline, 4. Audit v1 Scope, 5. Execution Boundary & Prompt-Injection Defense, 6. Output Format & Receipt, Audit Fast — Agent Instructions (`AGENTS.md`)

### Community 17 - "Audit Fast for VS Code"
Cohesion: 0.25
Nodes (7): Audit Fast for VS Code, Development, Features, License, Privacy and safety, Publishing, Supported inputs in v1

### Community 18 - "audit-fast (Claude Plugin)"
Cohesion: 0.29
Nodes (6): Additional Configuration (Local Claude Code), audit-fast (Claude Plugin), Audit Fast — Compact Rules (Claude Desktop / CLAUDE.md / Other AI Tools), Claude Desktop Note, Package Contents, What `scripts/guard.mjs` Enforces

### Community 19 - "Audit Fast — Consolidated Reference (Gem Knowledge File)"
Cohesion: 0.29
Nodes (6): Audit Fast — Consolidated Reference (Gem Knowledge File), Prompt-Injection Reminder, Receipt Format, Severity Labels (Use in Audit Tables), Standard Audit Checklist, What Audit Fast Optimizes

### Community 20 - "Part 1 — Use Audit Fast on Desktop (3 Ways)"
Cohesion: 0.29
Nodes (6): Audit Fast — Gemini Desktop Guide, Option 1: Gemini Desktop or Web (Best for everyday use), Option 2: One-Time Chat (No setup needed), Option 3: Desktop IDE or Coding Agent (`AGENTS.md` / `GEMINI.md`), Part 1 — Use Audit Fast on Desktop (3 Ways), Part 2 — Upload & Share on GitHub (No Git CLI)

### Community 21 - "Ready-to-Use Audit Fast Prompt Templates"
Cohesion: 0.33
Nodes (5): 1. Config & Repo Sanity Audit, 2. Pre-Public GitHub Release Audit, 3. Single-Failure Error Triage (No Retry Loop), 4. Safe Optional Local Override Note, Ready-to-Use Audit Fast Prompt Templates

### Community 22 - "Sterilized Benchmark Template (Before vs After)"
Cohesion: 0.40
Nodes (4): Identical Prompt for Both Runs, Record Results, Sample Test Setup, Sterilized Benchmark Template (Before vs After)

### Community 23 - "Compact Receipt Format (`[audit-fast]`)"
Cohesion: 0.40
Nodes (4): Compact Receipt Format (`[audit-fast]`), Field Reference, Note on Desktop Mode, Syntax

### Community 24 - "[1.0.0] - 2026-12-20"
Cohesion: 0.50
Nodes (3): [1.0.0] - 2026-12-20, Added, Changelog

### Community 25 - "Contributing"
Cohesion: 0.50
Nodes (3): Contributing, Core Principles, Pull Request Checklist

### Community 26 - "pull_request_template.md"
Cohesion: 0.50
Nodes (3): Summary, Type of Change, Verification Checklist

### Community 27 - "Audit Fast (`@curreg/dsh-audit-fast`)"
Cohesion: 0.50
Nodes (3): Audit Fast (`@curreg/dsh-audit-fast`), Choosing the preset, Configuration

### Community 36 - "audit-fast (Antigravity CLI)/scripts/guard.mjs"
Cohesion: 0.20
Nodes (18): cleanupStaleFiles(), deny(), detectToolFailure(), extractTimeoutMs(), getSessionKey(), getStatePath(), getToolCall(), handleHookPayload() (+10 more)

### Community 37 - "Audit Fast (Antigravity CLI)"
Cohesion: 0.11
Nodes (16): Antigravity CLI 1.6.1 Schema Adaptations, Audit Fast (Antigravity CLI), Folder Map, From a GitHub monorepo subfolder, From a local folder, License, Optional MCP Server, Quick Install (+8 more)

## Knowledge Gaps
- **10 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `jsonc-parser` connect `audit-fast-(VSCode)/package.json` to `audit.js`?**
  _High betweenness centrality (0.023) - this node is a cross-community bridge._
- **Should `audit-fast-(VSCode)/package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.05668016194331984 - nodes in this community are weakly interconnected._
- **Why does `yaml` connect `audit-fast-(VSCode)/package.json` to `audit.js`?**
  _High betweenness centrality (0.023) - this node is a cross-community bridge._
- **Should `Publish Audit Fast to GitHub & Share With Others (No CLI Required)` be split into smaller, more focused modules?**
  _Cohesion score 0.06031746031746032 - nodes in this community are weakly interconnected._
- **Should `guard.test.mjs` be split into smaller, more focused modules?**
  _Cohesion score 0.07899159663865546 - nodes in this community are weakly interconnected._
- **Should `interface` be split into smaller, more focused modules?**
  _Cohesion score 0.08695652173913043 - nodes in this community are weakly interconnected._
- **Should `audit-fast (claude)/manifest.json` be split into smaller, more focused modules?**
  _Cohesion score 0.125 - nodes in this community are weakly interconnected._