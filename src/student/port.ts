import type { Activity,Answer,Submission } from "../domain/models.ts";

export const demoStudents = [
  {id:"student-a",name:"Student A"},
  {id:"student-b",name:"Student B"},
  {id:"student-c",name:"Student C"}
] as const;
export type DemoStudentId = typeof demoStudents[number]["id"];
export interface AssignedActivity {
  activity:Activity;
  images:Record<string,Blob>;
  submission:Submission;
}
/** Student-facing operations, independent of the browser database or Microsoft Graph. */
export interface StudentPort {
  listAssigned():Promise<AssignedActivity[]>;
  saveAnswers(id:string,answers:Answer[],expectedRevision:number):Promise<Submission>;
  submit(id:string,expectedRevision:number):Promise<Submission>;
}
