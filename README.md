# Foldlane

**Pay together. Spend smarter.**

A mobile-first simulated wallet for sharing expenses, tracking repayments and putting money aside. The original receipt records what left the wallet. Spaces and Insights show what was yours to pay and what friends still owe.

[Open Foldlane](https://foldlane.vercel.app) · [Qualification and release provenance](docs/release/final-qualification.md)

**Simulation only.** Foldlane uses synthetic contacts, recipients and demo funds. All wallet activity stays in the current browser profile or installation. It never connects to a bank, processes a real payment or asks for banking credentials.

<p>
  <img src="evidence/pay08a/home-1440-light.png" width="680" alt="Desktop Foldlane wallet in Light showing ₹5,199.99 available and a ₹300.01 personal share">
  <img src="evidence/pay08a/space-390-dark.png" width="184" alt="Mobile Foldlane shared expense in Dark showing what was paid, repaid and remains owed">
</p>

## Try the signature journey

Choose **Explore a shared lunch** on Home to inspect the completed example. Loading it replaces the current demo wallet after confirmation.

To run the journey from a fresh wallet, scan the bundled **Lake Café** demo code and confirm ₹900.01. Split it in **Weekend Table** with Dev and Noor. Your share is ₹300.01, with ₹300.00 assigned to each friend. Simulate Dev’s ₹300.00 reimbursement and move ₹200.00 of it to **Trip fund**. Noor’s ₹300.00 remains outstanding. Download the original ₹900.01 receipt and switch between personal spending and wallet outflow in Insights. The ending wallet is ₹5,199.99 available, ₹1,200.00 in savings and ₹6,399.99 total.

## What you can do

| | | |
|---|---|---|
| Interactive onboarding | Personalized Home | Send and receive simulated money |
| Simulated QR payments | Demo UPI ID and contact-based payments | Search and filter transaction history |
| Animated payment confirmations | Download simulated PDF receipts | Split bills and share expenses in Spaces |
| Explore spending in Insights | Create and fund savings goals | Manage and explicitly approve recurring payments |
| Inspect and claim simulated cashback | Choose Light, Dark or System | Review notifications and open their source records |
| Install the progressive web app | | |

Phone layouts have quick actions, bottom navigation and a compact filter panel. Wider layouts use a navigation rail and place the wallet and shared-expense summary side by side.

## Run and install

Use Node 22.13 or later and npm. The lockfile supplies exact dependency versions.

```sh
npm ci
npm run build
npm run preview
```

Open [the local preview](http://127.0.0.1:4317/). For installation, open **Installation** on an authorized HTTPS deployment or a supported loopback origin. In Chromium, use the browser install action. On iPhone, open Safari’s Share menu, choose **Add to Home Screen** and enable **Open as Web App** if offered. Wait for **Available offline on this browser**, then launch from the icon. Clearing site data removes the wallet and cached assets.

A local source build produces `out/` and receives its own worker stamp. The independently verified release bytes are export `639c82dceaed3156`. Their ZIP and per-file checksums are pinned separately. [Release manifest](docs/release/manifest.json)

## How the wallet stays consistent

Next.js exports a static TypeScript and React application. Zustand presents snapshots from the IndexedDB wallet. The journal records movements in integer paise and derives balances and spending from the same committed data. Reviews bind to the wallet generation. A saved reference prevents a repeated confirmation from posting twice. Equal splits allocate remainder paise deterministically. Notifications, receipts, shared expenses, savings and analytics all reference authoritative committed records. A same-origin service worker precaches the app and waits for old clients before activating an update.

## Qualification

```sh
npm run lint
npm run typecheck
npm test
npx playwright install chromium firefox webkit
npm run e2e -- --output=test-results/reviewer-e2e
```

Run browser checks against the static preview. Root unit discovery excludes archived copies in test-results. The independent review counted **114 current-application tests** (57 unit and integration, 57 browser), **31 matched signature observations**, **nine stale-review cases**, and **five desktop PWA checks**. At 5,002 records, Activity had a **302 ms** median and Insights **325 ms**, using five cache-disabled desktop Chromium loads per route. [Release notes and qualification](docs/release/release-notes.md)

The independent verdict was **PASS WITH CONDITIONS**. Fifteen features passed and full physical-device PWA qualification is blocked. Physical-install and update coverage, live camera, native sharing and text resizing, screen readers, midrange Android timing and the dedicated security assessment were deferred. [Device checklist](docs/release/device-checklist.md)

## Credits

Paper Ledger, Foldlane’s marks and illustrations, and the demonstration data were made for this project. Typography includes DM Sans and Instrument Serif. Icons include Lucide. Local PDF and QR features use jsPDF, jsQR and `qrcode`. [Credits and license notices](docs/release/credits.md) · [Product case study](docs/release/case-study.md)
