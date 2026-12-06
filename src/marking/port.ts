import type { Activity,Marking,QuestionMark,Submission,TeacherNotes } from "../domain/models.ts";

import type { ReleasedAttempt } from "../domain/releases.ts";

export interface MarkingRecord { marking:Marking; version:number; }
export interface MarkingRow { submission:Submission; name:string; draft?:MarkingRecord; history?:ReleasedAttempt[]; }
export interface MarkingActivity {
  activity:Activity; images:Record<string,Blob>; notes:TeacherNotes; rows:MarkingRow[];
}
export interface MarkingPort {
  listActivities():Promise<MarkingActivity[]>;
  release(activityId:string,submissionId:string,submissionRevision:number,expectedVersion:number,kind:ReleasedAttempt["kind"],message:string):Promise<{submission:Submission;release:ReleasedAttempt}>;
  saveQuestion(activityId:string,submissionId:string,submissionRevision:number,expectedVersion:number,mark:QuestionMark):Promise<MarkingRecord>;
}
