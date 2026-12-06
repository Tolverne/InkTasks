import test from "node:test";
import assert from "node:assert/strict";
import katex from "katex";
import { splitNotation } from "../src/math/notation.ts";
import { newDraft,attachImage,removeQuestion } from "../src/authoring/drafts.ts";
import { duplicateQuestion,appendQuestionLines } from "../src/authoring/quick.ts";
import { markingShortcut } from "../src/marking/shortcuts.ts";
import { readyToReturn,returnReady } from "../src/marking/bulk.ts";
import { mergeQuestionMark } from "../src/marking/rules.ts";

test("explicit notation preserves legacy plain text, prices and unmatched delimiters",()=>{
  assert.deepEqual(splitNotation("Price $12 and $8; x²"),[{kind:"text",value:"Price $12 and $8; x²"}]);
  const input="Solve \\(x^2=4\\).\n\\[\\frac{1}{2}\\] then \\(unfinished";
  assert.deepEqual(splitNotation(input),[{kind:"text",value:"Solve "},{kind:"inline",value:"x^2=4"},{kind:"text",value:".\n"},{kind:"display",value:"\\frac{1}{2}"},{kind:"text",value:" then \\(unfinished"}]);
  assert.match(katex.renderToString("\\frac{1}{2}",{trust:false,output:"htmlAndMathml"}),/mfrac/);
  assert.throws(()=>katex.renderToString("\\notACommand",{throwOnError:true,trust:false}));
});
test("duplicate question preserves settings, shared image and private notes independently",()=>{
  let r=newDraft("a");const q=r.activity.questions[0];q.prompt="Diagram";q.maxPoints=4;
  r=attachImage(r,q.id,new Blob(["test"],{type:"image/png"}),"img");
  r.notes.byQuestion[q.id]="Private";
  const d=duplicateQuestion(r,q.id,"copy");
  assert.equal(d.activity.questions.length,2);assert.equal(d.activity.questions[1].image.assetId,"img");
  assert.equal(d.notes.byQuestion.copy,"Private");d.activity.questions[1].canvas.height=900;assert.notEqual(d.activity.questions[0].canvas.height,900);
  assert.ok(removeQuestion(d,q.id).images.img);
  assert.throws(()=>duplicateQuestion({...r,activity:{...r.activity,status:"published"}},q.id),/locked/);
});
test("quick add strips blank lines, preserves order and inherits canvas settings",()=>{
  const r=newDraft("a");r.activity.questions[0].maxPoints=3;r.activity.questions[0].canvas.height=450;
  const d=appendQuestionLines(r," First\r\n\nSecond  ");assert.deepEqual(d.activity.questions.map(q=>q.prompt),["First","Second"]);
  assert.ok(d.activity.questions.every(q=>q.maxPoints===3&&q.canvas.height===450));
  const e=appendQuestionLines(d,"Third");assert.equal(e.activity.questions.length,3);assert.equal(new Set(e.activity.questions.map(q=>q.id)).size,3);
  assert.throws(()=>appendQuestionLines({...r,activity:{...r.activity,status:"published"}},"x"),/locked/);
});
test("shortcuts require exact modifiers and ignore repeat and composition",()=>{
  const e={key:"Enter",ctrlKey:true,metaKey:false,altKey:false,shiftKey:false};
  assert.equal(markingShortcut(e),"saveNext");assert.equal(markingShortcut({...e,ctrlKey:false,metaKey:true}),"saveNext");
  assert.equal(markingShortcut({...e,repeat:true}),undefined);assert.equal(markingShortcut({...e,isComposing:true}),undefined);
  assert.equal(markingShortcut({...e,ctrlKey:false,altKey:true,shiftKey:true,key:"ArrowLeft"}),"previous");
  assert.equal(markingShortcut({...e,key:"ArrowRight"}),undefined);
});
test("bulk return targets selected complete submissions, zero counts, failures explicit",async()=>{
  const activity={id:"a",questions:[{id:"q1",maxPoints:2}]};
  const row=(id,status,marked)=>{const submission={id,activityId:"a",studentId:id,status,revision:2,answers:[]};return {name:id,submission,draft:marked?mergeQuestionMark(activity,{...submission,status:"submitted"},undefined,2,0,{questionId:"q1",points:0,feedback:"",annotations:[]}):undefined};};
  const a={activity,rows:[row("A","submitted",true),row("B","submitted",true),row("C","submitted",false),row("D","working",false)]};
  assert.deepEqual(readyToReturn(a).map(r=>r.name),["A","B"]);
  const calls=[];const port={release:async(...args)=>{calls.push(args[1]);if(args[1]==="B")throw Error("Stale");return {submission:{id:args[1]},release:{}};}};
  const r=await returnReady(a,port,["A","B","C","A"],"Feedback");
  assert.deepEqual(calls,["A","B"]);assert.equal(r.successes.length,1);assert.deepEqual(r.failures.map(f=>f.name),["C","B"]);
  calls.length=0;await returnReady(a,port,["A"],"");assert.deepEqual(calls,["A"]);
});
