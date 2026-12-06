"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { DEMO_CONTACTS, resolveRecipient } from "../domain/demo";
import { MERCHANTS, totals, type LedgerSnapshot } from "../domain/ledger";
import { parseRupees } from "../domain/money";
import { cashbackAmount, cashbackEligibility, CASHBACK_OFFER } from "../domain/rewards";
import { staleWalletMessage } from "../data/repository";
import ReceiptActions from "../platform/ReceiptActions";
import { cancelPurchase, confirmPurchase, preparePurchase, prepareTransfer } from "../state/wallet";
import { Icon } from "./icons";
import { Action, Dialog, Field, Pair, SelectField } from "./primitives";
import { detail, expenseLink, money, splitLink } from "./records";
import "./payment.css";

type Method = "merchant" | "qr" | "contact" | "upi" | "simulated-incoming";
const intentKey = "foldlane:purchase-review";
const timestamp = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "medium",
  timeZone: "Asia/Kolkata",
});

export function readActiveIntent(): {id:string;walletId:string} | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(intentKey) ?? "null");
    return typeof saved?.id === "string" && typeof saved?.walletId === "string" ? saved : null;
  } catch { return null; }
}

export function keepIntent(value: {id:string;walletId:string} | null) {
  try {
    if (value) sessionStorage.setItem(intentKey, JSON.stringify(value));
    else sessionStorage.removeItem(intentKey);
  } catch { /* The durable ledger remains authoritative. */ }
}

function PaymentRecipient({ name, label }: { name: string; label: string }) {
  return <div className="fl-payment-recipient">
    <span className="fl-payment-monogram" aria-hidden="true">{name.charAt(0)}</span>
    <div><small>{label}</small><strong>{name}</strong></div>
  </div>;
}

