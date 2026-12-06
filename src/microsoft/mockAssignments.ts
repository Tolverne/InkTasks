import {GraphClient} from "./graph.ts";
import {graphAssignments,ASSIGNMENT_SCOPES,TEAMS_APP_ID} from "./assignments.ts";
import type {AssignmentPayload,ResourcePayload} from "./assignments.ts";
import type {DiscoveredClass} from "./discovery.ts";
export type Fault="none"|"lost-create"|"lost-attach"|"denied-attach"|"lost-publish"|"publish-fails"|"throttled-create";
type Entry=AssignmentPayload & {id:string;classId:string;status:string};
export function mockAssignmentService(classes:DiscoveredClass[]){
  const rows=new Map<string,Omit<Entry,"status">&{status:string}>(),resources=new Map<string,(ResourcePayload&{id:string})[]>();
  const installed=new Set(classes.filter(c=>c.role==="teacher").map(c=>c.id));
  let fault:Fault="none",counter=0;
  const pending=new Map<string,boolean>();
  const calls:{method:string;path:string}[]=[];
  const take=(f:Fault)=>{if(fault!==f)return false;fault="none";return true;};
  const transport:typeof fetch=async(input,init)=>{
    const u=new URL(String(input)),method=init?.method??"GET";calls.push({method,path:u.pathname});
    const json=(v:unknown,status=200)=>Response.json(v,{status});
    const error=(status:number)=>new Response(null,{status,...(status===429?{headers:{"Retry-After":"5"}}:{})});
    if(new Headers(init?.headers).get("Authorization")!=="Bearer mock-assignment-token")return error(401);
    const m=u.pathname.match(/^\/v1\.0\/education\/classes\/([^/]+)\/assignments(?:\/([^/]+))?(?:\/(resources|publish))?$/);
    if(!m)return error(404);
    const [,c,id,action]=m,role=classes.find(x=>x.id===c)?.role;
    if(!role||method==="POST"&&role!=="teacher")return error(403);
    if(!id){
      if(method==="GET")return json({value:[...rows.values()].filter(a=>a.classId===c&&(role==="teacher"||a.status==="assigned"))});
      if(take("throttled-create"))return error(429);
      const p=JSON.parse(String(init?.body)) as AssignmentPayload;
      if(!p.displayName||!Number.isFinite(Date.parse(p.dueDateTime))||p.status!=="draft"||p.grading["@odata.type"]!=="#microsoft.graph.educationAssignmentPointsGradeType"||p.assignTo["@odata.type"]!=="#microsoft.graph.educationAssignmentClassRecipient")return error(400);
      const a={...p,id:"native-"+ ++counter,classId:c};rows.set(a.id,a);
      if(take("lost-create"))throw Error("Simulated lost create response");
      return json(a,201);
    }
    const a=rows.get(id);if(!a||a.classId!==c||role!=="teacher"&&a.status!=="assigned")return error(404);
    if(action==="resources"){
      if(method==="GET")return json({value:resources.get(id)??[]});
      if(a.status!=="draft"||!installed.has(c)||take("denied-attach"))return error(403);
      const p=JSON.parse(String(init?.body)) as ResourcePayload;
      if(p.resource.appId!==TEAMS_APP_ID||p.resource["@odata.type"]!=="#microsoft.graph.educationTeamsAppResource")return error(400);
      const r={...p,id:"resource-"+ ++counter};resources.set(id,[...(resources.get(id)??[]),r]);
      if(take("lost-attach"))throw Error("Simulated lost attachment response");
      return json(r,201);
    }
    if(action==="publish"&&method==="POST"){
      if(a.status!=="draft"||!(resources.get(id)?.length))return error(400);
      a.status="published";pending.set(id,take("publish-fails"));
      if(take("lost-publish"))throw Error("Simulated lost publish response");
      return json(a);
    }
    if(!action&&method==="GET"){
      const snapshot={...a};
      if(pending.has(id)){a.status=pending.get(id)?"draft":"assigned";pending.delete(id);}
      return json(snapshot);
    }
    return error(405);
  };
  const client=new GraphClient(async scopes=>{if(scopes.some(s=>!ASSIGNMENT_SCOPES.some(x=>x===s)))throw Error("Unexpected scope");return "mock-assignment-token";},transport,true);
  return {port:graphAssignments(client,classes),calls,setFault(f:Fault){fault=f;},setInstalled(c:string,v:boolean){if(v)installed.add(c);else installed.delete(c);}};
}
