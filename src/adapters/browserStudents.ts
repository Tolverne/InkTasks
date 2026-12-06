import type { ActivityRecord } from "../authoring/drafts.ts";
import type { Answer,Submission } from "../domain/models.ts";
import { saveAnswers,submit } from "../domain/rules.ts";
import { openDatabase,ACTIVITIES,SUBMISSIONS,MARKINGS,RELEASES } from "./browserLibrary.ts";
import { releasesFor,undoTurnIn } from "../domain/releases.ts";
import type { ReleasedAttempt } from "../domain/releases.ts";
import type { MarkingRecord } from "../marking/port.ts";
import { demoStudents } from "../student/port.ts";
import type { AssignedActivity,DemoStudentId,StudentPort } from "../student/port.ts";

function request<T>(r:IDBRequest<T>):Promise<T>{
  return new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error??Error("Storage request failed"));});
}
function complete(tx:IDBTransaction):Promise<void>{
  return new Promise((resolve,reject)=>{tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error??Error("Storage transaction aborted"));tx.onerror=()=>reject(tx.error??Error("Storage transaction failed"));});
}
/** Existing M1.1 seed records remain valid; separate submission store contains newer revisions. */
export function assignedFor(records:ActivityRecord[],updates:Submission[],studentId:DemoStudentId,history:ReleasedAttempt[]=[]):AssignedActivity[]{
  const latest=new Map(updates.map(s=>[s.id,s]));
  return records.flatMap(r=>{
    if(r.activity.status!=="published")return [];
    const seed=r.initialSubmissions.find(s=>s.studentId===studentId);
    if(!seed)return [];
    const s=latest.get(seed.id)??seed;
    if(s.studentId!==studentId||s.activityId!==r.activity.id)throw Error("Submission identity mismatch");
    const ids=new Set(r.activity.questions.flatMap(q=>q.image?[q.image.assetId]:[]));
    return [structuredClone({activity:r.activity,images:Object.fromEntries(Object.entries(r.images).filter(([id])=>ids.has(id))),submission:s,...(releasesFor(history,s).length?{history:releasesFor(history,s)}:{})})];
  });
}
/** Local simulation only. Actor selection is not authentication. */
export function browserStudent(studentId:DemoStudentId):StudentPort{
  if(!demoStudents.some(s=>s.id===studentId))throw Error("Unknown simulated student");
  async function listAssigned(){
    const db=await openDatabase();
    try{
      const tx=db.transaction([ACTIVITIES,SUBMISSIONS,RELEASES],"readonly");
      const done=complete(tx);
      const [records,updates,history]=await Promise.all([request<ActivityRecord[]>(tx.objectStore(ACTIVITIES).getAll()),request<Submission[]>(tx.objectStore(SUBMISSIONS).getAll()),request<ReleasedAttempt[]>(tx.objectStore(RELEASES).getAll()),done]);
      return assignedFor(records,updates,studentId,history).sort((a,b)=>a.activity.title.localeCompare(b.activity.title));
    }finally{db.close();}
  }
  // Read, validate revision and write in one read/write transaction, including across tabs.
  async function mutate(id:string,fn:(r:ActivityRecord,s:Submission,mark?:MarkingRecord)=>Submission):Promise<Submission>{
    const db=await openDatabase();
    try{
      const tx=db.transaction([ACTIVITIES,SUBMISSIONS,MARKINGS],"readwrite");
      const done=complete(tx);
      let next:Submission|undefined,problem:unknown;
      const records=tx.objectStore(ACTIVITIES).getAll();
      records.onsuccess=()=>{
        try{
          const r=(records.result as ActivityRecord[]).find(r=>r.activity.status==="published"&&r.initialSubmissions.some(s=>s.id===id&&s.studentId===studentId));
          if(!r)throw Error("Submission unavailable");
          const seed=r.initialSubmissions.find(s=>s.id===id&&s.studentId===studentId)!;
          const store=tx.objectStore(SUBMISSIONS),read=store.get(id);
          read.onsuccess=()=>{
            try{
              const s=(read.result as Submission|undefined)??seed;
              if(s.studentId!==studentId||s.activityId!==r.activity.id)throw Error("Submission unavailable");
              const mr=tx.objectStore(MARKINGS).get(id);
              mr.onsuccess=()=>{try{next=fn(r,s,mr.result as MarkingRecord|undefined);store.put(next);}catch(e){problem=e;tx.abort();}};
            }catch(e){problem=e;tx.abort();}
          };
        }catch(e){problem=e;tx.abort();}
      };
      try{await done;}catch(e){throw problem??e;}
      if(!next)throw Error("No submission saved");
      return structuredClone(next);
    }finally{db.close();}
  }
  return {listAssigned,
    saveAnswers:(id,answers,revision)=>mutate(id,(r,s)=>saveAnswers(r.activity,s,answers,revision)),
    undoSubmit:(id,revision)=>mutate(id,(_r,s,m)=>undoTurnIn(s,revision,!!m&&m.marking.submissionRevision===s.revision)),
    submit:(id,revision)=>mutate(id,(_r,s)=>submit(s,revision,new Date().toISOString()))};
}
