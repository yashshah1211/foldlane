export const recordsPerPage = 50;

export function RecordPageControls({ total, index, choose }: {total:number;index:number;choose:(index:number)=>void}) {
  if (total <= recordsPerPage) return null;
  const first = index*recordsPerPage;
  const last = Math.min(first+recordsPerPage,total);
  return <nav className="fl-record-pages" aria-label="Record pages">
    <p role="status">Showing {first+1}–{last} of {total}</p>
    <div className="fl-actions">
      <button type="button" className="fl-action fl-action-secondary" aria-disabled={index===0}
        onClick={()=>{if (index>0) choose(index-1);}}>Previous page</button>
      <button type="button" className="fl-action fl-action-secondary" aria-disabled={last===total}
        onClick={()=>{if (last<total) choose(index+1);}}>Next page</button>
    </div>
  </nav>;
}
