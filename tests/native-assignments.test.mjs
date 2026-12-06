import test from "node:test";
import assert from "node:assert/strict";
import {GraphClient} from "../src/microsoft/graph.ts";
import {AssignmentWorkflow,assignmentPayload,resourcePayload,graphAssignments,newLink,MOCK_APP_BASE,TEAMS_APP_ID} from "../src/microsoft/assignments.ts";
import {mockAssignmentService} from "../src/microsoft/mockAssignments.ts";
const classes=[{id:"math",name:"Mathematics",role:"teacher"},{id:"physics",name:"Physics",role:"teacher"},{id:"other",name:"Other",role:"member"}];
const activity={schemaVersion:1,id:"activity-1",classId:"demo-class",title:"Test equations",status:"draft",questions:[{id:"q1",prompt:"Solve x+2=4",maxPoints:2.5,canvas:{width:800,height:300,paper:"grid"}},{id:"q2",prompt:"Expand",maxPoints:3,canvas:{width:800,height:300,paper:"grid"}}]};
const due="2027-01-01T04:00:00+10:00";
function setup(){const service=mockAssignmentService(classes),journal=[];return {service,journal,workflow:new AssignmentWorkflow(service.port,MOCK_APP_BASE,l=>journal.push(l)),link:newLink(activity,"math",due,"operation-1")};}
const posts=(service,suffix)=>service.calls.filter(c=>c.method==="POST"&&c.path.endsWith(suffix)).length;
test("assignment and resource payloads preserve metadata and avoid question content",()=>{
 const p=assignmentPayload(activity,due,"operation-1");
 assert.equal(p.displayName,activity.title);assert.equal(p.grading.maxPoints,5.5);assert.equal(p.dueDateTime,"2026-12-31T18:00:00.000Z");
 assert.equal(p.assignTo["@odata.type"],"#microsoft.graph.educationAssignmentClassRecipient");
 assert.ok(!JSON.stringify(p).includes("Solve x"));
 assert.throws(()=>assignmentPayload(activity,"","op"),/due date/);
 const r=resourcePayload(MOCK_APP_BASE,"math","native-1","activity-1").resource;
 assert.equal(r.appId,TEAMS_APP_ID);assert.equal(r["@odata.type"],"#microsoft.graph.educationTeamsAppResource");
 const u=new URL(r.teamsEmbeddedContentUrl);assert.equal(u.searchParams.get("assignmentId"),"native-1");assert.equal(u.searchParams.get("activityId"),"activity-1");assert.equal(u.searchParams.get("classId"),"math");
 assert.throws(()=>resourcePayload("http://example.com/","math","a","b"),/HTTPS/);
});
test("draft, resource, publishing, assigned and class isolation",async()=>{
 const {service,workflow,link,journal}=setup();
 const a=await workflow.advance(link);assert.equal(a.status,"draft");assert.ok(link.resourceId);
 assert.equal(journal[0].createUncertain,true);assert.equal(journal.at(-1).attachUncertain,false);
 assert.equal((await workflow.advance(link)).id,a.id);assert.equal(posts(service,"/assignments"),1);assert.equal(posts(service,"/resources"),1);
 assert.equal((await workflow.advance(link,true)).status,"published");assert.equal((await workflow.refresh(link)).status,"assigned");
 assert.equal((await workflow.advance(link,true)).status,"assigned");assert.equal(posts(service,"/publish"),1);
 assert.deepEqual(await service.port.list("physics"),[]);await assert.rejects(service.port.get("physics",a.id),e=>e.status===404);
 assert.equal(activity.status,"draft");
});
test("lost create response reconciles exact reference instead of posting again",async()=>{
 const {service,workflow,link}=setup();service.setFault("lost-create");
 await assert.rejects(workflow.advance(link),/lost create/);assert.equal(link.createUncertain,true);assert.equal(link.assignmentId,undefined);
 const a=await workflow.advance(link);assert.equal(a.id,link.assignmentId);assert.equal(posts(service,"/assignments"),1);assert.equal((await service.port.list("math")).length,1);
});
test("lost attachment response reconciles resource and does not duplicate",async()=>{
 const {service,workflow,link}=setup();service.setFault("lost-attach");
 await assert.rejects(workflow.advance(link),/lost attachment/);assert.equal(link.attachUncertain,true);
 await workflow.advance(link);assert.ok(link.resourceId);assert.equal(posts(service,"/resources"),1);
});
test("explicit retries after known denied attachment and throttle; no duplicate draft",async()=>{
 const {service,workflow,link}=setup();service.setFault("throttled-create");
 await assert.rejects(workflow.advance(link),e=>e.status===429);assert.equal(link.createUncertain,false);
 service.setInstalled("math",false);await assert.rejects(workflow.advance(link),e=>e.status===403);
 assert.ok(link.assignmentId);assert.equal(link.attachUncertain,false);
 service.setInstalled("math",true);await workflow.advance(link);assert.equal((await service.port.list("math")).length,1);
});
test("publish response loss is read-reconciled; failed background publish is explicitly retried",async()=>{
 const {service,workflow,link}=setup();await workflow.advance(link);service.setFault("lost-publish");
 await assert.rejects(workflow.advance(link,true),/lost publish/);assert.equal(link.publishUncertain,true);
 assert.equal((await workflow.refresh(link)).status,"published");assert.equal((await workflow.refresh(link)).status,"assigned");assert.equal(posts(service,"/publish"),1);
 const second=newLink(activity,"physics",due,"operation-2");await workflow.advance(second);service.setFault("publish-fails");
 assert.equal((await workflow.advance(second,true)).status,"published");assert.equal((await workflow.refresh(second)).status,"draft");
 assert.equal((await workflow.advance(second,true)).status,"published");assert.equal((await workflow.refresh(second)).status,"assigned");
});
test("unknown create without visible result stops, duplicate matches stop",async()=>{
 const {link}=setup();let calls=0;
 const port={list:async()=>[],create:async()=>{calls++;throw Error("Network");}};
 const w=new AssignmentWorkflow(port,MOCK_APP_BASE,()=>{});
 await assert.rejects(w.advance(link),/Network/);await assert.rejects(w.advance(link),/outcome unknown/);assert.equal(calls,1);
 const matching={id:"a",instructions:link.payload.instructions.content};
 const d=new AssignmentWorkflow({list:async()=>[matching,{...matching,id:"b"}]},MOCK_APP_BASE,()=>{});
 await assert.rejects(d.advance(link),/Multiple matching/);
});
test("Graph writes off by default, wrong class role rejected before transport, empty publish body",async()=>{
 let calls=0;
 const readOnly=new GraphClient(async()=>{calls++;return "token";},async()=>{calls++;return Response.json({});});
 await assert.rejects(readOnly.post("/me",[],{}),/disabled/);assert.equal(calls,0);
 const port=graphAssignments(readOnly,classes);
 await assert.rejects(port.create("other",assignmentPayload(activity,due,"op")),/Teacher access/);assert.equal(calls,0);
 const write=new GraphClient(async()=>"x",async(_url,init)=>{assert.equal(init.method,"POST");assert.equal(init.body,undefined);assert.equal(new Headers(init.headers).get("Content-Type"),null);assert.equal(init.redirect,"error");return new Response(null,{status:204});},true);
 assert.equal(await write.post("/education/classes/math/assignments/a/publish",[]),undefined);
});
test("concurrent operation on same workflow is rejected",async()=>{
 const {workflow,link}=setup();const first=workflow.advance(link);await assert.rejects(workflow.advance(link),/already running/);await first;
});
