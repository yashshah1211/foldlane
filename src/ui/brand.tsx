export function FoldMark() {
  return <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false"><rect width="64" height="64" rx="14" fill="#153642"/><path fill="#cff4a1" d="M16 17h37L42 28H27L16 39z"/><path fill="#effbdb" d="M16 39l11-11v11L16 50z"/><path fill="#83c999" d="M27 31h19L35 42h-8z"/></svg>;
}

export function Wordmark() {
  return <span className="fl-wordmark" aria-label="Foldlane"><FoldMark /><svg className="fl-lettering" viewBox="0 0 169 36" aria-hidden="true" focusable="false"><path d="M4 31V5h17 M4 17h13 M44 21c0 6-3.5 10-9 10s-9-4-9-10 3.5-10 9-10 9 4 9 10z M53 4v27 M80 4v27 M79 21c0 6-3.5 10-9 10s-8.5-4-8.5-10 3.5-10 8.5-10 9 4 9 10z M90 4v27 M113 13c-2-1.5-4-2-7-2-4 0-6.5 2-7.5 4 M114 30V18c0-4-2-7-7-7 M113 21h-7c-5 0-8 2-8 5s2.5 5 6 5c4 0 7.5-2 10-5 M124 11v20 M124 19c0-5 3.5-8 8-8s7 3 7 8v12 M164 27c-1.8 2.8-4.5 4-8.2 4-6 0-9.8-4-9.8-10s3.8-10 9.3-10c6 0 8.7 4 8.7 9h-17" fill="none" stroke="currentColor" strokeWidth="4.1" strokeLinecap="square" strokeLinejoin="round"/></svg></span>;
}

/** Original illustration derived from the two interlocking bands of the mark. */
export function PaperFold() {
  return <svg className="fl-paper-fold" viewBox="0 0 250 190" aria-hidden="true" focusable="false">
    <g transform="translate(20 5) rotate(-7 112 92)">
      <path fill="#478d81" d="m10 96 87-54 43 27-87 54z"/>
      <path fill="#8bc8a3" d="m53 123 87-54-1 29-86 54z"/>
      <path fill="#ceeab4" d="m10 96 43 27v29l-43-27z"/>
      <path fill="#b3dfa8" d="m83 46 47-29 93 55-48 30z"/>
      <path fill="#72af91" d="m175 102 48-30v28l-48 30z"/>
      <path fill="#deefbf" d="m83 46 92 56v28L83 75z"/>
      <path fill="#98ce9d" d="m47 157 85-52 43 25-86 53z"/>
      <path fill="#73a990" d="m89 183 86-53v8l-86 52z"/>
      <path fill="#d3eabc" d="m47 157 42 26v7l-42-26z"/>
    </g>
  </svg>;
}
