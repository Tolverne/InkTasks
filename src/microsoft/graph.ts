const ROOT="https://graph.microsoft.com/v1.0";
export type TokenProvider=(scopes:readonly string[])=>Promise<string>;
export class GraphError extends Error{
  readonly status:number;
  readonly retryAfter:string|null;
  constructor(status:number,retryAfter:string|null=null){
    super(status===401?"Microsoft session expired. Reconnect and try again.":status===403?"Microsoft denied access. Check EDU licensing, class membership and administrator consent.":status===429?"Microsoft is throttling requests. Wait before retrying.":status===404?"Microsoft resource not found. Check the EDU tenant configuration.":"Microsoft Graph request failed ("+status+").");
    this.name="GraphError";this.status=status;this.retryAfter=retryAfter;
  }
}
export function graphUrl(path:string):URL{
  const url=new URL(path.startsWith("/")?ROOT+path:path);
  if(url.origin!=="https://graph.microsoft.com"||!url.pathname.startsWith("/v1.0/")||url.username||url.password||url.hash)throw Error("Unsafe Graph URL");
  return url;
}
function record(value:unknown):Record<string,unknown>{
  if(!value||typeof value!=="object"||Array.isArray(value))throw Error("Unexpected Graph response");
  return value as Record<string,unknown>;
}
export class GraphClient{
  private readonly token:TokenProvider;
  private readonly transport:typeof fetch;
  private readonly writes:boolean;
  constructor(token:TokenProvider,transport:typeof fetch=fetch,writes=false){this.token=token;this.transport=transport;this.writes=writes;}
  async get(path:string,scopes:readonly string[],signal?:AbortSignal):Promise<unknown>{
    return this.request("GET",path,scopes,undefined,signal);
  }
  async post(path:string,scopes:readonly string[],body?:unknown,signal?:AbortSignal):Promise<unknown>{
    if(!this.writes)throw Error("Graph writes disabled");
    return this.request("POST",path,scopes,body,signal);
  }
  async patch(path:string,scopes:readonly string[],body:unknown,signal?:AbortSignal):Promise<unknown>{
    if(!this.writes)throw Error("Graph writes disabled");return this.request("PATCH",path,scopes,body,signal);
  }
  async putFile(path:string,scopes:readonly string[],body:Blob,etag?:string,signal?:AbortSignal):Promise<unknown>{
    if(!this.writes)throw Error("Graph writes disabled");return this.request("PUT",path,scopes,body,signal,etag);
  }
  private async request(method:"GET"|"POST"|"PATCH"|"PUT",path:string,scopes:readonly string[],body?:unknown,signal?:AbortSignal,etag?:string):Promise<unknown>{
    const url=graphUrl(path); // validate before obtaining a bearer token
    const accessToken=await this.token(scopes);
    if(!accessToken)throw Error("Microsoft sign-in required.");
    const timeout=AbortSignal.timeout(20000);
    const combined=signal?AbortSignal.any([signal,timeout]):timeout;
    const res=await this.transport(url.href,{method,headers:{Authorization:"Bearer "+accessToken,Accept:"application/json",...(body===undefined?{}:{"Content-Type":body instanceof Blob?body.type||"application/octet-stream":"application/json"}),...(etag?{"If-Match":etag}:{})},body:body===undefined?undefined:body instanceof Blob?body:JSON.stringify(body),redirect:"error",cache:"no-store",credentials:"omit",signal:combined});
    if(!res.ok)throw new GraphError(res.status,res.headers.get("Retry-After"));
    return res.status===204?undefined:res.json();
  }
  async list(path:string,scopes:readonly string[],signal?:AbortSignal):Promise<unknown[]>{
    const initial=graphUrl(path),seen=new Set<string>(),rows:unknown[]=[];
    let next:string|undefined=initial.href;
    while(next){
      const url=graphUrl(next);
      if(url.pathname!==initial.pathname||seen.has(url.href)||seen.size>=100)throw Error("Invalid or excessive Graph pagination");
      seen.add(url.href);
      const page=record(await this.get(url.href,scopes,signal));
      if(!Array.isArray(page.value))throw Error("Unexpected Graph collection");
      rows.push(...page.value);
      const link=page["@odata.nextLink"];
      if(link!==undefined&&typeof link!=="string")throw Error("Invalid Graph next link");
      next=link as string|undefined;
    }
    return rows;
  }
}
