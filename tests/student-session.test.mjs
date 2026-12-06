import test from "node:test";
import assert from "node:assert/strict";
import { AnswerSession,replaceAnswer } from "../src/student/session.ts";
const sub=()=>({schemaVersion:1,id:"s",activityId:"a",studentId:"student-a",revision:0,status:"working",answers:[]});
const stroke=id=>({id,tool:"pen",color:"#2454a5",width:3,points:[{x:.5,y:.5,pressure:.5}]});
const tick=()=>new Promise(resolve=>setImmediate(resolve));
test("replace only target question; clear persists an empty answer",()=>{
  let a=replaceAnswer([],"q1",[stroke("a")]);a=replaceAnswer(a,"q2",[stroke("b")]);a=replaceAnswer(a,"q1",[]);
  assert.deepEqual(a.find(x=>x.questionId==="q1").strokes,[]);assert.equal(a.find(x=>x.questionId==="q2").strokes[0].id,"b");
});
test("serial autosave captures edits during in-flight save and submits latest",async()=>{
  let current=sub(),calls=[],release;
  const port={saveAnswers:async(id,answers,rev)=>{assert.equal(rev,current.revision);calls.push(answers);if(calls.length===1)await new Promise(r=>release=r);current={...current,answers,revision:rev+1};return current;},submit:async(id,rev)=>{assert.equal(rev,current.revision);current={...current,status:"submitted",revision:rev+1};return current;}};
  const s=new AnswerSession(port,current);s.edit("q1",[stroke("a")]);await tick();s.edit("q2",[stroke("b")]);const submitted=s.turnIn();release();assert.equal(await submitted,true);assert.equal(calls.length,2);assert.equal(current.answers.length,2);assert.equal(s.snapshot().submission.status,"submitted");s.edit("q1",[]);assert.equal(s.snapshot().answers.length,2);
});
test("failed save retains ink and blocks submit until retry succeeds",async()=>{
  let current=sub(),fail=true,submits=0;
  const port={saveAnswers:async(id,answers,rev)=>{if(fail)throw Error("disk full");return current={...current,answers,revision:rev+1};},submit:async()=>{submits++;return {...current,status:"submitted",revision:current.revision+1};}};
  const s=new AnswerSession(port,current);s.edit("q1",[stroke("a")]);assert.equal(await s.flush(),false);assert.equal(s.snapshot().dirty,true);assert.match(s.snapshot().error,/disk full/);assert.equal(await s.turnIn(),false);assert.equal(submits,0);fail=false;assert.equal(await s.flush(),true);assert.equal(await s.turnIn(),true);assert.equal(submits,1);
});
test("failed submit does not claim submitted",async()=>{
  const s=new AnswerSession({submit:async()=>{throw Error("network");}},sub());assert.equal(await s.turnIn(),false);assert.equal(s.snapshot().submission.status,"working");assert.match(s.snapshot().error,/network/);
});
