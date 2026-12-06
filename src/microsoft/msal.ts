import { PublicClientApplication,createNestablePublicClientApplication,InteractionRequiredAuthError } from "@azure/msal-browser";
import type { AccountInfo,IPublicClientApplication } from "@azure/msal-browser";
import { app } from "@microsoft/teams-js";
import { DISCOVERY_SCOPES } from "./config.ts";
import type { MicrosoftConfig } from "./config.ts";
import { verifyAccount } from "./identity.ts";
import type { DiscoverySession } from "./identity.ts";

/** No host SSO token is passed to Graph. MSAL obtains delegated Graph tokens directly. */
export async function connectMicrosoft(config:MicrosoftConfig,insideTeams:boolean):Promise<DiscoverySession>{
  let hostUserId:string|undefined;
  if(insideTeams){
    await app.initialize();
    const context=await app.getContext();
    hostUserId=context.user?.id;
    if(!hostUserId||context.user?.tenant?.id?.toLowerCase()!==config.tenantId)throw Error("Teams host is not the configured test tenant.");
  }else if(window.parent!==window)throw Error("Open the approved test site in a browser or connected Teams host.");
  const settings={auth:{clientId:config.clientId,authority:"https://login.microsoftonline.com/"+config.tenantId,redirectUri:config.redirectUri,supportsNestedAppAuth:insideTeams},cache:{cacheLocation:"memoryStorage" as const}};
  let pca:IPublicClientApplication;
  if(insideTeams)pca=await createNestablePublicClientApplication(settings);
  else{pca=new PublicClientApplication(settings);await pca.initialize();}
  const allowed=(a:AccountInfo)=>a.tenantId.toLowerCase()===config.tenantId&&(!hostUserId||a.localAccountId.toLowerCase()===hostUserId.toLowerCase());
  const active=pca.getActiveAccount(),eligible=pca.getAllAccounts().filter(allowed);
  let account=active&&allowed(active)?active:eligible.length===1?eligible[0]:undefined;
  const scopes=[...DISCOVERY_SCOPES];
  let result;
  if(account){
    try{result=await pca.acquireTokenSilent({scopes,account});}
    catch(e){if(!(e instanceof InteractionRequiredAuthError))throw e;result=await pca.acquireTokenPopup({scopes,account});}
  }else result=await pca.acquireTokenPopup({scopes,...(!insideTeams?{prompt:"select_account"}:{})});
  const identity=verifyAccount(result.account,config.tenantId,hostUserId);
  account=result.account;
  pca.setActiveAccount(account);
  let connected=true;
  const bound=account;
  return {identity,async token(requested){
    if(!connected)throw Error("Microsoft session disconnected.");
    // Discovery is intentionally read-only. Future milestones extend this allowlist explicitly.
    if(requested.some(s=>!DISCOVERY_SCOPES.some(x=>x===s)))throw Error("Permission outside discovery scope.");
    const token=await pca.acquireTokenSilent({scopes:[...requested],account:bound});
    const actual=verifyAccount(token.account,config.tenantId,hostUserId);
    if(actual.userId.toLowerCase()!==identity.userId.toLowerCase()||!connected)throw Error("Microsoft account changed. Reconnect.");
    return token.accessToken;
  },async disconnect(){
    connected=false;pca.setActiveAccount(null);
    // Never sign the user out of their Teams host; local cache cleanup only.
    try{await pca.clearCache({account:bound});}catch{/* Some broker implementations own their cache. */}
  }};
}
