# Foldlane physical-device qualification

Use the owner-approved, access-controlled HTTPS preview on both devices. Start in a fresh test profile or an installation set aside for this test. Record the exact URL and worker stamp privately, with model, OS/browser builds, date, text-size setting, network condition, structured PASS/FAIL/BLOCKED results and screenshots or short clips. Keep account sign-in details, notifications from other apps and the Vercel access interface out of the evidence.

**Candidate** `639c82dceaed3156`. **Update source** `813771669eab60db`. Use an authorized stable preview alias for the update, so both builds share one origin. A new deployment hostname starts a separate wallet and cannot prove an update. [Exact artifacts](manifest.json)

| Run on each platform | Expected observation and evidence |
|---|---|
| Open HTTPS and onboard | Authorized sign-in opens Foldlane without certificate warnings. An unauthenticated private window remains gated. Complete the synthetic profile and confirm Home, navigation, sample wallet and theme. Capture the app once ready. |
| Install from browser | Android Chrome uses Install app or Add to home screen. iPhone Safari uses Share → Add to Home Screen, with Open as Web App if offered. Open from the icon, check the mask and standalone presentation, safe areas, landscape and Back. Record a launcher-to-app clip. |
| Live simulated QR and upload | Display the code below at full size on a second screen. Deny camera once and confirm the sample or image-upload alternative. Then grant permission, scan, verify **Lake Café** and exit to confirm the camera stops. Choose the same PNG from the device photo/file picker and verify the same recipient. |
| Original receipt and native sharing | Complete the ₹900.01 demo payment and view its receipt. Download the PDF. Open the native share sheet, cancel once, then use a local save destination. If native file share is unavailable, confirm a usable download fallback and record the limitation. |
| Real offline operation | Wait for **Available offline on this browser**. Enable airplane mode and verify network is off. Use the installed app to split the payment, record Dev’s repayment and move ₹200.00 into Trip fund. Verify Home, Spaces, Insights and original receipt while offline. |
| Offline restart and theme | Pick an explicit theme opposite the OS preference. Close the app and relaunch from its icon while offline. Capture its first visible frame and final balances. Repeat the theme direction where practical. |
| Update preservation | On the authorized stable origin, install the exact fallback and complete one payment and a savings contribution. Leave an old payment review open. The operator switches that same protected origin to the candidate. Confirm the old review once, close old clients after the update is ready and relaunch offline. Verify one payment, retained wallet, original receipt, savings, priority, theme and retired old worker cache. Capture both stamps and the durable receipt. |
| Native text and accessibility | On Android use larger font settings and TalkBack. On iPhone use larger text settings and VoiceOver. Check amount legibility, filter values, focus visibility, overscroll and charts. Verify names, errors, reviewed amount, one committed success announcement, receipt instructions and stale-review recovery wording. Record device settings and spoken results only for synthetic data. |
| Representative mobile performance | Use a named midrange Android phone. Coordinate a fresh disposable 5,002-record fixture via a developer’s remote-inspection setup while the app stays static and local. Measure five full Activity and Insights loads with the documented cache conditions and capture 30 reference searches. Record medians, sample ranges, device/OS/Chrome, thermals and configuration separately from Windows. |

For the signature, the ₹900.01 receipt stays unchanged. Personal spending is ₹300.01, Dev repays ₹300.00 and Noor still owes ₹300.00. After moving ₹200.00 into savings, the standard fixture must show ₹5,199.99 available, ₹1,200.00 allocated and ₹6,399.99 total. Leave the eligible ₹9.00 cashback unclaimed.

## Camera and image fixture

Open the original PNG from a second screen or copy it to the test device for upload. Its payload is `FOLDLANE/1/DEMO/lake-cafe`. It opens a synthetic merchant review inside Foldlane.

![Foldlane synthetic Lake Café demo QR code](../../public/brand/lake-cafe-qr.png)

[Full-size synthetic QR PNG](../../public/brand/lake-cafe-qr.png)

All physical checks remain **BLOCKED** until hardware evidence is recorded. Desktop Chromium install and update and mobile browser emulation are separately verified. Use NVDA or Narrator on available desktop hardware for a separate screen-reader pass.
