import type { ActivityRecord } from "../authoring/drafts.ts";
import type { QuestionMark,Submission } from "../domain/models.ts";
import { openDatabase,ACTIVITIES,SUBMISSIONS,MARKINGS } from "./browserLibrary.ts";
import { demoStudents } from "../student/port.ts";
import type { MarkingActivity,MarkingPort,MarkingRecord } from "../marking/port.ts";
import { mergeQuestionMark } from "../marking/rules.ts";

function request<T>(r:IDBRequest<T>):Promise<T>{
  return new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error??Error("Storage request failed"));});
}
function complete(tx:IDBTransaction):Promise<void>{
  return new Promise((resolve,reject)=>{tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error??Error("Storage transaction aborted"));tx.onerror=()=>reject(tx.error??Error("Storage transaction failed"));});
}
export function assembleMarkingActivities(records:ActivityRecord[],updates:Submission[],marks:MarkingRecord[]):MarkingActivity[]{
  const latest=new Map(updates.map(s=>[s.id,s])),drafts=new Map(marks.map(m=>[m.marking.submissionId,m]));
  return records.filter(r=>r.activity.status==="published").map(r=>({
    activity:r.activity,images:r.images,notes:r.notes,
    rows:r.initialSubmissions.map(seed=>{
      const submission=latest.get(seed.id)??seed;
      if(submission.studentId!==seed.studentId||submission.activityId!==r.activity.id)throw Error("Submission identity mismatch");
      return {submission,name:demoStudents.find(s=>s.id===seed.studentId)?.name??seed.studentId,draft:drafts.get(seed.id)};
    })
  }));
}
/** Synthetic teacher adapter. Access controls must be enforced by M365 in production. */
export const browserMarking:MarkingPort={
  async listActivities(){
    const db=await openDatabase();
    try{
      const tx=db.transaction([ACTIVITIES,SUBMISSIONS,MARKINGS],"readonly"),done=complete(tx);
      const [records,updates,marks]=await Promise.all([request<ActivityRecord[]>(tx.objectStore(ACTIVITIES).getAll()),request<Submission[]>(tx.objectStore(SUBMISSIONS).getAll()),request<MarkingRecord[]>(tx.objectStore(MARKINGS).getAll()),done]);
      return structuredClone(assembleMarkingActivities(records,updates,marks)).sort((a,b)=>a.activity.title.localeCompare(b.activity.title));
    }finally{db.close();}
  },
  async saveQuestion(activityId:string,submissionId:string,revision:number,expectedVersion:number,mark:QuestionMark){
    const db=await openDatabase();
    try{
      const tx=db.transaction([ACTIVITIES,SUBMISSIONS,MARKINGS],"readwrite"),done=complete(tx);
      let next:MarkingRecord|undefined,problem:unknown;
      const ar=tx.objectStore(ACTIVITIES).get(activityId);
      ar.onsuccess=()=>{
        try{
          const r=ar.result as ActivityRecord|undefined;
          const seed=r?.initialSubmissions.find(s=>s.id===submissionId);
          if(!r||r.activity.status!=="published"||!seed)throw Error("Submission unavailable");
          const sr=tx.objectStore(SUBMISSIONS).get(submissionId);
          sr.onsuccess=()=>{
            try{
              const sub=(sr.result as Submission|undefined)??seed;
              if(sub.activityId!==activityId||sub.studentId!==seed.studentId||sub.id!==submissionId)throw Error("Submission unavailable");
              const store=tx.objectStore(MARKINGS),mr=store.get(submissionId);
              mr.onsuccess=()=>{
                try{
                  next=mergeQuestionMark(r.activity,sub,mr.result as MarkingRecord|undefined,revision,expectedVersion,mark);
                  store.put(next);
                }catch(e){problem=e;tx.abort();}
              };
            }catch(e){problem=e;tx.abort();}
          };
        }catch(e){problem=e;tx.abort();}
      };
      try{await done;}catch(e){throw problem??e;}
      if(!next)throw Error("Mark was not saved");
      return structuredClone(next);
    }finally{db.close();}
  }
};
