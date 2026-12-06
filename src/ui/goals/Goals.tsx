"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { balance, totals, type LedgerSnapshot, type Transaction } from "@/domain/ledger";
import { parseRupees } from "@/domain/money";
import { closeGoal, createDemoGoal, editGoal, moveGoal } from "@/state/wallet";
import { Icon } from "../icons";
import { Action, Dialog, Field, Pair } from "../primitives";
import { day, detail, money } from "../records";
import "./goals.css";

type Goal = LedgerSnapshot["goals"][number];
type Movement = "contribute" | "withdraw";

function goalHref(id: string, repaymentId?: string) {
  const href = detail("goals", id);
  return repaymentId ? href + "&repayment=" + encodeURIComponent(repaymentId) : href;
}

function useGoalAction() {
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run(work: () => Promise<unknown>) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The wallet could not save this change. Try again.");
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  return { busy, error, setError, run };
}

function Progress({ goal, saved }: { goal: Goal; saved: number }) {
  const amount = Math.min(saved, goal.target);
  const percentage = (amount / goal.target) * 100;
  return <div className="pl-goal-progress">
    <p>{goal.closed ? <strong>Closed</strong> : <>
      <strong>{Number(percentage.toFixed(1))}% funded</strong>
      {saved >= goal.target && <span><Icon name="check" size={16}/>Target reached</span>}
    </>}</p>
    {!goal.closed && <progress value={amount} max={goal.target} aria-label={goal.name + " progress"}
      aria-valuetext={money(saved) + " of " + money(goal.target) + " saved"}/>}
  </div>;
}

function GoalForm({ walletId, goal, allocated, repaymentId, dismiss, saved }: {
  walletId: string;
  goal?: Goal;
  allocated: number;
  repaymentId?: string;
  dismiss: () => void;
  saved: (message: string) => void;
}) {
  const [name, setName] = useState(goal?.name ?? "");
  const [target, setTarget] = useState(goal ? (goal.target / 100).toFixed(2) : "");
  const [targetDate, setTargetDate] = useState(goal?.targetDate ?? "");
  const [reviewWallet] = useState(walletId);
  const { busy, error, run } = useGoalAction();

  function submit(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      if (!name.trim()) throw new Error("Enter a name for this goal.");
      const targetPaise = parseRupees(target.trim());
      if (targetPaise < allocated) throw new Error("Increase the target or withdraw savings before changing it.");
      if (goal) {
        await editGoal(reviewWallet,goal.id, name.trim(), targetPaise, targetDate || undefined);
        saved("Goal details updated.");
        dismiss();
      } else {
        const id = await createDemoGoal(reviewWallet,name.trim(), targetPaise, targetDate || undefined);
        window.location.assign(goalHref(id, repaymentId));
      }
    });
  }

  return <Dialog title={goal ? "Edit goal" : "Create goal"} onClose={dismiss} locked={busy}>
    <form className="pl-goal-form" onSubmit={submit} noValidate>
      <Field label="Goal name" value={name} maxLength={40} placeholder="Weekend away" disabled={busy}
        onChange={event => setName(event.target.value)}/>
      <Field label="Target in rupees" value={target} inputMode="decimal" placeholder="5000.00" disabled={busy}
        hint={allocated > 0 ? "This goal already holds " + money(allocated) + "." : undefined}
        onChange={event => setTarget(event.target.value)}/>
      <Field label="Target date (optional)" value={targetDate} type="date" disabled={busy}
        onChange={event => setTargetDate(event.target.value)}/>
      {error && <p className="fl-error" role="alert">{error}</p>}
      <Action type="submit" disabled={busy}>{busy ? "Saving…" : goal ? "Save changes" : "Create goal"}</Action>
    </form>
  </Dialog>;
}

