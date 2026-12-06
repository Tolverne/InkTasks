import {GraphClient} from "./graph.ts";
import {EducationApi,graphFiles,approvedDownloadReader,assignmentPath} from "./education.ts";
import type {AssignmentRef,Action,NativeSubmissionStatus} from "./education.ts";
import {demoStudents} from "../student/port.ts";
export type MockActor="teacher"|"student-a"|"student-b"|"student-c";
export type RoundTripFault="none"|"save-conflict"|"lost-submit"|"lost-return"|"lost-reassign"|"grade-denied"|"pending-submit";
type File={id:string;name:string;folder:string;blob:Blob;version:number};
type Resource={id:string;resource:Record<string,unknown>};
type Outcome={id:string;"@odata.type":string;[k:string]:unknown};
type Row={id:string;studentId:string;status:NativeSubmissionStatus;folder?:string;resources:Resource[];outcomes:Outcome[];pending?:NativeSubmissionStatus};
const ROOT="https://graph.microsoft.com/v1.0/drives/mock-drive/items/";
const url=(id:string)=>ROOT+id;
const type=(name:string)=>"#microsoft.graph."+name;
const etag=(f:File)=>'"'+f.version+'"';
/** In-memory synthetic Microsoft service. All authorization checks are server-side *in the mock*. */
export function mockRoundTripService(ref:AssignmentRef){
 const files=new Map<string,File>(),folders=new Set<string>(["private-teacher"]),assignmentResources:Resource[]=[];
 const rows:Row[]=demoStudents.map(s=>({id:"submission-"+s.id,studentId:s.id,status:"working",resources:[],outcomes:[{id:"points","@odata.type":type("educationPointsOutcome")},{id:"feedback","@odata.type":type("educationFeedbackOutcome")}]}));
 let assigned=false,contentFolder:string|undefined,feedbackFolder:string|undefined,seq=0,fault:RoundTripFault="none";
 const trace:string[]=[];
 const take=(f:RoundTripFault)=>{if(fault!==f)return false;fault="none";return true;};
 const json=(v:unknown,status=200)=>Response.json(v,{status});
 const err=(status:number)=>new Response(null,{status});
 const rowWire=(r:Row)=>({id:r.id,status:r.status,recipient:{"@odata.type":type("educationSubmissionIndividualRecipient"),userId:r.studentId},resourcesFolderUrl:r.folder?url(r.folder):null});
 const meta=(f:File)=>({id:f.id,name:f.name,eTag:etag(f),size:f.blob.size,"@microsoft.graph.downloadUrl":"https://mock-download.invalid/"+f.id});
 const visibleFeedback=(f:File,actor:MockActor)=>rows.some(r=>r.studentId===actor&&r.outcomes.some(o=>o["@odata.type"]===type("educationFeedbackResourceOutcome")&&o.resourceStatus==="published"&&(o.feedbackResource as Record<string,unknown>)?.fileUrl===url(f.id)));
 function canReadFile(f:File,actor:MockActor){
  if(actor==="teacher")return true;
  if(!assigned)return false;
  return f.folder===contentFolder||rows.some(r=>r.studentId===actor&&r.folder===f.folder)||visibleFeedback(f,actor);
 }
 function canList(folder:string,actor:MockActor){return actor==="teacher"||assigned&&(folder===contentFolder||rows.some(r=>r.studentId===actor&&r.folder===folder));}
 function canWrite(folder:string,actor:MockActor){
  if(actor==="teacher")return folder==="private-teacher"||folder===feedbackFolder||folder===contentFolder&&!assigned;
  return assigned&&rows.some(r=>r.studentId===actor&&r.folder===folder&&(r.status==="working"||r.status==="reassigned")&&!r.pending);
 }
 function session(actor:MockActor){
  const transport:typeof fetch=async(input,init)=>{
   const u=new URL(String(input)),m=init?.method??"GET",p=u.pathname,teacher=actor==="teacher";
   if(new Headers(init?.headers).get("Authorization")!=="Bearer mock-"+actor)return err(401);
   trace.push(actor+" "+m+" "+p);
   const body=()=>JSON.parse(String(init?.body)) as Record<string,unknown>;
   const base="/v1.0"+assignmentPath(ref);
   if(p===base&&m==="GET")return teacher||assigned?json({id:ref.assignmentId,status:assigned?"assigned":"draft",resourcesFolderUrl:contentFolder?url(contentFolder):null,feedbackResourcesFolderUrl:teacher&&feedbackFolder?url(feedbackFolder):null}):err(403);
   if(p===base+"/setUpResourcesFolder"&&m==="POST"){if(!teacher||assigned)return err(403);contentFolder="assignment-content";folders.add(contentFolder);return json({resourcesFolderUrl:url(contentFolder)});}
   if(p===base+"/setUpFeedbackResourcesFolder"&&m==="POST"){if(!teacher)return err(403);feedbackFolder="assignment-feedback";folders.add(feedbackFolder);return json({feedbackResourcesFolderUrl:url(feedbackFolder)});}
   if(p===base+"/resources"){
    if(m==="GET")return teacher||assigned?json({value:assignmentResources}):err(403);
    if(!teacher||assigned)return err(403);const r=body().resource as Record<string,unknown>;
    if(![...files.values()].some(f=>f.folder===contentFolder&&url(f.id)===r.fileUrl))return err(400);
    const result={id:"resource-"+ ++seq,resource:r};assignmentResources.push(result);return json(result,201);
   }
   if(p===base+"/submissions"&&m==="GET")return assigned?json({value:rows.filter(r=>teacher||r.studentId===actor).map(rowWire)}):err(403);
   if(p.startsWith(base+"/submissions/")){
    const parts=p.slice((base+"/submissions/").length).split("/"),r=rows.find(r=>r.id===parts[0]),action=parts[1];
    if(!assigned||!r||!teacher&&r.studentId!==actor)return err(403);
    if(!action&&m==="GET"){const result=rowWire(r);if(r.pending){r.status=r.pending;r.pending=undefined;}return json(result);}
    if(action==="setUpResourcesFolder"&&m==="POST"){if(teacher||!["working","reassigned"].includes(r.status))return err(403);r.folder="answers-"+r.studentId;folders.add(r.folder);return json(rowWire(r));}
    if(action==="resources"){
     if(m==="GET")return json({value:r.resources});
     if(teacher||!["working","reassigned"].includes(r.status))return err(403);
     const data=body().resource as Record<string,unknown>;if(![...files.values()].some(f=>f.folder===r.folder&&url(f.id)===data.fileUrl))return err(400);
     const result={id:"resource-"+ ++seq,resource:data};r.resources.push(result);return json(result,201);
    }
    if(action==="outcomes"){
     if(m==="GET")return json({value:teacher?r.outcomes:r.outcomes.flatMap(o=>{
       if(o["@odata.type"]===type("educationFeedbackResourceOutcome"))return o.resourceStatus==="published"?[o]:[];
       const {points,feedback,...rest}=o;return [{...rest,...(o.publishedPoints?{points:o.publishedPoints}:{}),...(o.publishedFeedback?{feedback:o.publishedFeedback}:{})}];
     })});
     if(!teacher||r.status!=="submitted"&&r.status!=="returned")return err(403);
     if(m==="PATCH"){
      if(take("grade-denied"))return err(403);
      const o=r.outcomes.find(o=>o.id===parts[2]);if(!o)return err(404);
      const b=body();if(b["@odata.type"]!==o["@odata.type"]||"publishedPoints" in b||"publishedFeedback" in b)return err(400);
      Object.assign(o,b);return json(o);
     }
     if(m==="POST"){
      const b=body(),fr=b.feedbackResource as Record<string,unknown>;
      if(b["@odata.type"]!==type("educationFeedbackResourceOutcome")||![...files.values()].some(f=>f.folder===feedbackFolder&&url(f.id)===fr.fileUrl))return err(400);
      const o={...b,id:"feedback-resource-"+ ++seq,"@odata.type":type("educationFeedbackResourceOutcome"),resourceStatus:"notPublished"};r.outcomes.push(o);return json(o,201);
     }
    }
    if(m==="POST"&&["submit","unsubmit","return","reassign"].includes(action)){
     if(r.pending)return err(409);
     const a=action as Action;
     if(a==="submit"&&(teacher||!["working","reassigned"].includes(r.status)||!r.resources.length))return err(403);
     if(a==="unsubmit"&&(teacher||r.status!=="submitted"))return err(403);
     if(a==="return"&&(!teacher||r.status!=="submitted"))return err(403);
     if(a==="reassign"&&(!teacher||!["submitted","returned"].includes(r.status)))return err(403);
     const next:NativeSubmissionStatus=a==="submit"?"submitted":a==="unsubmit"?"working":a==="return"?"returned":"reassigned";
     if(a==="submit"&&take("pending-submit")){r.pending=next;return json(rowWire(r));}
     r.status=next;
     if(a==="return"||a==="reassign"){
      for(const o of r.outcomes){if(o["@odata.type"]===type("educationFeedbackResourceOutcome"))o.resourceStatus="published";
       if(o.feedback)o.publishedFeedback=structuredClone(o.feedback);if(a==="return"&&o.points)o.publishedPoints=structuredClone(o.points);}
     }
     if((a==="submit"&&take("lost-submit"))||(a==="return"&&take("lost-return"))||(a==="reassign"&&take("lost-reassign")))throw Error("Simulated lost "+a+" response");
     return json(rowWire(r));
    }
    return err(405);
   }
   const d=p.match(/^\/v1\.0\/drives\/mock-drive\/items\/([^/:]+)(?::\/([^/]+):\/content|\/(children|content))?$/);
   if(!d)return err(404);
   const [,id,name,op]=d;
   if(op==="children"&&m==="GET"){if(!folders.has(id)||!canList(id,actor))return err(403);return json({value:[...files.values()].filter(f=>f.folder===id).map(meta)});}
   if(m==="PUT"){
    const b=init?.body;if(!(b instanceof Blob))return err(400);
    if(take("save-conflict"))return err(412);
    if(name){
     if(!folders.has(id)||!canWrite(id,actor))return err(403);
     if([...files.values()].some(f=>f.folder===id&&f.name===name))return err(409);
     const f={id:"file-"+ ++seq,name,folder:id,blob:b,version:1};files.set(f.id,f);return json(meta(f),201);
    }
    const f=files.get(id);if(op!=="content"||!f||!canWrite(f.folder,actor))return err(403);
    if(new Headers(init?.headers).get("If-Match")!==etag(f))return err(412);
    f.blob=b;f.version++;return json(meta(f));
   }
   const f=files.get(id);if(m==="GET"&&f&&canReadFile(f,actor))return json(meta(f));
   return err(403);
  };
  const download=approvedDownloadReader(["mock-download.invalid"],async(input,init)=>{
   if(new Headers(init?.headers).has("Authorization"))return err(400);
   const f=files.get(new URL(String(input)).pathname.slice(1));
   return f&&canReadFile(f,actor)?new Response(f.blob):err(403);
  });
  const graph=new GraphClient(async()=>"mock-"+actor,transport,true);
  return {api:new EducationApi(graph),files:graphFiles(graph,download)};
 }
 return {session,trace,privateFolder:url("private-teacher"),activate(){assigned=true;},setFault(f:RoundTripFault){fault=f;}};
}
