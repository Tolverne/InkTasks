import type { Activity,Marking,Submission } from "./models.ts";
import { assertRevision,validateMarking } from "./rules.ts";

export interface ReleasedAttempt {
  id:string;
  kind:"returned"|"revisionRequested";
  /** Immutable snapshot before the status transition, including original student ink. */
  submission:Submission;
  marking?:Marking;
  message:string;
  releasedAt:string;
}
export function releaseAttempt(activity:Activity,sub:Submission,marking:Marking|undefined,revision:number,kind:ReleasedAttempt["kind"],message:string,now:string):{submission:Submission;release:ReleasedAttempt}{
  assertRevision(sub,revision);
  if(sub.activityId!==activity.id)throw Error("Submission unavailable");
  if(kind==="returned"){
    if(!marking)throw Error("Mark every question before returning");
    validateMarking(activity,sub,marking,true);
  }else{
    if(sub.status!=="submitted"&&sub.status!=="returned")throw Error("Only submitted or returned work may be reassigned");
    if(!message.trim())throw Error("Enter revision instructions");
    if(marking)validateMarking(activity,sub,marking);
  }
  const release:ReleasedAttempt={id:JSON.stringify([sub.id,revision]),kind,submission:structuredClone(sub),marking:marking?{...structuredClone(marking),overallFeedback:message.trim()}:undefined,message:message.trim(),releasedAt:now};
  return {submission:{...structuredClone(sub),status:kind,revision:sub.revision+1,...(kind==="revisionRequested"?{submittedAt:undefined}:{})},release};
}
export function undoTurnIn(sub:Submission,revision:number,hasMarks:boolean):Submission{
  assertRevision(sub,revision);
  if(sub.status!=="submitted")throw Error("Only submitted work can be unsubmitted");
  if(hasMarks)throw Error("Marking has started. Ask your teacher to request revision.");
  return {...structuredClone(sub),status:"working",revision:sub.revision+1,submittedAt:undefined};
}
export function releasesFor(history:ReleasedAttempt[],sub:Submission):ReleasedAttempt[]{
  return history.filter(r=>r.submission.id===sub.id&&r.submission.activityId===sub.activityId&&r.submission.studentId===sub.studentId&&r.submission.revision<sub.revision).sort((a,b)=>b.submission.revision-a.submission.revision);
}
