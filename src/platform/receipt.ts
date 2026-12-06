import type { Transaction } from '@/domain/ledger';

const receiptRails = {
  merchant: 'Local demo wallet',
  qr: 'Demo QR',
  contact: 'Demo contact',
  upi: 'Demo UPI ID',
  'simulated-incoming': 'Simulated peer transfer',
  request: 'Simulated request settlement',
  recurring: 'Simulated recurring payment',
} satisfies Record<NonNullable<Transaction['payment']>['rail'], string>;

const amountFormat = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const receiptDate = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

export function hasPaymentReceipt(tx: Transaction) {
  return tx.status === 'completed' && (tx.kind === 'purchase' || tx.kind === 'transfer-out' || tx.kind === 'transfer-in' || tx.kind === 'recurring-payment');
}

export function receiptFields(tx: Transaction) {
  if (!hasPaymentReceipt(tx)) throw new Error('Select a completed demo payment.');
  const incoming = tx.kind === 'transfer-in';
  const rows: Array<[string, string]> = [[incoming ? 'Sender' : 'Recipient', tx.party]];
  if (tx.payment?.walletName) rows.push([incoming ? 'Recipient' : 'Sender', tx.payment.walletName]);
  rows.push(
    ['Reference', tx.id],
    ['Scenario date', receiptDate.format(new Date(tx.at)) + ' IST'],
    ['Status', 'Completed'],
    ['Payment method', tx.payment ? receiptRails[tx.payment.rail] : receiptRails.merchant],
  );
  return {
    amountLabel: incoming ? 'Original amount received' : 'Original amount paid',
    formattedAmount: 'INR ' + amountFormat.format(tx.amount / 100),
    rows,
  };
}

export async function receiptFile(tx: Transaction) {
  const fields = receiptFields(tx);
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a5', compress: true });
  doc.setProperties({title: 'Foldlane simulated payment receipt', subject: tx.id, author: 'Foldlane demo'});
  doc.setCreationDate(new Date(tx.at));
  doc.setFillColor('#FFFDF4'); doc.rect(0, 0, 148, 210, 'F');
  doc.setFillColor('#164332'); doc.rect(0, 0, 148, 43, 'F');
  doc.setFillColor('#DFEDAB'); doc.triangle(127, 0, 148, 0, 127, 21, 'F');
  doc.setTextColor('#FFFDF4'); doc.setFont('helvetica','bold'); doc.setFontSize(22);
  doc.text('Foldlane', 14, 20); doc.setFont('helvetica','normal'); doc.setFontSize(10);
  doc.text('Simulated payment receipt', 14, 30);
  doc.setTextColor('#193329'); doc.text(fields.amountLabel, 14, 59);
  doc.setFontSize(26); doc.setFont('helvetica','bold');
  doc.text(fields.formattedAmount, 14, 73);
  let y = 86;
  for (const [label, value] of fields.rows) {
    doc.setDrawColor('#B6C4B8'); doc.line(14,y,134,y);
    doc.setFontSize(9); doc.setFont('helvetica','normal'); doc.text(label,14,y+7);
    doc.setFontSize(label === 'Reference' ? 9 : 11); doc.setFont('helvetica','bold');
    const lines: string[] = doc.splitTextToSize(value,85);
    doc.text(lines,49,y+7); y += 13 + (lines.length - 1) * 5;
  }
  doc.setDrawColor('#A1AC9A');
  doc.setLineDashPattern([1.1, 1.05], 0); doc.line(14,167,134,167);
  doc.setFillColor('#E8EDDD'); doc.roundedRect(14,173,120,23,2,2,'F');
  doc.setFontSize(10); doc.text('Simulation only',19,182);
  doc.setFont('helvetica','normal'); doc.text('This receipt represents demo funds. No real money moved.',19,189);
  return new File([doc.output('arraybuffer')], 'Foldlane-' + tx.id + '.pdf', {type:'application/pdf'});
}
