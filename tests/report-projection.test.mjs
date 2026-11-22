import { test } from "node:test";
import assert from "node:assert/strict";
import { buildReportProjection } from "../lib/report-projection.ts";
import { reportSchema } from "../lib/report-contract.ts";
import { pilotRetentionEnd } from "../lib/server/report-access.ts";
import { syntheticCustomerReport } from "../lib/report-example.ts";
const id=n=>n.toString(16).padStart(32,"0");
const input={kind:"weekly",periodStart:"2026-09-01T00:00:00Z",periodEnd:"2026-09-23T00:00:00Z",summary:"Synthetic fixture",limitations:"Synthetic, not actual results",baselineObservationIds:[id(1),id(2)],followupObservationIds:[id(3),id(4)],improvementRevisionIds:[],outcomes:[],auditFindings:[]};
const row={questionId:id(25),questionSetRevision:1,promptText:"Synthetic buying question",platform:"Synthetic assistant",model:"Synthetic model",collectionMethod:"manual_ui",searchMode:"disabled",language:"en",market:"Canada",runStatus:"success",mentioned:true,recommended:null,cited:false};
const rows=[{...row,id:id(1),observedAt:"2026-09-02T00:00:00Z"},{...row,id:id(2),observedAt:"2026-09-03T00:00:00Z",runStatus:"failed",mentioned:null,recommended:null,cited:null},{...row,id:id(3),observedAt:"2026-09-10T00:00:00Z"},{...row,id:id(4),observedAt:"2026-09-11T00:00:00Z",mentioned:false,recommended:true,cited:true}];
const project=(observations=rows,request=input)=>buildReportProjection(request,{name:"Synthetic company",websiteUrl:"https://example.com/"},{observations,improvements:[],outcomes:[],findings:[]});
test("report metrics retain per-field denominators and failed/unknown exclusions",()=>{
  const report=project(),b=report.visibility.baseline[0],f=report.visibility.followup[0];
  assert.deepEqual(b.mentioned,{numerator:1,denominator:1,rate:1,unknownSuccessful:0,excludedFailed:1});
  assert.deepEqual(b.recommended,{numerator:0,denominator:0,rate:null,unknownSuccessful:1,excludedFailed:1});
  assert.equal(b.cited.rate,0);assert.equal(f.mentioned.rate,0.5);assert.equal(f.recommended.denominator,1);assert.equal(f.recommended.rate,1);
  assert.equal(b.attempted,2);assert.equal(b.uniqueQuestions,1);assert.equal(b.failed,1);
});
test("report comparisons disclose mismatched questions, conditions, model and timing",()=>{
  for(const change of [{questionSetRevision:2},{platform:"Different assistant"},{model:null},{questionId:id(26)},{promptText:"Different prompt"},{observedAt:"2026-09-01T00:00:00Z"}]){
    const report=project(rows.map((r,i)=>i>1?{...r,...change}:r));
    assert.ok(report.visibility.comparisons.every(c=>c.status==="not_comparable"));assert.ok(report.visibility.comparisons.every(c=>c.mentionPercentagePointChange===null));
  }
  assert.equal(project().visibility.comparisons[0].status,"matched_observed_conditions");
  assert.equal(project().visibility.comparisons[0].mentionPercentagePointChange,-50);
  assert.equal(project().visibility.comparisons[0].recommendationPercentagePointChange,null);
});
test("public projection excludes extra private fields and preserves unknown outcomes",()=>{
  const sentinel="PRIVATE_SENTINEL_DO_NOT_SHARE";
  const request={...input,outcomes:[{id:id(80),sourceLabel:"Customer-approved analytics export"}],improvementRevisionIds:[id(90)]};
  const report=buildReportProjection(request,{name:"Synthetic company",websiteUrl:"https://example.com/",email:sentinel},{observations:rows.map(r=>({...r,sourceReference:sentinel,responseText:sentinel})),improvements:[{id:id(90),slot:1,revision:2,pageUrl:"https://example.com/product",rationale:"Factual summary",proposedChange:"Synthetic change",state:"proposed",isCurrentRevision:true,approvedAt:null,publishedAt:null,evidenceReference:sentinel,customerApprover:sentinel}],outcomes:[{id:id(80),metric:"ai_referral_visits",periodStart:input.periodStart,periodEnd:input.periodEnd,value:null,method:"Manual export",definition:"Referral visits",limitations:"Not causal",missingReason:"No analytics access",sourceReference:sentinel}],findings:[]});
  assert.ok(!JSON.stringify(report).includes(sentinel));assert.ok(!JSON.stringify(report).includes(id(90)));assert.equal(report.outcomes[0].value,null);
  assert.equal(report.improvements[0].approvedAt,null);assert.equal(report.outcomes[0].sourceLabel,request.outcomes[0].sourceLabel);
});
test("report request rejects repeated evidence and invalid periods",()=>{
  assert.equal(reportSchema.safeParse(input).success,true);
  assert.equal(reportSchema.safeParse({...input,followupObservationIds:[id(1)]}).success,false);
  assert.equal(reportSchema.safeParse({...input,periodEnd:input.periodStart}).success,false);
  assert.equal(reportSchema.safeParse({...input,outcomes:[{id:id(80),sourceLabel:"A"},{id:id(80),sourceLabel:"B"}]}).success,false);
});
test("closed-pilot report retention is a UTC calendar year including leap day",()=>{
  assert.equal(pilotRetentionEnd(null),null);
  assert.equal(new Date(pilotRetentionEnd(Date.parse("2024-02-29T12:34:56.789Z"))).toISOString(),"2025-02-28T12:34:56.789Z");
  assert.equal(new Date(pilotRetentionEnd(Date.parse("2023-03-01T00:00:00Z"))).toISOString(),"2024-03-01T00:00:00.000Z");
});
test("public report walkthrough labels invented inputs and leaves business outcomes unknown",()=>{
  assert.match(syntheticCustomerReport.summary,/invented test data/);
  assert.ok(syntheticCustomerReport.outcomes.every(o=>o.value===null));
  assert.ok(syntheticCustomerReport.improvements.every(i=>i.approvedAt===null&&i.publishedAt===null));
  assert.equal(syntheticCustomerReport.visibility.baseline[0].mentioned.denominator,2);
  assert.equal(syntheticCustomerReport.visibility.followup[0].recommended.denominator,1);
});
