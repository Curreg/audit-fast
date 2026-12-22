# Security Policy

## Supported versions

Only the `main` branch is currently supported. Once tagged releases exist, only the latest release will receive security fixes.

## Reporting a vulnerability

Please do not open a public issue for security problems.

Report privately through GitHub's **Private vulnerability reporting**: go to the repository's **Security** tab, choose **Report a vulnerability**, and fill in the form. Reports are visible only to repository maintainers.

Please include:

- The affected platform package and file path(s)
- Steps to reproduce, or a minimal proof of concept
- The impact you expect (for example: data exposure, unintended write access, bypass of a circuit-breaker)
- Your environment (browser or AI client, OS, version)

You can expect an initial acknowledgement within 7 days. Confirmed issues will be fixed on `main`, and a public advisory will be published once a fix is available.

## Scope and security boundaries

audit-fast is a set of extensions, plugins, and rule files for multiple AI clients and editors. Its protections exist at two different levels, and they are not equally strong:

**Hard runtime guards (enforced by code).** These run inside the extension or plugin process and do not depend on the model's cooperation. Examples include circuit-breakers that stop retry loops and masking of secrets before text leaves the local tool. A hard guard can be bypassed only by a defect in its code, so reports of guard bypasses are in scope and high priority.

**Soft text rules (advisory only).** `AGENTS.md`, `SKILL.md`, and similar instruction files tell an AI agent how to behave, such as to stay read-only, to avoid writing secrets, or to stop after repeated failures. The model is expected to follow them, but nothing enforces that. A model can ignore or misread these rules, and a prompt-injected file can try to override them. Do not treat a soft rule as a security control. Reports that show a model ignoring a soft rule are useful for improving the rules, but they are not treated as vulnerabilities unless the same behavior also defeats a hard guard.

## Security claims

- **Zero telemetry:** the packages are not designed to send usage data or analytics to the maintainers or any third party.
- **Offline operation:** audit tasks run against local workspace content. Any network access other than what the host AI client itself performs is not part of the design.
- **Secret masking:** known secret patterns are masked before content is passed to the model or written to output.

These are design intentions. If you find a case where any of them does not hold, please report it as described above.

## Out of scope

- Vulnerabilities in the host applications (VS Code, Zed, Microsoft Edge, ChatGPT, Claude, Gemini, DeepSeek, Devin, Antigravity), which should be reported to their respective vendors
- Secrets you committed yourself to a fork or local copy
- Issues that require a malicious local user who already has write access to your machine
