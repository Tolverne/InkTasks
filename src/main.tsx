import { useEffect,useMemo,useState } from "react";
import { createRoot } from "react-dom/client";
import { runDemo } from "./demo.ts";
import { StudentWorkspace } from "./student/StudentWorkspace.tsx";
import { demoStudents } from "./student/port.ts";
import type { DemoStudentId } from "./student/port.ts";
import { browserStudent } from "./adapters/browserStudents.ts";
import { MarkingWorkspace } from "./marking/MarkingWorkspace.tsx";
import { browserMarking } from "./adapters/browserMarking.ts";
import { ActivityEditor } from "./authoring/ActivityEditor.tsx";
import { browserLibrary } from "./adapters/browserLibrary.ts";
import { InkCanvas } from "./ink/InkCanvas.tsx";
import { connectHost } from "./teams/host.ts";
import type { HostState } from "./teams/host.ts";
import "./style.css";

function App(){
  const [host,setHost]=useState<HostState>();
  const [steps,setSteps]=useState<string[]>([]);
  const [error,setError]=useState("");
  const [actor,setActor]=useState<"teacher"|DemoStudentId>("teacher");
  const [blocked,setBlocked]=useState(false);
  const [teacherView,setTeacherView]=useState<"author"|"mark">("author");
  const port=useMemo(()=>actor==="teacher"?null:browserStudent(actor),[actor]);
  const config=new URLSearchParams(location.search).get("mode")==="config";
  useEffect(()=>connectHost(setHost),[]);
  useEffect(()=>{document.documentElement.dataset.theme=host?.theme??"default";},[host?.theme]);
  const label=!host?"Checking Teams connection…":host.kind==="teams"?"Teams SDK connected":host.kind==="browser"?"Standalone browser":"Teams connection unavailable";
  return <main><header><span>INK TASKS</span><small>M1.4–M1.5 · Feedback and revision</small></header>
    <div className="section-heading"><div><h1>{config?"Add Ink Tasks":"Handwritten classroom assignments"}</h1><p>Test version. Use synthetic work only — no school accounts or student submissions are accessed.</p></div><span className="tag" role="status">{label}</span></div>
    {config?<section><h2>Classroom tab setup</h2><p>{host?.configurationReady?"Ready. Select Save in Teams to add this test canvas to the channel.":!host?"Connecting to Teams…":"Open this configuration page from the Teams Add a tab dialog. If Save is unavailable, check your custom app policy and host connection."}</p></section>:<>
    <section className="identity-bar"><label>Simulated classroom identity <select value={actor} disabled={blocked} onChange={e=>setActor(e.target.value as typeof actor)}><option value="teacher">Teacher</option>{demoStudents.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label><span className="tag">Local test only</span></section>
    {actor==="teacher"&&<nav className="toolbar" aria-label="Teacher workspace"><button disabled={blocked} aria-pressed={teacherView==="author"} onClick={()=>setTeacherView("author")}>Activity library</button><button disabled={blocked} aria-pressed={teacherView==="mark"} onClick={()=>setTeacherView("mark")}>Mark work</button></nav>}
    <div hidden={actor!=="teacher"||teacherView!=="author"}><ActivityEditor library={browserLibrary}/></div>
    {actor==="teacher"&&teacherView==="mark"&&<MarkingWorkspace port={browserMarking} onBlock={setBlocked}/>}
    {port&&<StudentWorkspace key={actor} port={port} name={demoStudents.find(s=>s.id===actor)!.name} onBlock={setBlocked}/>}
    <details><summary>Handwriting test (M0.2)</summary><InkCanvas/></details>
    <details><summary>Run M0.1 local lifecycle test</summary><p>Simulates draft, publish, submit, mark and return. No native assignment is created.</p><button className="primary" onClick={async()=>{setError("");try{setSteps(await runDemo());}catch(e){setSteps([]);setError(String(e));}}}>Run local workflow</button><ol aria-live="polite">{steps.map(s=><li key={s}>{s}</li>)}</ol>{error&&<p role="alert">{error}</p>}</details>
    <footer>Ink Tasks M1.5 · Authentication and native assignments follow in M0.3–M0.5. <a href="./privacy.html">Privacy</a> · <a href="./terms.html">Terms</a></footer>
    </>}
  </main>;
}
createRoot(document.getElementById("root")!).render(<App/>);
