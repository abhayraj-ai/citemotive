export function mergeReportRows<T extends {id:string}>(previous:T[],incoming:T[]){
  const rows=new Map(previous.map(row=>[row.id,row]));for(const row of incoming)rows.set(row.id,row);return [...rows.values()];
}
// Retain selected rows for display only. Their absence from the fresh page is
// not evidence that they were deleted, nor permission to silently drop them.
export function refreshReportRows<T extends {id:string}>(previous:T[],incoming:T[],selected:string[]){
  return mergeReportRows(incoming,previous.filter(row=>selected.includes(row.id)&&!incoming.some(next=>next.id===row.id)));
}
export function unverifiedSelections(selected:string[],verified:string[]){const present=new Set(verified);return [...new Set(selected)].filter(id=>!present.has(id));}
export function definitiveReportFailure(error:unknown){
  if(!error||typeof error!=="object")return false;
  return ("status" in error&&[400,413,415,422].includes(Number(error.status)))||("code" in error&&["INVALID_CORRECTION","EVIDENCE_CHANGED","PILOT_CLOSED","PILOT_NOT_ACTIVE"].includes(String(error.code)));
}