function MoveFunds({ walletId, kind, goal, available, allocated, repayment, dismiss, saved }: {
  walletId: string;
  kind: Movement;
  goal: Goal;
  available: number;
  allocated: number;
  repayment?: Transaction;
  dismiss: () => void;
  saved: (message: string) => void;
}) {
  const contributing = kind === "contribute";
  const canUseRepayment = contributing && repayment;
  const suggested = canUseRepayment ? Math.min(repayment.amount, available, Math.max(0, goal.target - allocated)) : 0;
  const [input, setInput] = useState(() => suggested ? (suggested / 100).toFixed(2) : "");
  const [reviewWallet] = useState(walletId);
  const [review, setReview] = useState<{ amount: number; key: string; available: number; allocated: number; target: number; repaymentId?: string } | null>(null);
  const { busy, error, setError, run } = useGoalAction();
  const limit = contributing ? available : allocated;

  function reviewAmount(event: FormEvent) {
    event.preventDefault();
    try {
      const amount = parseRupees(input.trim());
      if (amount > limit) throw new Error(contributing
        ? "Insufficient available funds. You can add up to " + money(limit) + "."
        : "You can withdraw up to " + money(limit) + " from this goal.");
      if (contributing && amount > goal.target - allocated) throw new Error("Enter " + money(Math.max(0, goal.target - allocated)) + " or less to stay within your target.");
      setReview({ amount, key: crypto.randomUUID(), available, allocated, target:goal.target, repaymentId:canUseRepayment ? repayment.id : undefined });
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Enter a valid amount.");
    }
  }

  function confirm(event: FormEvent) {
    event.preventDefault();
    if (!review) return;
    void run(async () => {
      await moveGoal(reviewWallet,goal.id,kind,review.amount,review.repaymentId,review.key,
        {available:review.available,allocated:review.allocated,target:review.target});
      saved(contributing
        ? money(review.amount) + " added to " + goal.name + "."
        : money(review.amount) + " returned to available funds.");
      dismiss();
    });
  }

  const title = review
    ? contributing ? "Review contribution" : "Review withdrawal"
    : contributing ? "Add money" : "Withdraw money";
  return <Dialog title={title} onClose={dismiss} locked={busy}>
    {review ? <form className="pl-goal-form" onSubmit={confirm}>
      <div className="pl-goal-review-paper">
        <p className="pl-goal-review-amount">{money(review.amount)}</p>
        <p className="fl-note">{contributing ? "From available funds to " + goal.name : "From " + goal.name + " back to available funds"}</p>
        <dl className="pl-goal-review-lines">
          <Pair label="Available afterward" value={money(review.available + (contributing ? -review.amount : review.amount))}/>
          <Pair label="Allocated afterward" value={money(review.allocated + (contributing ? review.amount : -review.amount))}/>
        </dl>
      </div>
      {(review.available !== available || review.allocated !== allocated) && <p className="fl-note">
        The balances changed after this review. Review the amount again to continue.
      </p>}
      {error && <p className="fl-error" role="alert">{error}</p>}
      <div className="fl-actions">
        <Action type="submit" disabled={busy}>{busy ? "Saving…" : contributing ? "Confirm contribution" : "Confirm withdrawal"}</Action>
        <Action secondary disabled={busy} onClick={() => {setReview(null); setError("");}}>Change amount</Action>
      </div>
    </form> : <form className="pl-goal-form" onSubmit={reviewAmount} noValidate>
      <p className="fl-note">{contributing ? "Move available demo money into " + goal.name + "." : "Return allocated demo money to available funds."}</p>
      {canUseRepayment && <p className="pl-goal-form-context">
        You received {money(repayment.amount)} from {repayment.party}. Choose how much of your available balance to save.
      </p>}
      <Field label="Amount in rupees" value={input} inputMode="decimal" placeholder="0.00"
        hint={(contributing ? "Available to spend " : "Allocated to this goal ") + money(limit)}
        onChange={event => {setInput(event.target.value); setError("");}}/>
      {error && <p className="fl-error" role="alert">{error}</p>}
      <Action type="submit">{contributing ? "Review contribution" : "Review withdrawal"}</Action>
    </form>}
  </Dialog>;
}

function CloseGoal({ walletId, goal, allocated, dismiss, saved }: {
  walletId: string;
  goal: Goal;
  allocated: number;
  dismiss: () => void;
  saved: (message: string) => void;
}) {
  const [acceptedAmount, setAcceptedAmount] = useState<number>();
  const [reviewedAllocation] = useState(allocated);
  const [reviewWallet] = useState(walletId);
  const { busy, error, run } = useGoalAction();
  const restoring = reviewedAllocation > 0;
  const accepted = acceptedAmount === reviewedAllocation;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (restoring && !accepted) return;
    void run(async () => {
      await closeGoal(reviewWallet,goal.id,restoring,reviewedAllocation);
      saved(restoring ? goal.name + " closed. " + money(reviewedAllocation) + " returned to available funds." : goal.name + " closed.");
      dismiss();
    });
  }

  return <Dialog title="Close savings goal" onClose={dismiss} locked={busy}>
    <form className="pl-goal-form" onSubmit={submit}>
      <p className="fl-note">{goal.name} will move to closed goals. Its history remains visible.</p>
      {allocated !== reviewedAllocation && <p className="fl-note">This allocation changed. Close this review and review the goal again.</p>}
      {restoring && <label className="pl-goal-close-consent">
        <input type="checkbox" checked={accepted} disabled={busy}
          onChange={event => setAcceptedAmount(event.target.checked ? reviewedAllocation : undefined)}/>
        Return {money(reviewedAllocation)} to available funds
      </label>}
      {error && <p className="fl-error" role="alert">{error}</p>}
      <div className="fl-actions">
        <Action type="submit" disabled={busy || restoring && !accepted}>
          {busy ? "Closing…" : restoring ? "Return funds and close" : "Confirm goal closure"}
        </Action>
        <Action secondary onClick={dismiss} disabled={busy}>Keep goal</Action>
      </div>
    </form>
  </Dialog>;
}

