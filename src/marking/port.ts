import type { Activity,Marking,QuestionMark,Submission,TeacherNotes } from "../domain/models.ts";

export interface MarkingRecord { marking:Marking; version:number; }
export interface MarkingRow { submission:Submission; name:string; draft?:MarkingRecord; }
export interface MarkingActivity {
  activity:Activity; images:Record<string,Blob>; notes:TeacherNotes; rows:MarkingRow[];
}
export interface MarkingPort {
  listActivities():Promise<MarkingActivity[]>;
  saveQuestion(activityId:string,submissionId:string,submissionRevision:number,expectedVersion:number,mark:QuestionMark):Promise<MarkingRecord>;
}
