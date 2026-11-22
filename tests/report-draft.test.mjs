import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeReportRows,refreshReportRows,unverifiedSelections,definitiveReportFailure } from "../lib/report-draft.ts";

test("refresh preserves selected off-page evidence without pretending it was verified",()=>{
  const old=[{id:"selected",label:"old label"},{id:"unselected",label:"discard"}],fresh=[{id:"new",label:"new page"}];
  const rows=refreshReportRows(old,fresh,["selected"]);
  assert.deepEqual(rows,[...fresh,old[0]]);
  assert.deepEqual(unverifiedSelections(["selected"],fresh.map(r=>r.id)),["selected"]);
  assert.deepEqual(unverifiedSelections(["selected","selected"],["selected"]),[]);
  assert.deepEqual(old[1],{id:"unselected",label:"discard"});
});
test("pagination deduplicates IDs and updates refreshed evidence",()=>{
  assert.deepEqual(mergeReportRows([{id:"a",state:"proposed"},{id:"b",state:"proposed"}],[{id:"a",state:"published"},{id:"c",state:"proposed"}]),[{id:"a",state:"published"},{id:"b",state:"proposed"},{id:"c",state:"proposed"}]);
});
test("uncertain saves retain the exact retry; only definitive failures unlock editing",()=>{
  for(const error of [new Error("network failure"),{status:503},{status:409,code:"IDEMPOTENCY_CONFLICT"},{status:401},{status:429}])assert.equal(definitiveReportFailure(error),false);
  for(const error of [{status:422},{status:413},{code:"EVIDENCE_CHANGED"},{code:"PILOT_CLOSED"}])assert.equal(definitiveReportFailure(error),true);
});
