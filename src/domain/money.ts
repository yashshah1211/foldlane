export const MAX_COMMAND_PAISE = 10_000_000;

export function validateAmount(amount: number): void {
  if (!Number.isSafeInteger(amount) || amount <= 0 || amount > MAX_COMMAND_PAISE) {
    throw new Error("Enter an amount between ₹0.01 and ₹1,00,000.00.");
  }
}

export function parseRupees(input: string): number {
  if (!/^\d{1,6}(?:\.\d{1,2})?$/.test(input)) {
    throw new Error("Enter rupees with up to two decimal places.");
  }
  const [rupees, fraction = ""] = input.split(".");
  const amount = Number(rupees) * 100 + Number(fraction.padEnd(2, "0"));
  validateAmount(amount);
  return amount;
}

export function addPaise(a: number, b: number): number {
  const result = a + b;
  if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b) || !Number.isSafeInteger(result)) {
    throw new Error("The amount exceeds the supported range.");
  }
  return result;
}

export function allocateEqually(total: number, members: readonly string[]) {
  validateAmount(total);
  if (!members.length || members.some(id => !id) || new Set(members).size !== members.length) {
    throw new Error("Select distinct members for this split.");
  }
  const base = Math.floor(total / members.length);
  const remainder = total % members.length;
  return [...members].sort().map((member, index) => ({
    member,
    amount: base + (index < remainder ? 1 : 0),
  }));
}
