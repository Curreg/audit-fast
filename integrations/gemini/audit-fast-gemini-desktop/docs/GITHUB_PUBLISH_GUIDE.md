# Publish Audit Fast to GitHub & Share With Others (No CLI Required)

Follow this browser-only checklist so anyone can find, download, and immediately use **Audit Fast** in Gemini Desktop or `AGENTS.md`-compatible desktop tools.

## Step 1 — Clean Check Before Uploading
Make sure you have removed any personal edits:
- No API keys, tokens, `.env` files, or `*.log` files
- No personal OS paths (`C:\Users\<name>\...`, `/Users/<name>/...`)
- Confirm `Curreg` / repo URLs in `LICENSE` and `README.md` match your own GitHub username before publishing

## Step 2 — Upload Repository via GitHub Web UI (No Git CLI)
1. Sign in to GitHub and click **New repository**.
2. Suggested name: `audit-fast-gemini-desktop` (set to **Public**, leave default README/LICENSE unchecked since this pack already includes them).
3. Inside the empty repo page, click **uploading an existing file**.
4. Open your extracted `audit-fast-gemini-desktop` folder and drag **all files and subfolders inside it** (including `README.md`, `AGENTS.md`, `GEMINI.md`, `skills/`, `gemini-desktop/`, `templates/`, `config/`, `docs/`, `assets/`, `.github/`) into the browser uploader.
   - *(Tip: if your browser skips hidden dotfiles like `.gitignore` or `.github/`, use GitHub Desktop app — also GUI, no CLI — or create those files via **Add file → Create new file**.)*
5. Click **Commit changes**.

## Step 3 — Attach Ready-to-Use `.zip` in GitHub Releases
People browsing GitHub prefer a 1-click download rather than cloning:
1. Open your repository's **Releases** tab -> **Create a new release**.
2. Tag version: `v1.0.0`, Title: `Audit Fast for Gemini Desktop v1.0.0`.
3. Attach `audit-fast-gemini-desktop.zip` under **Attach binaries by dropping them here**.
4. Paste the release notes from `CHANGELOG.md` and click **Publish release**.

## Step 4 — Add GitHub Topics for Discovery
Gemini Desktop does not have a third-party `.zip` plugin store, so GitHub search topics help users discover your repo. On the repo main page, click the gear icon next to **About** and add:
`gemini` · `gemini-gems` · `agents-md` · `gemini-md` · `ai-agent` · `prompt-engineering` · `read-only` · `token-saving` · `developer-tools`

## Step 5 — Optional: Add a Shareable Gem Link
If your Google account/plan supports Gem sharing:
1. Create your **Audit Fast** Gem using `gemini-desktop/GEM_INSTRUCTIONS.md` and `gemini-desktop/KNOWLEDGE_AUDIT_RULES.md`.
2. Copy the shareable Gem link from Gemini and place it right at the top of `README.md` under **"1-Click Gemini Gem"**.
3. Keep the `.zip` Release link next to it for offline/workspace `AGENTS.md` users.

## Step 6 — Build Trust With Real Proof
Before sharing widely on Reddit, X, Discord, or community `awesome-*` lists:
- Run the sterilized test in `docs/BENCHMARK_TEMPLATE.md` and replace the `TBD` values in `README.md`.
- Add a clean screenshot of the Gem in action showing a compact `[audit-fast]` receipt.
