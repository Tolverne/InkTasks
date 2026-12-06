import { GraphClient } from "./graph.ts";
import { graphDiscovery } from "./discovery.ts";
export type MockScenario="teacher"|"student"|"mixed"|"empty"|"denied"|"throttled";
export function mockDiscovery(scenario:MockScenario){
  const identity={tenantId:"synthetic-tenant",userId:"synthetic-"+scenario};
  const math={id:"class-math",displayName:"Year 10 Mathematics (demo)"},physics={id:"class-physics",displayName:"Year 12 Physics (demo)"};
  const transport:typeof fetch=async(input,init)=>{
    const url=new URL(String(input));
    if(init?.method!=="GET"||new Headers(init.headers).get("Authorization")!=="Bearer synthetic-token")return new Response(null,{status:401});
    const respond=(value:unknown)=>Response.json(value);
    if(url.pathname==="/v1.0/me")return respond({id:identity.userId,displayName:"Demo "+scenario});
    if(scenario==="denied")return new Response(null,{status:403});
    if(scenario==="throttled")return new Response(null,{status:429,headers:{"Retry-After":"5"}});
    if(url.pathname==="/v1.0/education/me/classes"){
      if(scenario==="empty")return respond({value:[]});
      if(scenario==="mixed"||scenario==="teacher")return url.searchParams.has("page")?respond({value:[physics]}):respond({value:[math],"@odata.nextLink":"https://graph.microsoft.com/v1.0/education/me/classes?page=2"});
      return respond({value:[math]});
    }
    if(url.pathname==="/v1.0/education/me/taughtClasses")return respond({value:scenario==="teacher"?[math,physics]:scenario==="mixed"?[math]:[]});
    return new Response(null,{status:404});
  };
  return graphDiscovery(new GraphClient(async()=>"synthetic-token",transport),identity);
}
