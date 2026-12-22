# Audit Fast — Gemini Desktop Guide

**Keep AI audits fast, safe, and read-only on your computer — no CLI required.**

This guide covers two things only:
1. How to use **Audit Fast** on your desktop (3 easy ways).
2. How to upload and share it on **GitHub** so anyone can use it right away.

*Author: Curreg · Repository: `https://github.com/curreg/audit-fast`*

> **Good to know:** Gemini Desktop and Web do not support plugin `.zip` installers or automatic tool hooks like a CLI does. **Audit Fast** works through clear written rules (*soft guardrails*), so always keep your workspace in **Read-Only** mode or review changes manually.

---

## Part 1 — Use Audit Fast on Desktop (3 Ways)

Download `audit-fast-gemini-desktop.zip` and unzip it once. Pick the option that fits how you work.

### Option 1: Gemini Desktop or Web (Best for everyday use)
1. Open Gemini and create a new **Gem** named **Audit Fast**.
2. Open `gemini-desktop/GEM_INSTRUCTIONS.md` and copy the main text into **Instructions**.
3. Upload `gemini-desktop/KNOWLEDGE_AUDIT_RULES.md` to **Knowledge** *(optional: add `AGENTS.md` too)*.
4. Save the Gem and run the **Quick Verification Prompt** at the bottom of `GEM_INSTRUCTIONS.md` to test it.

### Option 2: One-Time Chat (No setup needed)
1. Open a fresh chat in Gemini Desktop.
2. Drag in `AGENTS.md` or `gemini-desktop/KNOWLEDGE_AUDIT_RULES.md` together with the files you want checked.
3. Paste a ready-made prompt from `templates/AUDIT_PROMPT_TEMPLATE.md` and send.

### Option 3: Desktop IDE or Coding Agent (`AGENTS.md` / `GEMINI.md`)
1. Copy `AGENTS.md` and `GEMINI.md` into the root folder of your project *(optional: include `skills/audit-fast/`)*.
2. Your desktop IDE or agent picks up those rules automatically.
3. Keep workspace permissions on **Read-Only** or manual approval when auditing.

---

## Part 2 — Upload & Share on GitHub (No Git CLI)

Follow these 4 steps in your browser so anyone can download and use **Audit Fast** in one click.

1. **Create a public repo**
   - Go to GitHub and click **New repository**.
   - Name it `audit-fast` (or `audit-fast-gemini-desktop`), choose **Public**, and leave the default README/LICENSE unchecked.
   - Click **uploading an existing file**, drag in **everything inside** the unzipped folder, and click **Commit changes**.
   - *Tip: If your browser skips hidden files like `.gitignore` or `.github/`, use the free GitHub Desktop app or add them via **Add file → Create new file**.*

2. **Attach the `.zip` in GitHub Releases**
   - Open **Releases → Create a new release** and set the tag to `v1.0.0`.
   - Drag `audit-fast-gemini-desktop.zip` into **Attach binaries**.
   - Paste `CHANGELOG.md` into the notes and publish. Anyone can now download it without `git clone`.

3. **Put two quick links at the top of `README.md`**
   - **Instant link (optional):** If your Google account supports sharing Gems, create the Gem and paste the share link at the top.
   - **Download / offline link:** Point directly to your `v1.0.0` Release `.zip` and `gemini-desktop/GEM_INSTRUCTIONS.md`.

4. **Add GitHub Topics so people can find it**
   - Click the gear icon next to **About** on your repo page.
   - Add topics: `gemini`, `gemini-gems`, `agents-md`, `gemini-md`, `ai-agent`, `read-only`, `token-saving`, `developer-tools`.

*Live page tip: Rename `index.html` from this guide into your repo, then turn on **Settings → Pages** to serve it on `https://curreg.github.io/audit-fast/`.*

---

*Built by Curreg · `https://github.com/curreg/audit-fast` · MIT License*