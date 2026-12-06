export interface MicrosoftConfig { tenantId:string;clientId:string;redirectUri:string; }
export const DISCOVERY_SCOPES=["User.Read","EduRoster.ReadBasic"] as const;
const guid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function parseMicrosoftConfig(env:Record<string,unknown>,page:string):MicrosoftConfig|undefined{
  if(env.VITE_MICROSOFT_ENABLED!=="true")return undefined;
  const tenantId=String(env.VITE_MICROSOFT_TENANT_ID??"").toLowerCase(),clientId=String(env.VITE_MICROSOFT_CLIENT_ID??"").toLowerCase();
  if(!guid.test(tenantId)||!guid.test(clientId)||tenantId===clientId)throw Error("Configure distinct Entra tenant and application IDs.");
  const base=new URL(page);
  if(base.protocol!=="https:"&&!(base.protocol==="http:"&&base.hostname==="localhost"))throw Error("Microsoft testing requires HTTPS or localhost.");
  // Explicitly prohibit public demonstration hosting from authenticating school users.
  if(base.hostname.endsWith(".github.io"))throw Error("Use localhost or an approved dedicated host for live Microsoft testing.");
  return {tenantId,clientId,redirectUri:new URL("./auth-callback.html",base).href};
}
