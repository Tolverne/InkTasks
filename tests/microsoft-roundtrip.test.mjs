import test from "node:test";
import assert from "node:assert/strict";
import {newDraft,attachImage,changeQuestion} from "../src/authoring/drafts.ts";
import {createRoundTrip} from "../src/microsoft/roundTrip.ts";
import {GraphClient} from "../src/microsoft/graph.ts";
import {approvedDownloadReader,folderUrl,graphFiles,EducationApi} from "../src/microsoft/education.ts";
const ink={id:"ink",tool:"pen",color:"#2454a5",width:3,points:[{x:.5,y:.5,pressure:.5}]};
const red={...ink,id:"red",color:"#bd303c"};
const due="2027-01-05T00:00:00Z";
async function setup(){
 let r=newDraft("a");r.activity.title="Round trip";
 let q=r.activity.questions[0];q.prompt="Solve";q.maxPoints=2;r.notes.byQuestion[q.id]="Teacher private";
 r=attachImage(r,q.id,new Blob(["image"],{type:"image/png"}),"diagram");
 r=changeQuestion(r,q.id,{image:{...r.activity.questions[0].image,alt:"Diagram"}});
 const t=await createRoundTrip(r,"class-math",due),a=t.student("student-a"),b=t.student("student-b");
 const read=async(p=a)=>(await p.listAssigned())[0];
 const s=(await read()).submission;
 const answer=[{questionId:q.id,strokes:[ink]}];
 const turn=async()=>{const x=await a.saveAnswers(s.id,answer,s.revision);return a.submit(x.id,x.revision);};
 const mark=async(sub)=>t.marking.saveQuestion(r.activity.id,sub.id,sub.revision,0,{questionId:q.id,points:2,feedback:"Good",annotations:[red]});
 return {r,t,a,b,read,s,answer,turn,mark};
}
test("complete mock round trip: files, protected annotations, native outcome and revision history",async()=>{
 const {r,t,a,b,read,s,answer,turn,mark}=await setup();
 const first=await read();assert.equal((await first.images.diagram.text()),"image");assert.equal("notes" in first,false);
 const sub=await turn();assert.equal(sub.status,"submitted");assert.deepEqual(sub.answers,answer);
 const draft=await mark(sub);assert.equal((await read()).history,undefined);assert.equal((await t.gradebook())[0].grade,undefined);
 const m=await t.marking.release(r.activity.id,sub.id,sub.revision,draft.version,"returned","Overall");
 assert.equal(m.submission.status,"returned");
 const returned=await read();assert.deepEqual(returned.history[0].marking.marks[0].annotations,[red]);assert.deepEqual(returned.submission.answers,answer);
 assert.equal((await t.gradebook())[0].grade,2);assert.equal((await read(b)).history,undefined);
 await assert.rejects(a.saveAnswers(s.id,[],m.submission.revision),/locked/);
 const rev=await t.marking.release(r.activity.id,s.id,m.submission.revision,0,"revisionRequested","Revise");
 const next=await a.saveAnswers(s.id,[],rev.submission.revision),again=await a.submit(s.id,next.revision);
 assert.equal(again.status,"submitted");assert.equal((await read()).history.length,2);
 const row=(await t.marking.listActivities())[0].rows[0];assert.equal(row.draft,undefined);assert.deepEqual(row.history.find(h=>h.kind==="returned").submission.answers,answer);
 assert.ok(t.trace.some(x=>x.includes("PATCH")&&x.endsWith("/outcomes/points")));
});
test("mock server rejects direct access to another student's files, teacher drafts and unreleased feedback",async()=>{
 const {r,t,a,b,read,turn,mark}=await setup();const sub=await turn();const d=await mark(sub);
 const teacher=t.service.session("teacher"),student=t.service.session("student-b"),owner=t.service.session("student-a");
 const native=await teacher.api.get(t.ref,sub.id);
 const answer=await teacher.files.find(native.folder,"answers.json");
 await assert.rejects(student.api.get(t.ref,sub.id),e=>e.status===403);
 await assert.rejects(student.files.read(answer),e=>e.status===403);
 await assert.rejects(owner.files.find(t.service.privateFolder,"teacher-notes.json"),e=>e.status===403);
 const privateMark=await teacher.files.find(t.service.privateFolder,"mark-"+sub.id+".json");
 await assert.rejects(owner.files.read(privateMark),e=>e.status===403);
 t.setFault("grade-denied");await assert.rejects(t.marking.release(r.activity.id,sub.id,sub.revision,d.version,"returned","Overall"),e=>e.status===403);
 const folder=await teacher.api.assignmentFolder(t.ref,true),f=await teacher.files.find(folder,"feedback-"+sub.id+"-"+sub.revision+".json");
 await assert.rejects(owner.files.read(f),e=>e.status===403);
 assert.equal((await read()).history,undefined);
 await t.marking.release(r.activity.id,sub.id,sub.revision,d.version,"returned","Overall");
 assert.ok(await owner.files.read(f));await assert.rejects(student.files.read(f),e=>e.status===403);
});
test("conditional file conflict and lost submit/return response reconcile exactly once",async()=>{
 const {r,t,a,read,s,answer,mark}=await setup();
 t.setFault("save-conflict");await assert.rejects(a.saveAnswers(s.id,answer,0),e=>e.status===412);
 assert.equal((await read()).submission.revision,0);
 const saved=await a.saveAnswers(s.id,answer,0);
 t.setFault("lost-submit");const sub=await a.submit(s.id,saved.revision);assert.equal(sub.status,"submitted");
 const m=await mark(sub);t.setFault("lost-return");
 const ret=await t.marking.release(r.activity.id,sub.id,sub.revision,m.version,"returned","Overall");
 assert.equal(ret.submission.status,"returned");
 assert.equal(t.trace.filter(x=>x.endsWith("/submit")&&x.includes(" POST ")).length,1);
 assert.equal(t.trace.filter(x=>x.endsWith("/return")&&x.includes(" POST ")).length,1);
});
test("pending native submit does not replay POST; retry reads confirmed state",async()=>{
 const {t,a,s,answer}=await setup();const saved=await a.saveAnswers(s.id,answer,0);t.setFault("pending-submit");
 await assert.rejects(a.submit(s.id,saved.revision),/not confirmed/);
 const sub=await a.submit(s.id,saved.revision);assert.equal(sub.status,"submitted");
 assert.equal(t.trace.filter(x=>x.endsWith("/submit")&&x.includes(" POST ")).length,1);
});
test("unsubmit is allowed before marking, blocked after marking",async()=>{
 const {t,a,s,turn,mark}=await setup();const sub=await turn();
 const working=await a.undoSubmit(s.id,sub.revision);assert.equal(working.status,"working");
 const again=await a.submit(s.id,working.revision);await mark(again);
 await assert.rejects(a.undoSubmit(s.id,again.revision),/Marking has started/);
});
test("download URL restricted and never sent Graph bearer token; unsafe folder rejected",async()=>{
 let calls=0;const read=approvedDownloadReader(["files.example"],async(url,init)=>{calls++;assert.equal(init.credentials,"omit");assert.equal(init.redirect,"error");assert.equal(new Headers(init.headers).has("Authorization"),false);return new Response("data");});
 await assert.rejects(read("https://evil.example/a"),/Unapproved/);await assert.rejects(read("https://user@files.example/a"),/Unapproved/);
 assert.equal(await (await read("https://files.example/a")).text(),"data");assert.equal(calls,1);
 assert.throws(()=>folderUrl("https://evil.example/v1.0/drives/d/items/f"),/Unsafe/);
 assert.throws(()=>folderUrl("https://graph.microsoft.com/v1.0/me"),/folder/);
 const c=new GraphClient(async()=>{throw Error("Should not acquire token");});
 await assert.rejects(c.patch("/me",[],{}),/disabled/);await assert.rejects(c.putFile("/me",[],new Blob()),/disabled/);
});
