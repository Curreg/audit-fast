# Install Audit Fast on Gemini Desktop (Zero CLI)

No terminal, no Node.js, and no `.zip` plugin installer required. Pick the method matching the desktop tool you use.

## Method A — Gemini Desktop App / Gemini Web (Gems)
1. Download `audit-fast-gemini-desktop.zip` from GitHub Releases and extract it using your OS file manager (Windows **Extract All** or macOS double-click).
2. Open **Gemini Desktop** (or `gemini.google.com`) and open the **Gems** menu to create a new Gem.
3. Name it **Audit Fast** and give it a short description: `Fast read-only audit & cross-check with fail-fast discipline`.
4. Open `gemini-desktop/GEM_INSTRUCTIONS.md`, copy the text block inside, and paste it into the Gem's **Instructions** box.
5. *(Recommended)* Upload `gemini-desktop/KNOWLEDGE_AUDIT_RULES.md` (and optionally `AGENTS.md`) as **Knowledge** files on the Gem so Gemini always has the checklist and severity labels available.
6. Save the Gem, open a new chat using **Audit Fast**, and run the **Quick Verification Prompt** from `GEM_INSTRUCTIONS.md`.

*(Note: Gemini Desktop / Web does not support installing local `.zip` plugins or running OS-level `BeforeTool` JavaScript hooks. Gems apply rules behaviorally to your chat.)*

## Method B — Quick One-Chat Use (No Gem Needed)
If you just want to run one audit without creating a Gem:
1. Open a new chat in Gemini Desktop.
2. Drag and drop `AGENTS.md` (or `gemini-desktop/KNOWLEDGE_AUDIT_RULES.md`) plus the files you want audited into the chat.
3. Paste a prompt from `templates/AUDIT_PROMPT_TEMPLATE.md`.

## Method C — Desktop Coding Apps / IDEs Reading `AGENTS.md` or `GEMINI.md`
If you use a GUI desktop editor or agent workspace that reads project instruction files (for example, desktop AI IDEs or Gemini-compatible workspace tools):
1. Copy `AGENTS.md` and `GEMINI.md` into the **root folder** of your project via File Explorer / Finder.
2. *(Optional)* Copy the `skills/audit-fast/` folder into your project's skills directory if your desktop tool supports `SKILL.md` skills.
3. Keep the workspace in **Read-Only** or **Ask before run** mode while auditing.
4. Start a fresh chat/session inside that project folder and verify by asking: *"Which Audit Fast rules are active?"*

## Method D — Share With Others (No Repo Cloning)
Once you publish this folder on GitHub (see `docs/GITHUB_PUBLISH_GUIDE.md`), you can give anyone:
- **A direct Gem share link** (if Gem sharing is available on your Google account/plan), for 1-click access in Gemini.
- **The GitHub Release `.zip` link**, for users who want `AGENTS.md`, `GEMINI.md`, `SKILL.md`, and the Gem files offline.
