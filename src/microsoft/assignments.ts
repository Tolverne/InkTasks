import type { Activity } from "../domain/models.ts";
import {totalPoints,validateActivity} from "../domain/rules.ts";
import type {DiscoveredClass} from "./discovery.ts";
import {GraphClient,GraphError} from "./graph.ts";

/** Candidate permission; live consent deliberately remains disabled until M0.4b. */
export const ASSIGNMENT_SCOPES=["EduAssignments.ReadWriteBasic"] as const;
export const TEAMS_APP_ID="a2d66118-77b9-4f81-8dc4-6e97b56cf330";
export const MOCK_APP_BASE="https://ink-tasks.example.invalid/";
export type NativeStatus="draft"|"published"|"assigned"|"scheduled"|"pending"|"inactive"|"unknown";
export interface NativeAssignment {id:string;classId:string;displayName:string;dueDateTime:string;status:NativeStatus;maxPoints?:number;instructions:string;}
export interface NativeResource {id:string;appId:string;embeddedUrl:string;webUrl:string;}
export interface AssignmentPayload {
  displayName:string;dueDateTime:string;languageTag:string;instructions:{contentType:"text";content:string};
  grading:{"@odata.type":"#microsoft.graph.educationAssignmentPointsGradeType";maxPoints:number};
  assignTo:{"@odata.type":"#microsoft.graph.educationAssignmentClassRecipient"};
  status:"draft";allowStudentsToAddResourcesToSubmission:boolean;
}
export interface ResourcePayload {distributeForStudentWork:false;resource:{"@odata.type":"#microsoft.graph.educationTeamsAppResource";displayName:string;appId:string;appIconWebUrl:string;teamsEmbeddedContentUrl:string;webUrl:string};}
export interface AssignmentPort {
  list(classId:string):Promise<NativeAssignment[]>;
  get(classId:string,id:string):Promise<NativeAssignment>;
  create(classId:string,payload:AssignmentPayload):Promise<NativeAssignment>;
  resources(classId:string,id:string):Promise<NativeResource[]>;
  attach(classId:string,id:string,payload:ResourcePayload):Promise<NativeResource>;
  publish(classId:string,id:string):Promise<void>;
}
const object=(v:unknown):Record<string,unknown>=>{if(!v||typeof v!=="object"||Array.isArray(v))throw Error("Unexpected assignment response");return v as Record<string,unknown>;};
function str(v:unknown){if(typeof v!=="string"||!v)throw Error("Missing Graph field");return v;}
function segment(id:string){if(!/^[a-zA-Z0-9_-]+$/.test(id))throw Error("Invalid Graph identifier");return encodeURIComponent(id);}
const collection=(c:string)=>"/education/classes/"+segment(c)+"/assignments";
const path=(c:string,id:string)=>collection(c)+"/"+segment(id);
function assignment(v:unknown,c:string):NativeAssignment{
  const a=object(v),status=str(a.status),grading=a.grading?object(a.grading):{};
  if(a.classId!==undefined&&a.classId!==c)throw Error("Assignment class mismatch");
  return {id:str(a.id),classId:c,displayName:str(a.displayName),dueDateTime:str(a.dueDateTime),status:(["draft","published","assigned","scheduled","pending","inactive"].includes(status)?status:"unknown") as NativeStatus,maxPoints:typeof grading.maxPoints==="number"?grading.maxPoints:undefined,instructions:a.instructions?String(object(a.instructions).content??""):""};
}
function resource(v:unknown):NativeResource|undefined{
  const a=object(v),r=object(a.resource);
  if(r["@odata.type"]!=="#microsoft.graph.educationTeamsAppResource"&&r["@odata.type"]!=="microsoft.graph.educationTeamsAppResource")return;
  return {id:str(a.id),appId:str(r.appId),embeddedUrl:str(r.teamsEmbeddedContentUrl),webUrl:str(r.webUrl)};
}
export function graphAssignments(graph:GraphClient,classes:readonly DiscoveredClass[]):AssignmentPort{
  const allowed=(id:string,write=false)=>{const c=classes.find(x=>x.id===id);if(!c||(write&&c.role!=="teacher"))throw Error("Teacher access required for assignment changes");};
  const scopes=ASSIGNMENT_SCOPES;
  return {
    async list(c){allowed(c);return (await graph.list(collection(c),scopes)).map(v=>assignment(v,c));},
    async get(c,id){allowed(c);const a=assignment(await graph.get(path(c,id),scopes),c);if(a.id!==id)throw Error("Assignment identity mismatch");return a;},
    async create(c,p){allowed(c,true);return assignment(await graph.post(collection(c),scopes,p),c);},
    async resources(c,id){allowed(c);return (await graph.list(path(c,id)+"/resources",scopes)).map(resource).filter((r):r is NativeResource=>!!r);},
    async attach(c,id,p){allowed(c,true);const r=resource(await graph.post(path(c,id)+"/resources",scopes,p));if(!r)throw Error("Missing Teams app resource");return r;},
    async publish(c,id){allowed(c,true);await graph.post(path(c,id)+"/publish",scopes);}
  };
}
export function assignmentPayload(a:Activity,due:string,operationId:string):AssignmentPayload{
  validateActivity(a);
  if(!Number.isFinite(Date.parse(due)))throw Error("Choose a valid due date for the native assignment");
  if(!/^[a-zA-Z0-9_-]+$/.test(operationId))throw Error("Invalid operation ID");
  const points=totalPoints(a);
  if(!Number.isFinite(points)||points<0||!Number.isFinite(Math.fround(points)))throw Error("Invalid total marks");
  return {displayName:a.title.trim(),dueDateTime:new Date(due).toISOString(),languageTag:"en-AU",
    instructions:{contentType:"text",content:"Open Ink Tasks to answer the questions.\nInk Tasks reference: "+operationId},
    grading:{"@odata.type":"#microsoft.graph.educationAssignmentPointsGradeType",maxPoints:points},
    assignTo:{"@odata.type":"#microsoft.graph.educationAssignmentClassRecipient"},status:"draft",allowStudentsToAddResourcesToSubmission:true};
}
export function resourcePayload(base:string,classId:string,assignmentId:string,activityId:string):ResourcePayload{
  const url=new URL(base);
  if(url.protocol!=="https:"||url.username||url.password||url.search||url.hash||!url.pathname.endsWith("/"))throw Error("An HTTPS app base URL ending in / is required");
  const launch=new URL(url);launch.searchParams.set("mode","assignment");launch.searchParams.set("classId",classId);launch.searchParams.set("assignmentId",assignmentId);launch.searchParams.set("activityId",activityId);
  return {distributeForStudentWork:false,resource:{"@odata.type":"#microsoft.graph.educationTeamsAppResource",displayName:"Open Ink Tasks",appId:TEAMS_APP_ID,appIconWebUrl:new URL("ink-icon.png",url).href,teamsEmbeddedContentUrl:launch.href,webUrl:launch.href}};
}
export interface Link {activityId:string;classId:string;operationId:string;payload:AssignmentPayload;assignmentId?:string;resourceId?:string;createUncertain?:boolean;attachUncertain?:boolean;publishUncertain?:boolean;}
export function newLink(a:Activity,c:string,due:string,operationId=crypto.randomUUID()):Link{return {activityId:a.id,classId:c,operationId,payload:assignmentPayload(a,due,operationId)};}
const definiteFailure=(e:unknown)=>e instanceof GraphError&&[400,401,403,404,405,422,429].includes(e.status);
/** In production persist each journal transition durably before I/O; mock uses in-memory journal. */
export class AssignmentWorkflow{
  private readonly port:AssignmentPort;
  private readonly base:string;
  private readonly save:(link:Link)=>void;
  private running=false;
  constructor(port:AssignmentPort,base:string,save:(link:Link)=>void){this.port=port;this.base=base;this.save=save;}
  async advance(link:Link,publish=false):Promise<NativeAssignment>{
    if(this.running)throw Error("Assignment operation already running");
    this.running=true;
    const update=(p:Partial<Link>)=>{Object.assign(link,p);this.save(structuredClone(link));};
    try{
      let a:NativeAssignment;
      if(!link.assignmentId){
        const matches=(await this.port.list(link.classId)).filter(a=>a.instructions.split(/\r?\n/).includes("Ink Tasks reference: "+link.operationId));
        if(matches.length>1)throw Error("Multiple matching drafts. Resolve manually; no new draft created.");
        if(matches.length===1){a=matches[0];update({assignmentId:a.id,createUncertain:false});}
        else{
          if(link.createUncertain)throw Error("Create outcome unknown. Refresh to reconcile; do not create another assignment.");
          update({createUncertain:true});
          try{a=await this.port.create(link.classId,link.payload);update({assignmentId:a.id,createUncertain:false});}
          catch(e){if(definiteFailure(e))update({createUncertain:false});throw e;}
        }
      }else a=await this.port.get(link.classId,link.assignmentId);
      const expected=resourcePayload(this.base,link.classId,a.id,link.activityId);
      const matches=(await this.port.resources(link.classId,a.id)).filter(r=>r.appId.toLowerCase()===TEAMS_APP_ID&&r.embeddedUrl===expected.resource.teamsEmbeddedContentUrl&&r.webUrl===expected.resource.webUrl);
      if(matches.length>1)throw Error("Duplicate app resources. Resolve manually.");
      if(matches.length===1)update({resourceId:matches[0].id,attachUncertain:false});
      else{
        if(a.status!=="draft"||link.resourceId)throw Error("Expected app resource missing; refresh or resolve manually");
        if(link.attachUncertain)throw Error("Attachment outcome unknown. Refresh to reconcile; do not attach again.");
        update({attachUncertain:true});
        try{
          const r=await this.port.attach(link.classId,a.id,expected);
          if(r.appId.toLowerCase()!==TEAMS_APP_ID||r.embeddedUrl!==expected.resource.teamsEmbeddedContentUrl||r.webUrl!==expected.resource.webUrl)throw Error("Unexpected app attachment");
          update({resourceId:r.id,attachUncertain:false});
        }catch(e){if(definiteFailure(e))update({attachUncertain:false});throw e;}
      }
      if(a.status==="draft"&&publish){
        if(link.publishUncertain)throw Error("Previous publish outcome unknown. Refresh status before retrying.");
        update({publishUncertain:true});
        try{await this.port.publish(link.classId,a.id);}
        catch(e){if(definiteFailure(e))update({publishUncertain:false});throw e;}
        a=await this.port.get(link.classId,a.id);
        if(a.status!=="draft")update({publishUncertain:false});
      }else if(a.status!=="draft")update({publishUncertain:false});
      return a;
    }finally{this.running=false;}
  }
  /** Explicit read-only reconciliation. Never automatically replay an uncertain POST. */
  async refresh(link:Link):Promise<NativeAssignment>{
    if(!link.assignmentId)throw Error("Use Resume to reconcile draft creation");
    const a=await this.port.get(link.classId,link.assignmentId);
    if(a.status!=="draft"&&link.publishUncertain){link.publishUncertain=false;this.save(structuredClone(link));}
    return a;
  }
}
