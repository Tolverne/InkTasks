import "fake-indexeddb/auto";
import test from "node:test";
import assert from "node:assert/strict";
import {browserLibrary} from "../src/adapters/browserLibrary.ts";
import {browserStudent} from "../src/adapters/browserStudents.ts";
import {newDraft,publishLocally} from "../src/authoring/drafts.ts";
const ink={id:"ink",tool:"pen",color:"#2454a5",width:3,points:[{x:.5,y:.5,pressure:.5}]};
async function setup(){
  const r=newDraft();r.activity.title="Test";r.activity.questions[0].prompt="Solve";r.notes.byQuestion[r.activity.questions[0].id]="Private answer";
  await browserLibrary.save(r);
  const p=await publishLocally(r);await browserLibrary.save(p);
  const a=browserStudent("student-a"),b=browserStudent("student-b");
  return {p,a,b,q:r.activity.questions[0].id,id:r.activity.id};
}
test("published seed loads, draft hidden, no private notes, durable independent answers",async()=>{
  const {p,a,b,q,id}=await setup();
  const draft=newDraft();await browserLibrary.save(draft);
  const rows=await a.listAssigned();assert.ok(!rows.some(r=>r.activity.id===draft.activity.id));
  const item=rows.find(r=>r.activity.id===id);assert.ok(item);assert.equal("notes" in item,false);assert.equal("initialSubmissions" in item,false);
  const s=item.submission,answers=[{questionId:q,strokes:[ink]}];
  const saved=await a.saveAnswers(s.id,answers,0);assert.equal(saved.revision,1);
  await assert.rejects(b.saveAnswers(s.id,answers,0),/unavailable/);
  const reopened=(await browserStudent("student-a").listAssigned()).find(r=>r.activity.id===id);
  assert.deepEqual(reopened.submission.answers,answers);
  assert.deepEqual((await b.listAssigned()).find(r=>r.activity.id===id).submission.answers,[]);
  await browserLibrary.save(p); // teacher record must not overwrite student work
  assert.equal((await a.listAssigned()).find(r=>r.activity.id===id).submission.revision,1);
  const turned=await a.submit(s.id,1);assert.equal(turned.status,"submitted");
  await assert.rejects(a.saveAnswers(s.id,[],2),/locked/);
  assert.equal((await a.listAssigned()).find(r=>r.activity.id===id).submission.status,"submitted");
});
test("concurrent writes reject stale revision and keep first committed result",async()=>{
  const {a,id,q}=await setup();const s=(await a.listAssigned()).find(r=>r.activity.id===id).submission;
  const outcomes=await Promise.allSettled([a.saveAnswers(s.id,[{questionId:q,strokes:[ink]}],0),a.saveAnswers(s.id,[],0)]);
  assert.equal(outcomes.filter(x=>x.status==="fulfilled").length,1);assert.match(String(outcomes.find(x=>x.status==="rejected").reason),/Stale/);
  assert.equal((await a.listAssigned()).find(r=>r.activity.id===id).submission.revision,1);
});
