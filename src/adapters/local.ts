import type { Activity, Actor, Answer, Marking, Submission, TeacherNotes } from "../domain/models.ts";
import { assertRevision, saveAnswers, submit, validateActivity, validateMarking } from "../domain/rules.ts";
import type { ClassroomPort } from "../ports/classroom.ts";

const classroom = {id:"demo-class",name:"Demo Mathematics"};
const students = [{id:"student-a",name:"Student A"},{id:"student-b",name:"Student B"},{id:"student-c",name:"Student C"}];
export const demoTeacher: Actor = {id:"demo-teacher",role:"teacher"};
/** Synthetic, in-memory only. Never use as a production authorization boundary. */
export class LocalClassroom {
  private activities = new Map<string,Activity>();
  private submissions = new Map<string,Submission>();
  private marking = new Map<string,Marking>();
  private notes = new Map<string,TeacherNotes>();
  private readonly now: ()=>string;
  constructor(now: ()=>string = ()=>new Date().toISOString()) { this.now = now; }
  session(actor: Actor): ClassroomPort {
    if (!(actor.role==="teacher" && actor.id===demoTeacher.id) &&
        !(actor.role==="student" && students.some(s=>s.id===actor.id))) throw Error("Unknown demo actor");
    actor = structuredClone(actor);
    const teacher = ()=>{if(actor.role!=="teacher") throw Error("Teacher required");};
    const student = ()=>{if(actor.role!=="student") throw Error("Student required");};
    const classCheck = (id:string)=>{if(id!==classroom.id) throw Error("Unknown classroom");};
    const activity = (id:string)=>{
      const a=this.activities.get(id);
      if(!a || (actor.role==="student" && a.status!=="published")) throw Error("Activity unavailable");
      return a;
    };
    const submission = (id:string)=>{
      const s=this.submissions.get(id);
      if(!s || (actor.role==="student" && s.studentId!==actor.id)) throw Error("Submission unavailable");
      return s;
    };
    const copy = <T>(value:T):T=>structuredClone(value);
    return {
      actor:copy(actor),
      listClasses:async()=>[copy(classroom)],
      listStudents:async id=>{teacher();classCheck(id);return copy(students);},
      listActivities:async id=>{classCheck(id);return copy([...this.activities.values()].filter(a=>actor.role==="teacher"||a.status==="published"));},
      createActivity:async a=>{
        teacher();classCheck(a.classId);validateActivity(a);
        if(!a.id || a.schemaVersion!==1 || a.status!=="draft" || this.activities.has(a.id)) throw Error("Invalid draft");
        this.activities.set(a.id,copy(a));return copy(a);
      },
      saveTeacherNotes:async n=>{teacher();activity(n.activityId);this.notes.set(n.activityId,copy(n));},
      getTeacherNotes:async id=>{teacher();activity(id);return copy(this.notes.get(id));},
      publish:async id=>{
        teacher();const a=activity(id);
        if(a.status!=="draft") throw Error("Already published");
        const published:Activity={...a,status:"published"};
        this.activities.set(id,published);
        for(const s of students){
          const sub:Submission={schemaVersion:1,id:JSON.stringify([id,s.id]),activityId:id,studentId:s.id,revision:0,status:"working",answers:[]};
          this.submissions.set(sub.id,sub);
        }
        return copy(published);
      },
      listSubmissions:async id=>{
        activity(id);return copy([...this.submissions.values()].filter(s=>s.activityId===id&&(actor.role==="teacher"||s.studentId===actor.id)));
      },
      saveAnswers:async (id,answers:Answer[],rev)=>{
        student();const s=submission(id);const next=saveAnswers(activity(s.activityId),s,answers,rev);
        this.submissions.set(id,next);return copy(next);
      },
      submit:async(id,rev)=>{
        student();const s=submission(id);const next=submit(s,rev,this.now());
        this.submissions.set(id,next);return copy(next);
      },
      saveMarking:async m=>{
        teacher();const s=submission(m.submissionId);
        validateMarking(activity(s.activityId),s,m);this.marking.set(s.id,copy(m));
      },
      getMarking:async id=>{
        const s=submission(id);
        if(actor.role==="student" && s.status!=="returned") return undefined;
        return copy(this.marking.get(id));
      },
      returnWork:async(id,rev)=>{
        teacher();const s=submission(id);assertRevision(s,rev);
        const m=this.marking.get(id);if(!m) throw Error("No marking");
        validateMarking(activity(s.activityId),s,m,true);
        const next:Submission={...s,status:"returned",revision:s.revision+1};
        this.submissions.set(id,next);return copy(next);
      },
      requestRevision:async(id,rev)=>{
        teacher();const s=submission(id);assertRevision(s,rev);
        if(s.status!=="submitted" && s.status!=="returned") throw Error("Cannot request revision");
        const next:Submission={...s,status:"revisionRequested",revision:s.revision+1};
        this.marking.delete(id);this.submissions.set(id,next);return copy(next);
      }
    };
  }
}
