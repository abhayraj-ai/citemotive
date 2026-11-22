import { ApiError } from "./http.ts";
import type { Database } from "./operator-auth.ts";
import { calendarYearEnd,pilotErasureClear,pilotDeadlineSql } from "./retention-policy.ts";
export { pilotErasureClear } from "./retention-policy.ts";
// UTC calendar-year boundary, clamped for leap-day closures; not 365 days.
export function pilotRetentionEnd(closedAt:number|null){
  if(closedAt===null)return null;
  return calendarYearEnd(closedAt);
}
// Server-owned SQL, with p = current pilot and r = current report aliases.
export const reportErasureClear=`NOT EXISTS (SELECT 1 FROM cm_deletion_records d WHERE d.authorized_by IS NOT NULL
  AND d.state IN ('authorized','in_progress','completed','failed') AND ((d.scope_type='pilot' AND d.scope_id=p.id)
    OR (d.scope_type='inquiry' AND d.scope_id=p.inquiry_id) OR (d.scope_type='report' AND d.scope_id=r.id)))`;
export function reportUnavailable(){return new ApiError(404,"REPORT_NOT_AVAILABLE","This report is not available.");}
export async function requireRetainedPilot(db:Database,pilotId:string,now:number){
  const row=await db.prepare(`SELECT p.id,p.customer_name,p.website_origin,p.inquiry_id,p.closed_at,p.version,p.status FROM cm_pilots p WHERE p.id=? AND ${pilotErasureClear} AND (${pilotDeadlineSql})>?`).bind(pilotId,now).first<{id:string;customer_name:string;website_origin:string;inquiry_id:string;closed_at:number|null;version:number;status:string}>();
  if(!row)throw reportUnavailable();const until=pilotRetentionEnd(row.closed_at);
  if(until!==null&&until<=now)throw reportUnavailable();return row;
}