function RepaymentContext({ repayment }: { repayment: Transaction }) {
  return <aside className="pl-goal-repayment" aria-label="Recent reimbursement">
    <span className="pl-goal-icon"><Icon name="split" size={21}/></span>
    <p><strong>{money(repayment.amount)} repaid by {repayment.party}</strong>
      <span>Choose a goal to set aside part of your available balance.</span>
    </p>
    <Link href={detail("activity", repayment.id)} prefetch={false} className="fl-paper-link">View repayment</Link>
  </aside>;
}

function GoalHistory({ entries, closed }: { entries: Transaction[]; closed: boolean }) {
  return <section className="pl-goal-history" aria-labelledby="goal-history-title">
    <h2 id="goal-history-title">Savings history</h2>
    {entries.length ? <ul>
      {entries.map(entry => {
        const withdrawal = entry.kind === "goal-withdrawal";
        return <li key={entry.id}>
          <Link href={detail("activity", entry.id)} prefetch={false}>
            <span className="pl-goal-icon"><Icon name={withdrawal ? "up" : "down"} size={19}/></span>
            <span><strong>{withdrawal ? "Returned to available funds" : "Moved to savings"}</strong>
              <small>{day(entry.at)}</small></span>
            <span className="pl-goal-history-amount">{(withdrawal ? "−" : "+") + money(entry.amount)}</span>
          </Link>
        </li>;
      })}
    </ul> : <p className="pl-goal-empty">{closed ? "This goal had no contributions or withdrawals." : "Your contributions and withdrawals will appear here."}</p>}
  </section>;
}

function GoalList({ snapshot, wallet, repayment, create }: {
  snapshot: LedgerSnapshot;
  wallet: ReturnType<typeof totals>;
  repayment?: Transaction;
  create: () => void;
}) {
  const active = snapshot.goals.filter(goal => !goal.closed);
  const closed = snapshot.goals.filter(goal => goal.closed);

  return <>
    <section className="pl-goal-wallet" aria-label="Savings overview">
      <div><Icon name="leaf" size={22}/><span>Allocated across goals</span><strong>{money(wallet.saved)}</strong></div>
      <dl><Pair label="Available to spend" value={money(wallet.available)}/><Pair label="Total wallet" value={money(wallet.wallet)}/></dl>
    </section>
    {repayment && <RepaymentContext repayment={repayment}/>}
    <section aria-labelledby="active-goals">
      <div className="pl-goal-section-title"><h2 id="active-goals">Your goals</h2>
        <Action onClick={create}><Icon name="plus" size={18}/>Create goal</Action>
      </div>
      {active.length ? <ul className="pl-goal-list">
        {active.map(goal => {
          const allocated = balance(snapshot, goal.id);
          return <li key={goal.id}>
            <Link href={goalHref(goal.id, repayment?.id)} prefetch={false}>
              <div className="pl-goal-list-header">
                <div><h3>{goal.name}</h3>
                  {goal.targetDate && <p>Target {day(goal.targetDate)}</p>}
                </div>
                <div className="pl-goal-list-amount">
                  <strong><span className="pl-goal-number">{money(allocated)}</span> <span>of <span className="pl-goal-number">{money(goal.target)}</span></span></strong>
                  <Icon name="chevron" size={17}/>
                </div>
              </div>
              <Progress goal={goal} saved={allocated}/>
            </Link>
          </li>;
        })}
      </ul> : <p className="pl-goal-empty">Create a goal to start allocating money from your wallet.</p>}
    </section>
    {closed.length > 0 && <section className="pl-goal-closed" aria-labelledby="closed-goals">
      <h2 id="closed-goals">Closed goals</h2>
      <ul>{closed.map(goal => <li key={goal.id}><Link prefetch={false} className="fl-paper-link" href={goalHref(goal.id)}>
        {goal.name}<Icon name="chevron" size={15}/></Link></li>)}</ul>
    </section>}
  </>;
}

