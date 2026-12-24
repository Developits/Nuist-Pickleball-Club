# Supervisor QA Evidence Directory

Screenshots and run logs for D-3 QA live here. Use synthetic/demo accounts and data only; never include real student IDs, cookies, tokens, secrets or production sessions.

**Status:** all 41 evidence paths (33 manifest rows) captured and audited on revision `bcee506` (latest code `ad04965`); D3-01–14 PASS per `docs/course/test-evidence/D-3.md`. Synthetic/demo accounts and data only.

## Naming and capture rules

- Capture PNGs at the viewport/state named in D-3; keep the browser chrome only when it proves zoom/keyboard focus.
- Use exact filenames from the manifest in `D-3.md` so links stay stable.
- Record run metadata (date/time CST, revision, OS/device, browser/version, viewport, zoom, reduced-motion, network profile, synthetic accounts) in the matching D-3 result block.
- Failed cases keep the failure capture; add `-retest` for the retest capture when needed and link both from D-3/bug log.
- API/network proof can be a small `.txt` or `.md` log in this directory (for example `d3-01-api-auth.txt`, `d3-14-network-log.txt`); redact cookies/tokens/secrets.

## Manifest (must match D-3)

| File | Case |
|---|---|
| `supervisor-role-player-redirect-390.png` | D3-01 |
| `supervisor-guest-supervisor-route-390.png` | D3-01 |
| `d3-01-api-auth.txt` | D3-01 |
| `supervisor-390.png` | D3-02, D3-11 |
| `supervisor-filter-390.png` | D3-02 |
| `supervisor-validation-390.png` | D3-03 |
| `supervisor-created-390.png` | D3-03 |
| `supervisor-edit-focus-390.png` | D3-04 |
| `supervisor-edit-failed-save-390.png` | D3-04 |
| `supervisor-edit-retry-390.png` | D3-04 |
| `supervisor-delete-confirm-390.png` | D3-05 |
| `supervisor-delete-conflict-390.png` | D3-05 |
| `supervisor-existing-entry-conflict-390.png` | D3-06 |
| `supervisor-completed-conflict-390.png` | D3-06 |
| `notices-390.png` | D3-07, D3-11 |
| `notices-validation-390.png` | D3-07 |
| `notices-published-390.png` | D3-07 |
| `notices-failed-save-390.png` | D3-08 |
| `notices-retry-success-390.png` | D3-08 |
| `notices-delete-confirm-390.png` | D3-09 |
| `notices-after-delete-public-390.png` | D3-09 |
| `supervisor-320-long-text.png` | D3-10 |
| `notices-320-long-text.png` | D3-10 |
| `supervisor-320.png`, `supervisor-375.png`, `supervisor-768.png`, `supervisor-1280.png`, `supervisor-1440.png` | D3-11 |
| `notices-320.png`, `notices-375.png`, `notices-768.png`, `notices-1280.png`, `notices-1440.png` | D3-11 |
| `supervisor-zoom-200-390.png` | D3-12 |
| `notices-zoom-200-390.png` | D3-12 |
| `supervisor-reduced-motion-390.png` | D3-12 |
| `supervisor-keyboard-focus-390.png` | D3-13 |
| `notices-keyboard-focus-390.png` | D3-13 |
| `supervisor-slow-network-390.png` | D3-14 |
| `notices-slow-network-390.png` | D3-14 |
| `d3-14-network-log.txt` | D3-14 |
