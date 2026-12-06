"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Check, ReceiptText, WalletCards } from "lucide-react";
import { DEFAULT_PROFILE, DEMO_IDENTITIES, PRIORITIES, WALLET_PRESETS, type Priority, type WalletPreset } from "../../domain/demo";
import { totals, type LedgerSnapshot } from "../../domain/ledger";
import { readAppearance, subscribeAppearance, systemAppearance } from "../../platform/appearance";
import { completeOnboarding, refreshWallet, useWallet } from "../../state/wallet";
import { Wordmark } from "../brand";
import "./onboarding.css";

type Step = "welcome" | "profile" | "wallet";
type Draft = { identity: string; preset: WalletPreset; priority: Priority };
const stepNames: Record<Step, string> = { welcome: "Introduction", profile: "Demo profile", wallet: "Wallet setup" };
const stepOrder: Step[] = ["welcome", "profile", "wallet"];
const stepEvent = "foldlane-onboarding-step";
const priorities: Record<Priority, string> = {
  everyday: "Everyday payments",
  shared: "Shared expenses",
  saving: "Savings goals",
};
const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });

function readStep(): Step {
  const step = new URLSearchParams(window.location.search).get("step");
  return step === "profile" || step === "wallet" ? step : "welcome";
}

function subscribeStep(listener: () => void) {
  window.addEventListener("popstate", listener);
  window.addEventListener(stepEvent, listener);
  return () => {
    window.removeEventListener("popstate", listener);
    window.removeEventListener(stepEvent, listener);
  };
}

function changeStep(step: Step, backward = false) {
  if (backward && window.history.state?.foldlanePreviousStep === step) {
    window.history.back();
    return;
  }
  const url = new URL(window.location.href);
  if (step === "welcome") url.searchParams.delete("step");
  else url.searchParams.set("step", step);
  if (backward) window.history.replaceState(null, "", url);
  else window.history.pushState({ foldlanePreviousStep: readStep() }, "", url);
  window.dispatchEvent(new Event(stepEvent));
}

function draftKey(walletId: string) {
  return "foldlane:onboarding:" + walletId;
}

function readDraft(snapshot: LedgerSnapshot): Draft {
  const defaults: Draft = { identity: "", preset: snapshot.profile.preset, priority: snapshot.profile.priority };
  try {
    const raw = sessionStorage.getItem(draftKey(snapshot.walletId));
    if (!raw) return defaults;
    const saved: Partial<Draft> = JSON.parse(raw);
    return {
      identity: DEMO_IDENTITIES.some(identity => identity.id === saved.identity) ? saved.identity ?? "" : "",
      preset: saved.preset === "standard" || saved.preset === "practice" ? saved.preset : defaults.preset,
      priority: PRIORITIES.find(priority => priority === saved.priority) ?? defaults.priority,
    };
  } catch {
    return defaults;
  }
}

function IntroIllustration() {
  return <aside className="pl-onboarding-aside" aria-labelledby="pl-lunch-title">
    <div className="pl-onboarding-ticket">
      <div className="pl-onboarding-ticket-head">
        <ReceiptText aria-hidden="true" size={21} strokeWidth={1.5} />
        <span>Shared lunch example</span>
      </div>
      <div className="pl-onboarding-ticket-core">
        <h2 id="pl-lunch-title">Lake Café</h2>
        <dl>
          <div><dt>You paid</dt><dd>₹900.01</dd></div>
          <div><dt>Your share</dt><dd>₹300.01</dd></div>
          <div><dt>Already repaid</dt><dd>₹300.00</dd></div>
          <div><dt>Still owed to you</dt><dd>₹300.00</dd></div>
        </dl>
      </div>
      <small>Example in demo money</small>
    </div>
  </aside>;
}

function Choice({ name, value, title, description, checked, icon, onChange }: {
  name: string;
  value: string;
  title: string;
  description?: string;
  checked: boolean;
  icon?: ReactNode;
  onChange: () => void;
}) {
  return <label className="pl-onboarding-choice">
    <input type="radio" name={name} value={value} checked={checked} onChange={onChange} />
    {icon && <span className="pl-onboarding-choice-icon" aria-hidden="true">{icon}</span>}
    <span className="pl-onboarding-choice-text"><strong>{title}</strong>{description && <small>{description}</small>}</span>
  </label>;
}

