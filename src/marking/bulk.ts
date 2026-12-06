import type { MarkingActivity,MarkingPort,MarkingRow } from "./port.ts";
import type { ReleasedAttempt } from "../domain/releases.ts";
import type { Submission } from "../domain/models.ts";
import { currentDraft,markable,questionMark } from "./rules.ts";
export function readyToReturn(a:MarkingActivity):MarkingRow[]{
  return a.rows.filter(r=>markable(r)&&a.activity.questions.length>0&&a.activity.questions.every(q=>questionMark(r,q.id)!==undefined));
}
export interface BulkResult { successes:{submission:Submission;release:ReleasedAttempt}[]; failures:{name:string;message:string}[]; }
/** Each release has its own transaction, so report partial success honestly. */
export async function returnReady(a:MarkingActivity,port:Pick<MarkingPort,"release">,ids:string[],message:string):Promise<BulkResult>{
  const selected=new Set(ids),ready=readyToReturn(a).filter(r=>selected.has(r.submission.id));
  const result:BulkResult={successes:[],failures:[]};
  for(const id of selected)if(!ready.some(r=>r.submission.id===id))result.failures.push({name:a.rows.find(r=>r.submission.id===id)?.name??id,message:"Not ready to return"});
  for(const r of ready){
    try{result.successes.push(await port.release(a.activity.id,r.submission.id,r.submission.revision,currentDraft(r)!.version,"returned",message));}
    catch(e){result.failures.push({name:r.name,message:String(e)});}
  }
  return result;
}
