import { z } from "zod";
import { opaqueIdSchema } from "./operator-contract.ts";
const instant=z.string().datetime({offset:true});
const ids=(max:number)=>z.array(opaqueIdSchema).max(max).refine(v=>new Set(v).size===v.length,"Do not select a record twice.");
export const reportSchema=z.object({
  kind:z.enum(["weekly","final"]),periodStart:instant,periodEnd:instant,
  summary:z.string().trim().min(1).max(4000),limitations:z.string().trim().min(1).max(4000),
  baselineObservationIds:ids(250),followupObservationIds:ids(250),improvementRevisionIds:ids(12),
  outcomes:z.array(z.object({id:opaqueIdSchema,sourceLabel:z.string().trim().min(1).max(240)}).strict()).max(50),
  auditFindings:z.array(z.object({auditId:opaqueIdSchema,findingIds:z.array(z.string().min(1).max(100)).min(1).max(50)}).strict()).max(3),
  correctsReportId:opaqueIdSchema.optional(),
}).strict().superRefine((v,ctx)=>{
  if(Date.parse(v.periodEnd)<=Date.parse(v.periodStart))ctx.addIssue({code:"custom",path:["periodEnd"],message:"The reporting period must end after it starts."});
  const observations=[...v.baselineObservationIds,...v.followupObservationIds];
  if(new Set(observations).size!==observations.length)ctx.addIssue({code:"custom",message:"A run cannot appear in both samples."});
  if(new Set(v.outcomes.map(o=>o.id)).size!==v.outcomes.length)ctx.addIssue({code:"custom",message:"Do not select an outcome twice."});
  if(new Set(v.auditFindings.map(a=>a.auditId)).size!==v.auditFindings.length||v.auditFindings.some(a=>new Set(a.findingIds).size!==a.findingIds.length))ctx.addIssue({code:"custom",message:"Do not select an audit or finding twice."});
});
export const shareSchema=z.object({reviewed:z.literal(true),snapshotVersion:z.literal(1),contentDigest:z.string().regex(/^[a-f0-9]{64}$/)}).strict();
export type ReportInput=z.infer<typeof reportSchema>;
export type ShareInput=z.infer<typeof shareSchema>;
