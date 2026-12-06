const shapes = {
  home: "M3 11 12 3l9 8v9h-6v-6H9v6H3z",
  pay: "M4 19 19 4M7 4h12v12",
  split: "M4 19v-4a4 4 0 0 1 4-4h9M13 7l4 4-4 4M8 11V4",
  insights: "M3 20h18M6 16v-5m6 5V4m6 12V8",
  check: "m4 12 5 5L20 6",
  arrow: "M4 12h15m-6-6 6 6-6 6",
  back: "M20 12H5m6-6-6 6 6 6",
  sun: "M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
  moon: "M20 15A8.5 8.5 0 0 1 9 4a8.5 8.5 0 1 0 11 11Z",
  mug: "M4 6h12v7a6 6 0 0 1-12 0zM16 7h2a3 3 0 0 1 0 6h-2M3 21h16",
  pocket: "M3 6h18v10l-9 5-9-5zM3 6l9 6 9-6",
  people: "M13 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM3 20v-2a7 7 0 0 1 14 0v2m1-14a3 3 0 0 1 0 6m1 3a5 5 0 0 1 2 4",
  bag: "M4 8h16l-1 13H5zM8 8V6a4 4 0 1 1 8 0v2",
  train: "M5 5q0-2 2-2h10q2 0 2 2v12H5zM5 10h14M9 14h.1m6 0h.1M7 17l-3 4m13-4 3 4",
  coin: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM9 7h6m-6 3h6m-5-3q6 2 0 6l4 4",
  receipt:"M5 3l2 1 2-1 3 1 3-1 2 1 2-1v18l-2-1-2 1-3-1-3 1-2-1-2 1zM8 9h8m-8 4h6",
  fold:"M3 4h17v16H3zM11 4v7h9",
  chev:"m9 5 7 7-7 7",
  info:"M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 11v5m0-9v.2",
} as const;
export type IconName = keyof typeof shapes;
export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={shapes[name]} /></svg>;
}

// Original ink drawing of the product's folded receipt. The creases and check mark
// identify the physical counterpart of the statement immediately below it.
export function ReceiptDrawing() {
  return <svg className="fds-paper-art" viewBox="0 0 370 235" aria-hidden="true">
    <ellipse cx="202" cy="199" rx="99" ry="8" fill="#123D31" opacity=".22"/>
    <g stroke="#223D31" strokeLinejoin="round" strokeWidth="1.5">
      <path d="m62 163 64 25 83-39-58-17z" fill="#AAC49B"/>
      <path d="m121 188 25-15 64-25 43 13-80 40z" fill="#F8EED1"/>
      <path d="m173 201 24-35 66-23-11 18z" fill="#D3BB8E"/>
      <path d="m121 188 5-81 93-45-22 104z" fill="#F5EDDA"/>
      <path d="m126 107 3-33 61-30 29 18z" fill="#FCF8EC"/>
      <path d="m190 44 6 23 23-5z" fill="#D2B583"/>
      <path d="m197 166 22-104 18 9-16 95-24 10z" fill="#B9C9AD"/>
      <path d="m197 176 24-10 16-95 13 10-16 89-29 17z" fill="#E8DEBF"/>
      <path d="m205 187 29-17 16-89 13 9-11 84-41 23z" fill="#92AD93"/>
    </g>
    <g stroke="#486858" strokeLinecap="round" strokeWidth="2.4">
      <path d="m141 89 31-15m-33 22 44-21m-46 43 48-22m-48 28 25-12m-26 21 41-20"/>
      <path d="m150 151 6 4 15-18" stroke="#24735A" strokeWidth="3"/>
    </g>
    <path d="m136 107 57-26" stroke="#8B9D82" strokeWidth="1.4" strokeDasharray="2 3"/>
    <g fill="none" stroke="#D2DAB6" strokeWidth="1.4" opacity=".8">
      <path d="m73 83 9-5m-17 18 8-3m206 49 15-5m-13-2 7-6"/>
    </g>
  </svg>;
}

export function SplitStrip({ className = "" }: { className?: string }) {
  return <span className={"fds-split-strip " + className} aria-hidden="true"><i/><i/><i/></span>;
}

