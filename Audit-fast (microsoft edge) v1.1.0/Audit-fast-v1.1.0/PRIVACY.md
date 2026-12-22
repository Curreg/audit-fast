# Privacy Policy - Audit Fast for Microsoft Edge

Last updated: December 21, 2026
Applies to: Audit Fast version 1.1.0 (Microsoft Edge, Manifest V3)

## Summary

Audit Fast runs only when you click the "Run Read-Only Audit" button. It does not run in the background, does not run on page load, and does not send any data to a server. It has no telemetry, no analytics, no accounts, and no remote code.

## What Audit Fast reads

When you run an audit on the active tab, the extension reads the following from the page you are viewing:

- The number of visible text characters in the page body.
- The number of script tags in the page.
- Matches for three API key patterns (`sk-`, `AIza`, `ghp_`), counted and masked.
- The location (CSS path) of the element where a match was found, so you can jump to it.

The extension does not read form field values, password fields, cookies, browsing history, or the full text of the page. It does not modify the page content.

## What is stored, and where

All data stays on your device, in the local storage of the Microsoft Edge profile where Audit Fast is installed.

Stored in `chrome.storage.local` (persists until you clear it or remove the extension):

- Audit log: up to the 50 most recent audits. Each entry contains the time of the audit, the hostname of the page (for example `example.com`, without the path or query string), the result status, the counts described above, the masked key previews (for example `sk-pro...0XYZ`), the element paths, the frame index, and the error stage and message if an audit failed.
- Language setting: the interface language you selected.

Stored in `chrome.storage.session` (cleared when the browser session ends):

- Breaker state (halted or armed, failure count, last error).
- Session counters (runs, issues, blocked retries).

Not stored, under any circumstances: full API keys or tokens, page text, form values, or any content that is sent off your device.

## Temporary highlight

"Jump to element" briefly draws a red outline over one element on the page you chose to jump to. The outline is removed after three seconds or when you click it. Nothing is saved from this action.

## Frames

If a page contains iframes that the browser does not allow the extension to read (for example, cross-origin iframes), those frames are skipped silently. Their content is not read or stored.

## Permissions

- `activeTab`: lets the extension access the tab you are looking at, and only after you click the extension button or Jump.
- `scripting`: lets the extension run the read-only audit function, and the temporary highlight, in that tab.
- `storage`: lets the extension save the audit log, your language setting, and the session counters described above.

Audit Fast does not request access to all websites, does not request the `tabs`, `cookies`, `history`, or `webRequest` permissions, and does not make network requests.

## Sharing and exports

The "Copy Report" button copies a report of one audit to your clipboard, in the format you choose (Markdown, plain text, JSON, CSV, YAML, or HTML). Reports contain only masked key previews and element paths. Nothing is uploaded. Whether you paste the report anywhere is your decision.

## Your controls

- "Clear Log" deletes all audit log entries.
- "Reset Breaker" re-arms the breaker after a failure.
- Removing the extension deletes all of its stored data from your browser.

## Children

Audit Fast does not knowingly collect information from anyone, including children.

## Changes to this policy

If the behavior of Audit Fast changes in a way that affects the data described here, this file will be updated and the version number will change.

## Contact and issues

Questions, bug reports, and feature requests: https://github.com/Curreg/audit-fast/issues
