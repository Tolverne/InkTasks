import { useEffect,useRef,useState } from "react";
import type { ChangeEvent,ClipboardEvent } from "react";
import type { Question } from "../domain/models.ts";
import type { ActivityRecord,ActivityLibrary } from "./drafts.ts";
import { attachImage,changeQuestion,cleanRecord,duplicateActivity,moveQuestion,newDraft,newQuestion,previewContent,publishLocally,removeQuestion,validateImage } from "./drafts.ts";
import { totalPoints } from "../domain/rules.ts";
import { MathText } from "../math/MathText.tsx";
import { appendQuestionLines,duplicateQuestion } from "./quick.ts";
import { InkCanvas } from "../ink/InkCanvas.tsx";

function useImageUrl(blob:Blob|undefined){
  const [url,setUrl]=useState<string>();
  useEffect(()=>{if(!blob){setUrl(undefined);return;}const next=URL.createObjectURL(blob);setUrl(next);return()=>URL.revokeObjectURL(next);},[blob]);
  return url;
}
function StudentQuestion({q,index,blob}:{q:Question;index:number;blob?:Blob}){
  const url=useImageUrl(blob);
  return <article className="preview-question"><div className="section-heading"><h3>Question {index+1}</h3><span>{q.maxPoints} marks</span></div>
    <MathText text={q.prompt||" "}/>
    {q.image?.placement==="above"&&url&&<img className="question-image" src={url} alt={q.image.alt}/>}
    <InkCanvas settings={q.canvas} background={q.image?.placement==="background"&&url?{url,alt:q.image.alt}:undefined} compact/>
  </article>;
}
function QuestionEditor({q,index,count,record,edit,report,locked,onUploadBusy}:{q:Question;index:number;count:number;record:ActivityRecord;edit:(fn:(r:ActivityRecord)=>ActivityRecord)=>void;report:(s:string)=>void;locked:boolean;onUploadBusy:(busy:boolean)=>void}){
  const url=useImageUrl(q.image?record.images[q.image.assetId]:undefined);
  const update=(patch:Partial<Omit<Question,"id">>)=>edit(r=>changeQuestion(r,q.id,patch));
  const uploading=useRef(false);
  async function acceptImage(file:Blob){
    if(locked||uploading.current)return;
    uploading.current=true;onUploadBusy(true);
    try{
      validateImage(file);
      const bitmap=await createImageBitmap(file);
      const pixels=bitmap.width*bitmap.height;bitmap.close();
      if(pixels>24_000_000)throw Error("Image exceeds 24 megapixels.");
      edit(r=>attachImage(r,q.id,file));
    }catch(err){report(String(err));}finally{uploading.current=false;onUploadBusy(false);}
  }
  function upload(e:ChangeEvent<HTMLInputElement>){
    const file=e.target.files?.[0];e.target.value="";if(file)void acceptImage(file);
  }
  function paste(e:ClipboardEvent<HTMLDivElement>){
    const file=Array.from(e.clipboardData.items).find(i=>i.kind==="file"&&i.type.startsWith("image/"))?.getAsFile();
    if(file){e.preventDefault();void acceptImage(file);}
  }
  return <fieldset disabled={locked} className="question-editor">
    <legend>Question {index+1}</legend>
    <div className="question-actions"><button onClick={()=>edit(r=>moveQuestion(r,q.id,-1))} disabled={index===0}>Move up</button><button onClick={()=>edit(r=>moveQuestion(r,q.id,1))} disabled={index===count-1}>Move down</button><button onClick={()=>edit(r=>duplicateQuestion(r,q.id))}>Duplicate question</button><button onClick={()=>{if(window.confirm("Remove this question?"))edit(r=>removeQuestion(r,q.id));}}>Remove</button></div>
    <label>Question text<textarea value={q.prompt} rows={3} onChange={e=>update({prompt:e.target.value})} placeholder="Enter a question or instructions…"/><small>Use <code>{String.raw`\(x^2\)`}</code> for inline maths or <code>{String.raw`\[x^2\]`}</code> for display maths.</small></label>
    {!!q.prompt&&<details className="formula-preview"><summary>Rendered question preview</summary><MathText text={q.prompt}/></details>}
    <div className="editor-grid">
      <label>Marks<input type="number" min="0" step="0.5" value={Number.isFinite(q.maxPoints)?q.maxPoints:""} onChange={e=>update({maxPoints:e.target.value===""?NaN:Number(e.target.value)})}/></label>
      <label>Working space<select value={q.canvas.height} onChange={e=>update({canvas:{...q.canvas,height:Number(e.target.value)}})}>{[150,300,450,600,900].map((h,i)=><option key={h} value={h}>{["Small","Medium","Large","Extra large","Full page"][i]} ({h}px)</option>)}</select></label>
      <label>Paper<select value={q.canvas.paper} onChange={e=>update({canvas:{...q.canvas,paper:e.target.value as Question["canvas"]["paper"]}})}><option value="blank">Blank</option><option value="lined">Lined</option><option value="grid">Squared</option></select></label>
    </div>
    <div className="paste-image" tabIndex={locked?-1:0} onPaste={paste} aria-label="Paste a question image here"><strong>Paste a diagram</strong><small>Click here and press Ctrl+V (or Command+V) to paste an image from your clipboard.</small></div>
    <label>Question image (optional)<input type="file" accept="image/png,image/jpeg,image/webp" onChange={upload}/><small>PNG, JPEG or WebP · up to 5 MB</small></label>
    {q.image&&<div className="image-options">
      {url&&<img className="question-image" src={url} alt={q.image.alt||"Uploaded diagram preview"}/>}
      <label>Image placement<select value={q.image.placement} onChange={e=>update({image:{...q.image!,placement:e.target.value as "above"|"background"}})}><option value="above">Above working space</option><option value="background">Locked canvas background</option></select></label>
      <label>Image description<input value={q.image.alt} onChange={e=>update({image:{...q.image!,alt:e.target.value}})} placeholder="Describe the diagram for accessibility"/></label>
      <button onClick={()=>edit(r=>cleanRecord(changeQuestion(r,q.id,{image:undefined})))}>Remove image</button>
    </div>}
    <label>Teacher-only marking notes<textarea value={record.notes.byQuestion[q.id]??""} rows={2} onChange={e=>{const value=e.target.value;edit(r=>({...r,notes:{...r.notes,byQuestion:{...r.notes.byQuestion,[q.id]:value}}}));}} placeholder="Model answer, marking guidance…"/></label>
  </fieldset>;
}
export function ActivityEditor({library}:{library:ActivityLibrary}){
  const [records,setRecords]=useState<ActivityRecord[]>([]);
  const [current,setCurrent]=useState<ActivityRecord|null>(null);
  const [dirty,setDirty]=useState(false),[busy,setBusy]=useState(false),[preview,setPreview]=useState(false);
  const [search,setSearch]=useState(""),[filter,setFilter]=useState("all"),[quick,setQuick]=useState("");
  const [ready,setReady]=useState(false),[message,setMessage]=useState(""),[error,setError]=useState("");
  useEffect(()=>{let active=true;library.list().then(rows=>{if(active){setRecords(rows);setReady(true);}},e=>{if(active)setError("Cannot open local library: "+String(e));});return()=>{active=false;};},[library]);
  useEffect(()=>{if(!dirty)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue="";};window.addEventListener("beforeunload",warn);return()=>window.removeEventListener("beforeunload",warn);},[dirty]);
  const report=(s:string)=>{setError(s);setMessage("");};
  const edit=(fn:(r:ActivityRecord)=>ActivityRecord)=>{setCurrent(r=>{if(!r||r.activity.status!=="draft")return r;return fn(r);});setDirty(true);setMessage("");};
  const canLeave=()=>!dirty||window.confirm("Discard unsaved changes?");
  const open=(r:ActivityRecord)=>{if(!canLeave())return;setQuick("");setCurrent(structuredClone(r));setDirty(false);setPreview(false);setMessage("");setError("");};
  const create=()=>{if(!canLeave())return;setQuick("");setCurrent(newDraft());setDirty(true);setPreview(false);setMessage("");setError("");};
  async function persist(publish=false){
    if(!current||busy)return;
    setBusy(true);setError("");setMessage("");
    try{
      const next=publish?await publishLocally(current):cleanRecord({...current,updatedAt:new Date().toISOString()});
      await library.save(next);
      setRecords(rows=>[next,...rows.filter(r=>r.activity.id!==next.activity.id)]);
      setCurrent(next);setDirty(false);setMessage(publish?"Published locally to three simulated students. No Teams assignment created.":"Draft saved on this device.");
    }catch(e){report("Could not "+(publish?"publish":"save")+": "+String(e));}finally{setBusy(false);}
  }
  async function remove(r:ActivityRecord){
    if(r.activity.status!=="draft"||busy||!window.confirm("Delete this saved draft?"))return;
    setBusy(true);setError("");
    try{await library.remove(r.activity.id);setRecords(rows=>rows.filter(x=>x.activity.id!==r.activity.id));if(current?.activity.id===r.activity.id){setCurrent(null);setDirty(false);setPreview(false);}setMessage("Draft deleted.");}catch(e){report(String(e));}finally{setBusy(false);}
  }
  const copy=()=>{if(!current||busy||(dirty&&!window.confirm("Duplicate the current unsaved version? The original unsaved changes will not be saved.")))return;setCurrent(duplicateActivity(current));setDirty(true);setPreview(false);setMessage("");setError("");};
  const duplicateSaved=(r:ActivityRecord)=>{if(!canLeave())return;setCurrent(duplicateActivity(r));setDirty(true);setPreview(false);setQuick("");setMessage("");setError("");};
  const shown=records.filter(r=>(filter==="all"||r.activity.status===filter)&&r.activity.title.toLowerCase().includes(search.toLowerCase()));
  const published=current?.activity.status==="published";
  const points=current?totalPoints(current.activity):0;
  const content=current&&preview?previewContent(current):null;
  return <div className="authoring">
    <section className="library"><div className="section-heading"><div><h2>Teacher activity library</h2><p>Local demonstration classroom · three simulated students</p></div><button className="primary" disabled={!ready||busy} onClick={create}>+ New activity</button></div>
      {!ready&&<p>Opening browser storage…</p>}
      {ready&&!records.length&&<p>No saved activities yet. Create your first activity.</p>}
      {!!records.length&&<div className="library-filters"><label>Search activities<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search title…"/></label><label>Status<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">All</option><option value="draft">Draft</option><option value="published">Published</option></select></label></div>}
      {!!records.length&&!shown.length&&<p>No matching activities.</p>}
      {shown.map(r=><div key={r.activity.id} className="library-row"><button className="library-title" disabled={busy} onClick={()=>open(r)}>{r.activity.title||"Untitled draft"}</button><span>{r.activity.questions.length} questions · {r.activity.status}</span><button disabled={busy} onClick={()=>duplicateSaved(r)}>Duplicate</button>{r.activity.status==="draft"&&<button disabled={busy} onClick={()=>void remove(r)}>Delete</button>}</div>)}
    </section>
    {error&&<p className="editor-error" role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
    {current&&<section className="activity-editor">
      <div className="section-heading"><div><h2>{published?"Published activity":"Edit activity"}</h2><p>{Number.isFinite(points)?points:"—"} marks · {current.activity.questions.length} questions · {dirty?"Unsaved changes":published?"Locked":"Saved"}</p></div><div className="question-actions"><button disabled={busy} aria-pressed={preview} onClick={()=>setPreview(v=>!v)}>{preview?"Back to editor":"Student preview"}</button><button disabled={busy} onClick={copy}>Duplicate</button></div></div>
      {content?<div><h2>{content.activity.title||"Untitled activity"}</h2>{content.activity.questions.map((q,i)=><StudentQuestion key={q.id} q={q} index={i} blob={q.image?content.images[q.image.assetId]:undefined}/>)}<p>Preview only — handwriting here is not saved or submitted.</p></div>:<>
        <fieldset disabled={published||busy} className="activity-fields"><label>Activity title<input value={current.activity.title} onChange={e=>{const title=e.target.value;edit(r=>({...r,activity:{...r.activity,title}}));}} placeholder="e.g. Linear equations practice"/></label>
        <label>Due date and time (optional, local time)<input type="datetime-local" value={current.activity.dueAt?new Date(Date.parse(current.activity.dueAt)-new Date(current.activity.dueAt).getTimezoneOffset()*60000).toISOString().slice(0,16):""} onChange={e=>{const value=e.target.value;edit(r=>({...r,activity:{...r.activity,dueAt:value?new Date(value).toISOString():undefined}}));}}/></label></fieldset>
        {current.activity.questions.map((q,i)=><QuestionEditor key={q.id} q={q} index={i} count={current.activity.questions.length} record={current} edit={edit} report={report} locked={published||busy} onUploadBusy={setBusy}/>)}
        {!published&&<><button disabled={busy} onClick={()=>edit(r=>({...r,activity:{...r.activity,questions:[...r.activity.questions,newQuestion()]}}))}>+ Add question</button><details className="quick-add"><summary>Quick add multiple questions</summary><label>One question per line<textarea value={quick} disabled={busy} rows={4} onChange={e=>setQuick(e.target.value)} placeholder={"Solve 2x + 3 = 7\nExpand 3(x + 2)"}/></label><small>New questions inherit the last question’s marks and paper settings.</small><div><button disabled={busy||!quick.trim()} onClick={()=>{edit(r=>appendQuestionLines(r,quick));setQuick("");}}>Add questions</button></div></details></>}
      </>}
      {!published&&<div className="editor-footer"><button disabled={busy} onClick={()=>void persist()}>Save draft</button><button className="primary" disabled={busy} onClick={()=>void persist(true)}>Publish locally</button></div>}
      {published&&<p>Published locally: {current.initialSubmissions.length} simulated student submissions created. Duplicate to make changes.</p>}
    </section>}
  </div>;
}
