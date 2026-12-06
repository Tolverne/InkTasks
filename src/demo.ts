import { LocalClassroom, demoTeacher } from "./adapters/local.ts";
import type { Activity } from "./domain/models.ts";
import { awardedPoints, totalPoints } from "./domain/rules.ts";

export const sampleActivity: Activity = {
  schemaVersion:1,id:"demo-activity",classId:"demo-class",title:"Linear equations",status:"draft",
  questions:[
    {id:"q1",prompt:"Solve 3x + 7 = 22.",maxPoints:2,canvas:{width:800,height:300,paper:"grid"}},
    {id:"q2",prompt:"Expand 2(x + 5).",maxPoints:2,canvas:{width:800,height:200,paper:"lined"}}
  ]
};
export async function runDemo(): Promise<string[]> {
  const store=new LocalClassroom();
  const teacher=store.session(demoTeacher);
  const student=store.session({id:"student-a",role:"student"});
  const a=await teacher.createActivity(sampleActivity);
  await teacher.publish(a.id);
  const [s]=await student.listSubmissions(a.id);
  const saved=await student.saveAnswers(s.id,[{questionId:"q1",strokes:[{id:"s1",tool:"pen",color:"#123456",width:2,points:[{x:.1,y:.2,pressure:.5},{x:.2,y:.3,pressure:.6}]}]}],s.revision);
  const submitted=await student.submit(s.id,saved.revision);
  await teacher.saveMarking({schemaVersion:1,submissionId:s.id,submissionRevision:submitted.revision,overallFeedback:"Good start.",marks:[
    {questionId:"q1",points:2,feedback:"Correct.",annotations:[]},
    {questionId:"q2",points:0,feedback:"No answer.",annotations:[]}
  ]});
  await teacher.returnWork(s.id,submitted.revision);
  const feedback=await student.getMarking(s.id);
  if(!feedback) throw Error("Feedback unavailable");
  return ["Draft created", "Published to 3 synthetic students", "Sample ink saved", "Submitted and locked", "Marked by teacher", "Returned to student: "+awardedPoints(feedback)+"/"+totalPoints(a)];
}
