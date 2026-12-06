"use client";

import { useEffect } from "react";
import { create } from "zustand";
import { WalletRepository } from "../data/repository";
import type { Allocation, Command, GoalMovementReview, LedgerSnapshot } from "../domain/ledger";
import type { ExpenseCategory } from "../domain/spending";
import { cleanDemoNote, resolveRecipient, type Priority, type TransferRail, type WalletPreset } from "../domain/demo";
import { validateAmount } from "../domain/money";
import { shiftDay, type RecurringTerms } from "../domain/recurring";

interface WalletView {
  snapshot: LedgerSnapshot | null;
  status: "loading" | "ready" | "error";
  error: string | null;
  walletReplaced: boolean;
}

const repository = new WalletRepository();
const useView = create<WalletView>(() => ({ snapshot: null, status: "loading", error: null, walletReplaced:false }));
let channel: BroadcastChannel | undefined;
let subscribers = 0;
let refreshSequence = 0;
let appliedRefresh = 0;

export async function refreshWallet(): Promise<void> {
  const sequence = ++refreshSequence;
  try {
    const snapshot = await repository.snapshot();
    if (sequence < appliedRefresh) return;
    appliedRefresh = sequence;
    const view = useView.getState();
    const current = view.snapshot;
    if (current?.walletId === snapshot.walletId && current.revision >= snapshot.revision && view.status === "ready") return;
    useView.setState({ snapshot, status:"ready", error:null,
      walletReplaced:view.walletReplaced || Boolean(current && current.walletId !== snapshot.walletId) });
  } catch (error) {
    if (sequence < appliedRefresh) return;
    appliedRefresh = sequence;
    useView.setState({ status: "error", error: error instanceof Error ? error.message : "Local storage is unavailable." });
  }
}

const onForeground = () => { void refreshWallet(); };

export function useWallet(): WalletView {
  const view = useView();
  useEffect(() => {
    if (subscribers++ === 0) {
      if (typeof BroadcastChannel !== "undefined") {
        channel = new BroadcastChannel("foldlane-ledger-revision");
        channel.onmessage = onForeground;
      }
      window.addEventListener("focus", onForeground);
      window.addEventListener("pageshow", onForeground);
      document.addEventListener("visibilitychange", onForeground);
      void refreshWallet();
    }
    return () => {
      if (--subscribers === 0) {
        channel?.close();
        channel = undefined;
        window.removeEventListener("focus", onForeground);
        window.removeEventListener("pageshow", onForeground);
        document.removeEventListener("visibilitychange", onForeground);
      }
    };
  }, []);
  return view;
}

export function dismissWalletReplacement() {
  useView.setState({ walletReplaced:false });
}

async function changed<T>(write: Promise<T>): Promise<T> {
  try {
    return await write;
  } finally {
    await refreshWallet();
    channel?.postMessage("refresh");
  }
}

export async function preparePurchase(walletId: string, amountPaise: number, rail?: "qr", draftNote?: string) {
  const note = cleanDemoNote(draftNote);
  return changed(repository.prepare({ kind: "purchase", merchant: "lake-cafe", amount: amountPaise, ...(rail ? { rail } : {}), ...(note ? { note } : {}) }, walletId));
}

export async function prepareTransfer(walletId: string, amountPaise: number, recipient: string, rail: TransferRail, draftNote?: string) {
  validateAmount(amountPaise);
  const contact = resolveRecipient(recipient, rail);
  const note = cleanDemoNote(draftNote);
  return changed(repository.prepare({ kind: "transfer", amount: amountPaise, contactId: contact.id, rail, ...(note ? { note } : {}) }, walletId));
}

export function confirmPurchase(walletId: string, intentId: string) {
  return changed(repository.confirm(intentId, walletId));
}

export function cancelPurchase(walletId: string, intentId: string) {
  return changed(repository.cancel(intentId, walletId));
}

export function resetWallet(walletId: string) {
  return changed(repository.reset(walletId));
}

export function loadSharedLunch(walletId: string) {
  return changed(repository.loadSharedLunch(walletId));
}

async function createRecord(walletId: string, command: Command, intentId?: string) {
  return changed((async () => {
    const key = await repository.prepare(command, walletId, intentId);
    return repository.confirm(key, walletId);
  })());
}

