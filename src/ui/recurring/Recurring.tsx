"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { CalendarDays, CalendarPlus, ChevronRight, CircleCheck, Clock3, ReceiptText } from "lucide-react";
import { balance, MERCHANTS, type LedgerSnapshot } from "@/domain/ledger";
import { addPaise, parseRupees } from "@/domain/money";
import {
  LAST_SCENARIO_DAY, recurringLink, recurringOccurrences, shiftDay, type RecurringOccurrence, type RecurringRule, type RecurringTerms,
} from "@/domain/recurring";
import { advanceScenario, changeRecurring, createRecurring, editRecurring, executeRecurring } from "@/state/wallet";
import { Action, Dialog, Field, Pair, SelectField } from "../primitives";
import { detail, money } from "../records";
import "./recurring.css";

const HORIZON = 30;
const DAY_STEPS = [1, 7, 30];
const statusCopy: Record<RecurringOccurrence["status"], string> = {
  upcoming: "Upcoming", due: "Due today", overdue: "Overdue", paid: "Paid", cancelled: "Cancelled",
};
const ruleCopy: Record<RecurringRule["status"], string> = {
  active: "Active", paused: "Paused", cancelled: "Cancelled",
};
const cadenceCopy: Record<RecurringTerms["cadence"], string> = {
  weekly: "Weekly", monthly: "Monthly",
};
const shortMonth = new Intl.DateTimeFormat("en-IN", { month: "short", timeZone: "UTC" });
const longDay = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
type RuleAction = "pause" | "resume" | "cancel";
type Overlay = "create" | "edit" | "clock" | RuleAction | RecurringOccurrence;

function displayDay(iso: string) {
  return longDay.format(new Date(iso + "T00:00:00Z"));
}

