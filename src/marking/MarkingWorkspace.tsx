import { useEffect,useRef,useState } from "react";
import type { Question,Stroke } from "../domain/models.ts";
import { awardedPoints,totalPoints } from "../domain/rules.ts";
import { MathText } from "../math/MathText.tsx";
import { readyToReturn,returnReady } from "./bulk.ts";
import { markingShortcut } from "./shortcuts.ts";
import { InkCanvas } from "../ink/InkCanvas.tsx";
import type { MarkingActivity,MarkingPort,MarkingRow } from "./port.ts";
import type { ReleasedAttempt } from "../domain/releases.ts";
import type { Cell,Order } from "./rules.ts";
import { currentDraft,firstCell,markable,nextCell,progress,questionMark,sameCell } from "./rules.ts";

const EMPTY:Stroke[]=[];
function Response({q,row,blob,annotations=EMPTY,onChange,onDrawingChange,disabled=false,showOverlay=true}:{q:Question;row:MarkingRow;blob?:Blob;annotations?:Stroke[];onChange?:(strokes:Stroke[])=>void;onDrawingChange?:(v:boolean)=>void;disabled?:boolean;showOverlay?:boolean}){
  const [url,setUrl]=useState<string>();
  useEffect(()=>{if(!blob){setUrl(undefined);return;}const u=URL.createObjectURL(blob);setUrl(u);return()=>URL.revokeObjectURL(u);},[blob]);
  const strokes=row.submission.answers.find(a=>a.questionId===q.id)?.strokes??EMPTY;
  return <div className="mark-response"><MathText text={q.prompt}/>
    {q.image?.placement==="above"&&url&&<img className="question-image" src={url} alt={q.image.alt}/>}
    <InkCanvas settings={q.canvas} background={q.image?.placement==="background"&&url?{url,alt:q.image.alt}:undefined} compact baseStrokes={strokes} initialStrokes={annotations} annotationMode onChange={onChange} onDrawingChange={onDrawingChange} disabled={disabled} showOverlay={showOverlay} readOnly={!onChange}/>
    {!strokes.length&&<p className="muted">No handwriting submitted for this question.</p>}
  </div>;
}
function Matrix({a,selected,onSelect,disabled}:{a:MarkingActivity;selected:Cell|undefined;onSelect:(c:Cell)=>void;disabled:boolean}){
  return <div className="matrix-scroll"><table className="mark-matrix"><caption>Marking matrix — select a submitted response</caption>
    <thead><tr><th scope="col">Student</th>{a.activity.questions.map((q,i)=><th key={q.id} scope="col">Q{i+1}<small>/{q.maxPoints}</small></th>)}<th scope="col">Total<small>/{totalPoints(a.activity)}</small></th><th scope="col">Status</th></tr></thead>
    <tbody>{a.rows.map(row=>{
      const count=a.activity.questions.filter(q=>questionMark(row,q.id)!==undefined).length;
      const total=a.activity.questions.reduce((n,q)=>n+(questionMark(row,q.id)?.points??0),0);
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
  const [annotations,setAnnotations]=useState<Stroke[]>(saved?.annotations??EMPTY),[drawing,setDrawing]=useState(false),[showOverlay,setShowOverlay]=useState(true),[canvasEpoch,setCanvasEpoch]=useState(0);
  const [bulkIds,setBulkIds]=useState<string[]>([]),[bulkMessage,setBulkMessage]=useState("");
  const markInput=useRef<HTMLInputElement>(null);
  const ready=readyToReturn(a),selectedReady=ready.filter(r=>bulkIds.includes(r.submission.id));
  const [releaseId,setReleaseId]=useState(""),[releaseMessage,setReleaseMessage]=useState("");
  const releaseRow=a.rows.find(r=>r.submission.id===releaseId&&(markable(r)||r.submission.status==="returned"));
  const canReturn=!!releaseRow&&markable(releaseRow)&&a.activity.questions.every(q=>questionMark(releaseRow,q.id)!==undefined);
  const releaseDirty=!!releaseMessage.trim()||!!bulkMessage.trim();
  const dirty=points!==(saved?String(saved.points):"")||feedback!==(saved?.feedback??"")||JSON.stringify(annotations)!==JSON.stringify(saved?.annotations??EMPTY);
  useEffect(()=>{onBlock(dirty||busy||drawing||releaseDirty);return()=>onBlock(false);},[dirty,busy,drawing,releaseDirty,onBlock]);
  useEffect(()=>{if(!dirty&&!busy&&!drawing&&!releaseDirty)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue="";};window.addEventListener("beforeunload",warn);return()=>window.removeEventListener("beforeunload",warn);},[dirty,busy,drawing,releaseDirty]);
  function select(c:Cell|undefined,data=a){
    const r=data.rows.find(r=>r.submission.id===c?.submissionId),m=r&&c?questionMark(r,c.questionId):undefined;
    setSelected(c);setPoints(m?String(m.points):"");setFeedback(m?.feedback??"");setAnnotations(m?.annotations??EMPTY);setCanvasEpoch(v=>v+1);setShowOverlay(true);setError("");
  }
  function navigate(c:Cell|undefined){if(busy||drawing||!c)return;if(dirty&&!window.confirm("Discard unsaved mark, feedback and annotations?"))return;setNotice("");select(c);}
  async function save(advance:boolean){
    if(busy||drawing||!row||!q||!selected)return;
    if(points.trim()===""||!Number.isFinite(Number(points))||Number(points)<0||Number(points)>q.maxPoints){setError("Enter a mark from 0 to "+q.maxPoints+".");return;}
    setBusy(true);setError("");setNotice("");
    try{
      const result=await port.saveQuestion(a.activity.id,row.submission.id,row.submission.revision,currentDraft(row)?.version??0,{questionId:q.id,points:Number(points),feedback,annotations});
      const next={...a,rows:a.rows.map(r=>r.submission.id===row.submission.id?{...r,draft:result}:r)};
      setA(next);
      const target=advance?nextCell(next,selected,order,1):undefined;
      select(target??selected,next);setNotice(advance&&!target?"Mark saved. End of marking order.":"Mark saved.");
    }catch(e){setError(String(e));}finally{setBusy(false);}
  }
  async function refresh(){
    if(busy||drawing||((dirty||releaseDirty)&&!window.confirm("Reload saved marks and discard unsaved changes?")))return;
    setBusy(true);setError("");setNotice("");
    try{const latest=(await port.listActivities()).find(x=>x.activity.id===a.activity.id);
      if(!latest)throw Error("Activity unavailable");
      setA(latest);setReleaseId("");setReleaseMessage("");setBulkIds([]);setBulkMessage("");const still=selected&&latest.rows.some(r=>r.submission.id===selected.submissionId&&markable(r))&&latest.activity.questions.some(q=>q.id===selected.questionId);
      select(still?selected:firstCell(latest,order),latest);
    }catch(e){setError(String(e));}finally{setBusy(false);}
  }
  async function release(kind:ReleasedAttempt["kind"]){
    if(!releaseRow||busy||drawing||dirty||bulkMessage.trim())return;
    if(kind==="returned"&&!canReturn){setError("Mark every question before returning.");return;}
    if(kind==="revisionRequested"&&!releaseMessage.trim()){setError("Enter revision instructions.");return;}
    const action=kind==="returned"?"Return marks and feedback to ":"Request revision from ";
    if(!window.confirm(action+releaseRow.name+"? "+(kind==="revisionRequested"?"Saved feedback and annotations for this attempt will be released; work reopens.":"This releases the final marks and annotations.")))return;
    setBusy(true);setError("");setNotice("");
    try{
      const result=await port.release(a.activity.id,releaseRow.submission.id,releaseRow.submission.revision,currentDraft(releaseRow)?.version??0,kind,releaseMessage);
      const next={...a,rows:a.rows.map(r=>r.submission.id===releaseRow.submission.id?{...r,submission:result.submission,draft:undefined,history:[result.release,...(r.history??[])]}:r)};
      setA(next);select(selected&&next.rows.some(r=>r.submission.id===selected.submissionId&&markable(r))?selected:firstCell(next,order),next);
      setReleaseId("");setReleaseMessage("");setNotice(kind==="returned"?"Work returned to "+releaseRow.name+".":"Revision requested from "+releaseRow.name+".");
    }catch(e){setError(String(e));}finally{setBusy(false);}
  }
  async function bulkReturn(){
    if(busy||drawing||dirty||releaseMessage.trim()||!selectedReady.length)return;
    if(!window.confirm("Return final grades to "+selectedReady.map(r=>r.name).join(", ")+"? This releases saved marks and annotations."))return;
    setBusy(true);setError("");setNotice("");
    try{
      const result=await returnReady(a,port,selectedReady.map(r=>r.submission.id),bulkMessage);
      const updates=new Map(result.successes.map(x=>[x.submission.id,x]));
      const next={...a,rows:a.rows.map(r=>{const x=updates.get(r.submission.id);return x?{...r,submission:x.submission,draft:undefined,history:[x.release,...(r.history??[])]}:r;})};
      setA(next);setBulkIds(ids=>ids.filter(id=>!updates.has(id)));
      if(!result.failures.length)setBulkMessage("");
      select(selected&&next.rows.some(r=>r.submission.id===selected.submissionId&&markable(r))?selected:firstCell(next,order),next);
      setNotice(result.successes.length+" returned; "+result.failures.length+" failed.");
      if(result.failures.length)setError(result.failures.map(f=>f.name+": "+f.message).join("; ")+". Refresh before retrying.");
    }catch(e){setError(String(e));}finally{setBusy(false);}
  }
  const p=progress(a),prev=selected&&nextCell(a,selected,order,-1),next=selected&&nextCell(a,selected,order,1);
  return <section className="marking-workspace">
    <div className="section-heading"><button disabled={busy||drawing} onClick={()=>{if((!dirty&&!releaseDirty)||window.confirm("Discard unsaved mark, annotations or release message?"))onBack();}}>← Activities to mark</button><button disabled={busy} onClick={()=>void refresh()}>Refresh submissions</button></div>
    <h2>{a.activity.title}</h2><p>{p.submitted}/{p.assigned} submitted · {p.marked}/{p.possible} questions marked · {p.complete}/{p.submitted} fully marked</p>
    <progress aria-label="Marking progress" max={p.possible||1} value={p.marked}/>
    <div className="toolbar" role="group" aria-label="Marking order"><button disabled={busy} aria-pressed={order==="question"} onClick={()=>setOrder("question")}>By question</button><button disabled={busy} aria-pressed={order==="student"} onClick={()=>setOrder("student")}>By student</button></div>
    <Matrix a={a} selected={selected} onSelect={navigate} disabled={busy}/>
    {error&&<p className="editor-error" role="alert">{error}</p>}
    {notice&&<p role="status">{notice}</p>}
    {row&&q&&selected?<div className="mark-detail" onKeyDown={e=>{const action=markingShortcut(e);if(!action||busy||drawing)return;e.preventDefault();if(action==="saveNext")void save(true);else navigate(action==="previous"?prev:next);}}>
      <p className="shortcut-hint">Ctrl/⌘ + Enter: save & next · Alt + Shift + ←/→: previous/next (unsaved changes prompt)</p>
      <div className="section-heading"><h3>{row.name} — Question {a.activity.questions.findIndex(x=>x.id===q.id)+1}</h3><span className="tag">{saved?"Marked":"Unmarked"}</span></div>
      <div className="toolbar"><label><input type="checkbox" checked={showOverlay} disabled={busy||drawing} onChange={e=>setShowOverlay(e.target.checked)}/> Show teacher ink</label><span className="muted">Student ink is protected; erasing affects teacher ink only.</span></div>
      <Response key={JSON.stringify([row.submission.id,row.submission.revision,q.id,canvasEpoch])} q={q} row={row} blob={q.image?a.images[q.image.assetId]:undefined} annotations={annotations} onChange={setAnnotations} onDrawingChange={setDrawing} disabled={busy||!showOverlay} showOverlay={showOverlay}/>
      {a.notes.byQuestion[q.id]&&<div className="mark-guidance"><strong>Teacher-only marking guidance</strong><MathText text={a.notes.byQuestion[q.id]}/></div>}
      <div className="mark-inputs"><div><label>Mark (out of {q.maxPoints})<input ref={markInput} type="number" min="0" max={q.maxPoints} step="any" value={points} disabled={busy} onChange={e=>{setPoints(e.target.value);setNotice("");}}/></label><div className="quick-marks"><button disabled={busy||drawing} onClick={()=>{setPoints("0");markInput.current?.focus();}}>Zero</button><button disabled={busy||drawing} onClick={()=>{setPoints(String(q.maxPoints));markInput.current?.focus();}}>Full marks</button></div></div>
      <label>Question feedback<textarea rows={3} disabled={busy} value={feedback} onChange={e=>{setFeedback(e.target.value);setNotice("");}} placeholder="Optional feedback…"/></label></div>
      <div className="section-heading"><span className="muted" role="status">{busy?"Saving…":dirty?"Unsaved mark":saved?"Saved mark":"Not marked"}</span><button disabled={!dirty||busy||drawing} onClick={()=>select(selected)}>Discard changes</button></div>
      <div className="editor-footer"><button disabled={!prev||busy||drawing} onClick={()=>navigate(prev)}>Previous</button><button disabled={!next||busy||drawing} onClick={()=>navigate(next)}>Next without saving</button><button disabled={busy} onClick={()=>void save(false)}>Save mark</button><button className="primary" disabled={busy} onClick={()=>void save(true)}>{order==="question"?"Save & next student / question":"Save & next question / student"}</button></div>
    </div>:<p>No submitted responses yet. Switch to a student and submit an activity, then refresh.</p>}
    <div className="release-controls">
      <h3>Bulk return</h3><p className="muted">{ready.length} fully marked and ready. Only selected, fully marked submissions can be returned.</p>
      {!!ready.length&&<><div className="question-actions"><button disabled={busy||drawing||dirty} onClick={()=>setBulkIds(ready.map(r=>r.submission.id))}>Select all ready</button><button disabled={busy||drawing} onClick={()=>setBulkIds([])}>Clear selection</button></div><div className="bulk-list">{ready.map(r=><label key={r.submission.id}><input type="checkbox" checked={bulkIds.includes(r.submission.id)} disabled={busy||drawing||dirty} onChange={e=>setBulkIds(ids=>e.target.checked?[...ids,r.submission.id]:ids.filter(id=>id!==r.submission.id))}/> {r.name} · {r.draft?.marking.marks.reduce((n,m)=>n+m.points,0)}/{totalPoints(a.activity)}</label>)}</div><label>Shared overall feedback (optional)<textarea rows={2} value={bulkMessage} disabled={busy||drawing||dirty} onChange={e=>setBulkMessage(e.target.value)}/></label><div className="question-actions"><button className="primary" disabled={busy||drawing||dirty||!!releaseMessage.trim()||!selectedReady.length} onClick={()=>void bulkReturn()}>Return {selectedReady.length} selected</button><button disabled={busy||drawing} onClick={()=>{setBulkIds([]);setBulkMessage("");}}>Cancel bulk return</button></div></>}
      <p className="muted">Each return is saved separately; any failures are reported without hiding successful returns.</p>
    </div>
    <div className="release-controls">
      <h3>Return work or request revision</h3>
      <p className="muted">Save all intended marks and annotations first. Returning requires a mark for every question. Revision requests may release partial feedback without a final grade.</p>
      <label>Student <select value={releaseId} disabled={busy||drawing||dirty} onChange={e=>{if(!releaseMessage.trim()||window.confirm("Discard this unsent message?")){setReleaseId(e.target.value);setReleaseMessage("");}}}><option value="">Select student</option>{a.rows.filter(r=>markable(r)||r.submission.status==="returned").map(r=><option key={r.submission.id} value={r.submission.id}>{r.name} ({r.submission.status==="returned"?"Returned":a.activity.questions.every(q=>questionMark(r,q.id)!==undefined)?"Ready to return":"Submitted"})</option>)}</select></label>
      {releaseRow&&<><label>Overall feedback / revision instructions<textarea rows={3} value={releaseMessage} disabled={busy||drawing||dirty} onChange={e=>setReleaseMessage(e.target.value)} placeholder="Optional overall feedback; required for revision request"/></label>
      <div className="question-actions"><button className="primary" disabled={busy||drawing||dirty||!!bulkMessage.trim()||!canReturn} onClick={()=>void release("returned")}>Return work</button><button disabled={busy||drawing||dirty||!!bulkMessage.trim()||!releaseMessage.trim()} onClick={()=>void release("revisionRequested")}>Request revision</button><button disabled={busy||drawing} onClick={()=>{setReleaseId("");setReleaseMessage("");}}>Cancel</button></div></>}
      {a.rows.filter(r=>r.history?.length).map(r=><details key={r.submission.id} className="attempt-history"><summary>{r.name} — released attempt history</summary>{r.history!.map(h=><details key={h.id}><summary>{h.kind==="returned"?"Returned":"Revision requested"} · {new Date(h.releasedAt).toLocaleString()}{h.kind==="returned"&&h.marking?" · "+awardedPoints(h.marking)+"/"+totalPoints(a.activity):""}</summary><p className="prompt">{h.message}</p>{a.activity.questions.map(q=>{const m=h.marking?.marks.find(m=>m.questionId===q.id);return <div key={q.id}><Response q={q} row={{...r,submission:h.submission}} blob={q.image?a.images[q.image.assetId]:undefined} annotations={m?.annotations}/>{m&&<p className="prompt">{m.points}/{q.maxPoints} · {m.feedback}</p>}</div>;})}</details>)}</details>)}
    </div>
    <p className="muted">Local simulation: only explicitly released feedback appears in the student workspace. No Teams grade is changed.</p>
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
