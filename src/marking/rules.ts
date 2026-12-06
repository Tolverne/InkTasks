import type { Activity,QuestionMark,Submission } from "../domain/models.ts";
import { validateMarking } from "../domain/rules.ts";
import type { MarkingActivity,MarkingRecord,MarkingRow } from "./port.ts";

export function currentDraft(row:MarkingRow):MarkingRecord|undefined{
  return row.submission.status==="submitted"&&row.draft?.marking.submissionId===row.submission.id&&row.draft.marking.submissionRevision===row.submission.revision?row.draft:undefined;
}
export function mergeQuestionMark(activity:Activity,sub:Submission,existing:MarkingRecord|undefined,revision:number,expectedVersion:number,mark:QuestionMark):MarkingRecord{
  if(sub.activityId!==activity.id)throw Error("Submission unavailable");
  if(sub.revision!==revision)throw Error("Stale submission revision. Refresh marking workspace.");
  const old=existing?.marking.submissionRevision===revision?existing:undefined;
  if((old?.version??0)!==expectedVersion)throw Error("Stale marking draft. Refresh before editing.");
  const next:MarkingRecord={version:(old?.version??0)+1,marking:{
    schemaVersion:1,submissionId:sub.id,submissionRevision:revision,
    marks:[...(old?.marking.marks??[]).filter(m=>m.questionId!==mark.questionId),structuredClone(mark)],
    overallFeedback:old?.marking.overallFeedback??""
  }};
  validateMarking(activity,sub,next.marking);
  return next;
}
export function questionMark(row:MarkingRow,qid:string):QuestionMark|undefined{
  const marking=row.submission.status==="returned"?row.history?.find(r=>r.kind==="returned"&&r.submission.revision===row.submission.revision-1)?.marking:currentDraft(row)?.marking;
  return marking?.marks.find(m=>m.questionId===qid);
}
export function markable(row:MarkingRow):boolean{return row.submission.status==="submitted";}
export function progress(a:MarkingActivity){
  const rows=a.rows.filter(r=>markable(r)||r.submission.status==="returned");
  return {submitted:rows.length,assigned:a.rows.length,marked:rows.reduce((n,r)=>n+a.activity.questions.filter(q=>questionMark(r,q.id)!==undefined).length,0),possible:rows.length*a.activity.questions.length,complete:rows.filter(r=>a.activity.questions.every(q=>questionMark(r,q.id)!==undefined)).length};
}
export interface Cell { submissionId:string; questionId:string; }
export type Order="question"|"student";
export function cells(a:MarkingActivity,order:Order):Cell[]{
  const rows=a.rows.filter(markable),qs=a.activity.questions;
  return order==="question"?qs.flatMap(q=>rows.map(r=>({submissionId:r.submission.id,questionId:q.id}))):rows.flatMap(r=>qs.map(q=>({submissionId:r.submission.id,questionId:q.id})));
}
export const sameCell=(a:Cell,b:Cell)=>a.submissionId===b.submissionId&&a.questionId===b.questionId;
export function nextCell(a:MarkingActivity,c:Cell,order:Order,direction:1|-1):Cell|undefined{
  const all=cells(a,order),i=all.findIndex(x=>sameCell(x,c));return i<0?undefined:all[i+direction];
}
export function firstCell(a:MarkingActivity,order:Order):Cell|undefined{
  const all=cells(a,order);
  return all.find(c=>!questionMark(a.rows.find(r=>r.submission.id===c.submissionId)!,c.questionId))??all[0];
}
