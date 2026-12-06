import {useEffect,useRef,useState} from "react";
import {browserLibrary} from "../adapters/browserLibrary.ts";
import type {Activity} from "../domain/models.ts";
import {totalPoints} from "../domain/rules.ts";
import {mockDiscovery} from "./mock.ts";
import {mockAssignmentService} from "./mockAssignments.ts";
import type {Fault} from "./mockAssignments.ts";
import {AssignmentWorkflow,MOCK_APP_BASE,newLink} from "./assignments.ts";
import type {Link,NativeAssignment} from "./assignments.ts";
import type {DiscoveredClass} from "./discovery.ts";
const sample:Activity={schemaVersion:1,id:"sample-native",classId:"demo-class",title:"Linear equations — native assignment test",status:"draft",questions:[{id:"q1",prompt:"Solve 3x+7=22",maxPoints:2,canvas:{width:800,height:300,paper:"grid"}}]};
const key=(c:string,a:string)=>JSON.stringify([c,a]);
const faults:Fault[]=["none","lost-create","lost-attach","denied-attach","lost-publish","publish-fails","throttled-create"];
function localDate(iso:string){const d=new Date(iso);return Number.isFinite(d.getTime())?new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16):"";}
export function AssignmentPanel(){
  const [classes,setClasses]=useState<DiscoveredClass[]>([]),[activities,setActivities]=useState<Activity[]>([sample]),[classId,setClassId]=useState(""),[activityId,setActivityId]=useState(sample.id),[due,setDue]=useState(""),[fault,setFault]=useState<Fault>("none"),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState(""),[rows,setRows]=useState<NativeAssignment[]>([]),[link,setLink]=useState<Link>();
  const service=useRef<ReturnType<typeof mockAssignmentService>|undefined>(undefined),workflow=useRef<AssignmentWorkflow|undefined>(undefined);
  const journal=useRef(new Map<string,Link>());
  const selected=activities.find(a=>a.id===activityId);
  useEffect(()=>{let alive=true;mockDiscovery("teacher").discover().then(d=>{if(!alive)return;const c=d.classes.filter(x=>x.role==="teacher");service.current=mockAssignmentService(c);workflow.current=new AssignmentWorkflow(service.current.port,MOCK_APP_BASE,l=>{journal.current.set(key(l.classId,l.activityId),l);setLink({...l});});setClasses(c);setClassId(c[0]?.id??"");}).catch(()=>{if(alive)setError("Mock discovery failed");});return()=>{alive=false;};},[]);
  async function reload(){try{const saved=await browserLibrary.list();setActivities([sample,...saved.map(r=>r.activity)]);}catch{setError("Cannot read local activity library");}}
  useEffect(()=>{void reload();},[]);
  function choose(c:string,a:string){
    setClassId(c);setActivityId(a);setRows([]);setError("");setNotice("");
    const l=journal.current.get(key(c,a));setLink(l?{...l}:undefined);
    setDue(localDate(l?.payload.dueDateTime??activities.find(x=>x.id===a)?.dueAt??""));
  }
  async function run(action:"draft"|"publish"|"refresh"|"list"){
    if(!service.current||!workflow.current||!selected||!classId||busy)return;
    setBusy(true);setError("");setNotice("");
    try{
      let l=journal.current.get(key(classId,activityId));
      if(action!=="list"){
        if(!l){
          if(action!=="draft")throw Error("Create a draft first");
          l=newLink(selected,classId,due?new Date(due).toISOString():"");
          journal.current.set(key(classId,activityId),l);setLink({...l});
        }
        service.current.setFault(fault);setFault("none");
        const a=action==="refresh"?await workflow.current.refresh(l):await workflow.current.advance(l,action==="publish");
        setNotice(a.status==="assigned"?"Assigned in simulation. Content storage and actual student launch are not implemented.":a.status==="published"?"Publish accepted; distribution pending. Refresh status.":a.status==="draft"?"Draft exists. "+(l.resourceId?"App attached.":"App not attached."):"Status: "+a.status);
      }
      setRows(await service.current.port.list(classId));
    }catch(e){setError(e instanceof Error?e.message:String(e));try{setRows(await service.current.port.list(classId));}catch{/* retain previous list */}}
    finally{setBusy(false);}
  }
  return <section className="discovery-panel">
    <div className="section-heading"><div><h2>Native assignment simulator</h2><p>Mock Graph only. No Microsoft assignments are created. The separate simulation resets when the page reloads.</p></div><span className="tag">M0.4a</span></div>
    <label>Class <select value={classId} disabled={busy} onChange={e=>choose(e.target.value,activityId)}>{classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
    <label>Activity <select value={activityId} disabled={busy} onChange={e=>choose(classId,e.target.value)}>{activities.map(a=><option key={a.id} value={a.id}>{a.title||"Untitled draft"}</option>)}</select></label><button disabled={busy} onClick={()=>void reload()}>Reload saved activities</button>
    {selected&&<p>{selected.questions.length} questions · {totalPoints(selected)} marks</p>}
    <label>Native due date <input type="datetime-local" value={due} disabled={busy||!!link} onChange={e=>setDue(e.target.value)}/></label>
    <label>Inject failure on next operation <select value={fault} disabled={busy} onChange={e=>setFault(e.target.value as Fault)}>{faults.map(f=><option key={f}>{f}</option>)}</select></label>
    <div className="toolbar"><button className="primary" disabled={busy||!classId||(!link&&!due)} onClick={()=>void run("draft")}>{link?"Resume / reconcile draft":"Create draft and attach app"}</button><button disabled={busy||!link?.resourceId||!!link.publishUncertain} onClick={()=>void run("publish")}>Publish mock assignment</button><button disabled={busy||!link?.assignmentId} onClick={()=>void run("refresh")}>Refresh status</button><button disabled={busy||!classId} onClick={()=>void run("list")}>List native assignments</button></div>
    {error&&<p className="editor-error" role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
    {link&&<div><p>Mapping: {link.activityId} → {link.assignmentId??"Not confirmed"}</p><p>App resource: {link.resourceId??"Not confirmed"}</p><p>Draft metadata is frozen for this operation. Duplicate the local activity to create a different assignment.</p></div>}
    {rows.map(a=><div key={a.id} className="library-row"><div className="student-row-title"><strong>{a.displayName}</strong><span>{a.maxPoints??"—"} marks · Due {new Date(a.dueDateTime).toLocaleString()} · {a.id}</span></div><span className="tag">{a.status==="published"?"Publishing":a.status}</span></div>)}
    <p className="muted">No questions, images, teacher notes or student ink are uploaded. M0.5a adds storage; M0.4b verifies actual app installation and launch.</p>
  </section>;
}
