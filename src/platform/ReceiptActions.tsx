"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { Download, Share2 } from "lucide-react";
import type { Transaction } from "@/domain/ledger";
import { receiptFile } from "./receipt";
import "./receipt-actions.css";

function fileSharingSupported() {
  return typeof navigator !== "undefined" && typeof navigator.share === "function" && typeof navigator.canShare === "function";
}
function subscribe() { return () => {}; }

function downloadReceipt(file: File) {
  const href = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.download = file.name;
  link.href = href;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 60_000);
}

export default function ReceiptActions({ transaction }: { transaction: Transaction }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const shareable = useSyncExternalStore(subscribe, fileSharingSupported, () => false);

  async function exportReceipt(share: boolean) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setMessage("");
    try {
      const file = await receiptFile(transaction);
      if (share && navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: "Foldlane simulated payment receipt" });
          setMessage("Receipt shared.");
          return;
        } catch (error) {
          if (error instanceof Error && error.name === "AbortError") {
            setMessage("Sharing cancelled.");
            return;
          }
          downloadReceipt(file);
          setMessage("Sharing is unavailable. The PDF is ready to download.");
          return;
        }
      }
      downloadReceipt(file);
      setMessage(share ? "Sharing is unavailable. The PDF is ready to download." : "PDF receipt ready to download.");
    } catch {
      setMessage("The receipt could not be exported. Try Download PDF receipt again.");
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  }

  return <div className="receipt-tools">
    <button type="button" className="fl-receipt-download" disabled={busy} onClick={() => void exportReceipt(false)}><Download aria-hidden="true" size={17}/> Download PDF receipt</button>
    {shareable && <button type="button" className="fl-receipt-share" disabled={busy} onClick={() => void exportReceipt(true)}><Share2 aria-hidden="true" size={17}/> Share receipt</button>}
    <span aria-live="polite">{message}</span>
  </div>;
}
