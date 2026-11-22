import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {specification,serialized} from '../docs/architecture/openapi-source.mjs';
import {validateNamedSchema} from './api-contract-helper.mjs';
import {inquirySchema} from '../lib/inquiry-contract.ts';
import {inquiryUpdateSchema,pilotCreateSchema,pilotUpdateSchema,questionSetSchema} from '../lib/operator-contract.ts';
import {observationSchema,outcomeSchema,improvementSchema,improvementActionSchema} from '../lib/evidence-contract.ts';
import {reportSchema,shareSchema} from '../lib/report-contract.ts';

const resolve=reference=>reference.slice(2).split('/').reduce((value,key)=>value?.[key.replaceAll('~1','/').replaceAll('~0','~')],specification);
test('OpenAPI JSON is current, references resolve and approved inventory distinguishes unavailable audits',async()=>{
  assert.equal(await readFile(new URL('../docs/architecture/openapi.json',import.meta.url),'utf8'),serialized());
  function inspect(value){if(!value||typeof value!=='object')return;if(value.$ref){assert.ok(value.$ref.startsWith('#/'));assert.ok(resolve(value.$ref),value.$ref);}for(const item of Object.values(value))inspect(item);}
  inspect(specification);
  const design=await readFile(new URL('../docs/architecture/api-design.md',import.meta.url),'utf8');
  const approved=[...design.matchAll(/\| `(GET|POST|PATCH|PUT|DELETE) ([^`]+)` \|/g)].map(m=>`${m[1]} ${m[2]}`);
  const actual=Object.entries(specification.paths).flatMap(([path,operations])=>Object.keys(operations).map(method=>`${method.toUpperCase()} ${path}`));
  const expected=approved.concat(['POST /shared-reports/{reportId}/session','DELETE /shared-reports/{reportId}/session']);
  assert.equal(approved.length,27);assert.deepEqual(actual.sort(),expected.sort());
  assert.equal(specification.paths['/audits'].post['x-availability'],'disabled-stub');
  assert.deepEqual(Object.keys(specification.paths['/audits'].post.responses),['503']);
  const ids=new Set();
  for(const [path,operations] of Object.entries(specification.paths))for(const [method,op] of Object.entries(operations)){
    assert.ok(!ids.has(op.operationId));ids.add(op.operationId);
    const parameters=op.parameters.map(p=>p.$ref?resolve(p.$ref):p);
    assert.deepEqual(parameters.filter(p=>p.in==='path').map(p=>p.name).sort(),[...path.matchAll(/\{([^}]+)\}/g)].map(m=>m[1]).sort());
    if(path.startsWith('/operator/')){assert.ok(op['x-active-operator-required']);assert.deepEqual(op.security,[{TrustedDispatcherUser:[],TrustedDispatcherEmail:[]}]);if(method!=='get')assert.ok(parameters.some(p=>p.name==='X-CSRF-Token'&&p.required));}
    if(method==='post'&&path!=='/audits')assert.equal(parameters.some(p=>p.name==='Idempotency-Key'&&p.required),!path.endsWith('/shares')&&!path.endsWith('/session'));
  }
});

test('documented request property sets, required fields and nested shapes match runtime validators',()=>{
  const pairs={InquiryInput:inquirySchema,InquiryUpdate:inquiryUpdateSchema,PilotCreate:pilotCreateSchema,PilotUpdate:pilotUpdateSchema,QuestionSetInput:questionSetSchema,ObservationInput:observationSchema,OutcomeInput:outcomeSchema,ImprovementInput:improvementSchema,ImprovementAction:improvementActionSchema,ReportInput:reportSchema,ShareInput:shareSchema};
  function compare(z,s,path){
    if(s.$ref)s=resolve(s.$ref);
    const d=z._def,t=d.typeName;
    if(t==='ZodEffects')return compare(d.schema,s,path);
    if(t==='ZodOptional')return compare(d.innerType,s,path);
    if(t==='ZodNullable'){assert.ok(s.anyOf?.some(v=>v.type==='null'),path);return compare(d.innerType,s.anyOf.find(v=>v.type!=='null'),path);}
    if(t==='ZodObject'){
      const fields=d.shape();assert.deepEqual(Object.keys(s.properties).sort(),Object.keys(fields).sort(),path);
      assert.deepEqual([...s.required].sort(),Object.keys(fields).filter(k=>!fields[k].isOptional()).sort(),path);
      assert.equal(s.additionalProperties,false,path);for(const [key,value] of Object.entries(fields))compare(value,s.properties[key],path+'.'+key);
    }else if(t==='ZodArray')compare(d.type,s.items,path+'[]');
    else if(t==='ZodDiscriminatedUnion'){assert.equal(s.oneOf.length,d.options.length);d.options.forEach((option,i)=>compare(option,s.oneOf[i],path+'.'+i));}
    else if(t==='ZodEnum')assert.deepEqual(s.enum,d.values,path);
    else if(t==='ZodLiteral')assert.equal(s.const,d.value,path);
    else if(t==='ZodString')assert.equal(s.type,'string',path);
    else if(t==='ZodNumber')assert.ok(['number','integer'].includes(s.type),path);
    else if(t==='ZodBoolean')assert.equal(s.type,'boolean',path);
    else assert.fail(`Unchecked validator ${t}: ${path}`);
  }
  for(const [name,z] of Object.entries(pairs))compare(z,specification.components.schemas[name],name);
});

test('customer report schema rejects private fields and inquiry receipts exclude contact data',()=>{
  const receipt={receiptId:'a'.repeat(32),receivedAt:'2026-09-23T12:00:00Z',status:'received'};
  assert.equal(validateNamedSchema('InquiryReceipt',receipt).valid,true);
  assert.equal(validateNamedSchema('InquiryReceipt',{...receipt,email:'synthetic@example.com'}).valid,false);
  const customer=specification.components.schemas.CustomerReport;
  assert.equal(customer.additionalProperties,false);
  for(const key of ['privateEvidenceManifest','sourceAvailability','email','responseText','sourceReference'])assert.ok(!Object.hasOwn(customer.properties,key));
  assert.equal(specification.components.schemas.SourceAvailability.properties.sources.items.additionalProperties,false);
});
