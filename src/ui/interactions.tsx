"use client";

import { useRef, useState, type FormEvent } from "react";
import { DEMO_CONTACTS, DEMO_IDENTITIES, type Priority, type WalletPreset } from "../domain/demo";
import type { LedgerSnapshot } from "../domain/ledger";
import { parseRupees } from "../domain/money";
import { cancelRequest, completeOnboarding, createRequest, settleRequest, updatePriority } from "../state/wallet";
import { Action, Dialog, Field, SelectField } from "./primitives";
import { day, detail, money } from "./records";

export const priorities: Record<Priority, string> = {
  everyday: "Everyday payments",
  shared: "Shared expenses",
  saving: "Savings goals",
};

function useSubmission() {
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const lock = useRef(false);
  async function submit(action:()=>Promise<unknown>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The local change could not be saved. Try again.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return {busy,error,submit};
}

export function DemoProfile({snapshot,close}: {snapshot:LedgerSnapshot;close:()=>void}) {
  const [walletId] = useState(snapshot.walletId);
  const profile = snapshot.profile;
  const history = snapshot.transactions.some(tx=>!tx.id.startsWith("seed-"));
  const [identity,setIdentity] = useState<string>(DEMO_IDENTITIES[0]?.id ?? "");
  const [preset,setPreset] = useState<WalletPreset>("standard");
  const [priority,setPriority] = useState(profile.priority);
  const {busy,error,submit} = useSubmission();
  function save(event:FormEvent) {
    event.preventDefault();
    void submit(async()=>{
      if (profile.completed) await updatePriority(walletId,priority);
      else await completeOnboarding(walletId,identity,history ? "keep" : preset,priority);
      close();
    });
  }
  return <Dialog title={profile.completed ? "Demo profile" : "Set up demo profile"} onClose={close} locked={busy}>
    <p className="fl-note">Use a synthetic profile and local demo money.</p>
    <form onSubmit={save}>
      {!profile.completed && <>
        <SelectField label="Demo identity" value={identity} onChange={e=>setIdentity(e.target.value)}>
          {DEMO_IDENTITIES.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
        </SelectField>
        {history ? <p className="fl-note">Your existing wallet and payment history will be kept.</p> :
          <SelectField label="Initial wallet" value={preset} onChange={e=>setPreset(e.target.value as WalletPreset)}>
            <option value="standard">Standard demo wallet</option><option value="practice">Practice wallet</option>
          </SelectField>}
      </>}
      <SelectField label="Wallet priority" value={priority} onChange={e=>setPriority(e.target.value as Priority)}>
        {Object.entries(priorities).map(([value,label])=><option key={value} value={value}>{label}</option>)}
      </SelectField>
      {error && <p className="fl-error" role="alert">{error}</p>}
      <Action type="submit" disabled={busy}>{busy ? "Saving…" : profile.completed ? "Save preferences" : "Complete demo setup"}</Action>
    </form>
  </Dialog>;
}

export function MoneyRequests({snapshot,close}: {snapshot:LedgerSnapshot;close:()=>void}) {
  const [walletId] = useState(snapshot.walletId);
  const [contact,setContact] = useState<string>(DEMO_CONTACTS[0]?.id ?? "");
  const [amount,setAmount] = useState("");
  const [note,setNote] = useState("");
  const [message,setMessage] = useState("");
  const {busy,error,submit} = useSubmission();
  function addRequest(event:FormEvent) {
    event.preventDefault();
    void submit(async()=>{
      await createRequest(walletId,parseRupees(amount.trim()),contact,note);
      setAmount("");
      setNote("");
      setMessage("Request saved. The wallet changes after a simulated payment.");
    });
  }
  function resolve(id:string, settle:boolean) {
    void submit(async()=>{
      if (settle) await settleRequest(walletId,id);
      else await cancelRequest(walletId,id);
      setMessage(settle ? "Simulated request payment saved." : "Request cancelled.");
    });
  }
  const requests = [...snapshot.requests].reverse();
  return <Dialog title="Request money" onClose={close} locked={busy}>
    <p className="fl-note">Save a request for a demo contact on this device.</p>
    <form onSubmit={addRequest}>
      <SelectField label="Request from" value={contact} disabled={busy} onChange={e=>setContact(e.target.value)}>
        {DEMO_CONTACTS.map(peer=><option key={peer.id} value={peer.id}>{peer.name}</option>)}
      </SelectField>
      <Field label="Request amount in rupees" inputMode="decimal" value={amount} onChange={e=>setAmount(e.target.value)}/>
      <Field label="Request note (optional)" value={note} maxLength={80} onChange={e=>setNote(e.target.value)} placeholder="For example, Lunch"/>
      <Action type="submit" disabled={busy}>{busy ? "Saving…" : "Save request"}</Action>
    </form>
    {error && <p className="fl-error" role="alert">{error}</p>}
    {message && <p className="fl-note" role="status">{message}</p>}
    {!!requests.length && <section className="fl-request-list" aria-label="Saved requests">
      {requests.map(request=><article key={request.id} aria-label={request.party + " request for " + money(request.amount)}>
        <strong>{request.party} · {money(request.amount)}</strong>
        <p className="fl-note">{request.status==="open" ? "Pending · Expires " + day(request.expiresAt) : request.status[0]?.toUpperCase() + request.status.slice(1) + " · " + day(request.createdAt)}</p>
        {request.note && <p className="fl-note">{request.note}</p>}
        {request.status==="open" && <div className="fl-actions">
          <Action disabled={busy} onClick={()=>resolve(request.id,true)}>Simulate request payment</Action>
          <Action secondary disabled={busy} onClick={()=>resolve(request.id,false)}>Cancel request</Action>
        </div>}
        {request.transactionId && <a href={detail("activity",request.transactionId)}>View request payment</a>}
      </article>)}
    </section>}
  </Dialog>;
}
