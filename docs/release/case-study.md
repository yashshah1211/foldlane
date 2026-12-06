# Foldlane · The receipt and the share

A single café receipt has two jobs. It states how much the merchant received, and it gives friends a common starting point for working out what they owe. When a payer tracks both jobs from a transaction feed alone, a full debit and separate repayments leave their personal expenditure implicit. Foldlane was built around making that distinction visible.

![Desktop Foldlane wallet showing ₹900.01 paid, ₹300.01 personal share and ₹300.00 still owed](../../evidence/pay08a/home-1440-light.png)

## What the product needed to do

The brief required payments, receipts, shared expenses, spending analysis and savings to work on one financial state, including offline. It also called for intuitive onboarding, recurring schedules, cashback, notifications, two themes and installation on mobile and desktop. The implementation uses synthetic data and a browser-local wallet. Every movement is simulated.

## A payment stays connected to what happens next

Mira scans the Lake Café demo QR, reviews the recipient and pays ₹900.01. She splits the payment in Weekend Table. A one-paise remainder gives Mira a personal share of ₹300.01 and assigns Dev and Noor ₹300.00 each. Dev pays back ₹300.00. The wallet reflects the credit, with ₹300.00 still due from Noor. Mira chooses **Save from this repayment** and moves ₹200.00 to Trip fund.

The original receipt stays at ₹900.01. Personal spending stays at ₹300.01. With the standard opening fixture and the reward unclaimed, the wallet ends at ₹5,199.99 available, ₹1,200.00 allocated and ₹6,399.99 total. These are reconciled product observations with synthetic data.

| Shared expense on a phone | Original receipt on a phone |
|---|---|
| ![Dark shared-expense view showing the allocation and reimbursement](../../evidence/pay08a/space-390-dark.png) | ![Light receipt view showing the preserved ₹900.01 and its record details](../../evidence/pay08a/receipt-390-light.png) |

## Paper Ledger

Forest green, ivory, selective serif headings and ruled documents give the wallet and receipt a common visual identity. Large tabular numerals support quick comparison. The payment confirmation stamps the amount after the posting completes. Spaces labels every part of a split, and Insights uses the same underlying records to compare wallet outflow with personal expense. The Dark views preserve the hierarchy and the minimum-width checks keep the figures and filter controls readable.

![Desktop Insights in Dark comparing personal spending and wallet outflow](../../evidence/pay08a/insights-1440-dark.png)

## Engineering and validation

Next.js exports static routes. Zustand presents a read model from IndexedDB, where an atomic posting writes the journal and related activity. Integer paise preserve exact allocations. Idempotent confirmation and wallet-generation checks prevent duplicate and stale movements, including when cross-tab refresh is unavailable. The service worker caches the matching static artifact and waits before replacing caches during an update. An offline receipt uses its original committed fields.

Activity and Insights paginate visible entries while filtering and aggregating the complete journal. PAY-07RV measured medians of 302 ms and 325 ms respectively at 5,002 records across five cache-disabled Chromium loads per page. The independent verification matched 31 financial observations, rejected nine stale reviews without writes and passed 114 current-application automated tests. It verified the corrected Goals figures and Activity filter options in both themes and passed desktop installation and update. [Qualification and results](release-notes.md)

The evidence describes the product and its test conditions. Device installation, actual screen-reader output, native camera, sharing, resizing and midrange mobile speed were deferred for submission. The dedicated cybersecurity assessment also remains deferred. [Device checklist](device-checklist.md)

[Open Foldlane](https://foldlane.vercel.app) · [Application source](https://github.com/yashshah1211/foldlane)
