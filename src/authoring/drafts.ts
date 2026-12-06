import type { Activity,Question,TeacherNotes,Submission } from "../domain/models.ts";
import { validateActivity } from "../domain/rules.ts";
import { LocalClassroom,demoTeacher } from "../adapters/local.ts";

export interface ActivityRecord {
  activity:Activity;
  notes:TeacherNotes;
  images:Record<string,Blob>;
  initialSubmissions:Submission[];
  updatedAt:string;
}
export interface ActivityLibrary {
  list():Promise<ActivityRecord[]>;
  save(record:ActivityRecord):Promise<void>;
  remove(id:string):Promise<void>;
}
export const newQuestion=(id=crypto.randomUUID()):Question=>({id,prompt:"",maxPoints:1,canvas:{width:800,height:300,paper:"grid"}});
export function newDraft(id=crypto.randomUUID()):ActivityRecord {
  return {activity:{schemaVersion:1,id,classId:"demo-class",title:"",status:"draft",questions:[newQuestion()]},notes:{activityId:id,byQuestion:{}},images:{},initialSubmissions:[],updatedAt:new Date().toISOString()};
}
function assertDraft(r:ActivityRecord){if(r.activity.status!=="draft")throw Error("Published activities are locked. Duplicate to edit.");}
export function changeQuestion(r:ActivityRecord,id:string,patch:Partial<Omit<Question,"id">>):ActivityRecord {
  assertDraft(r);
  if(!r.activity.questions.some(q=>q.id===id))throw Error("Unknown question");
  return {...r,activity:{...r.activity,questions:r.activity.questions.map(q=>q.id===id?{...q,...patch}:q)}};
}
export function moveQuestion(r:ActivityRecord,id:string,direction:-1|1):ActivityRecord {
  assertDraft(r);const qs=[...r.activity.questions],i=qs.findIndex(q=>q.id===id),j=i+direction;
  if(i<0||j<0||j>=qs.length)return r;
  [qs[i],qs[j]]=[qs[j],qs[i]];
  return {...r,activity:{...r.activity,questions:qs}};
}
export function removeQuestion(r:ActivityRecord,id:string):ActivityRecord {
  assertDraft(r);
  return cleanRecord({...r,activity:{...r.activity,questions:r.activity.questions.filter(q=>q.id!==id)}});
}
export function cleanRecord(r:ActivityRecord):ActivityRecord {
  const ids=new Set(r.activity.questions.map(q=>q.id));
  const assets=new Set(r.activity.questions.flatMap(q=>q.image?[q.image.assetId]:[]));
  return {...r,notes:{activityId:r.activity.id,byQuestion:Object.fromEntries(Object.entries(r.notes.byQuestion).filter(([id])=>ids.has(id)))},images:Object.fromEntries(Object.entries(r.images).filter(([id])=>assets.has(id)))};
}
export function duplicateActivity(r:ActivityRecord):ActivityRecord {
  const id=crypto.randomUUID(),map=new Map(r.activity.questions.map(q=>[q.id,crypto.randomUUID()]));
  return cleanRecord({...structuredClone(r),activity:{...structuredClone(r.activity),id,title:r.activity.title+" (copy)",status:"draft",questions:r.activity.questions.map(q=>({...structuredClone(q),id:map.get(q.id)!}))},notes:{activityId:id,byQuestion:Object.fromEntries(Object.entries(r.notes.byQuestion).filter(([key])=>map.has(key)).map(([key,value])=>[map.get(key)!,value]))},initialSubmissions:[],updatedAt:new Date().toISOString()});
}
export const MAX_IMAGE_BYTES=5*1024*1024;
export function validateImage(blob:Blob):void {
  if(!["image/png","image/jpeg","image/webp"].includes(blob.type))throw Error("Choose a PNG, JPEG or WebP image.");
  if(!blob.size||blob.size>MAX_IMAGE_BYTES)throw Error("Image must be between 1 byte and 5 MB.");
}
export function attachImage(r:ActivityRecord,id:string,blob:Blob,assetId=crypto.randomUUID()):ActivityRecord {
  validateImage(blob);
  const q=r.activity.questions.find(q=>q.id===id);
  if(!q)throw Error("Question no longer exists.");
  return cleanRecord(changeQuestion({...r,images:{...r.images,[assetId]:blob}},id,{image:{assetId,alt:q.image?.alt??"",placement:q.image?.placement??"above"}}));
}
export function validateForPublish(r:ActivityRecord):void {
  assertDraft(r);validateActivity(r.activity);
  for(const q of r.activity.questions){
    if(q.image){
      const image=r.images[q.image.assetId];
      if(!image)throw Error("A question image is missing.");
      validateImage(image);
      if(!q.image.alt.trim())throw Error("Add a short description for every question image.");
    }
  }
}
/** Exercise the same classroom port as the M0.1 engine. Persist the resulting initial snapshot atomically in the library. */
export async function publishLocally(r:ActivityRecord):Promise<ActivityRecord>{
  validateForPublish(r);
  const teacher=new LocalClassroom().session(demoTeacher);
  await teacher.createActivity(r.activity);
  await teacher.saveTeacherNotes(r.notes);
  const activity=await teacher.publish(r.activity.id);
  return cleanRecord({...r,activity,initialSubmissions:await teacher.listSubmissions(activity.id),updatedAt:new Date().toISOString()});
}
/** Only student-visible fields and referenced image blobs enter preview. */
export function previewContent(r:ActivityRecord):{activity:Activity;images:Record<string,Blob>} {
  const clean=cleanRecord(r);
  return structuredClone({activity:clean.activity,images:clean.images});
}
