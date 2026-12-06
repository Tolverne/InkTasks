import type { Answer,Stroke,Submission } from "../domain/models.ts";
import type { StudentPort } from "./port.ts";

export function editable(s:Submission):boolean{return s.status==="working"||s.status==="revisionRequested";}
export function replaceAnswer(answers:Answer[],questionId:string,strokes:Stroke[]):Answer[]{
  return [...answers.filter(a=>a.questionId!==questionId),{questionId,strokes:structuredClone(strokes)}];
}
export interface AnswerState {
  submission:Submission; answers:Answer[]; dirty:boolean; saving:boolean; submitting:boolean; error:string;
}
/** Serializes save operations; edits made during an in-flight write are saved next. */
export class AnswerSession {
  private state:AnswerState;
  private version=0;
  private savedVersion=0;
  private running:Promise<boolean>|null=null;
  private listeners=new Set<(state:AnswerState)=>void>();
  private readonly port:StudentPort;
  constructor(port:StudentPort,submission:Submission){
    this.port=port;this.state={submission:structuredClone(submission),answers:structuredClone(submission.answers),dirty:false,saving:false,submitting:false,error:""};
  }
  snapshot=():AnswerState=>this.state;
  subscribe=(listener:(state:AnswerState)=>void):(()=>void)=>{
    this.listeners.add(listener);return()=>{this.listeners.delete(listener);};
  };
  private update(patch:Partial<AnswerState>){
    this.state={...this.state,...patch};
    for(const listener of this.listeners)listener(this.state);
  }
  edit(questionId:string,strokes:Stroke[]){
    if(!editable(this.state.submission)||this.state.submitting)return;
    this.version++;
    this.update({answers:replaceAnswer(this.state.answers,questionId,strokes),dirty:true});
    if(!this.state.error)void this.flush();
  }
  flush():Promise<boolean>{
    if(this.running)return this.running;
    if(!this.state.dirty)return Promise.resolve(true);
    this.update({saving:true,error:""});
    // Start in a microtask so running is assigned before any completion.
    this.running=Promise.resolve().then(async()=>{
      try{
        while(this.savedVersion<this.version){
          const version=this.version,answers=structuredClone(this.state.answers);
          const submission=await this.port.saveAnswers(this.state.submission.id,answers,this.state.submission.revision);
          this.savedVersion=version;
          this.update({submission,dirty:this.savedVersion!==this.version});
        }
        return true;
      }catch(e){this.update({error:String(e),dirty:true});return false;}
      finally{this.running=null;this.update({saving:false});}
    });
    return this.running;
  }
  async turnIn():Promise<boolean>{
    if(this.state.submitting||!editable(this.state.submission))return false;
    this.update({submitting:true,error:""});
    try{
      if(!await this.flush())return false;
      const submission=await this.port.submit(this.state.submission.id,this.state.submission.revision);
      this.update({submission,answers:structuredClone(submission.answers),dirty:false});
      return true;
    }catch(e){this.update({error:String(e)});return false;}
    finally{this.update({submitting:false});}
  }
}