function WalletSetup({ snapshot }: { snapshot: LedgerSnapshot }) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft>(() => readDraft(snapshot));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const step = useSyncExternalStore(subscribeStep, readStep, () => "welcome" as const);
  const heading = useRef<HTMLHeadingElement>(null);
  const previous = useRef(step);
  const hasHistory = snapshot.transactions.some(transaction => !transaction.id.startsWith("seed-"));

  useEffect(() => {
    if (previous.current === step) return;
    previous.current = step;
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [step]);

  function update(next: Draft) {
    setDraft(next);
    setError("");
    try {
      sessionStorage.setItem(draftKey(snapshot.walletId), JSON.stringify(next));
    } catch { /* The current wizard still works when draft recovery is unavailable. */ }
  }

  function next(event: FormEvent) {
    event.preventDefault();
    if (!draft.identity) {
      setError("Choose Mira or Kavya to continue.");
      return;
    }
    setError("");
    changeStep("wallet");
  }

  async function finish(choices: Draft) {
    if (submitting.current) return;
    if (!choices.identity) {
      setError("Choose a demo profile before opening your wallet.");
      changeStep("profile", true);
      return;
    }
    setError("");
    setBusy(true);
    submitting.current = true;
    try {
      await completeOnboarding(snapshot.walletId,choices.identity,hasHistory ? "keep" : choices.preset,choices.priority);
      try {
        sessionStorage.removeItem(draftKey(snapshot.walletId));
      } catch { /* A completed profile takes precedence over its draft. */ }
      router.replace("/");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "We couldn't set up your wallet. Try again.");
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return <div className="pl-onboarding-layout" data-step={step}>
    <main id="pl-onboarding-main" className="pl-onboarding-content" tabIndex={-1}>
      <ol className="pl-onboarding-progress" aria-label="Setup progress">
        {stepOrder.map((item, index) => <li key={item} data-reached={index <= stepOrder.indexOf(step)}
          aria-current={item === step ? "step" : undefined}>{stepNames[item]}</li>)}
      </ol>
      {step === "welcome" && <div className="pl-onboarding-step">
        <h1 ref={heading} tabIndex={-1}>A clearer way to share the cost.</h1>
        <p className="pl-onboarding-lede">Pay with demo money, split the bill, and see who still owes you.</p>
        {error && <p className="pl-onboarding-error" role="alert">{error}</p>}
        <div className="pl-onboarding-actions">
          <button type="button" className="pl-onboarding-primary" disabled={busy} onClick={() => changeStep("profile")}>Start setup <ArrowRight aria-hidden="true" size={17} /></button>
          <button type="button" className="pl-onboarding-secondary" disabled={busy}
            onClick={() => void finish({identity:DEFAULT_PROFILE.identityId,preset:DEFAULT_PROFILE.preset,priority:DEFAULT_PROFILE.priority})}>
            {busy ? "Opening wallet…" : "Use demo defaults"}
          </button>
        </div>
        <p className="pl-onboarding-note pl-onboarding-privacy">Your demo profile and demo activity stay in this browser. Clearing site data removes them.</p>
      </div>}
      {step === "profile" && <div className="pl-onboarding-step">
        <h1 ref={heading} tabIndex={-1}>Choose your demo profile.</h1>
        <p className="pl-onboarding-lede">This name appears on your wallet and simulated receipts.</p>
        <form onSubmit={next} noValidate>
          <fieldset className="pl-onboarding-fieldset" aria-describedby={error ? "pl-profile-error" : undefined}>
            <legend>Demo identity</legend>
            <div className="pl-onboarding-identities">
              {DEMO_IDENTITIES.map(identity =>
                <Choice key={identity.id} name="identity" value={identity.id} title={identity.name}
                  icon={identity.name[0]} checked={draft.identity === identity.id}
                  onChange={() => update({ ...draft, identity: identity.id })} />)}
            </div>
          </fieldset>
          {error && <p className="pl-onboarding-error" id="pl-profile-error" role="alert">{error}</p>}
          <div className="pl-onboarding-actions">
            <button type="submit" className="pl-onboarding-primary">Continue to wallet <ArrowRight aria-hidden="true" size={17} /></button>
            <button type="button" className="pl-onboarding-secondary" onClick={() => { setError(""); changeStep("welcome", true); }}><ArrowLeft aria-hidden="true" size={16} /> Back</button>
          </div>
        </form>
      </div>}
      {step === "wallet" && <div className="pl-onboarding-step">
        <h1 ref={heading} tabIndex={-1}>Set up your demo wallet.</h1>
        <p className="pl-onboarding-lede">Choose a starting balance and what you’d like to focus on.</p>
        <form onSubmit={event => { event.preventDefault(); void finish(draft); }}>
          {hasHistory
            ? <p className="pl-onboarding-note pl-onboarding-existing"><WalletCards size={19} aria-hidden="true" /> Your existing wallet stays in place. You have <strong>{inr.format(totals(snapshot).available / 100)}</strong> available.</p>
            : <fieldset className="pl-onboarding-fieldset" disabled={busy}>
              <legend>Initial wallet</legend>
              <div className="pl-onboarding-identities">
                {(["standard", "practice"] as const).map(preset => <Choice key={preset} name="preset" value={preset}
                  title={preset === "standard" ? "Everyday wallet" : "Practice wallet"} description={inr.format(WALLET_PRESETS[preset] / 100) + " available"}
                  checked={draft.preset === preset} onChange={() => update({ ...draft, preset })} />)}
              </div>
            </fieldset>}
          <fieldset className="pl-onboarding-fieldset pl-onboarding-priority" disabled={busy}>
            <legend>Wallet priority</legend>
            <div>{PRIORITIES.map(priority => <Choice key={priority} name="priority" value={priority}
              title={priorities[priority]} checked={draft.priority === priority} onChange={() => update({ ...draft, priority })} />)}</div>
          </fieldset>
          {error && <p className="pl-onboarding-error" role="alert">{error}</p>}
          <div className="pl-onboarding-actions">
            <button type="submit" className="pl-onboarding-primary" disabled={busy}>
              {busy ? "Opening your wallet…" : "Open my wallet"} <ArrowRight aria-hidden="true" size={17} />
            </button>
            <button type="button" className="pl-onboarding-secondary" disabled={busy} onClick={() => { setError(""); changeStep("profile", true); }}><ArrowLeft aria-hidden="true" size={16} /> Back</button>
          </div>
        </form>
      </div>}
    </main>
    <div className="pl-onboarding-example">
      <IntroIllustration />
      {step === "welcome" && <Link prefetch={false} className="pl-onboarding-secondary" href="/#shared-lunch">
        Try the shared lunch demo <ArrowRight aria-hidden="true" size={16} />
      </Link>}
    </div>
  </div>;
}

export function Onboarding() {
  const { snapshot, status, error } = useWallet();
  const theme = useSyncExternalStore(subscribeAppearance,readAppearance,systemAppearance);
  return <div className="pl-onboarding" data-theme={theme}>
    <a className="pl-onboarding-skip" href="#pl-onboarding-main">Skip to content</a>
    <header className="pl-onboarding-header">
      <Link prefetch={false} href="/" aria-label="Foldlane home"><Wordmark /></Link>
      <Link prefetch={false} className="pl-onboarding-header-return" href="/"><ArrowLeft aria-hidden="true" size={16} /> Back to wallet</Link>
    </header>
    {status === "error" ? <main id="pl-onboarding-main" className="pl-onboarding-state" tabIndex={-1}>
      <h1>Wallet unavailable</h1>
      <p role="alert">{error || "The local demo wallet is unavailable."}</p>
      <button type="button" className="pl-onboarding-primary" onClick={() => { void refreshWallet(); }}>Try again</button>
    </main> : !snapshot ? <main id="pl-onboarding-main" className="pl-onboarding-state" tabIndex={-1}>
      <p role="status">Loading your demo wallet…</p>
    </main> : snapshot.profile.completed ? <main id="pl-onboarding-main" className="pl-onboarding-state" tabIndex={-1}>
      <Check aria-hidden="true" size={34} strokeWidth={1.6} />
      <h1>Your wallet is ready.</h1>
      <p>{snapshot.profile.name}, you can manage your demo preferences from your profile.</p>
      <Link prefetch={false} className="pl-onboarding-primary" href="/">Return to wallet <ArrowRight aria-hidden="true" size={17} /></Link>
    </main> : <WalletSetup key={snapshot.walletId} snapshot={snapshot} />}
  </div>;
}
