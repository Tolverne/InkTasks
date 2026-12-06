export interface Identity { tenantId:string;userId:string; }
export interface AccountIdentity { tenantId:string;localAccountId:string; }
export function verifyAccount(account:AccountIdentity|null|undefined,tenantId:string,hostUserId?:string):Identity{
  if(!account||account.tenantId.toLowerCase()!==tenantId.toLowerCase()||!account.localAccountId)throw Error("Account is not in the configured test tenant.");
  if(hostUserId&&account.localAccountId.toLowerCase()!==hostUserId.toLowerCase())throw Error("Microsoft account does not match the Teams host user.");
  return {tenantId:account.tenantId.toLowerCase(),userId:account.localAccountId};
}
export interface DiscoverySession {
  identity:Identity;
  token(scopes:readonly string[]):Promise<string>;
  disconnect():Promise<void>;
}
