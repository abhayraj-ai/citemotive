import { ApiError } from "./http.ts";
import type { Database } from "./operator-auth.ts";
export const DAY=86400000;
export function calendarYearEnd(at:number){
  const d=new Date(at),month=d.getUTCMonth();d.setUTCFullYear(d.getUTCFullYear()+1);
  if(d.getUTCMonth()!==month)d.setUTCDate(0);return d.getTime();
}
export function rawEvidenceExpired(closedAt:number|null,now:number){return closedAt!==null&&closedAt+90*DAY<=now;}
// Trusted SQL expressions only. Alias p is always a pilot, i an inquiry.
// SQLite's default leap-day rollover is explicitly clamped, preserving milliseconds.
export const closedPilotDeadlineSql=`(unixepoch(p.closed_at/1000,'unixepoch','+1 year')*1000+(p.closed_at%1000)
  - CASE WHEN strftime('%m-%d',p.closed_at/1000,'unixepoch')='02-29' THEN 86400000 ELSE 0 END)`;
export const pilotDeadlineSql=`CASE WHEN p.closed_at IS NOT NULL THEN ${closedPilotDeadlineSql}
  WHEN p.status='draft' AND p.active_agreement_id IS NULL THEN p.updated_at+15552000000 ELSE 9007199254740991 END`;
export const inquiryErasureClear=`NOT EXISTS (SELECT 1 FROM cm_deletion_records d WHERE d.authorized_by IS NOT NULL
  AND d.state IN ('authorized','in_progress','completed','failed') AND d.scope_type='inquiry' AND d.scope_id=i.id)`;
export const pilotErasureClear=`NOT EXISTS (SELECT 1 FROM cm_deletion_records d WHERE d.authorized_by IS NOT NULL
  AND d.state IN ('authorized','in_progress','completed','failed') AND ((d.scope_type='pilot' AND d.scope_id=p.id)
    OR (d.scope_type='inquiry' AND d.scope_id=p.inquiry_id)))`;
export const inquiryDeadlineSql=`max(i.last_meaningful_activity_at+15552000000,coalesce((SELECT max(${pilotDeadlineSql}) FROM cm_pilots p WHERE p.inquiry_id=i.id AND ${pilotErasureClear}),0))`;
export async function requireRetainedInquiry(db:Database,id:string,now:number){
  const row=await db.prepare(`SELECT i.id,i.status,i.version FROM cm_inquiries i WHERE i.id=? AND ${inquiryErasureClear} AND ${inquiryDeadlineSql}>?`)
    .bind(id,now).first<{id:string;status:string;version:number}>();
  if(!row)throw new ApiError(404,"NOT_FOUND","Inquiry unavailable.");return row;
}
