import {useEffect,useMemo,useState} from "react";
import {browserLibrary} from "../adapters/browserLibrary.ts";
import {newDraft} from "../authoring/drafts.ts";
import type {ActivityRecord} from "../authoring/drafts.ts";
import {StudentWorkspace} from "../student/StudentWorkspace.tsx";
import {MarkingWorkspace} from "../marking/MarkingWorkspace.tsx";
import {demoStudents} from "../student/port.ts";
import type {DemoStudentId} from "../student/port.ts";
import {createRoundTrip} from "./roundTrip.ts";
import type {RoundTripFault} from "./mockRoundTrip.ts";
const faults:RoundTripFault[]=["none","save-conflict","lost-submit","lost-return","lost-reassign","grade-denied","pending-submit"];
function sample(){
 const r=newDraft("a00a0000-0000-4000-8000-000000000005");r.activity.title="Linear equations — round trip test";
 r.activity.questions[0].prompt="Solve 3x + 7 = 22.";r.activity.questions[0].maxPoints=2;
 r.notes.byQuestion[r.activity.questions[0].id]="One mark for rearrangement, one for x = 5.";
 return r;
}
type Trip=Awaited<ReturnType<typeof createRoundTrip>>;
export function RoundTripPanel(){
 const [records,setRecords]=useState<ActivityRecord[]>(()=>[sample()]),[selected,setSelected]=useState("a00a0000-0000-4000-8000-000000000005");
 const [trip,setTrip]=useState<Trip>(),[actor,setActor]=useState<"teacher"|DemoStudentId>("teacher");
 const [busy,setBusy]=useState(false),[blocked,setBlocked]=useState(false),[error,setError]=useState("");
 const [gradebook,setGradebook]=useState<Awaited<ReturnType<Trip["gradebook"]>>>([]),[trace,setTrace]=useState<string[]>([]);
 const [fault,setFault]=useState<RoundTripFault>("none");
 const port=useMemo(()=>trip&&actor!=="teacher"?trip.student(actor):undefined,[trip,actor]);
 async function reload(){try{const r=await browserLibrary.list();setRecords(prev=>[prev[0],...r.filter(x=>x.activity.id!==prev[0].activity.id)]);}catch{setError("Could not read saved activities");}}
 useEffect(()=>{void reload();},[]);
 async function start(){
  if(busy||trip)return;const r=records.find(r=>r.activity.id===selected);if(!r)return;
  setBusy(true);setError("");
  try{const due=r.activity.dueAt??new Date(Date.now()+7*86400000).toISOString();const t=await createRoundTrip(r,"class-math",due);setTrip(t);setGradebook(await t.gradebook());setTrace([...t.trace]);}
  catch(e){setError(String(e));}finally{setBusy(false);}
 }
 async function refresh(){
  if(!trip||busy)return;
  setBusy(true);setError("");
  try{setGradebook(await trip.gradebook());setTrace([...trip.trace]);}catch(e){setError(String(e));}finally{setBusy(false);}
 }
 return <div className="roundtrip">
 <section><h2>Microsoft 365 round-trip simulator</h2><p>All Graph requests and files are simulated in memory. No Microsoft network traffic, no real accounts. Reloading clears this separate simulation, not the standalone classroom library.</p>
 {!trip?<><label>Activity <select value={selected} disabled={busy} onChange={e=>setSelected(e.target.value)}>{records.map(r=><option value={r.activity.id} key={r.activity.id}>{r.activity.title||"Untitled draft"}</option>)}</select></label><div className="toolbar"><button disabled={busy} onClick={()=>void reload()}>Reload local activities</button><button className="primary" disabled={busy} onClick={()=>void start()}>{busy?"Preparing…":"Create, upload and assign mock activity"}</button></div><p>Uses the saved due date, or seven days from now when absent. Choose an activity with valid questions and diagram descriptions.</p></>:<>
 <p><strong>{trip.activity.title}</strong> · Native ID: {trip.ref.assignmentId} · Assigned in simulation</p>
 <label>Simulated identity <select disabled={blocked||busy} value={actor} onChange={e=>setActor(e.target.value as typeof actor)}><option value="teacher">Teacher</option>{demoStudents.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
 <label>Inject next matching failure <select disabled={busy||blocked} value={fault} onChange={e=>{const f=e.target.value as RoundTripFault;setFault(f);trip.setFault(f);}}>{faults.map(f=><option key={f}>{f}</option>)}</select></label><p className="muted">Faults are one-shot and consumed by the next matching request. Select none to clear.</p>
 <button disabled={blocked||busy} onClick={()=>{if(window.confirm("Discard this simulated Microsoft assignment and all its mock files?")){setTrip(undefined);setActor("teacher");setGradebook([]);setTrace([]);setFault("none");setError("");}}}>Reset round trip</button></>}
 {error&&<p role="alert" className="editor-error">{error}</p>}</section>
 {trip&&actor==="teacher"&&<><MarkingWorkspace port={trip.marking} onBlock={setBlocked}/><section><div className="section-heading"><h2>Simulated native gradebook</h2><button disabled={busy||blocked} onClick={()=>void refresh()}>Refresh Graph outcomes</button></div><table className="mark-matrix"><thead><tr><th>Student</th><th>Native status</th><th>Returned grade</th></tr></thead><tbody>{gradebook.map(r=><tr key={r.name}><th>{r.name}</th><td>{r.status}</td><td>{r.grade===undefined?"—":r.grade+"/"+r.max}</td></tr>)}</tbody></table><details><summary>Mock request trace (last 40)</summary><ol>{trace.slice(-40).map((line,i)=><li key={i}><code>{line}</code></li>)}</ol></details></section></>}
 {trip&&port&&<StudentWorkspace key={actor} port={port} name={demoStudents.find(s=>s.id===actor)!.name} onBlock={setBlocked}/>}
 </div>;
}
