import { describe, expect, it } from 'vitest';
import { dashboard, findActivity, queryActivity } from '../../src/domain/activity';
import { applyCommand, type Command } from '../../src/domain/ledger';
import { makeFixture, SCENARIO_START } from '../../src/data/fixture';
import { hasPaymentReceipt, receiptFields, receiptFile } from '../../src/platform/receipt';

const nextDay = '2026-12-05T18:30:00.000Z';
const dayBeforeBoundary = '2026-12-05T18:29:59.000Z';

function fixture() {
  const snapshot = makeFixture();
  function apply(command: Command, id: string, at = SCENARIO_START) {
    return applyCommand(snapshot, command, id, at);
  }
  return { snapshot, apply };
}

describe('ledger activity', () => {
  it('searches immutable names, handles and references and combines filters', () => {
    const { snapshot, apply } = fixture();
    const paid = apply({ kind: 'purchase', amount: 90001, merchant: 'lake-cafe', rail: 'qr' }, 'cafe', dayBeforeBoundary);
    const sent = apply({ kind: 'transfer', amount: 8000, contactId: '02', rail: 'upi' }, 'dev', nextDay);
    apply({ kind: 'transfer', amount: 300, contactId: '03', rail: 'simulated-incoming' }, 'noor', nextDay);
    expect(queryActivity(snapshot, { query: '   Lake CAFe   ' }).map(row => row.id)).toEqual([paid]);
    expect(queryActivity(snapshot, { query: 'DEV@FOLDLANE-DEMO', direction: 'outgoing', status: 'completed' })[0])
      .toMatchObject({ id: sent, kind: 'transfer-out', amount: 8000, rail: 'upi', party: 'Dev' });
    expect(queryActivity(snapshot, { query: sent, type: 'purchase' })).toEqual([]);
    expect(queryActivity(snapshot, { direction: 'outgoing', from: '2026-12-05', to: '2026-12-05' }).map(row => row.id)).toEqual([paid]);
    expect(queryActivity(snapshot, { direction: 'outgoing', from: '2026-12-06', to: '2026-12-06' }).map(row => row.id)).toEqual([sent]);
    expect(queryActivity(snapshot, { direction: 'outgoing', sort: 'largest' }).map(row => row.id)).toEqual([paid, sent]);
    expect(queryActivity(snapshot, { direction: 'outgoing', sort: 'oldest' }).map(row => row.id)).toEqual([paid, sent]);
    expect(queryActivity(snapshot, { direction: 'outgoing' }).map(row => row.id)).toEqual([sent, paid]);
  });

  it('presents failed and cancelled attempts without treating them as committed money', () => {
    const { snapshot, apply } = fixture();
    const paid = apply({ kind: 'transfer', amount: 8000, contactId: '02', rail: 'contact' }, 'paid', SCENARIO_START);
    const command = { kind: 'transfer', amount: 8000, contactId: '02', rail: 'contact' } as const;
    snapshot.intents.push(
      { id: 'paid', command, status: 'committed', reference: paid, createdAt: SCENARIO_START },
      { id: 'declined', command, status: 'failed', reason: 'Insufficient available funds.', createdAt: nextDay },
      { id: 'cancelled', command, status: 'cancelled' },
    );
    expect(queryActivity(snapshot, { query: 'dev', status: 'failed', direction: 'outgoing' })).toEqual([
      expect.objectContaining({ id: 'declined', reason: 'Insufficient available funds.', status: 'failed' }),
    ]);
    expect(queryActivity(snapshot, { query: 'dev', sort: 'oldest' }).map(row => row.id)).toEqual([paid, 'declined', 'cancelled']);
    const cancelled = findActivity(snapshot, 'cancelled');
    expect(cancelled).toMatchObject({ status: 'cancelled', at: '' });
    expect(cancelled).not.toHaveProperty('transaction');
    expect(findActivity(snapshot, paid)?.transaction?.id).toBe(paid);
    expect(queryActivity(snapshot, { status: 'completed', direction: 'outgoing' })).toHaveLength(1);
    const view = dashboard(snapshot);
    expect(view.available).toBe(592000);
    expect(view.recent.map(row => row.id)).not.toContain('declined');
    expect(view.outgoing.map(row => row.id)).toEqual([paid]);
  });

  it('derives request and payment events from committed records with no duplicate clearing event', () => {
    const { snapshot, apply } = fixture();
    const request = apply({ kind: 'request', amount: 45001, contactId: '03' }, 'request');
    expect(dashboard(snapshot).events).toEqual([
      expect.objectContaining({ kind: 'request-open', requestId: request, message: 'Noor' }),
    ]);
    const payment = apply({ kind: 'settle-request', requestId: request }, 'settled', nextDay);
    const other = apply({ kind: 'transfer', amount: 20, contactId: '02', rail: 'simulated-incoming' }, 'incoming', nextDay);
    const view = dashboard(snapshot);
    expect(view.incoming.map(row => row.id).sort()).toEqual([other, payment].sort());
    expect(view.events.filter(event => event.transactionId === payment)).toEqual([
      expect.objectContaining({ kind: 'request-paid', requestId: request, at: nextDay }),
    ]);
    expect(view.events).toContainEqual(expect.objectContaining({ kind: 'payment-received', transactionId: other }));
    expect(view.available).toBe(645021);
    expect(view.wallet).toBe(745021);
    expect(view.personalExpenditure).toBe(0);
  });
});

