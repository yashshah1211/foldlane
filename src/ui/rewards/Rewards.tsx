"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { MERCHANTS, type LedgerSnapshot } from "../../domain/ledger";
import { addPaise } from "../../domain/money";
import { CASHBACK_OFFER, cashbackEligibility } from "../../domain/rewards";
import { claimCashback } from "../../state/wallet";
import { Icon } from "../icons";
import { Action, Dialog, Pair } from "../primitives";
import { day, detail, money } from "../records";
import "./rewards.css";

type Award = LedgerSnapshot["awards"][number];
const { merchant, ratePercent, min, cap, start, end } = CASHBACK_OFFER;
const merchantName = MERCHANTS[merchant];
const offerName = merchantName + " cashback";

function localDate(value: string) {
  return day(value + "T12:00:00+05:30");
}

function Offer({ snapshot }: { snapshot: LedgerSnapshot }) {
  const status = cashbackEligibility(snapshot, merchant);
  const available = status === "available";
  return <section className="pl-reward-offer" aria-labelledby="reward-offer">
    <div className="pl-reward-ticket">
      <span className="pl-reward-ticket-mark"><Icon name="activity" size={20}/></span>
      <div className="pl-reward-ticket-content">
        <p>Simulated offer</p>
        <h2 id="reward-offer">{offerName}</h2>
      </div>
      <strong className="pl-reward-rate">{ratePercent}%</strong>
    </div>
    <div className="pl-reward-terms">
      <p>Your first {merchantName} purchase of {money(min)} or more can earn this cashback.</p>
      <dl>
        <Pair label="Maximum cashback" value={money(cap)}/>
        <Pair label="Offer starts" value={localDate(start) + " IST"}/>
        <Pair label="Offer ends" value={localDate(end) + " IST"}/>
      </dl>
      <p className="pl-reward-policy">Claim after payment. Cashback is based on the original amount and rounded down to whole paise.</p>
      {available
        ? <Link prefetch={false} className="fl-action" href="/?pay=merchant">Pay {merchantName} <Icon name="arrow" size={17}/></Link>
        : <p className="pl-reward-unavailable"><strong>{status === "already-earned" ? "Offer earned" : "Offer unavailable"}</strong><br/>
          {status === "already-earned" ? "You have already earned this one-time offer." : "Qualifying payments must fall within the offer dates."}</p>}
    </div>
  </section>;
}

function AwardRow({ award, snapshot, selected, select }: {
  award: Award;
  snapshot: LedgerSnapshot;
  selected: boolean;
  select: (award: Award) => void;
}) {
  const payment = snapshot.transactions.find(row => row.id === award.paymentId);
  const credit = snapshot.transactions.find(row => row.id === award.creditId);
  const headingId = "reward-title-" + award.id;
  return <article className="pl-reward-row" id={"reward-" + award.id} data-selected={selected} data-credited={!!award.creditId} aria-labelledby={headingId}>
    <div className="pl-reward-row-top">
      <div>
        <span className="pl-reward-state"><Icon name={award.creditId ? "check" : "activity"} size={15}/>{award.creditId ? "Credited to wallet" : "Ready to claim"}</span>
        <h3 id={headingId}>{offerName}</h3>
      </div>
      <strong>{money(award.amount)}</strong>
    </div>
    {payment && <p className="pl-reward-context">Earned {day(payment.at)} on a {money(payment.amount)} payment.</p>}
    {credit && <p className="pl-reward-context">Credited {day(credit.at)}.</p>}
    <div className="pl-reward-actions">
      {!award.creditId && <Action onClick={() => select(award)}>Claim {money(award.amount)}</Action>}
      {award.creditId && <a className="fl-paper-link" href={detail("activity", award.creditId)}>View cashback credit <Icon name="arrow" size={16}/></a>}
      <a className="fl-paper-link" href={detail("activity", award.paymentId)}>Original payment receipt <Icon name="arrow" size={16}/></a>
    </div>
  </article>;
}

