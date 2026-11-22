// Pure calculation shared by real snapshots and explicitly synthetic examples.
// Never spread evidence rows into customer output.
import type { ReportInput } from "./report-contract.ts";
export type ReportObservation={id:string;questionId:string;questionSetRevision:number;promptText:string;platform:string;model:string|null;collectionMethod:string;searchMode:string;language:string;market:string;observedAt:string;runStatus:string;mentioned:boolean|null;recommended:boolean|null;cited:boolean|null};
export type ReportImprovement={id:string;slot:number;revision:number;pageUrl:string;rationale:string;proposedChange:string;isCurrentRevision:boolean;state:string;approvedAt:string|null;publishedAt:string|null};
export type ReportOutcome={id:string;metric:string;periodStart:string;periodEnd:string;value:number|null;method:string;definition:string;limitations:string;missingReason:string|null};
export type ReportFinding={auditId:string;checkedAt:string;checkVersion:string;id:string;label:string;category:string;status:string;evidence:string;action:string};
type Metric="mentioned"|"recommended"|"cited";
function conditions(o:ReportObservation){return {questionSetRevision:o.questionSetRevision,platform:o.platform,model:o.model,collectionMethod:o.collectionMethod,searchMode:o.searchMode,language:o.language,market:o.market};}
function rate(rows:ReportObservation[],metric:Metric){
  const successful=rows.filter(r=>r.runStatus==="success"),eligible=successful.filter(r=>r[metric]!==null),numerator=eligible.filter(r=>r[metric]===true).length;
  return {numerator,denominator:eligible.length,rate:eligible.length?numerator/eligible.length:null,unknownSuccessful:successful.length-eligible.length,excludedFailed:rows.length-successful.length};
}
function groups(rows:ReportObservation[]){
  const grouped=new Map<string,ReportObservation[]>();
  for(const row of rows){const key=JSON.stringify(conditions(row));const group=grouped.get(key)??[];group.push(row);grouped.set(key,group);}
  return [...grouped.entries()].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([key,runs])=>{
    const times=runs.map(r=>r.observedAt).sort();
    return {key,conditions:conditions(runs[0]),attempted:runs.length,successful:runs.filter(r=>r.runStatus==="success").length,failed:runs.filter(r=>r.runStatus==="failed").length,unavailable:runs.filter(r=>r.runStatus==="unavailable").length,uniqueQuestions:new Set(runs.map(r=>r.questionId)).size,firstObservedAt:times[0],lastObservedAt:times.at(-1)!,mentioned:rate(runs,"mentioned"),recommended:rate(runs,"recommended"),cited:rate(runs,"cited"),runs};
  });
}
function questionSample(runs:ReportObservation[]){return JSON.stringify(runs.map(r=>JSON.stringify([r.questionId,r.promptText])).sort());}
export function buildReportProjection(input:ReportInput,customer:{name:string;websiteUrl:string},evidence:{observations:ReportObservation[];improvements:ReportImprovement[];outcomes:ReportOutcome[];findings:ReportFinding[]}){
  const baselineIds=new Set(input.baselineObservationIds),followupIds=new Set(input.followupObservationIds);
  const baseline=groups(evidence.observations.filter(o=>baselineIds.has(o.id))),followup=groups(evidence.observations.filter(o=>followupIds.has(o.id)));
  const keys=[...new Set([...baseline,...followup].map(g=>g.key))].sort();
  const comparisons=keys.map(key=>{
    const b=baseline.find(g=>g.key===key),f=followup.find(g=>g.key===key);
    const reasons:string[]=[];
    if(!b||!f)reasons.push("A matching collection-condition group is missing from one sample.");
    if((b??f)!.conditions.model===null)reasons.push("Model identity is unknown; matching collection conditions cannot be established.");
    if(b&&f&&questionSample(b.runs)!==questionSample(f.runs))reasons.push("Question, exact prompt, or repeat counts differ between samples.");
    if(b&&f&&b.lastObservedAt>=f.firstObservedAt)reasons.push("Baseline and follow-up observation times overlap or are not ordered.");
    const comparable=reasons.length===0;
    const delta=(metric:Metric)=>comparable&&b![metric].rate!==null&&f![metric].rate!==null?(f![metric].rate!-b![metric].rate!)*100:null;
    return {conditions:(b??f)!.conditions,status:comparable?"matched_observed_conditions":"not_comparable",reasons,mentionPercentagePointChange:delta("mentioned"),recommendationPercentagePointChange:delta("recommended"),citationPercentagePointChange:delta("cited")};
  });
  const publicGroups=(items:ReturnType<typeof groups>)=>items.map(g=>({conditions:g.conditions,attempted:g.attempted,successful:g.successful,failed:g.failed,unavailable:g.unavailable,uniqueQuestions:g.uniqueQuestions,firstObservedAt:g.firstObservedAt,lastObservedAt:g.lastObservedAt,mentioned:g.mentioned,recommended:g.recommended,cited:g.cited}));
  return {schemaVersion:1 as const,calculationVersion:"manual-evidence-v1",kind:input.kind,period:{start:input.periodStart,end:input.periodEnd,endExclusive:true},customer:{name:customer.name,websiteUrl:customer.websiteUrl},summary:input.summary,
    visibility:{baseline:publicGroups(baseline),followup:publicGroups(followup),comparisons,method:"Operator-recorded manual observations; selected runs are not independent buyer reach. Each metric excludes its own unknown assessments and failed/unavailable runs. Matching observed conditions does not establish causation."},
    improvements:evidence.improvements.map(r=>({slot:r.slot,revision:r.revision,pageUrl:r.pageUrl,rationale:r.rationale,proposedChange:r.proposedChange,isCurrentRevision:r.isCurrentRevision,state:r.state,approvedAt:r.approvedAt,publishedAt:r.publishedAt,verification:"External approval/publication evidence recorded by the operator; not an authenticated customer signature or a Citemotive publish action."})),
    outcomes:input.outcomes.map(selected=>{const o=evidence.outcomes.find(row=>row.id===selected.id)!;return {metric:o.metric,sourceLabel:selected.sourceLabel,periodStart:o.periodStart,periodEnd:o.periodEnd,value:o.value,method:o.method,definition:o.definition,limitations:o.limitations,missingReason:o.missingReason};}),
    technicalFindings:evidence.findings.map(f=>({checkedAt:f.checkedAt,checkVersion:f.checkVersion,id:f.id,label:f.label,category:f.category,status:f.status,evidence:f.evidence,action:f.action})),
    limitations:[input.limitations,"Selected evidence only. Technical checks, sampled AI observations, referral visits and qualified leads measure different things.","Outcome sources and overlapping periods are displayed separately, never automatically summed. A before/after difference does not establish that Citemotive caused it."],
  };
}
export type CustomerReport=ReturnType<typeof buildReportProjection>;