export function Goals({ snapshot, id, repaymentId }: {
  snapshot: LedgerSnapshot;
  id?: string;
  repaymentId?: string;
}) {
  const [dialog, setDialog] = useState<"create" | "edit" | "close" | Movement | null>(null);
  const [message, setMessage] = useState("");
  const feedback = useRef<HTMLParagraphElement>(null);
  const repayment = snapshot.transactions.find(entry => entry.id === repaymentId && entry.kind === "reimbursement");
  const goal = id ? snapshot.goals.find(item => item.id === id) : undefined;
  const allocated = goal ? balance(snapshot, goal.id) : 0;
  const wallet = totals(snapshot);
  const dismiss = () => setDialog(null);
  useEffect(() => {
    if (message) feedback.current?.focus();
  }, [message]);
  function open(value: typeof dialog) {
    setMessage("");
    setDialog(value);
  }

  if (id !== undefined && !goal) return <section className="pl-goal-missing">
    <h2>Goal unavailable</h2>
    <p className="pl-goal-empty">Choose a savings goal from this wallet.</p>
    <Link href="/goals/" prefetch={false} className="fl-paper-link">View savings goals <Icon name="arrow" size={17}/></Link>
  </section>;

  return <div className="pl-goals">
    {goal ? <>
      {repayment && !goal.closed && <RepaymentContext repayment={repayment}/>}
      <div className="pl-goal-layout">
        <section className="pl-goal-sheet" aria-labelledby="goal-progress-title" data-funded={!goal.closed && allocated >= goal.target}>
          <div className="pl-goal-header">
            <div><p id="goal-progress-title">Goal progress</p><h2>{goal.name}</h2></div>
            <span className="pl-goal-icon"><Icon name={goal.closed || allocated >= goal.target ? "check" : "leaf"} size={23}/></span>
          </div>
          <dl className="pl-goal-detail-amount">
            <div><dt>Allocated savings</dt><dd>{money(allocated)}</dd></div>
            <div><dt>Target amount</dt><dd>{money(goal.target)}</dd></div>
          </dl>
          <Progress goal={goal} saved={allocated}/>
          {message && <p className="pl-goal-flash" role="status" tabIndex={-1} ref={feedback}><Icon name="check" size={18}/>{message}</p>}
          <dl className="pl-goal-paper-footer">
            {!goal.closed && <Pair label="Remaining to save" value={money(Math.max(0, goal.target - allocated))}/>}
            {goal.targetDate && <Pair label="Target date" value={day(goal.targetDate)}/>}
          </dl>
          {!goal.closed && <div className="fl-actions">
            <Action onClick={() => open("contribute")} disabled={allocated >= goal.target}>Add money</Action>
            <Action secondary onClick={() => open("withdraw")} disabled={!allocated}>Withdraw money</Action>
          </div>}
        </section>
        <aside className="pl-goal-side" aria-label="Wallet breakdown">
          <span className="pl-goal-icon"><Icon name="wallet" size={21}/></span>
          <h2>Wallet breakdown</h2>
          <dl><Pair label="Available to spend" value={money(wallet.available)}/>
            <Pair label="Total allocated savings" value={money(wallet.saved)}/>
            <Pair label="Total wallet" value={money(wallet.wallet)}/></dl>
          <p>Savings stay in your demo wallet.</p>
        </aside>
      </div>
      <GoalHistory entries={snapshot.transactions.filter(entry =>
        entry.sourceId === goal.id && (entry.kind === "goal-contribution" || entry.kind === "goal-withdrawal")).reverse()} closed={Boolean(goal.closed)}/>
      <footer className="pl-goal-controls">
        <Link href="/" prefetch={false} className="fl-paper-link">View wallet <Icon name="arrow" size={16}/></Link>
        {!goal.closed && <div className="fl-actions">
          <Action secondary onClick={() => open("edit")}>Edit goal</Action>
          <Action secondary onClick={() => open("close")}>Close goal</Action>
        </div>}
      </footer>
    </> : <GoalList snapshot={snapshot} wallet={wallet} repayment={repayment} create={() => open("create")}/>}
    {(dialog === "create" || dialog === "edit") && <GoalForm walletId={snapshot.walletId} goal={dialog === "edit" ? goal : undefined}
      allocated={allocated} repaymentId={repayment?.id} dismiss={dismiss} saved={setMessage}/>}
    {goal && (dialog === "contribute" || dialog === "withdraw") && <MoveFunds walletId={snapshot.walletId} kind={dialog} goal={goal}
      available={wallet.available} allocated={allocated} repayment={repayment} dismiss={dismiss} saved={setMessage}/>}
    {goal && dialog === "close" && <CloseGoal walletId={snapshot.walletId} goal={goal} allocated={allocated} dismiss={dismiss} saved={setMessage}/>}
  </div>;
}
