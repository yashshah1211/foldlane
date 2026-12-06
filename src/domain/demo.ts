export const DEMO_CONTACTS = [
  { id: "02", name: "Dev", handle: "dev@foldlane-demo" },
  { id: "03", name: "Noor", handle: "noor@foldlane-demo" },
] as const;

export const DEMO_IDENTITIES = [
  { id: "mira", name: "Mira" },
  { id: "kavya", name: "Kavya" },
] as const;

export const WALLET_PRESETS = { standard: 600_000, practice: 50_000 } as const;
export const PRIORITIES = ["everyday", "shared", "saving"] as const;
export type WalletPreset = keyof typeof WALLET_PRESETS;
export type Priority = (typeof PRIORITIES)[number];
export type TransferRail = "contact" | "upi" | "simulated-incoming";
export const DEMO_NOTE_LIMIT = 80;

export function cleanDemoNote(value?: string): string | undefined {
  const note = value?.trim();
  if (note && (note.length > DEMO_NOTE_LIMIT || /[\p{Cc}\p{Cf}]/u.test(note))) {
    throw new Error("Use up to 80 characters in a demo note.");
  }
  return note || undefined;
}

export interface DemoProfile {
  identityId: string;
  name: string;
  preset: WalletPreset;
  priority: Priority;
  completed: boolean;
}

export const DEFAULT_PROFILE: DemoProfile = {
  identityId: "mira", name: "Mira", preset: "standard", priority: "everyday", completed: false,
};

export function resolveContactId(id: string) {
  return DEMO_CONTACTS.find(contact => contact.id === id);
}

export function resolveRecipient(input: string, rail: TransferRail) {
  const candidate = input.trim().toLowerCase();
  const contact = rail === "upi"
    ? DEMO_CONTACTS.find(peer => peer.handle === candidate)
    : resolveContactId(candidate);
  if (!contact) {
    throw new Error(rail === "upi"
      ? "Use a demo UPI ID from the Foldlane directory."
      : "Choose a contact from the Foldlane demo directory.");
  }
  return contact;
}
export const SELF_ID = "01";
