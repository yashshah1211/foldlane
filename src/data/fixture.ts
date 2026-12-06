import { MIRA, movement, type LedgerSnapshot } from "../domain/ledger";
import { DEFAULT_PROFILE } from "../domain/demo";
import { FIRST_SCENARIO_DAY } from "../domain/recurring";

export const SEED_VERSION = 1;
export const SCENARIO_START = "2026-12-05T04:30:00.000Z";

export function makeFixture(generation = 1, walletId = "fixture"): LedgerSnapshot {
  return {
    walletId, generation, revision: 0,
    profile: { ...DEFAULT_PROFILE },
    requests: [],
    transactions: [
      movement("seed-opening", "opening", 700_000, "Opening demo funds", SCENARIO_START, "external", "available"),
      movement("seed-reserve", "goal-contribution", 100_000, "Trip fund", SCENARIO_START, "available", "trip-fund", "trip-fund"),
    ],
    goals: [{ id: "trip-fund", name: "Trip fund", target: 500_000 }],
    groups: [{ id: "weekend-table", name: "Weekend Table", members: [MIRA, "02", "03"] }],
    intents: [], expenses: [], awards: [],
    scenarioDay:FIRST_SCENARIO_DAY, recurringRules:[], readNotifications:[], notificationReminders:true, goalCompletions:[],
  };
}