function Claim({ walletId, award, close, credited }: {
  walletId: string;
  award: Award;
  close: () => void;
  credited: (creditId: string, amount: number) => void;
}) {
  const [intent] = useState(() => crypto.randomUUID());
  const pending = useRef(false);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState("");

  async function confirm() {
    if (pending.current) return;
    pending.current = true;
    setSaving(true);
    setFailure("");
    try {
      credited(await claimCashback(walletId,award.id, intent), award.amount);
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "Cashback could not be saved. Try again.");
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  return <Dialog title="Claim cashback" onClose={close} locked={saving}>
    <div className="pl-reward-review">
      <strong>{money(award.amount)}</strong>
      <p className="fl-note">Credit the simulated {offerName} to your available funds.</p>
    </div>
    {failure && <p className="fl-error" role="alert">{failure}</p>}
    {saving && <p className="fl-note" role="status">Saving your cashback…</p>}
    <div className="fl-actions">
      <Action onClick={() => void confirm()} disabled={saving}>Confirm cashback claim</Action>
      <Action secondary onClick={close} disabled={saving}>Keep for later</Action>
    </div>
  </Dialog>;
}

export function Rewards({ snapshot, awardId }: { snapshot: LedgerSnapshot; awardId?: string }) {
  return <RewardsLedger key={snapshot.walletId} snapshot={snapshot} awardId={awardId}/>;
}

function RewardsLedger({ snapshot, awardId }: { snapshot: LedgerSnapshot; awardId?: string }) {
  const [review, setReview] = useState<Award>();
  const [credit, setCredit] = useState<{ id: string; amount: number }>();
  const result = useRef<HTMLParagraphElement>(null);
  const knownAward = snapshot.awards.some(item => item.id === awardId);
  let claimed = 0;
  let unclaimed = 0;
  for (const award of snapshot.awards) {
    if (award.creditId) claimed = addPaise(claimed, award.amount);
    else unclaimed = addPaise(unclaimed, award.amount);
  }

  useEffect(() => {
    if (awardId && knownAward) document.getElementById("reward-" + awardId)?.scrollIntoView({ block: "nearest" });
  }, [awardId, knownAward]);
  useEffect(() => {
    if (credit) result.current?.focus();
  }, [credit]);

  return <div className="pl-rewards">
    <section className="pl-reward-overview" aria-label="Cashback overview" data-claimable={unclaimed > 0}>
      <div>
        <p>Cashback earned</p>
        <strong>{money(addPaise(claimed, unclaimed))}</strong>
      </div>
      <dl>
        <Pair label="Ready to claim" value={money(unclaimed)}/>
        <Pair label="Credited to wallet" value={money(claimed)}/>
      </dl>
    </section>
    {credit && <p className="pl-reward-result" ref={result} role="status" tabIndex={-1}>
      <Icon name="check" size={18}/> <strong>{money(credit.amount)} cashback is in your wallet.</strong>
      <a className="fl-paper-link" href={detail("activity", credit.id)}>View credit <Icon name="arrow" size={16}/></a>
    </p>}
    <div className="pl-reward-workspace">
      <section className="pl-reward-history" aria-labelledby="reward-history">
        <h2 id="reward-history">Reward history</h2>
        {awardId && !knownAward && <p className="pl-reward-missing">This reward is unavailable in the current demo wallet.</p>}
        {snapshot.awards.length
          ? <ul>{[...snapshot.awards].reverse().map(award => <li key={award.id}>
            <AwardRow award={award} snapshot={snapshot} selected={award.id === awardId} select={setReview}/>
          </li>)}</ul>
          : <div className="pl-reward-empty">
            <span><Icon name="activity" size={21}/></span>
            <div><h3>No cashback earned yet</h3><p>When a payment earns cashback, you can review and claim it here.</p></div>
          </div>}
      </section>
      <Offer snapshot={snapshot}/>
    </div>
    {review && <Claim walletId={snapshot.walletId} award={review} close={() => setReview(undefined)} credited={(id, amount) => {
      setReview(undefined);
      setCredit({ id, amount });
    }}/>}
  </div>;
}
