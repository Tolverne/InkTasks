import test from "node:test";
import assert from "node:assert/strict";
import { LocalClassroom,demoTeacher } from "../src/adapters/local.ts";
import { sampleActivity,runDemo } from "../src/demo.ts";
import { totalPoints } from "../src/domain/rules.ts";

async function setup(){
  const db=new LocalClassroom(()=> "2026-01-01T00:00:00Z");
  const t=db.session(demoTeacher), a=db.session({id:"student-a",role:"student"}), b=db.session({id:"student-b",role:"student"});
  await t.createActivity(sampleActivity);
  await t.publish(sampleActivity.id);
  const [s]=await a.listSubmissions(sampleActivity.id);
  return {t,a,b,s};
}
const mark = (s,points=2)=>({schemaVersion:1,submissionId:s.id,submissionRevision:s.revision,overallFeedback:"Feedback",marks:[
  {questionId:"q1",points,feedback:"",annotations:[]},{questionId:"q2",points:1,feedback:"",annotations:[]}
]});
test("full synthetic workflow",async()=>assert.equal((await runDemo()).at(-1),"Returned to student: 2/4"));
test("published class gets individual submissions",async()=>{
  const {t,a,b,s}=await setup();
  assert.equal((await t.listSubmissions(sampleActivity.id)).length,3);
  assert.equal((await a.listSubmissions(sampleActivity.id)).length,1);
  assert.notEqual((await b.listSubmissions(sampleActivity.id))[0].id,s.id);
  await assert.rejects(b.saveAnswers(s.id,[],0),/unavailable/);
});
test("draft hidden and teacher notes private",async()=>{
  const db=new LocalClassroom(),t=db.session(demoTeacher),a=db.session({id:"student-a",role:"student"});
  await t.createActivity(sampleActivity);
  assert.deepEqual(await a.listActivities("demo-class"),[]);
  await t.saveTeacherNotes({activityId:sampleActivity.id,byQuestion:{q1:"x=5"}});
  await t.publish(sampleActivity.id);
  await assert.rejects(a.getTeacherNotes(sampleActivity.id),/Teacher/);
  assert.equal("byQuestion" in (await a.listActivities("demo-class"))[0],false);
});
test("revision conflict and locked answers",async()=>{
  const {a,s}=await setup();
  const saved=await a.saveAnswers(s.id,[],0);
  await assert.rejects(a.saveAnswers(s.id,[],0),/Stale/);
  const submitted=await a.submit(s.id,saved.revision);
  await assert.rejects(a.saveAnswers(s.id,[],submitted.revision),/locked/);
});
test("invalid marks and incomplete return rejected; feedback hidden until return",async()=>{
  const {a,t,s}=await setup(), sub=await a.submit(s.id,0);
  await assert.rejects(t.saveMarking(mark(sub,3)),/Invalid/);
  await t.saveMarking({...mark(sub),marks:mark(sub).marks.slice(0,1)});
  await assert.rejects(t.returnWork(s.id,sub.revision),/every question/);
  await t.saveMarking(mark(sub));
  assert.equal(await a.getMarking(s.id),undefined);
  await t.returnWork(s.id,sub.revision);
  assert.equal((await a.getMarking(s.id)).marks.length,2);
});
test("revision request unlocks answers and invalidates old marks",async()=>{
  const {a,t,s}=await setup(), sub=await a.submit(s.id,0);
  await t.saveMarking(mark(sub));
  const revision=await t.requestRevision(s.id,sub.revision);
  assert.equal(revision.status,"revisionRequested");
  assert.equal(await t.getMarking(s.id),undefined);
  const saved=await a.saveAnswers(s.id,[],revision.revision);
  const again=await a.submit(s.id,saved.revision);
  await assert.rejects(t.saveMarking(mark(sub)),/Stale/);
  assert.equal(again.status,"submitted");
});
test("activity snapshots are copied, not shared references",async()=>{
  const {t}=await setup();
  const [activity]=await t.listActivities("demo-class");
  activity.questions[0].maxPoints=999;
  assert.equal(totalPoints((await t.listActivities("demo-class"))[0]),4);
});
test("invalid ink and role mutation rejected",async()=>{
  const {a,t,s}=await setup();
  await assert.rejects(a.saveAnswers(s.id,[{questionId:"q1",strokes:[{id:"s",tool:"pen",color:"#123456",width:2,points:[{x:2,y:0,pressure:1}]}]}],0),/normalized/);
  await assert.rejects(a.publish(sampleActivity.id),/Teacher/);
  await assert.rejects(t.submit(s.id,0),/Student/);
});
