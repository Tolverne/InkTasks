import { useEffect,useState } from "react";
import type { Question,Stroke } from "../domain/models.ts";
import { totalPoints } from "../domain/rules.ts";
import { InkCanvas } from "../ink/InkCanvas.tsx";
import type { MarkingActivity,MarkingPort,MarkingRow } from "./port.ts";
import type { Cell,Order } from "./rules.ts";
import { currentDraft,firstCell,markable,nextCell,progress,questionMark,sameCell } from "./rules.ts";

const EMPTY:Stroke[]=[];
function Response({q,row,blob}:{q:Question;row:MarkingRow;blob?:Blob}){
  const [url,setUrl]=useState<string>();
  useEffect(()=>{if(!blob){setUrl(undefined);return;}const u=URL.createObjectURL(blob);setUrl(u);return()=>URL.revokeObjectURL(u);},[blob]);
  const strokes=row.submission.answers.find(a=>a.questionId===q.id)?.strokes??EMPTY;
  return <div className="mark-response"><p className="prompt">{q.prompt}</p>
    {q.image?.placement==="above"&&url&&<img className="question-image" src={url} alt={q.image.alt}/>}
    <InkCanvas settings={q.canvas} background={q.image?.placement==="background"&&url?{url,alt:q.image.alt}:undefined} compact initialStrokes={strokes} readOnly/>
    {!strokes.length&&<p className="muted">No handwriting submitted for this question.</p>}
  </div>;
}
function Matrix({a,selected,onSelect,disabled}:{a:MarkingActivity;selected:Cell|undefined;onSelect:(c:Cell)=>void;disabled:boolean}){
  return <div className="matrix-scroll"><table className="mark-matrix"><caption>Marking matrix — select a submitted response</caption>
    <thead><tr><th scope="col">Student</th>{a.activity.questions.map((q,i)=><th key={q.id} scope="col">Q{i+1}<small>/{q.maxPoints}</small></th>)}<th scope="col">Total<small>/{totalPoints(a.activity)}</small></th><th scope="col">Status</th></tr></thead>
    <tbody>{a.rows.map(row=>{
      const draft=currentDraft(row),count=a.activity.questions.filter(q=>questionMark(row,q.id)!==undefined).length;
      const total=draft?.marking.marks.reduce((n,m)=>n+m.points,0)??0;
      return <tr key={row.submission.id}><th scope="row">{row.name}</th>{a.activity.questions.map((q,i)=>{
        const mark=questionMark(row,q.id),cell={submissionId:row.submission.id,questionId:q.id};
        return <td key={q.id}><button className={mark?"cell-marked":""} disabled={disabled||!markable(row)} aria-pressed={!!selected&&sameCell(cell,selected)} aria-label={row.name+" question "+(i+1)+(mark?" marked "+mark.points+" out of "+q.maxPoints:markable(row)?" unmarked":" not submitted")} onClick={()=>onSelect(cell)}>{mark?mark.points:markable(row)?"—":"·"}</button></td>;
      })}<td>{count?total+(count<a.activity.questions.length?"*":""):"—"}</td><td>{markable(row)?count===a.activity.questions.length?"Marked":count?count+"/"+a.activity.questions.length+" marked":"To mark":row.submission.status==="working"?"Not submitted":row.submission.status==="returned"?"Returned":"Revision requested"}</td></tr>;
    })}</tbody></table><p className="muted">— Unmarked · 0 is a saved zero mark · * Partial total · · Not available</p></div>;
}
function ActivityMarking({initial,port,onBack,onBlock}:{initial:MarkingActivity;port:MarkingPort;onBack:()=>void;onBlock:(v:boolean)=>void}){
  const [a,setA]=useState(initial),[order,setOrder]=useState<Order>("question"),[selected,setSelected]=useState<Cell|undefined>(()=>firstCell(initial,"question"));
  const row=a.rows.find(r=>r.submission.id===selected?.submissionId),q=a.activity.questions.find(q=>q.id===selected?.questionId);
  const saved=row&&q?questionMark(row,q.id):undefined;
  const [points,setPoints]=useState(()=>saved?String(saved.points):""),[feedback,setFeedback]=useState(saved?.feedback??"");
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
  const dirty=points!==(saved?String(saved.points):"")||feedback!==(saved?.feedback??"");
  useEffect(()=>{onBlock(dirty||busy);return()=>onBlock(false);},[dirty,busy,onBlock]);
  useEffect(()=>{if(!dirty&&!busy)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue="";};window.addEventListener("beforeunload",warn);return()=>window.removeEventListener("beforeunload",warn);},[dirty,busy]);
  function select(c:Cell|undefined,data=a){
    const r=data.rows.find(r=>r.submission.id===c?.submissionId),m=r&&c?questionMark(r,c.questionId):undefined;
    setSelected(c);setPoints(m?String(m.points):"");setFeedback(m?.feedback??"");setError("");
  }
  function navigate(c:Cell|undefined){if(busy||!c)return;if(dirty&&!window.confirm("Discard unsaved mark and feedback?"))return;setNotice("");select(c);}
  async function save(advance:boolean){
    if(busy||!row||!q||!selected)return;
    if(points.trim()===""||!Number.isFinite(Number(points))||Number(points)<0||Number(points)>q.maxPoints){setError("Enter a mark from 0 to "+q.maxPoints+".");return;}
    setBusy(true);setError("");setNotice("");
    try{
      const result=await port.saveQuestion(a.activity.id,row.submission.id,row.submission.revision,currentDraft(row)?.version??0,{questionId:q.id,points:Number(points),feedback,annotations:saved?.annotations??[]});
      const next={...a,rows:a.rows.map(r=>r.submission.id===row.submission.id?{...r,draft:result}:r)};
      setA(next);
      const target=advance?nextCell(next,selected,order,1):undefined;
      select(target??selected,next);setNotice(advance&&!target?"Mark saved. End of marking order.":"Mark saved.");
    }catch(e){setError(String(e));}finally{setBusy(false);}
  }
  async function refresh(){
    if(busy||(dirty&&!window.confirm("Reload saved marks and discard unsaved changes?")))return;
    setBusy(true);setError("");setNotice("");
    try{const latest=(await port.listActivities()).find(x=>x.activity.id===a.activity.id);
      if(!latest)throw Error("Activity unavailable");
      setA(latest);const still=selected&&latest.rows.some(r=>r.submission.id===selected.submissionId&&markable(r))&&latest.activity.questions.some(q=>q.id===selected.questionId);
      select(still?selected:firstCell(latest,order),latest);
    }catch(e){setError(String(e));}finally{setBusy(false);}
  }
  const p=progress(a),prev=selected&&nextCell(a,selected,order,-1),next=selected&&nextCell(a,selected,order,1);
  return <section className="marking-workspace">
    <div className="section-heading"><button disabled={busy} onClick={()=>{if(!dirty||window.confirm("Discard unsaved mark and feedback?"))onBack();}}>← Activities to mark</button><button disabled={busy} onClick={()=>void refresh()}>Refresh submissions</button></div>
    <h2>{a.activity.title}</h2><p>{p.submitted}/{p.assigned} submitted · {p.marked}/{p.possible} questions marked · {p.complete}/{p.submitted} fully marked</p>
    <progress aria-label="Marking progress" max={p.possible||1} value={p.marked}/>
    <div className="toolbar" role="group" aria-label="Marking order"><button disabled={busy} aria-pressed={order==="question"} onClick={()=>setOrder("question")}>By question</button><button disabled={busy} aria-pressed={order==="student"} onClick={()=>setOrder("student")}>By student</button></div>
    <Matrix a={a} selected={selected} onSelect={navigate} disabled={busy}/>
    {error&&<p className="editor-error" role="alert">{error}</p>}
    {notice&&<p role="status">{notice}</p>}
    {row&&q&&selected?<div className="mark-detail">
      <div className="section-heading"><h3>{row.name} — Question {a.activity.questions.findIndex(x=>x.id===q.id)+1}</h3><span className="tag">{saved?"Marked":"Unmarked"}</span></div>
      <Response key={JSON.stringify([row.submission.id,row.submission.revision,q.id])} q={q} row={row} blob={q.image?a.images[q.image.assetId]:undefined}/>
      {a.notes.byQuestion[q.id]&&<div className="mark-guidance"><strong>Teacher-only marking guidance</strong><p className="prompt">{a.notes.byQuestion[q.id]}</p></div>}
      <div className="mark-inputs"><label>Mark (out of {q.maxPoints})<input type="number" min="0" max={q.maxPoints} step="any" value={points} disabled={busy} onChange={e=>{setPoints(e.target.value);setNotice("");}}/></label>
      <label>Question feedback<textarea rows={3} disabled={busy} value={feedback} onChange={e=>{setFeedback(e.target.value);setNotice("");}} placeholder="Optional feedback…"/></label></div>
      <div className="section-heading"><span className="muted" role="status">{busy?"Saving…":dirty?"Unsaved mark":saved?"Saved mark":"Not marked"}</span><button disabled={!dirty||busy} onClick={()=>select(selected)}>Discard changes</button></div>
      <div className="editor-footer"><button disabled={!prev||busy} onClick={()=>navigate(prev)}>Previous</button><button disabled={!next||busy} onClick={()=>navigate(next)}>Next without saving</button><button disabled={busy} onClick={()=>void save(false)}>Save mark</button><button className="primary" disabled={busy} onClick={()=>void save(true)}>{order==="question"?"Save & next student / question":"Save & next question / student"}</button></div>
    </div>:<p>No submitted responses yet. Switch to a student and submit an activity, then refresh.</p>}
    <p className="muted">Marks and feedback are private local drafts. Returning work and teacher ink annotations follow in later milestones.</p>
  </section>;
}
export function MarkingWorkspace({port,onBlock}:{port:MarkingPort;onBlock:(v:boolean)=>void}){
  const [rows,setRows]=useState<MarkingActivity[]>([]),[selected,setSelected]=useState<MarkingActivity|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(""),[epoch,setEpoch]=useState(0);
  useEffect(()=>{let alive=true;setLoading(true);setError("");port.listActivities().then(r=>{if(alive){setRows(r);setLoading(false);}},e=>{if(alive){setError(String(e));setLoading(false);}});return()=>{alive=false;};},[port,epoch]);
  if(selected)return <ActivityMarking key={selected.activity.id} initial={selected} port={port} onBlock={onBlock} onBack={()=>{onBlock(false);setSelected(null);setEpoch(v=>v+1);}}/>;
  return <section><div className="section-heading"><div><h2>Activities to mark</h2><p>Mark submitted work in your simulated classroom.</p></div><button disabled={loading} onClick={()=>setEpoch(v=>v+1)}>Refresh</button></div>
    {loading&&<p>Loading submissions…</p>}{error&&<p role="alert" className="editor-error">{error}</p>}
    {!loading&&!error&&!rows.length&&<p>No published activities. Create and publish one in the activity library.</p>}
    {!loading&&rows.map(a=>{const p=progress(a);return <div className="library-row" key={a.activity.id}><div className="student-row-title"><strong>{a.activity.title}</strong><span>{p.submitted}/{p.assigned} submitted · {p.marked}/{p.possible} questions marked</span></div><button className="primary" onClick={()=>setSelected(a)}>Open marking</button></div>;})}
  </section>;
}
