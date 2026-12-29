import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
const base="https://boxwren.rejisterjack.com";
async function probe(path,status=200,method="GET",data,key){
 const headers={"Content-Type":"application/json"};
 if(key)headers.Authorization="Bearer "+key;
 const r=await fetch(base+path,{method,headers,redirect:"error",body:JSON.stringify(data),signal:AbortSignal.timeout(20000)});
 console.log(method,path,r.status);
 assert.equal(r.status,status);
 return r;
}
const checks=await Promise.allSettled(["/","/dashboard","/healthz","/readyz"].map(async path=>{
 const response=await probe(path);
 if(path==="/healthz")assert.equal((await response.text()).trim(),"ok");
}));
assert(checks.every(r=>r.status==="fulfilled"),"public readiness failed");
if(process.env.BOXWREN_SYNTHETIC==="1"){
 const demo=await (await probe("/v1/demo",200,"POST",{scenario:"clean"})).json();
 assert.equal(demo.report.return_value,4);
 const {api_key}=await (await probe("/v1/accounts",200,"POST",{email:randomUUID()+"@example.org"})).json();
 assert(api_key);
 try{
 const run=await (await probe("/v1/runs",200,"POST",{wasm_text:'(module (func (export "run") (result i32) i32.const 4))',entry:"run"},api_key)).json();
 const saved=await (await probe("/v1/runs/"+run.id,200,"GET",undefined,api_key)).json();
 assert.equal(saved.report.return_value,4);
 }finally{await probe("/v1/me",204,"DELETE",undefined,api_key)}
}
