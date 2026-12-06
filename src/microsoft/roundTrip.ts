import type {ActivityRecord} from "../authoring/drafts.ts";
import {validateImage} from "../authoring/drafts.ts";
import type {Activity,Answer,Submission,TeacherNotes,Marking,QuestionMark} from "../domain/models.ts";
import {validateActivity,totalPoints,saveAnswers,submit,awardedPoints} from "../domain/rules.ts";
import {releaseAttempt,undoTurnIn} from "../domain/releases.ts";
import type {ReleasedAttempt} from "../domain/releases.ts";
import {mergeQuestionMark} from "../marking/rules.ts";
import type {MarkingPort,MarkingRecord} from "../marking/port.ts";
import type {StudentPort,DemoStudentId} from "../student/port.ts";
import {demoStudents} from "../student/port.ts";
import {AssignmentWorkflow,newLink,MOCK_APP_BASE} from "./assignments.ts";
import {mockAssignmentService} from "./mockAssignments.ts";
import {mockRoundTripService} from "./mockRoundTrip.ts";
import type {RoundTripFault} from "./mockRoundTrip.ts";
import {jsonBlob,readJson,targetStatus} from "./education.ts";
import {GraphError} from "./graph.ts";
import type {FileStore,Action,AssignmentRef,EducationApi,StoredFile} from "./education.ts";

type Manifest={schemaVersion:1;ref:AssignmentRef;activity:Activity;assets:Record<string,string>};
type Head={submission:Submission;history:ReleasedAttempt[];pending?:{action:Action;next:Submission;release?:ReleasedAttempt}};
type Session={api:EducationApi;files:FileStore};
const safeId=(id:string)=>{if(!/^[A-Za-z0-9_-]{1,80}$/.test(id))throw Error("Invalid content identifier");return id;};
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
async function ensureFile(store:FileStore,folder:string,name:string,blob:Blob):Promise<StoredFile>{
 const current=await store.find(folder,name);
 if(!current)return store.put(folder,name,blob,null);
 const old=await store.read(current);
 const a=new Uint8Array(await old.arrayBuffer()),b=new Uint8Array(await blob.arrayBuffer());
 if(a.length!==b.length||a.some((v,i)=>v!==b[i]))throw Error("Immutable file differs: "+name);
 return current;
}
async function required<T>(store:FileStore,folder:string,name:string):Promise<T>{
 const f=await store.find(folder,name);if(!f)throw Error("Missing "+name);return readJson<T>(store,f);
}
const noteName="teacher-notes.json";
const draftName=(id:string)=>"mark-"+safeId(id)+".json";
const answerName="answers.json";
const releaseName=(s:Submission)=>"feedback-"+safeId(s.id)+"-"+s.revision+".json";

