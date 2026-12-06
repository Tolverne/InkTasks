import type { ActivityRecord } from "./drafts.ts";
import { newQuestion } from "./drafts.ts";
export function duplicateQuestion(r:ActivityRecord,id:string,newId=crypto.randomUUID()):ActivityRecord{
  if(r.activity.status!=="draft")throw Error("Published activities are locked");
  const i=r.activity.questions.findIndex(q=>q.id===id);
  if(i<0||r.activity.questions.some(q=>q.id===newId))throw Error("Invalid question");
  const q={...structuredClone(r.activity.questions[i]),id:newId};
  const questions=[...r.activity.questions];questions.splice(i+1,0,q);
  const notes={...r.notes.byQuestion};
  if(Object.hasOwn(notes,id))notes[newId]=notes[id];
  return {...r,activity:{...r.activity,questions},notes:{...r.notes,byQuestion:notes}};
}
export function appendQuestionLines(r:ActivityRecord,text:string):ActivityRecord{
  if(r.activity.status!=="draft")throw Error("Published activities are locked");
  const lines=text.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  if(!lines.length)return r;
  const last=r.activity.questions.at(-1);
  const questions=lines.map(prompt=>({...newQuestion(),prompt,...(last?{canvas:structuredClone(last.canvas),maxPoints:Number.isFinite(last.maxPoints)?last.maxPoints:1}:{})}));
  // Replace only the pristine initial placeholder, never a question with notes/image.
  const existing=r.activity.questions.length===1&&last&&!last.prompt.trim()&&!last.image&&!r.notes.byQuestion[last.id]?[]:r.activity.questions;
  return {...r,activity:{...r.activity,questions:[...existing,...questions]}};
}
