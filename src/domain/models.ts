/** Versioned, JSON-serializable records. IDs are opaque, not display names. */
export type Id = string;
export type Role = "teacher" | "student";
export interface Actor { id: Id; role: Role; }
export interface Classroom { id: Id; name: string; }
export interface Student { id: Id; name: string; }
export interface ImageRef {
  assetId: Id;
  alt: string;
  placement: "above" | "background";
}
export interface Question {
  id: Id;
  prompt: string;
  maxPoints: number;
  canvas: { width: number; height: number; paper: "blank" | "lined" | "grid" };
  image?: ImageRef;
}
export interface Activity {
  schemaVersion: 1;
  id: Id;
  classId: Id;
  title: string;
  dueAt?: string;
  questions: Question[];
  status: "draft" | "published";
}
export interface InkPoint { x: number; y: number; pressure: number; }
export interface Stroke {
  id: Id;
  tool: "pen" | "eraser";
  color: string;
  width: number;
  points: InkPoint[];
}
export interface Answer { questionId: Id; strokes: Stroke[]; }
export interface Submission {
  schemaVersion: 1;
  id: Id;
  activityId: Id;
  studentId: Id;
  revision: number;
  status: "working" | "submitted" | "returned" | "revisionRequested";
  answers: Answer[];
  submittedAt?: string;
}
export interface QuestionMark {
  questionId: Id;
  points: number;
  feedback: string;
  annotations: Stroke[];
}
export interface Marking {
  schemaVersion: 1;
  submissionId: Id;
  /** Submission revision on which these marks were based. */
  submissionRevision: number;
  marks: QuestionMark[];
  overallFeedback: string;
}
/** Never include teacher-only notes in an Activity response to a student. */
export interface TeacherNotes { activityId: Id; byQuestion: Record<Id,string>; }