/** Mock-only coordinator; in-memory heads/journal deliberately not a production mapping or lock service. */
export async function createRoundTrip(record:ActivityRecord,classId:string,due:string){
 validateActivity(record.activity);
 const local=structuredClone(record),activity={...local.activity,classId,status:"published" as const,dueAt:new Date(due).toISOString()};
 for(const q of activity.questions)if(q.image){safeId(q.image.assetId);const b=local.images[q.image.assetId];if(!b||!q.image.alt.trim())throw Error("Missing image or description");validateImage(b);}
 const assignments=mockAssignmentService([{id:classId,name:"Mock classroom",role:"teacher"}]);
 const link=newLink(activity,classId,due),workflow=new AssignmentWorkflow(assignments.port,MOCK_APP_BASE,()=>{});
 const draft=await workflow.advance(link);
 const ref={classId,assignmentId:draft.id},service=mockRoundTripService(ref),teacher=service.session("teacher");
 const folder=await teacher.api.assignmentFolder(ref);
 const assets:Record<string,string>={};
 for(const q of activity.questions)if(q.image&&!Object.hasOwn(assets,q.image.assetId)){
  const b=local.images[q.image.assetId],name="image-"+safeId(q.image.assetId)+"."+(b.type==="image/png"?"png":b.type==="image/jpeg"?"jpg":"webp");
  const f=await ensureFile(teacher.files,folder,name,b);await teacher.api.attachFile(ref,undefined,name,f.url);assets[q.image.assetId]=name;
 }
 const manifest:Manifest={schemaVersion:1,ref,activity,assets};
 const file=await ensureFile(teacher.files,folder,"activity.json",jsonBlob(manifest));await teacher.api.attachFile(ref,undefined,file.name,file.url);
 await ensureFile(teacher.files,service.privateFolder,noteName,jsonBlob(local.notes));
 const published=await workflow.advance(link,true);
 const assigned=published.status==="assigned"?published:await workflow.refresh(link);
 if(assigned.status!=="assigned")throw Error("Assignment not yet assigned");
 service.activate();
 const heads=new Map<string,Head>();
 for(const n of await teacher.api.list(ref))heads.set(n.id,{submission:{schemaVersion:1,id:n.id,activityId:activity.id,studentId:n.studentId,status:"working",revision:0,answers:[]},history:[]});
 const locks=new Set<string>();
 async function exclusive<T>(id:string,fn:()=>Promise<T>):Promise<T>{
  if(locks.has(id))throw Error("Submission operation already running");locks.add(id);try{return await fn();}finally{locks.delete(id);}
 }
 function head(id:string){const h=heads.get(id);if(!h)throw Error("Submission unavailable");return h;}
 async function load(s:Session){
  const f=await s.api.assignmentFolder(ref),m=await required<Manifest>(s.files,f,"activity.json");
  if(!same(m.ref,ref)||m.activity.id!==activity.id||m.schemaVersion!==1)throw Error("Activity mapping mismatch");
  validateActivity(m.activity);
  const images:Record<string,Blob>={};
  for(const [id,name] of Object.entries(m.assets)){const item=await s.files.find(f,name);if(!item)throw Error("Missing diagram");const b=await s.files.read(item);validateImage(b);images[id]=b;}
  return {activity:m.activity,images};
 }
 async function readSubmission(s:Session,id:string){
  const h=head(id),n=await s.api.get(ref,id);
  if(n.studentId!==h.submission.studentId)throw Error("Recipient mismatch");
  if(h.pending&&n.status===targetStatus[h.pending.action]){
   const p=h.pending;h.submission=p.next;if(p.release)h.history.unshift(p.release);h.pending=undefined;
  }
  const status=h.submission.status==="revisionRequested"?"reassigned":h.submission.status;
  if(n.status!==status||h.pending)throw Error("Native transition not confirmed. Refresh or repeat the same action to reconcile.");
  if(n.folder){
   const f=await s.files.find(n.folder,answerName);
   if(f){const stored=await readJson<Submission>(s.files,f);
    if(stored.id!==id||stored.studentId!==n.studentId||stored.activityId!==activity.id||!same(stored.answers,h.submission.answers))throw Error("Answer snapshot mismatch; reconcile before continuing");}
  }
  return structuredClone(h.submission);
 }
 async function transition(s:Session,id:string,action:Action,next:Submission,release?:ReleasedAttempt){
  const h=head(id);
  if(h.pending){
   if(h.pending.action!==action)throw Error("Another transition is pending");
   return readSubmission(s,id);
  }
  h.pending={action,next,release};
  try{await s.api.action(ref,id,action);}
  catch(e){if(e instanceof GraphError&&[400,401,403,404,405,429].includes(e.status)){h.pending=undefined;throw e;}}
  return readSubmission(s,id);
 }
 async function markDraft(id:string){const f=await teacher.files.find(service.privateFolder,draftName(id));return {file:f,draft:f?await readJson<MarkingRecord>(teacher.files,f):undefined};}
 async function ensureAnswers(s:Session,sub:Submission){
  const folder=await s.api.submissionFolder(ref,sub.id);
  let f=await s.files.find(folder,answerName);
  if(!f)f=await s.files.put(folder,answerName,jsonBlob(sub),null);
  return {folder,file:f};
 }
 function student(id:DemoStudentId):StudentPort{
  const s=service.session(id);
  const own=(sid:string)=>{if(head(sid).submission.studentId!==id)throw Error("Submission unavailable");};
  return {
   async listAssigned(){
    const content=await load(s),rows=await s.api.list(ref);
    return Promise.all(rows.map(async n=>{
     own(n.id);const sub=await exclusive(n.id,()=>readSubmission(s,n.id));
     // Released history must be fetched through published feedback outcome and file ACL, not teacher memory.
     const outcomes=await s.api.outcomes(ref,n.id),history:ReleasedAttempt[]=[];
     for(const o of outcomes.filter(o=>o["@odata.type"]==="#microsoft.graph.educationFeedbackResourceOutcome"&&o.resourceStatus==="published")){
      const res=o.feedbackResource as Record<string,unknown>,entry=head(n.id).history.find(h=>releaseName(h.submission)===res.displayName);
      if(!entry)throw Error("Feedback mapping unavailable");
      const f:StoredFile={url:String(res.fileUrl),name:String(res.displayName),etag:feedbackEtags.get(String(res.fileUrl))??""};
      const data=await readJson<ReleasedAttempt>(s.files,f);
      if(data.submission.id!==sub.id||data.submission.studentId!==id||data.submission.revision>=sub.revision)throw Error("Feedback identity mismatch");
      history.push(data);
     }
     return {...content,submission:sub,...(history.length?{history:history.sort((a,b)=>b.submission.revision-a.submission.revision)}:{})};
    }));
   },
   async saveAnswers(sid,answers:Answer[],revision){own(sid);return exclusive(sid,async()=>{
    const sub=await readSubmission(s,sid),next=saveAnswers(activity,sub,answers,revision),f=await ensureAnswers(s,sub);
    await s.files.put(f.folder,answerName,jsonBlob(next),f.file.etag);head(sid).submission=next;return structuredClone(next);
   });},
   async submit(sid,revision){own(sid);return exclusive(sid,async()=>{
    const h=head(sid);if(h.pending){if(h.submission.revision!==revision||h.pending.action!=="submit")throw Error("Stale submission revision");return readSubmission(s,sid);}
    const sub=await readSubmission(s,sid),next=submit(sub,revision,new Date().toISOString()),f=await ensureAnswers(s,sub);
    await s.api.attachFile(ref,sid,answerName,f.file.url);
    return transition(s,sid,"submit",next);
   });},
   async undoSubmit(sid,revision){own(sid);return exclusive(sid,async()=>{
    const sub=await readSubmission(s,sid),d=(await markDraft(sid)).draft;
    return transition(s,sid,"unsubmit",undoTurnIn(sub,revision,d?.marking.submissionRevision===sub.revision));
   });}
  };
 }
 const feedbackEtags=new Map<string,string>();
 const marking:MarkingPort={
  async listActivities(){
   const content=await load(teacher),notes=await required<TeacherNotes>(teacher.files,service.privateFolder,noteName);
   const rows=await Promise.all((await teacher.api.list(ref)).map(async n=>{
    const sub=await exclusive(n.id,()=>readSubmission(teacher,n.id)),d=(await markDraft(n.id)).draft;
    return {submission:sub,name:demoStudents.find(s=>s.id===sub.studentId)?.name??sub.studentId,draft:d?.marking.submissionRevision===sub.revision?d:undefined,history:structuredClone(head(n.id).history)};
   }));
   return [{...content,notes,rows}];
  },
  async saveQuestion(activityId,id,revision,version,mark:QuestionMark){
   if(activityId!==activity.id)throw Error("Activity mismatch");
   return exclusive(id,async()=>{
    const sub=await readSubmission(teacher,id),{file,draft}=await markDraft(id),next=mergeQuestionMark(activity,sub,draft,revision,version,mark);
    await teacher.files.put(service.privateFolder,draftName(id),jsonBlob(next),file?.etag??null);return next;
   });
  },
  async release(activityId,id,revision,version,kind,message){
   if(activityId!==activity.id)throw Error("Activity mismatch");
   return exclusive(id,async()=>{
    const h=head(id),action=kind==="returned"?"return":"reassign";
    if(h.pending){
     const p=h.pending;if(p.action!==action||!p.release||p.release.submission.revision!==revision||p.release.message!==message.trim())throw Error("Different release pending");
     return {submission:await readSubmission(teacher,id),release:structuredClone(p.release)};
    }
    const sub=await readSubmission(teacher,id),stored=(await markDraft(id)).draft,draft=stored?.marking.submissionRevision===sub.revision?stored:undefined;
    if((draft?.version??0)!==version)throw Error("Stale marking draft");
    const result=releaseAttempt(activity,sub,draft?.marking,revision,kind,message,new Date().toISOString());
    const folder=await teacher.api.assignmentFolder(ref,true),name=releaseName(sub);
    // Preserve retry payload (timestamp) in a private journal; no changed feedback may overwrite staged data.
    const staged=await teacher.files.find(folder,name);
    let release=result.release;
    if(staged){
     const prior=await readJson<ReleasedAttempt>(teacher.files,staged);
     if(!same({...prior,releasedAt:release.releasedAt},release))throw Error("Feedback already staged with different content. Reconcile before changing.");
     release=prior;
    }
    const f=staged??await ensureFile(teacher.files,folder,name,jsonBlob(release));feedbackEtags.set(f.url,f.etag);
    await teacher.api.attachFeedback(ref,id,name,f.url);
    await teacher.api.setGrade(ref,id,kind==="returned"&&release.marking?awardedPoints(release.marking):undefined,message.trim());
    const updated=await transition(teacher,id,action,result.submission,release);
    return {submission:updated,release:structuredClone(release)};
   });
  }
 };
 async function gradebook(){return Promise.all((await teacher.api.list(ref)).map(async n=>{
  const outcomes=await teacher.api.outcomes(ref,n.id),points=outcomes.find(o=>o["@odata.type"]==="#microsoft.graph.educationPointsOutcome");
  const published=points?.publishedPoints as {points?:number}|undefined;
  return {name:demoStudents.find(s=>s.id===n.studentId)?.name??n.studentId,status:n.status,grade:n.status==="returned"?published?.points:undefined,max:totalPoints(activity)};
 }));}
 return {activity,ref,student,marking,gradebook,trace:service.trace,setFault(f:RoundTripFault){service.setFault(f);},service};
}
