import "fake-indexeddb/auto";
import test from "node:test";
import assert from "node:assert/strict";
import {browserLibrary} from "../src/adapters/browserLibrary.ts";
import {browserStudent} from "../src/adapters/browserStudents.ts";
import {browserMarking} from "../src/adapters/browserMarking.ts";
import {newDraft,newQuestion,publishLocally} from "../src/authoring/drafts.ts";
async function setup(){
  const r=newDraft();r.activity.title="Mark test";r.activity.questions[0].prompt="First";r.activity.questions[0].maxPoints=2;
  r.activity.questions.push({...newQuestion(),prompt:"Second",maxPoints:3});r.notes.byQuestion[r.activity.questions[0].id]="Private";
  await browserLibrary.save(await publishLocally(r));
  const a=browserStudent("student-a"),b=browserStudent("student-b");
  const item=(await a.listAssigned()).find(x=>x.activity.id===r.activity.id);
  const ink=[{id:"pen",tool:"pen",color:"#2454a5",width:3,points:[{x:.5,y:.5,pressure:.5}]}];
  const saved=await a.saveAnswers(item.submission.id,[{questionId:r.activity.questions[0].id,strokes:ink}],0);
  const sub=await a.submit(saved.id,saved.revision);
  return {r,a,b,sub,ink};
}
test("saved marks persist, student original ink unchanged and drafts not exposed",async()=>{
  const {r,a,b,sub,ink}=await setup(),[q1,q2]=r.activity.questions;
  let m=await browserMarking.saveQuestion(r.activity.id,sub.id,sub.revision,0,{questionId:q1.id,points:0,feedback:"Try again",annotations:[]});
  m=await browserMarking.saveQuestion(r.activity.id,sub.id,sub.revision,m.version,{questionId:q2.id,points:3,feedback:"Correct",annotations:[]});
  const loaded=(await browserMarking.listActivities()).find(x=>x.activity.id===r.activity.id);
  assert.equal(loaded.rows[0].draft.marking.marks.length,2);assert.deepEqual(loaded.rows[0].submission.answers[0].strokes,ink);
  assert.equal(loaded.notes.byQuestion[q1.id],"Private");
  const student=(await a.listAssigned()).find(x=>x.activity.id===r.activity.id);
  assert.equal("draft" in student,false);assert.equal("notes" in student,false);assert.equal(student.submission.status,"submitted");
  const other=(await b.listAssigned()).find(x=>x.activity.id===r.activity.id).submission;
  await assert.rejects(browserMarking.saveQuestion(r.activity.id,other.id,other.revision,0,{questionId:q1.id,points:1,feedback:"",annotations:[]}),/submitted/);
});
test("concurrent marking saves reject stale version without overwriting",async()=>{
  const {r,sub}=await setup(),q=r.activity.questions[0];
  const args=[r.activity.id,sub.id,sub.revision,0];
  const outcomes=await Promise.allSettled([browserMarking.saveQuestion(...args,{questionId:q.id,points:1,feedback:"A",annotations:[]}),browserMarking.saveQuestion(...args,{questionId:q.id,points:2,feedback:"B",annotations:[]})]);
  assert.equal(outcomes.filter(x=>x.status==="fulfilled").length,1);assert.match(String(outcomes.find(x=>x.status==="rejected").reason),/Stale marking/);
});
