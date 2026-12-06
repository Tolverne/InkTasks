import type { Activity, Answer, Marking, Stroke, Submission } from "./models.ts";

export function totalPoints(activity: Activity): number {
  return activity.questions.reduce((sum,q)=>sum+q.maxPoints,0);
}
export function validateActivity(activity: Activity): void {
  if (!activity.title.trim() || !activity.questions.length) throw Error("Title and questions required");
  const ids = new Set<string>();
  for (const q of activity.questions) {
    if (!q.id || ids.has(q.id) || (!q.prompt.trim() && !q.image)) throw Error("Invalid question");
    ids.add(q.id);
    if (!Number.isFinite(q.maxPoints) || q.maxPoints < 0) throw Error("Invalid maximum points");
    if (![q.canvas.width,q.canvas.height].every(n=>Number.isFinite(n)&&n>0)) throw Error("Invalid canvas");
  }
  if (activity.dueAt && !Number.isFinite(Date.parse(activity.dueAt))) throw Error("Invalid due date");
}
export function assertRevision(sub: Submission, expected: number): void {
  if (sub.revision !== expected) throw Error("Stale submission revision");
}
export function validateStrokes(strokes: Stroke[]): void {
  const ids = new Set<string>();
  for (const s of strokes) {
    if (!s.id || ids.has(s.id) || !["pen","eraser"].includes(s.tool) ||
        !/^#[0-9a-f]{6}$/i.test(s.color) || !Number.isFinite(s.width) ||
        s.width <= 0 || !s.points.length) throw Error("Invalid stroke");
    ids.add(s.id);
    for (const p of s.points) {
      if (![p.x,p.y,p.pressure].every(n=>Number.isFinite(n)&&n>=0&&n<=1))
        throw Error("Ink coordinates and pressure must be normalized");
    }
  }
}
export function saveAnswers(activity: Activity, sub: Submission, answers: Answer[], expected: number): Submission {
  assertRevision(sub,expected);
  if (sub.status !== "working" && sub.status !== "revisionRequested") throw Error("Submitted work is locked");
  const ids = new Set<string>();
  for (const a of answers) {
    if (ids.has(a.questionId) || !activity.questions.some(q=>q.id===a.questionId)) throw Error("Unknown or duplicate answer");
    ids.add(a.questionId);
    validateStrokes(a.strokes);
  }
  return {...sub, revision:sub.revision+1, answers:structuredClone(answers)};
}
export function submit(sub: Submission, expected: number, now: string): Submission {
  assertRevision(sub,expected);
  if (sub.status !== "working" && sub.status !== "revisionRequested") throw Error("Cannot submit in this state");
  return {...sub,status:"submitted",revision:sub.revision+1,submittedAt:now};
}
export function validateMarking(activity: Activity, sub: Submission, marking: Marking, complete=false): void {
  if (sub.status !== "submitted") throw Error("Only submitted work may be marked");
  if (marking.submissionId !== sub.id) throw Error("Wrong submission");
  assertRevision(sub,marking.submissionRevision);
  const ids = new Set<string>();
  for (const m of marking.marks) {
    const q = activity.questions.find(q=>q.id===m.questionId);
    if (!q || ids.has(m.questionId) || !Number.isFinite(m.points) || m.points<0 || m.points>q.maxPoints)
      throw Error("Invalid question mark");
    ids.add(m.questionId);
    validateStrokes(m.annotations);
  }
  if (complete && ids.size !== activity.questions.length) throw Error("Mark every question before returning");
}
export function awardedPoints(marking: Marking): number {
  return marking.marks.reduce((sum,m)=>sum+m.points,0);
}
