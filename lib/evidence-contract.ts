import { z } from "zod";
import { opaqueIdSchema } from "./operator-contract.ts";

const short=z.string().trim().min(1).max(240);
const reference=z.string().trim().min(1).max(2000);
const instant=z.string().datetime({offset:true});
export const evidenceUrl=z.string().trim().max(2048).refine(value=>{
  try{const u=new URL(value);return u.protocol==="https:"&&!u.username&&!u.password;}catch{return false;}
},"Use an HTTPS URL without credentials. URLs are recorded, never fetched.");
const correction={supersedesId:opaqueIdSchema.optional(),correctionReason:z.string().trim().min(1).max(2000).optional()};
function correctionValid(v:{supersedesId?:string;correctionReason?:string}){return Boolean(v.supersedesId)===Boolean(v.correctionReason);}
export const observationSchema=z.object({
  questionSetRevision:z.number().int().positive(),questionId:opaqueIdSchema,promptText:z.string().trim().min(1).max(10000),
  platform:short,model:short.nullable(),collectionMethod:z.enum(["manual_ui","manual_api_record"]),searchMode:short,language:short,market:short,
  observedAt:instant,runStatus:z.enum(["success","failed","unavailable"]),sourceReference:reference,
  responseText:z.string().refine(v=>new TextEncoder().encode(v).byteLength<=65536,"Response exceeds 64 KiB UTF-8.").nullable(),
  citations:z.array(z.object({url:evidenceUrl,label:z.string().trim().max(240).optional()}).strict()).max(100),
  mentioned:z.boolean().nullable(),recommended:z.boolean().nullable(),cited:z.boolean().nullable(),failureReason:z.string().trim().min(1).max(2000).nullable(),
  ...correction,
}).strict().superRefine((v,ctx)=>{
  if(!correctionValid(v))ctx.addIssue({code:"custom",message:"Corrections require both a predecessor and a reason."});
  if(v.runStatus!=="success"&&(v.mentioned!==null||v.recommended!==null||v.cited!==null||!v.failureReason))ctx.addIssue({code:"custom",message:"Failed/unavailable runs require unknown assessments and a failure reason."});
  if(v.runStatus==="success"&&v.failureReason!==null)ctx.addIssue({code:"custom",message:"A successful run must not have a failure reason."});
});
export const improvementSchema=z.object({pageUrl:evidenceUrl,rationale:z.string().trim().min(1).max(4000),proposedChange:z.string().trim().min(1).max(16000)}).strict();
export const improvementActionSchema=z.discriminatedUnion("action",[
  improvementSchema.extend({action:z.literal("revise")}).strict(),
  z.object({action:z.literal("approve"),revisionId:opaqueIdSchema,customerApprover:short,approvedAt:instant,evidenceReference:reference,...correction}).strict(),
  z.object({action:z.literal("publish"),revisionId:opaqueIdSchema,approvalId:opaqueIdSchema,publishedAt:instant,evidenceReference:reference,...correction}).strict(),
]).refine(v=>v.action==="revise"||correctionValid(v),"Corrections require both a predecessor and a reason.");
export const outcomeSchema=z.object({
  periodStart:instant,periodEnd:instant,metric:z.enum(["ai_referral_visits","qualified_leads"]),value:z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).nullable(),
  sourceReference:reference,method:z.string().trim().min(1).max(4000),definition:z.string().trim().min(1).max(4000),limitations:z.string().trim().max(4000),missingReason:z.string().trim().min(1).max(2000).nullable(),...correction,
}).strict().superRefine((v,ctx)=>{
  if(Date.parse(v.periodEnd)<=Date.parse(v.periodStart))ctx.addIssue({code:"custom",path:["periodEnd"],message:"The period must end after it starts."});
  if((v.value===null)!==(v.missingReason!==null))ctx.addIssue({code:"custom",path:["missingReason"],message:"Unknown values require a reason; measured values must not have a missing-data reason."});
  if(!correctionValid(v))ctx.addIssue({code:"custom",message:"Corrections require both a predecessor and a reason."});
});
export type ObservationInput=z.infer<typeof observationSchema>;
export type ImprovementInput=z.infer<typeof improvementSchema>;
export type ImprovementAction=z.infer<typeof improvementActionSchema>;
export type OutcomeInput=z.infer<typeof outcomeSchema>;
