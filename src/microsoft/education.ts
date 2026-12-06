import {GraphClient,graphUrl,GraphError} from "./graph.ts";
export const EDU_SCOPES=["EduAssignments.ReadWrite"] as const;
export const FILE_SCOPES=["Files.ReadWrite"] as const;
export type NativeSubmissionStatus="working"|"submitted"|"returned"|"reassigned"|"unknown";
export interface NativeSubmission {id:string;studentId:string;status:NativeSubmissionStatus;folder?:string;}
export interface AssignmentRef {classId:string;assignmentId:string;}
export type Action="submit"|"unsubmit"|"return"|"reassign";
export const targetStatus:Record<Action,NativeSubmissionStatus>={submit:"submitted",unsubmit:"working",return:"returned",reassign:"reassigned"};
export function obj(v:unknown):Record<string,unknown>{if(!v||typeof v!=="object"||Array.isArray(v))throw Error("Malformed Graph response");return v as Record<string,unknown>;}
export function str(v:unknown):string{if(typeof v!=="string"||!v)throw Error("Missing Graph field");return v;}
export function segment(v:string){if(!/^[a-zA-Z0-9_!-]+$/.test(v))throw Error("Invalid identifier");return encodeURIComponent(v);}
export function assignmentPath(r:AssignmentRef){return "/education/classes/"+segment(r.classId)+"/assignments/"+segment(r.assignmentId);}
export function submissionPath(r:AssignmentRef,id:string){return assignmentPath(r)+"/submissions/"+segment(id);}
export function folderUrl(v:unknown):string{
 const u=graphUrl(str(v));if(!/^\/v1\.0\/drives\/[A-Za-z0-9_!%\-]+\/items\/[A-Za-z0-9_!%\-]+$/.test(u.pathname)||u.search)throw Error("Unexpected resource folder URL");return u.href;
}
function native(v:unknown):NativeSubmission{
 const a=obj(v),r=obj(a.recipient),status=str(a.status);
 if(r["@odata.type"]!=="#microsoft.graph.educationSubmissionIndividualRecipient")throw Error("Only individual submissions supported");
 return {id:str(a.id),studentId:str(r.userId),status:(["working","submitted","returned","reassigned"].includes(status)?status:"unknown") as NativeSubmissionStatus,folder:a.resourcesFolderUrl?folderUrl(a.resourcesFolderUrl):undefined};
}
const resourceBody=(name:string,fileUrl:string)=>({resource:{"@odata.type":"#microsoft.graph.educationFileResource",displayName:name,fileUrl:folderUrl(fileUrl)}});
export class EducationApi{
 private readonly graph:GraphClient;
 constructor(graph:GraphClient){this.graph=graph;}
 async list(r:AssignmentRef){return (await this.graph.list(assignmentPath(r)+"/submissions",EDU_SCOPES)).map(native);}
 async get(r:AssignmentRef,id:string){const n=native(await this.graph.get(submissionPath(r,id),EDU_SCOPES));if(n.id!==id)throw Error("Submission ID mismatch");return n;}
 async assignmentFolder(r:AssignmentRef,feedback=false){
  const p=assignmentPath(r),key=feedback?"feedbackResourcesFolderUrl":"resourcesFolderUrl";
  const a=obj(await this.graph.get(p,EDU_SCOPES));
  if(a[key])return folderUrl(a[key]);
  return folderUrl(obj(await this.graph.post(p+(feedback?"/setUpFeedbackResourcesFolder":"/setUpResourcesFolder"),EDU_SCOPES,{}))[key]);
 }
 async submissionFolder(r:AssignmentRef,id:string){
  const n=await this.get(r,id);if(n.folder)return n.folder;
  return folderUrl(obj(await this.graph.post(submissionPath(r,id)+"/setUpResourcesFolder",EDU_SCOPES,{})).resourcesFolderUrl);
 }
 async attachFile(r:AssignmentRef,id:string|undefined,name:string,url:string){
  const p=id?submissionPath(r,id):assignmentPath(r);
  const existing=(await this.graph.list(p+"/resources",EDU_SCOPES)).filter(v=>obj(obj(v).resource).fileUrl===url);
  if(existing.length>1)throw Error("Duplicate resource references");
  if(existing.length)return;
  // No automatic retry of an uncertain POST: caller reconciles through list.
  await this.graph.post(p+"/resources",EDU_SCOPES,{...resourceBody(name,url),...(id?{}:{distributeForStudentWork:false})});
 }
 async outcomes(r:AssignmentRef,id:string){return (await this.graph.list(submissionPath(r,id)+"/outcomes",EDU_SCOPES)).map(obj);}
 async setGrade(r:AssignmentRef,id:string,points:number|undefined,feedback:string){
  const rows=await this.outcomes(r,id),base=submissionPath(r,id)+"/outcomes/";
  const unique=(type:string)=>{const list=rows.filter(x=>x["@odata.type"]==="#microsoft.graph."+type);if(list.length!==1)throw Error("Expected exactly one "+type);return segment(str(list[0].id));};
  if(points!==undefined){
   if(!Number.isFinite(points)||points<0)throw Error("Invalid grade");
   await this.graph.patch(base+unique("educationPointsOutcome"),EDU_SCOPES,{"@odata.type":"#microsoft.graph.educationPointsOutcome",points:{"@odata.type":"#microsoft.graph.educationAssignmentPointsGrade",points}});
  }
  await this.graph.patch(base+unique("educationFeedbackOutcome"),EDU_SCOPES,{"@odata.type":"#microsoft.graph.educationFeedbackOutcome",feedback:{text:{contentType:"text",content:feedback}}});
 }
 async attachFeedback(r:AssignmentRef,id:string,name:string,url:string){
  const rows=(await this.outcomes(r,id)).filter(x=>x["@odata.type"]==="#microsoft.graph.educationFeedbackResourceOutcome"&&obj(x.feedbackResource).fileUrl===url);
  if(rows.length>1)throw Error("Duplicate feedback resources");if(rows.length)return;
  await this.graph.post(submissionPath(r,id)+"/outcomes",EDU_SCOPES,{"@odata.type":"#microsoft.graph.educationFeedbackResourceOutcome",feedbackResource:{"@odata.type":"#microsoft.graph.educationFileResource",displayName:name,fileUrl:folderUrl(url)}});
 }
 async action(r:AssignmentRef,id:string,action:Action){await this.graph.post(submissionPath(r,id)+"/"+action,EDU_SCOPES);}
}
export interface StoredFile {url:string;etag:string;name:string;}
export interface FileStore {
 find(folder:string,name:string):Promise<StoredFile|undefined>;
 read(file:StoredFile):Promise<Blob>;
 put(folder:string,name:string,blob:Blob,expected:string|null):Promise<StoredFile>;
}
const filename=(name:string)=>{if(!/^[a-zA-Z0-9_.-]{1,120}$/.test(name)||name==="."||name==="..")throw Error("Unsafe filename");return name;};
function fileMeta(v:unknown,folder:string):StoredFile{
 const x=obj(v),parent=new URL(folderUrl(folder)),drive=parent.pathname.split("/")[3];
 return {url:folderUrl(parent.origin+"/v1.0/drives/"+drive+"/items/"+segment(str(x.id))),etag:str(x.eTag),name:filename(str(x.name))};
}
/** Download capability is separate: Graph bearer tokens must never accompany preauthenticated file URLs. */
export type DownloadReader=(url:string)=>Promise<Blob>;
export function approvedDownloadReader(hosts:readonly string[],transport:typeof fetch=fetch):DownloadReader{
 return async url=>{const u=new URL(url);if(u.protocol!=="https:"||u.username||u.password||u.port||!hosts.includes(u.hostname))throw Error("Unapproved download host");
 const r=await transport(u.href,{method:"GET",credentials:"omit",redirect:"error",cache:"no-store",referrerPolicy:"no-referrer",signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw new GraphError(r.status);return r.blob();};
}
export function graphFiles(graph:GraphClient,download:DownloadReader):FileStore{
 return {
  async find(folder,name){const safe=folderUrl(folder);filename(name);const rows=(await graph.list(safe+"/children",FILE_SCOPES)).filter(v=>obj(v).name===name);if(rows.length>1)throw Error("Duplicate files");return rows.length?fileMeta(rows[0],safe):undefined;},
  async read(file){const x=obj(await graph.get(folderUrl(file.url)+"?$select=id,name,eTag,@microsoft.graph.downloadUrl",FILE_SCOPES));if(x.eTag!==file.etag)throw Error("Stale file revision");return download(str(x["@microsoft.graph.downloadUrl"]));},
  async put(folder,name,blob,expected){
   const safe=folderUrl(folder);filename(name);if(blob.size>20*1024*1024)throw Error("File exceeds 20 MB development limit");
   const current=await this.find(safe,name);
   if((current?.etag??null)!==expected)throw Error("Stale file revision");
   const path=current?current.url+"/content":safe+":/"+name+":/content?@microsoft.graph.conflictBehavior=fail";
   const result=fileMeta(await graph.putFile(path,FILE_SCOPES,blob,current?.etag),safe);
   if(result.name!==name)throw Error("File name mismatch");return result;
  }
 };
}
export const jsonBlob=(v:unknown)=>new Blob([JSON.stringify(v)],{type:"application/json"});
export async function readJson<T>(store:FileStore,file:StoredFile):Promise<T>{return JSON.parse(await (await store.read(file)).text()) as T;}
