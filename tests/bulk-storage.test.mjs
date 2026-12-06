import "fake-indexeddb/auto";
import test from "node:test";
import assert from "node:assert/strict";
import {browserLibrary} from "../src/adapters/browserLibrary.ts";
import {browserStudent} from "../src/adapters/browserStudents.ts";
import {browserMarking} from "../src/adapters/browserMarking.ts";
import {newDraft,publishLocally} from "../src/authoring/drafts.ts";
import {readyToReturn,returnReady} from "../src/marking/bulk.ts";
test("bulk release persists selected returned work and reports stale records without releasing incomplete work",async()=>{
  const r=newDraft();r.activity.title="Bulk test";r.activity.questions[0].prompt="Solve";
  await browserLibrary.save(await publishLocally(r));
  const students=["student-a","student-b","student-c"].map(browserStudent);
  const read=async p=>(await p.listAssigned()).find(x=>x.activity.id===r.activity.id);
  const subs=[];
  for(const p of students){const s=(await read(p)).submission;subs.push(await p.submit(s.id,s.revision));}
  const mark=(s,version,points)=>browserMarking.saveQuestion(r.activity.id,s.id,s.revision,version,{questionId:r.activity.questions[0].id,points,feedback:"Comment",annotations:[]});
  await mark(subs[0],0,1);await mark(subs[1],0,0);
  const a=(await browserMarking.listActivities()).find(x=>x.activity.id===r.activity.id);
  assert.equal(readyToReturn(a).length,2);
  await mark(subs[1],1,1); // make B's selection stale
  const result=await returnReady(a,browserMarking,subs.map(s=>s.id),"Shared");
  assert.equal(result.successes.length,1);assert.equal(result.failures.length,2);
  assert.equal((await read(students[0])).submission.status,"returned");
  assert.equal((await read(students[0])).history[0].message,"Shared");
  assert.equal((await read(students[1])).submission.status,"submitted");
  assert.equal((await read(students[1])).history,undefined);
  assert.equal((await read(students[2])).submission.status,"submitted");
});
