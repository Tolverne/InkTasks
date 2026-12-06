import type { Actor, Activity, Answer, Classroom, Marking, Student, Submission, TeacherNotes } from "../domain/models.ts";

/** A session is bound to a signed-in actor. Production must authorize server-side via M365. */
export interface ClassroomPort {
  readonly actor: Actor;
  listClasses(): Promise<Classroom[]>;
  listStudents(classId: string): Promise<Student[]>;
  listActivities(classId: string): Promise<Activity[]>;
  createActivity(activity: Activity): Promise<Activity>;
  saveTeacherNotes(notes: TeacherNotes): Promise<void>;
  getTeacherNotes(activityId: string): Promise<TeacherNotes | undefined>;
  publish(activityId: string): Promise<Activity>;
  listSubmissions(activityId: string): Promise<Submission[]>;
  saveAnswers(submissionId: string, answers: Answer[], expectedRevision: number): Promise<Submission>;
  submit(submissionId: string, expectedRevision: number): Promise<Submission>;
  saveMarking(marking: Marking): Promise<void>;
  getMarking(submissionId: string): Promise<Marking | undefined>;
  returnWork(submissionId: string, expectedRevision: number): Promise<Submission>;
  requestRevision(submissionId: string, expectedRevision: number): Promise<Submission>;
}
/** Asset handling is independent of assignment data; upload policy and limits are M1 work. */
export interface AssetPort {
  putImage(activityId: string, image: Blob): Promise<string>;
  getImage(activityId: string, assetId: string): Promise<Blob>;
}
