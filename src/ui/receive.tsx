"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import type { DemoProfile } from "../domain/demo";
import type { LedgerSnapshot } from "../domain/ledger";
import { Payment } from "./payment";
import { Action } from "./primitives";
import "./payment.css";

function ReceiveIdentity({ profile }: { profile: DemoProfile }) {
  const receiver = profile.identityId === "kavya" ? "kavya" : "mira";
  const identity = receiver + "@foldlane-demo";
  const qrImage = "/brand/receive-" + receiver + ".png";
  const field = useRef<HTMLInputElement>(null);
  const [feedback, setFeedback] = useState("");

  async function copy() {
    try {
      await navigator.clipboard.writeText(identity);
      setFeedback("Demo ID copied.");
    } catch {
      field.current?.focus();
      field.current?.select();
      setFeedback("Demo ID selected. Copy it with your device’s copy command.");
    }
  }

  async function share() {
    if (typeof navigator.share !== "function") {
      await copy();
      return;
    }
    try {
      await navigator.share({ title: "Foldlane demo ID", text: identity + " · Simulated payments only" });
      setFeedback("Demo ID shared.");
    } catch (reason) {
      if (reason instanceof Error && reason.name === "AbortError") setFeedback("Sharing cancelled.");
      else await copy();
    }
  }

  return <section className="fl-receive" aria-label="Your demo payment identity">
    <div>
      <strong className="fl-receive-identity">{profile.name}’s demo ID</strong>
      <input className="fl-receive-code" aria-label="Your demo ID" ref={field} value={identity} readOnly/>
      <div className="fl-receive-actions">
        <Action secondary onClick={() => void copy()}>Copy ID</Action>
        <Action secondary onClick={() => void share()}>Share ID</Action>
      </div>
    </div>
    <figure>
      <Image width={160} height={160} src={qrImage} alt={profile.name + "’s simulated receiving QR"} unoptimized/>
      <figcaption><a href={qrImage} download>Download demo QR</a></figcaption>
    </figure>
    <p className="fl-receive-disclosure">Use this ID and QR for Foldlane demo payments.</p>
    {feedback && <p className="fl-receive-disclosure" role="status">{feedback}</p>}
  </section>;
}

export function ReceiveMoney({ snapshot, close }: { snapshot: LedgerSnapshot; close: () => void }) {
  return <Payment snapshot={snapshot} close={close} initial="simulated-incoming" intro={<ReceiveIdentity profile={snapshot.profile}/>}/>;
}
