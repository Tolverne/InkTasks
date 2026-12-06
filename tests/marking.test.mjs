import test from "node:test";
import assert from "node:assert/strict";
import {mergeQuestionMark,questionMark,progress,cells,firstCell,nextCell} from "../src/marking/rules.ts";
const activity={id:"a",questions:[{id:"q1",maxPoints:2},{id:"q2",maxPoints:3}]};
const sub=(id,status="submitted")=>({id,activityId:"a",studentId:id,status,revision:2,answers:[]});
const mark=(questionId,points)=>({questionId,points,feedback:"Feedback",annotations:[]});
test("merge preserves previous questions and distinguishes zero from absent",()=>{
  const s=sub("s1");let d=mergeQuestionMark(activity,s,undefined,2,0,mark("q1",0));
  d=mergeQuestionMark(activity,s,d,2,1,mark("q2",3));assert.equal(d.version,2);assert.equal(d.marking.marks.length,2);
  assert.equal(questionMark({submission:s,draft:d},"q1").points,0);
  d=mergeQuestionMark(activity,s,d,2,2,mark("q1",1));assert.equal(d.marking.marks.length,2);assert.equal(d.marking.marks.find(x=>x.questionId==="q2").points,3);
});
test("invalid marks, non-submitted work, stale versions and unknown questions rejected",()=>{
  const s=sub("s1");assert.throws(()=>mergeQuestionMark(activity,s,undefined,2,0,mark("q1",3)),/Invalid/);
  assert.throws(()=>mergeQuestionMark(activity,sub("s1","working"),undefined,2,0,mark("q1",1)),/submitted/);
  assert.throws(()=>mergeQuestionMark(activity,s,undefined,1,0,mark("q1",1)),/Stale submission/);
  assert.throws(()=>mergeQuestionMark(activity,s,undefined,2,1,mark("q1",1)),/Stale marking/);
  assert.throws(()=>mergeQuestionMark(activity,s,undefined,2,0,mark("unknown",1)),/Invalid/);
});
test("navigation by question and by student skips unsubmitted work",()=>{
  const a={activity,rows:[{submission:sub("a")},{submission:sub("b","working")},{submission:sub("c")}]};
  assert.deepEqual(cells(a,"question").map(c=>c.submissionId+c.questionId),["aq1","cq1","aq2","cq2"]);
  assert.deepEqual(cells(a,"student").map(c=>c.submissionId+c.questionId),["aq1","aq2","cq1","cq2"]);
  const first=firstCell(a,"question");assert.equal(nextCell(a,first,"question",1).submissionId,"c");
  assert.equal(nextCell(a,first,"student",1).questionId,"q2");
});
test("progress counts zero and ignores stale revisions and unsubmitted rows",()=>{
  const s=sub("s"),d=mergeQuestionMark(activity,s,undefined,2,0,mark("q1",0));
  const a={activity,rows:[{submission:s,draft:d},{submission:{...s,id:"other",revision:3},draft:d},{submission:sub("c","working")}]};
  assert.deepEqual(progress(a),{submitted:2,assigned:3,marked:1,possible:4,complete:0});
  assert.equal(firstCell(a,"question").submissionId,"other");
});
