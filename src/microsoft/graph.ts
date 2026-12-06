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
  constructor(token:TokenProvider,transport:typeof fetch=fetch){this.token=token;this.transport=transport;}
  async get(path:string,scopes:readonly string[],signal?:AbortSignal):Promise<unknown>{
    const url=graphUrl(path); // validate before obtaining a bearer token
    const accessToken=await this.token(scopes);
    if(!accessToken)throw Error("Microsoft sign-in required.");
    const timeout=AbortSignal.timeout(20000);
    const combined=signal?AbortSignal.any([signal,timeout]):timeout;
    const res=await this.transport(url.href,{method:"GET",headers:{Authorization:"Bearer "+accessToken,Accept:"application/json"},redirect:"error",cache:"no-store",credentials:"omit",signal:combined});
    if(!res.ok)throw new GraphError(res.status,res.headers.get("Retry-After"));
    return res.json();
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
