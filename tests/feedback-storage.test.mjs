import "fake-indexeddb/auto";
import test from "node:test";
import assert from "node:assert/strict";
import {browserLibrary} from "../src/adapters/browserLibrary.ts";
import {browserStudent} from "../src/adapters/browserStudents.ts";
import {browserMarking} from "../src/adapters/browserMarking.ts";
import {newDraft,newQuestion,publishLocally} from "../src/authoring/drafts.ts";
const ink={id:"ink",tool:"pen",color:"#2454a5",width:3,points:[{x:.5,y:.5,pressure:.5}]};
const annotation={...ink,id:"teacher",color:"#bd303c"};
const eraser={...ink,id:"erase",tool:"eraser"};
async function setup(){
  const r=newDraft();r.activity.title="Feedback";r.activity.questions[0].prompt="First";r.activity.questions[0].maxPoints=2;
  r.activity.questions.push({...newQuestion(),prompt:"Second",maxPoints:1});
  await browserLibrary.save(await publishLocally(r));
  const a=browserStudent("student-a"),b=browserStudent("student-b");
  const read=async(port=a)=>(await port.listAssigned()).find(x=>x.activity.id===r.activity.id);
  const initial=(await read()).submission,q=r.activity.questions[0].id;
  const saved=await a.saveAnswers(initial.id,[{questionId:q,strokes:[ink]}],initial.revision);
  const sub=await a.submit(saved.id,saved.revision);
  const mark=(version,questionId=q,points=2)=>browserMarking.saveQuestion(r.activity.id,sub.id,sub.revision,version,{questionId,points,feedback:"Comment",annotations:[annotation,eraser]});
  return {r,a,b,sub,read,mark,q};
}
test("release and revision preserve historical student work and isolate feedback",async()=>{
  const {r,a,b,sub,read,mark,q}=await setup();
  const m=await mark(0);
  assert.equal((await read()).history,undefined);
  await assert.rejects(browserMarking.release(r.activity.id,sub.id,sub.revision,m.version,"returned",""),/every question/);
  const complete=await mark(m.version,r.activity.questions[1].id,0);
  await assert.rejects(browserMarking.release(r.activity.id,sub.id,sub.revision,m.version,"returned",""),/Stale marking/);
  const result=await browserMarking.release(r.activity.id,sub.id,sub.revision,complete.version,"returned","Overall");
  const returned=await read();assert.equal(returned.submission.status,"returned");assert.equal(returned.history.length,1);
  assert.deepEqual(returned.history[0].marking.marks[0].annotations,[annotation,eraser]);
  assert.deepEqual(returned.submission.answers[0].strokes,[ink]);
  assert.equal((await read(b)).history,undefined);
  await assert.rejects(a.saveAnswers(sub.id,[],result.submission.revision),/locked/);
  const reopened=await browserMarking.release(r.activity.id,sub.id,result.submission.revision,0,"revisionRequested","Revise");
  assert.equal(reopened.submission.status,"revisionRequested");assert.equal((await read()).history.length,2);
  const saved=await a.saveAnswers(sub.id,[],reopened.submission.revision),again=await a.submit(sub.id,saved.revision);
  const teacher=(await browserMarking.listActivities()).find(x=>x.activity.id===r.activity.id).rows[0];
  assert.equal(teacher.draft,undefined);assert.equal(teacher.history.length,2);assert.equal(teacher.submission.revision,again.revision);
  assert.deepEqual(teacher.history.find(h=>h.kind==="returned").submission.answers[0].strokes,[ink]);
  await browserMarking.saveQuestion(r.activity.id,sub.id,again.revision,0,{questionId:q,points:1,feedback:"New private",annotations:[]});
  assert.ok(!(await read()).history.some(h=>h.marking?.marks.some(m=>m.feedback==="New private")));
});
test("undo before marks works; race between undo and marking has exactly one winner",async()=>{
  const {r,a,sub,read,mark}=await setup();
  const outcomes=await Promise.allSettled([a.undoSubmit(sub.id,sub.revision),mark(0)]);
  assert.equal(outcomes.filter(x=>x.status==="fulfilled").length,1);
  const current=(await read()).submission;
  if(current.status==="working"){assert.deepEqual(current.answers,sub.answers);await assert.rejects(mark(0),/Stale submission/);}
  else{await assert.rejects(a.undoSubmit(sub.id,sub.revision),/Marking has started/);}
});
test("partial revision releases saved comments but not a returned grade",async()=>{
  const {r,sub,read,mark}=await setup();const m=await mark(0);
  await browserMarking.release(r.activity.id,sub.id,sub.revision,m.version,"revisionRequested","Finish Q2");
  const data=await read();assert.equal(data.submission.status,"revisionRequested");assert.equal(data.history[0].kind,"revisionRequested");assert.equal(data.history[0].marking.marks.length,1);
});
