export const directions = ["paper", "signal", "folio"] as const;
export type Direction = (typeof directions)[number];
export const names: Record<Direction, string> = {
  paper: "Paper Ledger",
  signal: "Signal Board",
  folio: "Room Index",
};

export const views = ["home", "pay", "review", "confirmation", "split", "insights"] as const;
export type View = (typeof views)[number];
