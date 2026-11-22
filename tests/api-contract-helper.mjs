import assert from 'node:assert/strict';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { specification } from '../docs/architecture/openapi-source.mjs';

const ajv=new Ajv2020({strict:false,allErrors:true});addFormats(ajv);
const root='urn:citemotive:openapi';ajv.addSchema(specification,root);
const escape=value=>value.replaceAll('~','~0').replaceAll('/','~1');
const validators=new Map();
export function contractOperation(method,path){
  const clean=path.split('?')[0].replace(/^\/api\/v1/,'');
  const template=Object.keys(specification.paths).find(p=>new RegExp('^'+p.replace(/\{[^}]+\}/g,'[^/]+')+'$').test(clean));
  const operation=specification.paths[template]?.[method.toLowerCase()];
  assert.ok(operation,`Undocumented operation: ${method} ${clean}`);
  return {template,operation};
}
export function validateNamedSchema(name,value){
  const validate=ajv.getSchema(`${root}#/components/schemas/${name}`);
  assert.ok(validate,`Missing schema ${name}`);const valid=validate(value);
  return {valid,errors:validate.errors};
}
export function assertContractResponse(method,path,status,body,headers,requestBody){
  const {template,operation}=contractOperation(method,path);
  const code=Object.hasOwn(operation.responses,String(status))?String(status):'default';
  // Success cannot fall through to a generic error response.
  if(status<400)assert.notEqual(code,'default',`Undocumented success ${method} ${template} ${status}`);
  if(status<400&&requestBody!==undefined&&operation.requestBody){
    const validate=ajv.getSchema(`${root}#/paths/${escape(template)}/${method.toLowerCase()}/requestBody/content/application~1json/schema`);
    assert.ok(validate(requestBody),`Accepted request outside contract ${method} ${template}: ${JSON.stringify(validate.errors)}`);
  }
  const response=operation.responses[code];assert.ok(response);
  assert.equal(headers.get('cache-control'),'no-store');
  if(status===204){assert.equal(body,null);assert.equal(response.content,undefined);return;}
  assert.match(headers.get('content-type')??'',/^application\/json/);
  const key=`${template}:${method}:${code}`;
  if(!validators.has(key))validators.set(key,ajv.getSchema(`${root}#/paths/${escape(template)}/${method.toLowerCase()}/responses/${code}/content/application~1json/schema`));
  const validate=validators.get(key);assert.ok(validate);assert.ok(validate(body),`${method} ${template} ${status}: ${JSON.stringify(validate.errors)}`);
}