describe('committed receipts', () => {
  it('keeps the gross purchase facts after splitting, reimbursement and savings allocation', () => {
    const { snapshot, apply } = fixture();
    const purchase = apply({ kind: 'purchase', amount: 90001, merchant: 'lake-cafe', rail: 'qr' }, 'cafe');
    const payment = findActivity(snapshot, purchase)?.transaction;
    expect(payment).toBeDefined();
    const original = receiptFields(payment!);
    apply({ kind: 'split', paymentId: purchase, groupId: 'weekend-table' }, 'split');
    apply({ kind: 'reimburse', paymentId: purchase, member: '02', amount: 30000 }, 'repayment');
    apply({ kind: 'contribute', goalId: 'trip-fund', amount: 20000 }, 'savings');
    expect(receiptFields(findActivity(snapshot, purchase)!.transaction!)).toEqual(original);
    expect(original.formattedAmount).toBe('INR 900.01');
    expect(original.rows).toEqual(expect.arrayContaining([
      ['Recipient', 'Lake Café'], ['Reference', purchase], ['Scenario date', '05 Dec 2026, 10:00 IST'],
      ['Status', 'Completed'], ['Payment method', 'Demo QR'],
    ]));
    expect(dashboard(snapshot)).toMatchObject({ available: 519999, personalExpenditure: 30001, grossOutflow: 90001, receivables: 30000 });
  });

  it('distinguishes sender and recipient and emits a local PDF for both transfer directions', async () => {
    const { snapshot, apply } = fixture();
    apply({ kind: 'onboard', identityId: 'kavya', preset: 'standard', priority: 'saving' }, 'onboarding');
    const inbound = apply({ kind: 'transfer', amount: 1, contactId: '02', rail: 'simulated-incoming' }, 'in');
    const outbound = apply({ kind: 'transfer', amount: 801, contactId: '03', rail: 'upi' }, 'out');
    for (const [reference, amountLabel, amount, sender, recipient, rail] of [
      [inbound, 'Original amount received', 'INR 0.01', 'Dev', 'Kavya', 'Simulated peer transfer'],
      [outbound, 'Original amount paid', 'INR 8.01', 'Kavya', 'Noor', 'Demo UPI ID'],
    ] as const) {
      const transaction = findActivity(snapshot, reference)!.transaction!;
      const fields = receiptFields(transaction);
      expect(fields).toMatchObject({ amountLabel, formattedAmount: amount });
      expect(fields.rows).toEqual(expect.arrayContaining([['Sender', sender], ['Recipient', recipient], ['Payment method', rail]]));
      const file = await receiptFile(transaction);
      expect(file.name).toBe('Foldlane-' + reference + '.pdf');
      expect(file.type).toBe('application/pdf');
      expect(await file.slice(0, 4).text()).toBe('%PDF');
    }
    expect(hasPaymentReceipt(snapshot.transactions[0]!)).toBe(false);
    await expect(receiptFile(snapshot.transactions[0]!)).rejects.toThrow('Select a completed demo payment.');
  });
});
