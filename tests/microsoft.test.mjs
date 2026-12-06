import test from "node:test";
import assert from "node:assert/strict";
import {parseMicrosoftConfig,DISCOVERY_SCOPES} from "../src/microsoft/config.ts";
import {verifyAccount} from "../src/microsoft/identity.ts";
import {GraphClient,GraphError} from "../src/microsoft/graph.ts";
import {graphDiscovery,mergeClasses} from "../src/microsoft/discovery.ts";
import {mockDiscovery} from "../src/microsoft/mock.ts";
const tenant="aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",client="bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const env={VITE_MICROSOFT_ENABLED:"true",VITE_MICROSOFT_TENANT_ID:tenant,VITE_MICROSOFT_CLIENT_ID:client};
test("live configuration is opt-in, single tenant, and forbidden on public demo host",()=>{
  assert.equal(parseMicrosoftConfig({},"https://tolverne.github.io/InkTasks/"),undefined);
  assert.throws(()=>parseMicrosoftConfig(env,"https://tolverne.github.io/InkTasks/"),/approved/);
  assert.throws(()=>parseMicrosoftConfig({...env,VITE_MICROSOFT_TENANT_ID:"common"},"http://localhost:5173/"),/IDs/);
  assert.throws(()=>parseMicrosoftConfig(env,"http://example.com/"),/HTTPS/);
  assert.equal(parseMicrosoftConfig(env,"http://localhost:5173/?mode=microsoft").redirectUri,"http://localhost:5173/auth-callback.html");
  assert.deepEqual(DISCOVERY_SCOPES,["User.Read","EduRoster.ReadBasic"]);
});
test("tenant and host identity mismatch fail closed",()=>{
  assert.deepEqual(verifyAccount({tenantId:tenant,localAccountId:"A"},tenant,"a"),{tenantId:tenant,userId:"A"});
  assert.throws(()=>verifyAccount({tenantId:client,localAccountId:"A"},tenant),/tenant/);
  assert.throws(()=>verifyAccount({tenantId:tenant,localAccountId:"B"},tenant,"A"),/host user/);
});
test("mock teacher, member, mixed and empty use same discovery client with pagination",async()=>{
  const t=await mockDiscovery("teacher").discover();assert.equal(t.classes.length,2);assert.ok(t.classes.every(c=>c.role==="teacher"));
  const s=await mockDiscovery("student").discover();assert.equal(s.classes[0].role,"member");
  const m=await mockDiscovery("mixed").discover();assert.deepEqual(m.classes.map(c=>c.role),["teacher","member"]);
  assert.deepEqual((await mockDiscovery("empty").discover()).classes,[]);
  assert.equal(mergeClasses([{id:"1",displayName:"A"}],[{id:"1",displayName:"A"}]).length,1);
});
test("403 and 429 are explicit, not empty classes",async()=>{
  await assert.rejects(mockDiscovery("denied").discover(),e=>e instanceof GraphError&&e.status===403);
  await assert.rejects(mockDiscovery("throttled").discover(),e=>e.status===429&&e.retryAfter==="5");
});
test("unsafe URL or pagination never receives bearer token; redirects disabled",async()=>{
  let tokens=0,calls=0;
  const graph=new GraphClient(async()=>{tokens++;return "token";},async(url,init)=>{
    calls++;assert.equal(init.redirect,"error");assert.equal(init.cache,"no-store");
    return Response.json({value:[],"@odata.nextLink":"https://evil.example/v1.0/me"});
  });
  await assert.rejects(graph.get("https://evil.example/v1.0/me",["User.Read"]),/Unsafe/);assert.equal(tokens,0);
  await assert.rejects(graph.list("/education/me/classes",["EduRoster.ReadBasic"]),/Unsafe/);assert.equal(calls,1);assert.equal(tokens,1);
});
test("pagination cannot change endpoint or loop",async()=>{
  for(const link of ["https://graph.microsoft.com/v1.0/me","https://graph.microsoft.com/v1.0/education/me/classes"]){
    let calls=0;const c=new GraphClient(async()=>"x",async()=>{calls++;return Response.json({value:[],"@odata.nextLink":link});});
    await assert.rejects(c.list("/education/me/classes",["EduRoster.ReadBasic"]),/pagination/);assert.equal(calls,1);
  }
});
test("Graph identity mismatch prevents discovery; taught failure does not degrade to member",async()=>{
  let calls=0;const identity={tenantId:tenant,userId:"a"};
  let c=new GraphClient(async()=>"x",async()=>{calls++;return Response.json({id:"b",displayName:"Wrong"});});
  await assert.rejects(graphDiscovery(c,identity).discover(),/profile/);assert.equal(calls,1);
  c=new GraphClient(async()=>"x",async url=>String(url).includes("taughtClasses")?new Response(null,{status:403}):Response.json(String(url).includes("/education/")?{value:[{id:"1",displayName:"Math"}]}:{id:"a",displayName:"A"}));
  await assert.rejects(graphDiscovery(c,identity).discover(),e=>e.status===403);
});