function useSave() {
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save(work: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The wallet could not save this change. Try again.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return { busy, error, save };
}

function ScheduleForm({ walletId, rule, today, close, onSaved }: {
  walletId: string;
  rule?: RecurringRule;
  today: string;
  close: () => void;
  onSaved: (message: string) => void;
}) {
  const latest = rule?.terms;
  const firstAllowed = shiftDay(today, rule ? 1 : 0);
  const [recipient, setRecipient] = useState<RecurringTerms["recipient"]>(latest?.recipient ?? "lake-cafe");
  const [amount, setAmount] = useState(latest ? (latest.amount / 100).toFixed(2) : "");
  const [cadence, setCadence] = useState<RecurringTerms["cadence"]>(latest?.cadence ?? "monthly");
  const [firstDue, setFirstDue] = useState(latest?.firstDue ?? firstAllowed);
  const { busy, error, save } = useSave();

  function submit(event: FormEvent) {
    event.preventDefault();
    void save(async () => {
      if (!firstDue || (firstDue < firstAllowed && firstDue !== latest?.firstDue)) {
        throw new Error("Choose a first due date on or after " + displayDay(firstAllowed) + ".");
      }
      const terms = { recipient, amount: parseRupees(amount.trim()), cadence, firstDue };
      if (rule) {
        await editRecurring(walletId,rule.id, terms);
        onSaved("Future payments updated.");
      } else {
        const id = await createRecurring(walletId,terms);
        window.location.assign(recurringLink(id));
      }
    });
  }

  return <Dialog title={rule ? "Edit future payments" : "Schedule a payment"} onClose={close} locked={busy}>
    <form onSubmit={submit} noValidate>
      <SelectField label="Recipient" value={recipient} disabled={busy}
        onChange={event => setRecipient(event.target.value as RecurringTerms["recipient"])}>
        {Object.entries(MERCHANTS).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
      </SelectField>
      <Field label="Amount in rupees" value={amount} inputMode="decimal" placeholder="0.00" disabled={busy}
        onChange={event => setAmount(event.target.value)}/>
      <SelectField label="Frequency" value={cadence} disabled={busy}
        onChange={event => setCadence(event.target.value as RecurringTerms["cadence"])}>
        <option value="weekly">Weekly</option>
        <option value="monthly">Monthly</option>
      </SelectField>
      <Field label="First due date" type="date" value={firstDue} min={rule ? undefined : firstAllowed}
        max={LAST_SCENARIO_DAY} disabled={busy}
        onChange={event => setFirstDue(event.target.value)}/>
      <p className="fl-note">{rule
        ? "Payments already due and past receipts keep their original details."
        : "Each payment waits for your approval, even after its due date."}</p>
      {error && <p className="fl-error" role="alert">{error}</p>}
      <Action type="submit" disabled={busy}>{busy ? "Saving…" : rule ? "Save future payments" : "Create schedule"}</Action>
    </form>
  </Dialog>;
}

function ClockForm({ walletId, today, close, onSaved }: {
  walletId: string;
  today: string;
  close: () => void;
  onSaved: (message: string) => void;
}) {
  const [days, setDays] = useState(1);
  const { busy, error, save } = useSave();
  const options = DAY_STEPS.filter(step => shiftDay(today, step) <= LAST_SCENARIO_DAY);
  const step = options.includes(days) ? days : options[0];
  const next = step ? shiftDay(today, step) : today;
  return <Dialog title="Advance demo date" onClose={close} locked={busy}>
    <form onSubmit={event => {
      event.preventDefault();
      if (step) void save(async () => {
        await advanceScenario(walletId,step);
        onSaved("Demo date advanced to " + displayDay(next) + ".");
      });
    }}>
      <p className="fl-note">Move the simulated calendar forward to see which payments become due. Each debit still needs approval.</p>
      {step ? <>
        <SelectField label="Days to advance" value={step} disabled={busy} onChange={event => setDays(Number(event.target.value))}>
          {options.map(option => <option key={option} value={option}>{option} {option === 1 ? "day" : "days"}</option>)}
        </SelectField>
        <dl className="pl-repeat-review"><Pair value={displayDay(next) + " IST"} label="New demo date"/></dl>
      </> : <p className="fl-note">You’ve reached the end of the demo calendar.</p>}
      {error && <p className="fl-error" role="alert">{error}</p>}
      <Action type="submit" disabled={busy || !step}>{busy ? "Saving…" : "Confirm date advance"}</Action>
    </form>
  </Dialog>;
}

const scheduleActions = {
  pause: { title: "Pause schedule", body: "Future payments will stop while the schedule is paused. Amounts already due stay available for review." },
  resume: { title: "Resume schedule", body: "Upcoming payments will resume on the next scheduled date. Dates skipped while paused stay skipped." },
  cancel: { title: "Cancel schedule", body: "This closes unpaid occurrences and stops new ones. Paid occurrences and their receipts stay in the history." },
};

function ManageForm({ walletId, action, rule, close, onSaved }: {
  walletId: string;
  action: RuleAction;
  rule: RecurringRule;
  close: () => void;
  onSaved: (message: string) => void;
}) {
  const { busy, error, save } = useSave();
  const copy = scheduleActions[action];
  return <Dialog title={copy.title} onClose={close} locked={busy}>
    <form onSubmit={event => {
      event.preventDefault();
      void save(async () => {
        await changeRecurring(walletId,rule.id, action);
        onSaved("Schedule " + ({ pause: "paused", resume: "resumed", cancel: "cancelled" }[action]) + ".");
      });
    }}>
      <p className="fl-note">{copy.body}</p>
      {error && <p className="fl-error" role="alert">{error}</p>}
      <div className="fl-actions">
        <Action type="submit" disabled={busy}>{busy ? "Saving…" : "Confirm " + action}</Action>
        <Action secondary onClick={close} disabled={busy}>Back to schedule</Action>
      </div>
    </form>
  </Dialog>;
}

function PaymentReview({ walletId, occurrence, available, close, onPaid }: {
  walletId: string;
  occurrence: RecurringOccurrence;
  available: number;
  close: () => void;
  onPaid: (transactionId: string) => void;
}) {
  const intent = useRef<string | null>(null);
  const { busy, error, save } = useSave();
  return <Dialog title="Review recurring payment" onClose={close} locked={busy}>
    <form onSubmit={event => {
      event.preventDefault();
      void save(async () => {
        intent.current ??= crypto.randomUUID();
        const reference = await executeRecurring(walletId,occurrence.id, intent.current);
        onPaid(reference);
      });
    }}>
      <p className="pl-repeat-review-amount">{money(occurrence.amount)}</p>
      <p className="fl-note">Send demo funds to {MERCHANTS[occurrence.recipient]}.</p>
      <dl className="pl-repeat-review">
        <Pair label="Scheduled for" value={displayDay(occurrence.dueDate)}/>
        <Pair label="Available funds" value={money(available)}/>
        {available >= occurrence.amount && <Pair label="Available afterward" value={money(available - occurrence.amount)}/>}
      </dl>
      {error && <div className="pl-repeat-retry">
        <p className="fl-error" role="alert">{error}</p>
        <p className="fl-note">Check the wallet, then reopen this payment to review it again.</p>
        <Link className="pl-repeat-link" href="/" prefetch={false}>Open wallet</Link>
      </div>}
      <div className="fl-actions">
        <Action type="submit" disabled={busy || !!error}>{busy ? "Saving payment…" : "Confirm simulated payment"}</Action>
        <Action secondary onClick={close} disabled={busy}>Close review</Action>
      </div>
    </form>
  </Dialog>;
}

function DateMark({ date }: { date: string }) {
  return <time className="pl-repeat-date-marker" dateTime={date}>
    <span className="pl-repeat-sr">{displayDay(date)}</span>
    <strong aria-hidden="true">{date.slice(-2)}</strong>
    <span aria-hidden="true">{shortMonth.format(new Date(date + "T00:00:00Z"))}</span>
    <span aria-hidden="true">{date.slice(0, 4)}</span>
  </time>;
}

function OccurrenceRows({ items, selectedId, canReview, failures, review, empty }: {
  items: RecurringOccurrence[];
  selectedId?: string;
  canReview: boolean;
  failures: ReadonlyMap<string, string>;
  review: (item: RecurringOccurrence) => void;
  empty: string;
}) {
  if (!items.length) return <p className="pl-repeat-empty">{empty}</p>;
  return <ul className="pl-repeat-rows">{items.map(item => {
    const actionable = item.status === "due" || item.status === "overdue";
    const failure = actionable ? failures.get(item.id) : undefined;
    return <li key={item.id} id={"occurrence-" + item.id} className="pl-repeat-row" data-selected={item.id === selectedId} data-due={actionable}>
      <DateMark date={item.dueDate}/>
      <div className="pl-repeat-entry">
        <strong>{MERCHANTS[item.recipient]}</strong>
        <small>{cadenceCopy[item.cadence]} <span aria-hidden="true">·</span> <span data-status={item.status}>{statusCopy[item.status]}</span></small>
      </div>
      <strong className="pl-repeat-value">{money(item.amount)}</strong>
      {item.transactionId && <a className="pl-repeat-link" href={detail("activity", item.transactionId)}>
        <ReceiptText size={16} aria-hidden="true"/>View receipt
      </a>}
      {actionable && (canReview
        ? <Action onClick={() => review(item)}>{failure ? "Review retry" : "Review payment"}</Action>
        : <a className="pl-repeat-link" href={recurringLink(item.ruleId, item.id)}>Open payment <ChevronRight size={16} aria-hidden="true"/></a>)}
      {failure && <p className="pl-repeat-attempt">Last attempt: {failure}</p>}
    </li>;
  })}</ul>;
}

function ScheduleRows({ rules, occurrences }: { rules: RecurringRule[]; occurrences: RecurringOccurrence[] }) {
  if (!rules.length) return <p className="pl-repeat-empty">Create a schedule to plan a weekly or monthly payment with demo funds.</p>;
  const nextByRule = new Map<string, RecurringOccurrence>();
  for (const item of occurrences) {
    if (item.status === "upcoming" && !nextByRule.has(item.ruleId)) nextByRule.set(item.ruleId, item);
  }
  return <ul className="pl-repeat-rules">{rules.map(rule => {
    const terms = rule.terms;
    const next = nextByRule.get(rule.id);
    return <li key={rule.id}>
      <a href={recurringLink(rule.id)}>
        <span className="pl-repeat-rule-icon"><Clock3 size={18} aria-hidden="true"/></span>
        <span className="pl-repeat-entry">
          <strong>{MERCHANTS[terms.recipient]}</strong>
          <small>{ruleCopy[rule.status]} <span aria-hidden="true">·</span> {next ? "Next " + displayDay(next.dueDate) : cadenceCopy[terms.cadence]}</small>
        </span>
        <strong className="pl-repeat-value">{money(terms.amount)}</strong>
        <ChevronRight size={16} aria-hidden="true"/>
      </a>
    </li>;
  })}</ul>;
}

export function Recurring({ snapshot, id, occurrenceId }: { snapshot: LedgerSnapshot; id?: string; occurrenceId?: string }) {
  return <RecurringView key={snapshot.walletId + "|" + (id ?? "")} snapshot={snapshot} id={id} occurrenceId={occurrenceId}/>;
}

function RecurringView({ snapshot, id, occurrenceId }: { snapshot: LedgerSnapshot; id?: string; occurrenceId?: string }) {
  const [overlay, setOverlay] = useState<Overlay>();
  const [status, setStatus] = useState<{ text: string; transactionId?: string }>();
  const feedback = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (status) feedback.current?.focus();
  }, [status]);
  useEffect(() => {
    if (occurrenceId) document.getElementById("occurrence-" + occurrenceId)?.scrollIntoView({ block: "center" });
  }, [occurrenceId]);
  const close = () => setOverlay(undefined);
  const complete = (text: string, transactionId?: string) => { setStatus({ text, transactionId }); close(); };
  const rule = id === undefined ? undefined : snapshot.recurringRules.find(item => item.id === id);
  const recent = rule?.terms;
  const today = snapshot.scenarioDay;
  const occurrences = useMemo(() => recurringOccurrences(snapshot, HORIZON), [snapshot]);
  const selected = rule ? occurrences.filter(item => item.ruleId === rule.id) : occurrences;
  const due = selected.filter(item => item.status === "due" || item.status === "overdue");
  const future = selected.filter(item => item.status === "upcoming");
  const history = selected.filter(item => item.status === "paid" || item.status === "cancelled").reverse();
  const failures = new Map<string, string>();
  for (const intent of snapshot.intents) {
    if (intent.command.kind === "execute-recurring" && intent.status === "failed" && intent.reason) {
      failures.set(intent.command.occurrenceId, intent.reason);
    }
  }
  if (id !== undefined && (!rule || !recent)) return <div className="pl-recurring">
    <section className="pl-repeat-missing"><h2>Schedule unavailable</h2><p>This schedule is outside the current demo wallet.</p>
      <Link className="pl-repeat-link" href="/recurring/" prefetch={false}>View recurring payments</Link>
    </section>
  </div>;

  const projected = future.reduce((total, item) => addPaise(total, item.amount), 0);
  const dueAmount = due.reduce((total, item) => addPaise(total, item.amount), 0);
  const occurrenceUnavailable = occurrenceId && !selected.some(item => item.id === occurrenceId);
  const rows = { selectedId: occurrenceId, canReview: !!rule, failures, review: setOverlay };
  return <div className="pl-recurring">
    {status && <div className="pl-repeat-feedback">
      <p role="status" ref={feedback} tabIndex={-1} className="fl-success"><CircleCheck size={18} aria-hidden="true"/>{status.text}</p>
      {status.transactionId && <a className="pl-repeat-link" href={detail("activity", status.transactionId)}>View payment receipt</a>}
    </div>}
    {occurrenceUnavailable && <p role="status" className="pl-repeat-empty">This occurrence is unavailable. The current schedule is shown below.</p>}
    {!rule && <div><Action onClick={() => setOverlay("create")}><CalendarPlus size={17} aria-hidden="true"/>Schedule a payment</Action></div>}
    <section className="pl-repeat-summary" aria-label="Recurring obligations">
      <div><p>Needs approval</p><strong>{money(dueAmount)}</strong><small>{due.length} due or overdue</small></div>
      <div><p>Projected in 30 days</p><strong>{money(projected)}</strong><small>{future.length} upcoming</small></div>
    </section>
    <div className="pl-repeat-workspace">
      <section className="pl-repeat-ready" aria-labelledby="pl-repeat-review" data-has-due={due.length > 0}>
        <div className="pl-repeat-section-head"><h2 id="pl-repeat-review">Ready for review</h2></div>
        {due.length > 0 && <p className="pl-repeat-approval-note">Payments post to spending after you approve them.</p>}
        <OccurrenceRows {...rows} items={due} empty="No payments are due."/>
      </section>
      <div className="pl-repeat-sidebar">
        <div className="pl-repeat-clock">
          <CalendarDays size={20} aria-hidden="true"/>
          <div><strong>Demo date</strong><p><time dateTime={today}>{displayDay(today)}</time> IST</p></div>
          <button type="button" onClick={() => setOverlay("clock")}>Advance demo date</button>
        </div>
        {rule && recent ? <>
          <section className="pl-repeat-terms" aria-label="Schedule details">
            <div className="pl-repeat-terms-main">
              <p>{ruleCopy[rule.status]} {cadenceCopy[recent.cadence].toLowerCase()} schedule</p>
              <h2>{MERCHANTS[recent.recipient]}</h2>
              <p><strong>{money(recent.amount)}</strong> per payment</p>
            </div>
            <dl>
              <Pair label="Schedule anchor" value={displayDay(recent.firstDue)}/>
              <Pair label="Next due in 30 days" value={future[0] ? displayDay(future[0].dueDate) : "None scheduled"}/>
            </dl>
            {rule.status !== "cancelled" && <div className="fl-actions">
              <Action secondary onClick={() => setOverlay("edit")}>Edit future payments</Action>
              <Action secondary onClick={() => setOverlay(rule.status === "active" ? "pause" : "resume")}>
                {rule.status === "active" ? "Pause schedule" : "Resume schedule"}
              </Action>
              <Action secondary onClick={() => setOverlay("cancel")}>Cancel schedule</Action>
            </div>}
          </section>
          <section aria-labelledby="pl-repeat-history">
            <div className="pl-repeat-section-head"><h2 id="pl-repeat-history">Execution history</h2></div>
            <OccurrenceRows {...rows} items={history} empty="Paid and cancelled occurrences will appear here."/>
          </section>
        </> : <section aria-labelledby="pl-repeat-schedules">
          <div className="pl-repeat-section-head"><h2 id="pl-repeat-schedules">Your schedules</h2></div>
          <ScheduleRows rules={snapshot.recurringRules} occurrences={occurrences}/>
        </section>}
      </div>
      <section className="pl-repeat-future" aria-labelledby="pl-repeat-upcoming">
        <div className="pl-repeat-section-head"><h2 id="pl-repeat-upcoming">Upcoming</h2><span>Next 30 days</span></div>
        <OccurrenceRows {...rows} items={future} empty="Nothing scheduled in the next 30 days."/>
      </section>
    </div>
    {(overlay === "create" || overlay === "edit") && <ScheduleForm walletId={snapshot.walletId} rule={overlay === "edit" ? rule : undefined}
      today={today} close={close} onSaved={complete}/>}
    {overlay === "clock" && <ClockForm walletId={snapshot.walletId} today={today} close={close} onSaved={complete}/>}
    {(overlay === "pause" || overlay === "resume" || overlay === "cancel") && rule
      && <ManageForm walletId={snapshot.walletId} action={overlay} rule={rule} close={close} onSaved={complete}/>}
    {overlay && typeof overlay === "object" && <PaymentReview walletId={snapshot.walletId} occurrence={overlay} available={balance(snapshot, "available")}
      close={close} onPaid={transactionId => complete("Recurring payment complete.", transactionId)}/>}
  </div>;
}
