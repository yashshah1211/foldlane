const paths = {
  home: "m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z",
  activity: "M5 3h14v18l-3-2-4 2-4-2-3 2z M8 8h8 M8 12h6",
  spaces: "M3 7h6l2 2h10v11H3z M5 7V4h8l2 2h4v3",
  goals: "M4 19h16 M6 19v-5h3v5 M11 19v-8h3v8 M16 19V7h3v12 M4 10l6-5 3 2 5-4",
  studio: "M3 5h8v6H3z M14 5h7v14h-7z M3 14h8v5H3z",
  appearance: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M12 3v18",
  arrow: "M5 12h14 M14 7l5 5-5 5",
  up: "M5 17 18 4 M9 4h9v9",
  down: "m18 5-13 13 M5 9v9h9",
  close: "m6 6 12 12 M18 6 6 18",
  plus: "M12 5v14 M5 12h14",
  chevron: "m9 5 7 7-7 7",
  check: "m4 12 5 5L20 6",
  wallet: "M3 6h16V4l-13 2a3 3 0 0 0-3 3v10h18V9H4 M16 12h5v4h-5z",
  leaf: "M5 20c1-5 3-10 11-14 M6 16C1 8 10 4 20 3c0 11-4 17-14 13",
  split: "M5 19v-3l11-11 M12 5h4v4 M9 12l7 7 M12 19h4v-4",
  settings: "M3 6h8m4 0h6 M3 12h2m4 0h12 M3 18h12m4 0h2 M11 4v4 M5 10v4 M15 16v4",
  calendar: "M4 5h16v16H4z M4 10h16 M8 3v4 M16 3v4",
  back: "M20 12H4m7-7-7 7 7 7",
  info: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M12 11v6 M12 7v.5",
  device: "M7 3h10v18H7z M10 17h4"
  ,bell: "M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9 M10 21h4"
  ,eye: "M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6z M14.5 12a2.5 2.5 0 1 0-5 0 2.5 2.5 0 1 0 5 0"
  ,eyeOff: "m3 3 18 18 M10 10a3 3 0 0 0 4 4 M13 6c6 .5 9 6 9 6l-2 3 M6 7.5C3.5 9 2 12 2 12s4 6 10 6c1.2 0 2.2-.2 3-.5"
  ,scan: "M3 8V3h5m8 0h5v5m0 8v5h-5m-8 0H3v-5 M7 12h10"
  ,request: "M14 3H5v18h14V8z M14 3v5h5 M8 14h8m-4-4v8"
  ,more: "M5 12h.01 M12 12h.01 M19 12h.01"
} as const;

export type IconName = keyof typeof paths;

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d={paths[name]}/></svg>;
}