export function Payment({
  snapshot,
  close,
  initial = "merchant",
  intro,
}: {
  snapshot: LedgerSnapshot;
  close: () => void;
  initial?: Method;
  intro?: ReactNode;
}) {
  const [activeReview] = useState(readActiveIntent);
  const [walletId] = useState(activeReview?.walletId ?? snapshot.walletId);
  const [intentId, setIntentId] = useState<string | null>(activeReview?.id ?? null);
  const intent = snapshot.intents.find(item => item.id === intentId);
  const command = intent?.command;
  const payment = command?.kind === "transfer" || command?.kind === "purchase" ? command : undefined;
  const [method, setMethod] = useState<Method>(() =>
    payment?.kind === "transfer" ? payment.rail : payment?.kind === "purchase" ? payment.rail ?? "merchant" : initial);
  const [input, setInput] = useState(() => payment ? (payment.amount / 100).toFixed(2) : "");
  const [note, setNote] = useState(payment?.note ?? "");
  const [contact, setContact] = useState<string>(() => payment?.kind === "transfer" ? payment.contactId : DEMO_CONTACTS[0].id);
  const [handle, setHandle] = useState(() => method === "upi" && payment?.kind === "transfer" ? DEMO_CONTACTS.find(peer => peer.id === payment.contactId)?.handle ?? "" : "");
  const [search, setSearch] = useState("");
  const [completion, setCompletion] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  const [amountError, setAmountError] = useState("");
  const [recipientError, setRecipientError] = useState("");
  const locked = useRef(false);
  const step = useRef<HTMLDivElement>(null);
  const draftForm = useRef<HTMLFormElement>(null);
  const focusDraft = useRef(false);
  const reference = intent?.status === "committed" ? intent.reference : completion;
  const committed = reference ? snapshot.transactions.find(item => item.id === reference) : undefined;
  const award = committed && snapshot.awards.find(item=>item.paymentId===committed.id);
  const shared = committed?.kind==="purchase" ? snapshot.expenses.find(item=>item.paymentId===committed.id) : undefined;
  const isReview = Boolean(payment && intent?.status === "review");
  const activeMethod = payment?.kind === "transfer" ? payment.rail : payment?.rail ?? method;
  const incoming = (isReview || committed ? activeMethod : method) === "simulated-incoming";
  const merchant = method === "merchant" || method === "qr";
  const offerAvailable = cashbackEligibility(snapshot,"lake-cafe") === "available";
  const peer = payment?.kind === "transfer" ? DEMO_CONTACTS.find(item => item.id === payment.contactId) : undefined;
  const party = committed?.party ?? peer?.name ?? (payment?.kind === "purchase" ? MERCHANTS[payment.merchant] : MERCHANTS["lake-cafe"]);
  const available = totals(snapshot).available;
  const failed = intent?.status === "failed";
  const stage = committed ? "complete" : isReview ? "review" : "entry";
  const notice = error || (failed ? intent.reason ?? "The simulated payment could not complete." : "");
  const matchingContacts = DEMO_CONTACTS.filter(item => {
    const term = search.trim().toLowerCase();
    return item.name.toLowerCase().includes(term) || item.handle.includes(term);
  });
  const selectedContact = matchingContacts.find(item => item.id === contact);

  useEffect(() => {
    if (stage !== "entry") step.current?.focus();
    else if (focusDraft.current) {
      focusDraft.current = false;
      draftForm.current?.focus();
    }
  }, [stage]);

  async function run(task: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true;
    setWorking(true);
    setError("");
    try {
      await task();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The local payment could not be saved. Try again.");
    } finally {
      locked.current = false;
      setWorking(false);
    }
  }

  function review(event: FormEvent) {
    event.preventDefault();
    setAmountError("");
    setRecipientError("");
    let amount: number;
    try {
      amount = parseRupees(input.trim());
    } catch {
      setAmountError("Enter ₹0.01 to ₹1,00,000.00, with up to two decimal places.");
      return;
    }
    if (!incoming && amount > available) {
      setAmountError("You have " + money(available) + " available. Lower the amount to continue.");
      return;
    }
    const recipient = (method === "upi" ? handle : contact).trim();
    if (!merchant) {
      try {
        resolveRecipient(recipient, method);
      } catch (reason) {
        setRecipientError(reason instanceof Error ? reason.message : "Select a demo contact.");
        return;
      }
    }
    void run(async () => {
      let id: string;
      if (method === "merchant" || method === "qr") {
        id = await preparePurchase(walletId,amount, method === "qr" ? "qr" : undefined, note);
      } else {
        id = await prepareTransfer(walletId,amount, recipient, method, note);
      }
      keepIntent({id,walletId});
      setIntentId(id);
    });
  }

  function dismiss() {
    if (locked.current) return;
    if (isReview && intentId && walletId === snapshot.walletId) {
      void run(async () => {
        await cancelPurchase(walletId,intentId);
        keepIntent(null);
        close();
      });
      return;
    }
    keepIntent(null);
    close();
  }

  function another() {
    focusDraft.current = true;
    keepIntent(null);
    setIntentId(null);
    setCompletion(null);
    setInput("");
    setNote("");
    setError("");
    setHandle("");
    setSearch("");
    setContact(DEMO_CONTACTS[0].id);
    setMethod(initial === "qr" ? "contact" : initial);
  }

  if (walletId !== snapshot.walletId) return <Dialog title="Payment review expired" onClose={dismiss}>
    <p className="fl-error" role="alert">{staleWalletMessage}</p>
    <Action onClick={dismiss}>Close expired review</Action>
  </Dialog>;

  const title = committed ? "Payment complete" : isReview ? "Review payment" : incoming ? "Receive demo money" : "Send money";
  return <Dialog title={title} onClose={dismiss} locked={working}>
    <div className="fl-payment" data-payment-stage={stage}>
      {committed ? <>
        <div className="fl-payment-ticket fl-payment-result" ref={step} tabIndex={-1}>
          <div className="fl-payment-result-heading">
            <p className="fl-payment-disclosure">{incoming ? "Received from" : "Paid to"} <strong>{committed.party}</strong></p>
            <p className="fl-payment-value" role="status">{money(committed.amount)}
              <span className="fl-payment-sr-only"> {incoming ? "received from " : "paid to "}{committed.party} in demo money.</span>
            </p>
            <span className="fl-payment-stamp" aria-hidden="true"><Icon name="check" size={25}/></span>
          </div>
          <dl className="fl-payment-lines">
            <Pair label="Date and time" value={timestamp.format(new Date(committed.at)) + " IST"}/>
            <Pair label="Available now" value={money(available)}/>
            <Pair label="Reference" value={committed.id}/>
          </dl>
          <p className="fl-payment-disclosure">Simulated payment. No real money moved.</p>
        </div>
        <div className="fl-payment-result-actions">
          {committed.kind === "purchase" && <a className="fl-action" onClick={() => keepIntent(null)}
            href={shared ? expenseLink(shared.groupId,shared.paymentId) : splitLink(committed.id)}>
            <Icon name="split" size={16}/>{shared ? "View shared expense" : "Split this payment"}
          </a>}
          <a className={committed.kind === "purchase" ? "fl-action fl-action-secondary" : "fl-action"}
            href={detail("activity", committed.id)} onClick={() => keepIntent(null)}>View receipt<Icon name="arrow" size={16}/></a>
          <ReceiptActions transaction={committed}/>
        </div>
        <div className="fl-payment-dismiss">
          {award && <a className="fl-action fl-action-secondary" href={"/rewards/?award="+encodeURIComponent(award.id)}
            onClick={()=>keepIntent(null)}>View {money(award.amount)} cashback</a>}
          <Action onClick={dismiss} secondary>Return home</Action>
          <Action onClick={another} secondary>{incoming ? "Receive another transfer" : "Make another payment"}</Action>
        </div>
      </> : isReview && payment ? <>
        <div className="fl-payment-ticket" ref={step} tabIndex={-1}>
          <PaymentRecipient name={party} label={activeMethod === "qr" ? "Verified demo QR" : peer?.handle ?? "Demo merchant"}/>
          <strong className="fl-payment-value">{money(payment.amount)}</strong>
          <dl className="fl-payment-lines">
            <Pair label="Available after payment" value={money(available + (incoming ? payment.amount : -payment.amount))}/>
            {payment.note && <Pair label="Note" value={payment.note}/>}
          </dl>
          <p className="fl-payment-disclosure">Confirm to move demo money on this device.</p>
          {payment.kind==="purchase" && cashbackEligibility(snapshot,payment.merchant)==="available" && cashbackAmount(payment.amount)>0 &&
            <p className="fl-payment-disclosure">This payment can earn {money(cashbackAmount(payment.amount))} in simulated cashback. Claim it in Rewards after payment.</p>}
        </div>
        <div className="fl-payment-confirm">
          <Action disabled={working} onClick={() => { if (intentId) void run(async () => setCompletion(await confirmPurchase(walletId,intentId))); }}>
            {working ? "Saving payment…" : "Confirm simulated payment"}</Action>
          <Action secondary disabled={working} onClick={dismiss}>Cancel payment</Action>
        </div>
        {working && <p className="fl-payment-feedback" role="status">Saving this payment to your wallet.</p>}
      </> : reference ? <p role="status" className="fl-payment-feedback">Retrieving the saved transaction…</p> : <>
        {incoming && intro}
        <form noValidate onSubmit={review} className="fl-payment-draft" ref={draftForm} tabIndex={-1}>
          <fieldset disabled={working}>
            {incoming && <legend>Simulate an incoming transfer</legend>}
            {method !== "qr" && !incoming && <SelectField label="Payment method" value={method}
              onChange={event => { setMethod(event.target.value as Method); setError(""); setRecipientError(""); }}>
              <option value="contact">Demo contact</option>
              <option value="upi">Demo UPI ID</option>
              <option value="merchant">Demo merchant</option>
            </SelectField>}
            {merchant && <PaymentRecipient name={MERCHANTS["lake-cafe"]} label={method === "qr" ? "Verified demo QR" : "Demo merchant"}/>}
            {method === "contact" && <Field label="Find a demo contact" type="search" value={search} placeholder="Name or demo ID"
              onChange={event => {
                const term = event.target.value;
                setSearch(term);
                const match = DEMO_CONTACTS.filter(item => [item.name, item.handle].some(value => value.toLowerCase().includes(term.trim().toLowerCase())));
                if (!match.some(peer => peer.id === contact)) setContact(match[0]?.id ?? "");
                setRecipientError("");
              }}/>}
            {(method === "contact" || incoming) && <SelectField label={incoming ? "Demo sender" : "Demo contact"} value={contact}
              onChange={event => { setContact(event.target.value); setRecipientError(""); }}>
              {(incoming ? DEMO_CONTACTS : matchingContacts).length === 0 && <option value="">No matching demo contacts</option>}
              {(incoming ? DEMO_CONTACTS : matchingContacts).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </SelectField>}
            {method === "contact" && selectedContact && <p className="fl-payment-selected-id">{selectedContact.handle}</p>}
            {method === "upi" && <Field label="Demo UPI ID" value={handle} spellCheck={false} autoComplete="off" maxLength={64}
              hint={"Try " + DEMO_CONTACTS[0].handle} error={recipientError}
              onChange={event => { setHandle(event.target.value); setRecipientError(""); }}/>}
            {method === "upi" && recipientError && <p className="fl-payment-sr-only" role="alert">{recipientError}</p>}
            {method !== "upi" && recipientError && <p className="fl-error" role="alert">{recipientError}</p>}
            <div className="fl-payment-amount">
              <Field label="Amount in rupees" inputMode="decimal" placeholder="0.00" value={input} error={amountError}
                onChange={event => { setInput(event.target.value); setAmountError(""); }} hint={"Available " + money(available)}/>
              {amountError && <p className="fl-payment-sr-only" role="alert">{amountError}</p>}
            </div>
            <Field label="Payment note (optional)" placeholder="For example, Lunch" value={note} maxLength={80}
              onChange={event => setNote(event.target.value)}/>
            {merchant && offerAvailable ? <p className="fl-payment-disclosure">Earn 1% simulated cashback on your first Lake Café payment of {money(CASHBACK_OFFER.min)} or more through 11 December, up to {money(CASHBACK_OFFER.cap)}. <a href="/rewards/">Offer details</a></p>
              : <p className="fl-payment-disclosure">Use demo information only.</p>}
            <Action type="submit" disabled={working}>{working ? "Preparing review…" : "Review payment"}</Action>
          </fieldset>
        </form>
      </>}
      {notice && <p className="fl-error fl-payment-feedback" role="alert">{notice}</p>}
      {failed && <p className="fl-payment-feedback">Review a new payment to try again.</p>}
    </div>
  </Dialog>;
}
