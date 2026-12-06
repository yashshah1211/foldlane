# Foldlane 0.2.0 · Proposed release notes

**Proposed annotated tag** `v0.2.0-rc.1`. Target the approved release-preparation commit after review. The accompanying prebuilt ZIP is `639c82dceaed3156` from production source `e5d82f5`. The proposal uses the existing package version. [Asset checksums and provenance](manifest.json)

Foldlane is a simulated wallet for shared spending. A ₹900.01 payment keeps its original receipt while the payer sees a ₹300.01 personal share, a ₹300.00 repayment and ₹300.00 still owed. Repaid funds can move from available balance into savings. The remaining features cover onboarding, contact and demo UPI payments, QR, Activity, analytics, scheduled payments, cashback, notifications, themes and offline installation.

The candidate includes the independently closed Goals currency-wrap and Activity filter clipping fixes. It preserves the Paper Ledger identity and the original IndexedDB financial model.

| Verified scope | Result |
|---|---|
| Independent disposition | PASS WITH CONDITIONS · PAY-07RV `89a638e` |
| Feature status | 16 implemented · 15 passed, one blocked for full physical-device PWA qualification |
| Current application | 114 tests passed, comprising 57 unit/integration and 57 browser |
| First concurrent browser run | 56/57. The inherited signature test timed out waiting for a post-repayment link during the “Saving…” state. Independent QR-led verification passed, followed by an unchanged isolated full rerun at 57/57. |
| Financial integrity | 31 exact observations, nine stale-review cases, original offline receipt and safe update |
| Desktop behavior | Five PWA checks, three browser engines, 224 responsive states and 74 sampled axe scans |
| 5,002-record desktop medians | Activity 302 ms, Insights 325 ms, measured over five cache-disabled Chromium loads per route |

Android and iPhone installation and update, camera hardware, native sharing, text resizing, screen readers and midrange Android timing remain open. Trademark disposition, dedicated security assessment, and submission approval remain separate release decisions. [Device qualification](device-checklist.md)