export function completeOnboarding(walletId: string, identityId: string, preset: WalletPreset | "keep", priority: Priority) {
  return createRecord(walletId,{ kind: "onboard", identityId, preset, priority });
}

export function updatePriority(walletId: string, priority: Priority) {
  return createRecord(walletId,{ kind: "preferences", priority });
}

export async function createRequest(walletId: string, amount: number, contactId: string, draftNote?: string) {
  validateAmount(amount);
  const contact = resolveRecipient(contactId, "contact");
  const note = cleanDemoNote(draftNote);
  return createRecord(walletId,{ kind: "request", amount, contactId: contact.id, ...(note ? { note } : {}) });
}

export function settleRequest(walletId: string, requestId: string) {
  return createRecord(walletId,{ kind: "settle-request", requestId });
}

export function cancelRequest(walletId: string, requestId: string) {
  return createRecord(walletId,{ kind: "cancel-request", requestId });
}

export function createDemoGroup(walletId: string, name: string) {
  return createRecord(walletId,{ kind: "create-group", name });
}

export function createSpace(walletId: string, name: string, members: string[]) {
  return createRecord(walletId,{ kind:"create-group", name, members });
}

export function editSpace(walletId: string, groupId: string, name: string, members: string[]) {
  return createRecord(walletId,{ kind:"edit-group", groupId, name, members });
}

export function attachExpense(walletId: string, paymentId: string, groupId: string, members: string[], custom?: Allocation[], name?: string) {
  return createRecord(walletId,{ kind:"split", paymentId, groupId, members, custom, name });
}

export function recordPeerExpense(walletId: string, groupId: string, name: string, payer: string, amount: number, category: ExpenseCategory, members: string[], custom?: Allocation[], date?: string) {
  return createRecord(walletId,{ kind:"peer-expense",groupId,name,payer,amount,category,members,custom,date });
}

export function settleExpense(walletId: string, paymentId: string, member: string, amount: number, expectedSettled?: number, intentId?: string) {
  return createRecord(walletId,{ kind:"settle-expense", paymentId, member, amount, expectedSettled },intentId);
}

export function createDemoGoal(walletId: string, name: string, target: number, targetDate?: string) {
  return createRecord(walletId,{ kind:"create-goal", name, target, targetDate });
}

export function editGoal(walletId: string, goalId: string, name: string, target: number, targetDate?: string) {
  return createRecord(walletId,{ kind:"edit-goal", goalId, name, target, targetDate });
}

export function closeGoal(walletId: string, goalId: string, release: boolean, expectedBalance?: number) {
  return createRecord(walletId,{ kind:"close-goal", goalId, release, expectedBalance });
}

export function moveGoal(walletId: string, goalId: string, kind: "contribute" | "withdraw", amount: number, repaymentId: string | undefined, intentId: string, review: GoalMovementReview) {
  return createRecord(walletId,{ kind, goalId, amount, repaymentId, review },intentId);
}

export function advanceScenario(walletId: string, days: number) {
  const snapshot = useView.getState().snapshot;
  if (!snapshot || snapshot.walletId !== walletId || !Number.isInteger(days) || days < 1) throw new Error("Choose a positive number of demo days.");
  return createRecord(walletId,{kind:"advance-day",day:shiftDay(snapshot.scenarioDay,days)});
}

export function createRecurring(walletId: string, terms: RecurringTerms) {
  return createRecord(walletId,{kind:"create-recurring",terms});
}

export function editRecurring(walletId: string, ruleId: string, terms: RecurringTerms) {
  return createRecord(walletId,{kind:"edit-recurring",ruleId,terms});
}

export function changeRecurring(walletId: string, ruleId: string, action: "pause" | "resume" | "cancel") {
  return createRecord(walletId,{kind:"change-recurring",ruleId,action});
}

export function executeRecurring(walletId: string, occurrenceId: string, intentId?: string) {
  return createRecord(walletId,{kind:"execute-recurring",occurrenceId},intentId);
}

export function claimCashback(walletId: string, awardId: string, intentId?: string) {
  return createRecord(walletId,{kind:"claim",awardId},intentId);
}

export function readNotifications(walletId: string, ids: string[]) {
  return changed(repository.updateNotifications(walletId,{ids}));
}

export function setNotificationReminders(walletId: string, reminders: boolean) {
  return changed(repository.updateNotifications(walletId,{reminders}));
}
