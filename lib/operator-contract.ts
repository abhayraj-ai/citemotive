import { z } from "zod";
import { websiteOrigin } from "./inquiry-contract.ts";

export const opaqueIdSchema=z.string().regex(/^[a-f0-9]{32}$/);
const short=z.string().trim().min(1).max(240);
const reference=z.string().trim().min(1).max(2000);
const origin=z.string().max(2048).refine(v=>websiteOrigin(v)!==null,"Use a public HTTPS homepage.").transform(v=>websiteOrigin(v)!);
const instant=z.string().datetime({offset:true});
const date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v=>{const d=new Date(v+"T00:00:00Z");return !Number.isNaN(d.valueOf())&&d.toISOString().slice(0,10)===v;},"Use a real calendar date.");

export const inquiryUpdateSchema=z.object({status:z.enum(["new","qualified","not_fit","converted"]).optional(),note:z.string().trim().min(1).max(4000).optional()}).strict().refine(v=>v.status!==undefined||v.note!==undefined,"Supply a status or note.");
export const pilotCreateSchema=z.object({inquiryId:opaqueIdSchema,customerName:short,websiteUrl:origin,scopeSummary:z.string().trim().min(1).max(4000)}).strict();
export const agreementSchema=z.object({scopeReference:reference,accessArrangementReference:reference,paymentArrangementReference:reference,agreedStartDate:date,confirmedBy:short,confirmedAt:instant}).strict();
export const pilotUpdateSchema=z.object({
  customerName:short.optional(),websiteUrl:origin.optional(),scopeSummary:z.string().trim().min(1).max(4000).optional(),
  agreement:agreementSchema.optional(),status:z.enum(["active","completed","cancelled"]).optional(),
}).strict().refine(v=>Object.keys(v).length>0,"Supply an update.").refine(v=>!(v.scopeSummary||v.websiteUrl) || (!v.agreement&&!v.status),"Change scope separately, then record a fresh agreement and question set.");
export const questionSchema=z.object({questionId:opaqueIdSchema,text:z.string().trim().min(1).max(1000),intent:short,language:short,market:short,researchNotes:z.string().trim().max(2000)}).strict();
export const questionSetSchema=z.object({
  questions:z.array(questionSchema).min(1).max(25),
  agreement:z.object({agreedBy:short,agreedAt:instant,agreementReference:reference}).strict().optional(),
}).strict().superRefine((v,ctx)=>{
  if(new Set(v.questions.map(q=>q.questionId)).size!==v.questions.length)ctx.addIssue({code:"custom",path:["questions"],message:"Question IDs must be distinct."});
  if(v.agreement&&v.questions.length!==25)ctx.addIssue({code:"custom",path:["questions"],message:"An agreed revision must contain exactly 25 questions."});
});
export type PilotCreate=z.infer<typeof pilotCreateSchema>;
export type PilotUpdate=z.infer<typeof pilotUpdateSchema>;
export type QuestionSetInput=z.infer<typeof questionSetSchema>;
export type InquiryUpdate=z.infer<typeof inquiryUpdateSchema>;
