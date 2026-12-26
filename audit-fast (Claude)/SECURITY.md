# Security Policy

## Security Model
- Zero external runtime dependencies; zero network access.
- No postinstall, preinstall, or prepare lifecycle scripts.
- Read-only by default: the bundled scanner never modifies workspace files.
- State written by guard.mjs stores only a hashed session ID, boolean halted flag, and numeric counters.

## Reporting a Vulnerability
Please open a private security advisory on GitHub at https://github.com/Curreg/audit-fast/security/advisories or report non-sensitive issues at https://github.com/Curreg/audit-fast/issues.
