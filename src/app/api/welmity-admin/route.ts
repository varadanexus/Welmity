import {securityAccess} from '../../../lib/admin/security-centre';
import {mfaSessionToken} from '../../../lib/admin/mfa-policy';
import {adminMaintenanceEnabled,adminMaintenanceResponse} from '../../../lib/admin/maintenance';
import {emsAdmin,emsPolicy,emsNavigation} from '../../../lib/admin/ems-access-db';
import {emsAreas,scopedRegister} from '../../../lib/admin/ems-access';
import {employeeProjection,scopedMutationReady} from '../../../lib/admin/employee-projection';
import {allowedPage as adminPageAllowed} from '../../../lib/admin/page-policy';
import {documentOperation,allowedDocumentOperation} from '../../../lib/admin/document-operation-access';
import {administerDrive,bindDrive,driveAuthority,driveCan,driveFolders,driveMailbox,rootAccess} from '../../../lib/admin/document-access-db';
import {effectiveGrants,staffProfile,changeTerm,staffReadReleased} from '../../../lib/admin/staff-access-db';
import {governance} from '../../../lib/admin/security-governance';
import {registeredIds,roleDependencies} from '../../../lib/admin/access-registry';
import {dependencies,assignable,selection} from '../../../lib/admin/staff-access';
import {allowsOperation} from '../../../lib/admin/operation-contract';
import {staffDuty,checkRegisterDelegation} from '../../../lib/admin/staff-duty';
import {layerDev,manageLayers,layerReady} from '../../../lib/admin/staff-layers';
import {businessLabels} from '../../../lib/admin/contact-directory-db';
import {administrationOverview} from '../../../lib/admin/administration-overview';
import {orgInstalled} from '../../../lib/admin/org-operations-db';
import {canReadReport} from '../../../lib/admin/report-access';
import {organization} from '../../../lib/admin/organization-db';
import {isQaSession,sessionLookupInput,qaAccessAllowed,qaPasswordEligible} from '../../../lib/admin/qa-access';
import {leadRequest} from '../../../lib/admin/leads';
import {whatsappDashboard} from '../../../lib/admin/whatsapp-dashboard-db';
import {whatsappRegister,whatsappRegisterChange} from '../../../lib/admin/whatsapp-register-db';
import {whatsappComposer,whatsappComposerChange} from '../../../lib/admin/whatsapp-composer-db';
import {whatsappInbound,whatsappInboundChange} from '../../../lib/admin/whatsapp-inbound-db';
import {whatsappHistory,whatsappHistoryChange,whatsappDeliveryCounts} from '../../../lib/admin/whatsapp-history-db';
import {whatsappConsent,whatsappConsentChange} from '../../../lib/admin/whatsapp-consent-db';
import {whatsappOperations,whatsappOperationsChange} from '../../../lib/admin/whatsapp-operations-db';
import {whatsappOperationalRecipients,whatsappOperationalRecipientsChange} from '../../../lib/admin/whatsapp-operational-recipients-db';
import {whatsappTemplateCheckSnapshot,reserveOperationalTemplateCheck,completeOperationalTemplateCheck} from '../../../lib/admin/whatsapp-operational-template-check-db';
import {whatsappWebhookSecurity,whatsappWebhookSecurityRun} from '../../../lib/admin/whatsapp-webhook-security-db';
import {whatsappDispatchRehearsal,whatsappDispatchRehearsalRun} from '../../../lib/admin/whatsapp-dispatch-db';
import {whatsappReleaseReview} from '../../../lib/admin/whatsapp-release-review-db';
import {checkOperationalTemplateApproval} from '../../../lib/server/whatsapp-operational-template-probe';
import {whatsappReadiness} from '../../../lib/server/whatsapp-readiness';
import {kpiAuthorized} from '../../../lib/admin/kpi-authorization';
import {dashboardMetrics,workspaceMetrics} from '../../../lib/admin/dashboard-metrics-db';
import {commandSummary} from '../../../lib/admin/command-summary';
import {communicationMetrics} from '../../../lib/admin/communication-metrics-db';
import {whatsappProviderProbe,whatsappProviderProbeEnabled,whatsappProviderProbeConfigured,whatsappProbeQuota} from '../../../lib/server/whatsapp-provider-probe';
import {listTestPortals,saveTestPortal} from '../../../lib/admin/test-portals';
import {normalizeLoginIdentifier,normalizeUsername,normalizeMobile} from '../../../lib/admin/identifiers';
import {validAdminSessionToken} from '../../../lib/admin/otp-login';
import {after,NextRequest,NextResponse} from 'next/server';
import {dispatchSearch} from '../../../lib/server/search-dispatch';
import {indexKey} from '../../../lib/server/indexnow-config';
import type {PoolClient} from 'pg';
import {directoryModule,canAccessDirectory,canBrowseBusinessLabels,canWriteDirectory,validateDirectoryQuery,validateDirectoryDraft,validateDirectoryRef,validId} from '../../../lib/admin/contact-directory';
import {emailModule,canAccessEmail,validateEmailQuery,validateEmailDraft,validateEmailAccount,validateEmailRef} from '../../../lib/admin/email-workspace';
import {emailSnapshot,saveEmailItem,saveEmailAccount,eraseEmailItem,purgeEmailItems} from '../../../lib/admin/email-workspace-db';
import {zohoConfig,zohoEnabled,probeZoho,zohoReadConfig,zohoReadEnabled,validateZohoRead,readZohoMailbox,zohoSendConfig,zohoSendEnabled,validateZohoSend,sendZohoMail,validateAttachmentQuery,readZohoAttachment,zohoAttachmentsEnabled,attachmentMime,zohoOutgoingAttachmentsEnabled,type OutgoingZohoFile} from '../../../lib/admin/zoho-connectivity';
import {eraseActiveTemplate} from '../../../lib/admin/email-workspace-db';
import {communicationKeys,permitsCommunication,type CommunicationAction} from '../../../lib/admin/communication-access';
import {outboundActions} from '../../../lib/admin/outbound';
const zohoKeys=communicationKeys.filter(k=>k.startsWith('email-')&&!Object.hasOwn(outboundActions,k));
import {validateDriveMailSelection,outgoingSizeAllowed} from '../../../lib/admin/document-mail-selection';
import {validateLocalMailFiles} from '../../../lib/admin/zoho-local-mail-files';
import {composerRequest,draftValue} from '../../../lib/admin/mail-composer-library';
const mailComposerLibraryEnabled=()=>process.env.WELMITY_ZOHO_COMPOSER_LIBRARY_ENABLED==='true';
import {combinedMailFilesAllowed} from '../../../lib/admin/mail-composer-format.mjs';
import {zohoLocalAttachmentsEnabled} from '../../../lib/admin/zoho-connectivity';
import {configuredMail,unsealMail,linkZoho,inspectZoho,mailboxOperation,type MailCredentials} from '../../../lib/admin/zoho-connectivity';
// Use the current registry metadata as a revision token. No provider ID or path is trusted from the browser.
function driveMailRevision(row:{id:string;drive_id:string;name:string;mime:string;size_bytes:number;sha256:string;status:string;folder_id:string;subfolder_id?:string|null;subfolder_name?:string|null;version_no:number}){return sha(JSON.stringify([row.id,row.drive_id,row.name,row.mime,row.size_bytes,row.sha256,row.status,row.folder_id,row.subfolder_id??null,row.subfolder_name??null,row.version_no]));}

// Count actual Mail REST requests, not user clicks or estimated image calls.
// Shared DB lock covers local and deployed instances. No per-day operation quotas.
function zohoProviderGateway(r:NextRequest,reservation:{actorId:string;id:string;address:string},reading:boolean,sending=false,delegatedAuthorize?:(c:PoolClient,a?:Actor)=>Promise<void>,delegatedMode:'send'|'read'='send',live=false){
 const state={message:''};
 const request:typeof fetch=async(input,init)=>{
  const url=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url);
  const mail=['mail.zoho.in','mail.zoho.com','mail.zoho.eu'].includes(url.hostname);
  const oauth=['accounts.zoho.in','accounts.zoho.com','accounts.zoho.eu'].includes(url.hostname)&&url.pathname==='/oauth/v2/token';
  if(url.protocol!=='https:'||url.username||url.password||url.port||(!mail&&!oauth))throw Error('Invalid provider endpoint.');
  const allowed=await transaction(async c=>{
   const a=await actor(c,r);if(a.id!==reservation.actorId||!(sending?zohoSendEnabled():reading?zohoReadEnabled():zohoEnabled()))fail(403,'Access changed.');if(delegatedAuthorize){if(!live&&a.is_owner||a.must_change_password||(delegatedMode==='read'?(!reading||sending):(!sending||reading)))fail(403,'Access changed.');}else if(!canAccessEmail(a))fail(403,'Access changed.');
   if(!(await c.query('select 1 from welmity_admin.email_mailboxes where id=$1 and address=$2 and (active or $3)',['mailbox' in reservation?reservation.mailbox:reservation.id,'parent' in reservation?reservation.parent:reservation.address,!reading&&!sending&&!delegatedAuthorize&&a.is_owner])).rowCount)fail(403,'Mailbox disabled.');
   await c.query('select pg_advisory_xact_lock(784392637)');
   if(delegatedAuthorize)await delegatedAuthorize(c,a);
   const cooldown=(await c.query(`select target from welmity_admin.audit where module='email' and action='zoho_provider_backoff' order by created_at desc limit 1`)).rows[0];
   if(cooldown&&Date.parse(cooldown.target)>Date.now())return 'Zoho requested a rate-limit pause. Retry after '+new Date(cooldown.target).toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata'})+' IST.';
   if(mail){const n=(await c.query(`select count(*)::int as n from welmity_admin.audit where module='email' and action='zoho_api_attempt' and created_at>=now()-interval '60 seconds'`)).rows[0].n;
    if(n>=30)return 'Zoho published API allowance (30 requests/minute) reached. Retry shortly.';
    await log(c,a.id,'zoho_api_attempt','email',reservation.id);
   }return '';
  });
  if(allowed){state.message=allowed;throw Error('provider rate limit');}
  const response=await fetch(input,init);
  if(response.status===429){const retry=response.headers.get('Retry-After');const seconds=retry&&/^\d+$/.test(retry)?Number(retry)*1000:retry?Date.parse(retry)-Date.now():NaN;
   const until=new Date(Date.now()+(Number.isFinite(seconds)&&seconds>0?Math.min(seconds,86400000):60000)).toISOString();
   state.message='Zoho returned HTTP 429. Retry after '+new Date(until).toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata'})+' IST.';
   await response.body?.cancel().catch(()=>{});
   await transaction(async c=>{const a=await actor(c,r);if(a.id!==reservation.actorId)fail(403,'Access changed.');if(delegatedAuthorize){if(!live&&a.is_owner||a.must_change_password||(delegatedMode==='read'?(!reading||sending):(!sending||reading)))fail(403,'Access changed.');await delegatedAuthorize(c,a);}else if(!canAccessEmail(a))fail(403,'Access changed.');await c.query('select pg_advisory_xact_lock(784392637)');const previous=(await c.query(`select target from welmity_admin.audit where module='email' and action='zoho_provider_backoff' order by created_at desc limit 1`)).rows[0];if(!previous||!(Date.parse(previous.target)>Date.parse(until)))await log(c,a.id,'zoho_provider_backoff','email',until);});throw Error('provider rate limit');
  }
  return response;
 };return {request,state};
}

import {listContactDirectory,saveBusinessContact,archiveBusinessContact,eraseBusinessContact,purgeBusinessContacts,businessContactHistory} from '../../../lib/admin/contact-directory-db';
import {listOperations,changeOperations} from '../../../lib/admin/operations';
import {isOperationsModule} from '../../../lib/admin/operations-fields';
import {listPricing,changePricing} from '../../../lib/admin/pricing';
import {isPricingModule} from '../../../lib/admin/pricing-fields';
import {listDoctors,changeDoctor} from '../../../lib/admin/doctors';
import {isDoctorModule} from '../../../lib/admin/doctor-fields';
import {changeHospital} from '../../../lib/admin/hospitals';
import {hospitalTransfer} from '../../../lib/admin/drive-documents';
import {hospitalDesk} from '../../../lib/admin/site-operations';
import {outreach} from '../../../lib/admin/outreach-db';
import {partnerships} from '../../../lib/admin/partnership-db';
import {agreements} from '../../../lib/admin/agreement-db';
import {confidentialFiles} from '../../../lib/admin/confidential-files';
import {hospitalMedia} from '../../../lib/admin/hospital-media';
import {readOps as siteReads} from '../../../lib/admin/site-fields';
import {isHospitalModule} from '../../../lib/admin/hospital-fields';
import {listCms,changeCms} from '../../../lib/admin/cms';
import {clinicalAction} from '../../../lib/admin/clinical-action';
import {searchAction} from '../../../lib/admin/search-action';
import {performanceAction} from '../../../lib/admin/search-performance';
import {translationAction} from '../../../lib/admin/translation-action';
import {adminOrigin,authTransaction,transaction} from '../../../lib/admin/db';
import {outbound,MailProblem} from '../../../lib/server/outbound-api';
import {authorizeCampaign,campaignScopes} from '../../../lib/server/zoho-campaigns';
import {dispatch as dispatchEmail} from '../../../lib/server/outbound-worker';
import {runtimeProfile} from '../../../lib/admin/runtime-profile';
import {deferredAction} from '../../../lib/admin/initial-release';
import {meetsPasswordPolicy,passwordHelp} from '../../../lib/admin/password-policy.mjs';
import {amityOverview,saveAmityPolicy} from '../../../lib/admin/amity-admin';
import {validatePolicy} from '../../../lib/admin/amity-policy';
import {personalityOverview,savePersonality} from '../../../lib/admin/amity-personality-db';
import {validatePersonality} from '../../../lib/admin/amity-personality';
import {knowledgeOverview,lookupKnowledge} from '../../../lib/admin/amity-knowledge-admin';
import {languageOverview} from '../../../lib/admin/amity-language-admin';
import {engagementOverview,saveEngagement} from '../../../lib/admin/amity-engagement-db';
import {listAmityTestLeads,saveAmityTestLead} from '../../../lib/admin/amity-leads-admin';
import {listAmityAnalytics,recordAmityAnalytics} from '../../../lib/admin/amity-analytics-db';
import {validateAnalytics} from '../../../lib/amity-analytics';
import {listAmityConversion,recordAmityForm} from '../../../lib/admin/amity-conversion-db';
import {validateFormMetric} from '../../../lib/amity-conversion';
import {listAmityPerformance,savePerformanceControl} from '../../../lib/admin/amity-performance-db';
import {getPublicControl,savePublicControl} from '../../../lib/admin/amity-production-db';
import {validatePublicControl} from '../../../lib/amity-production';
import {enterpriseOverview,routingSummary,saveEnterprise} from '../../../lib/admin/amity-enterprise-db';
import {validateEnterprise} from '../../../lib/amity-enterprise';
import {validateLiveFlag,validateLiveEdit,uuid as liveUuid} from '../../../lib/amity-live';
import {listLiveActivity,listLiveEnquiries,updateLiveFlag,editLiveEnquiry,purgeLiveEnquiries,enterpriseEditable,liveLock} from '../../../lib/admin/amity-live-db';
import {validatePipelineEdit} from '../../../lib/amity-pipeline';
import {validateEngagement} from '../../../lib/amity-engagement';
import {beginMfa,pendingResponse,clearPending,mfaActive} from '../../../lib/admin/mfa-enforcement';
import {prepareSecurityNotice,dispatchSecurityNotice} from '../../../lib/admin/security-notifications';

import {createHmac,randomBytes as oauthRandom,timingSafeEqual as oauthEqual} from 'node:crypto';
import {zohoServerClient,zohoRedirect,mailScopes,ZohoFailure} from '../../../lib/admin/zoho-connectivity';
import {sha,token,hashPassword,verifyPassword,dummyHash} from '../../../lib/admin/security';
import {driveStatus,driveEnabled,driveCredential,checkDrive,checkDriveCached,getDriveToken} from '../../../lib/admin/drive-connectivity';
import {scanLimit,scanLocation,inventory,reconciliation,type ScanObject} from '../../../lib/admin/document-reconciliation';
import {documentSnapshotCache} from '../../../lib/admin/document-snapshot-cache';
import {storageAnalyticsSQL,storageAnalytics,storageBudget} from '../../../lib/admin/document-storage-analytics';
import {retentionState,retentionChange,retentionReason,retentionRevision,retentionUUID,applyRetentionChange,retentionReview,type RetentionRow} from '../../../lib/admin/document-retention';
import {lifecycleTarget,isInactiveDocument} from '../../../lib/admin/document-lifecycle';
import {versionsEnabled,versionUuid,versionFile,sameVersionLocation,canActivateVersion} from '../../../lib/admin/document-versions';
import {starRequest} from '../../../lib/admin/document-quick-access';
import {policyRules,policyRevision,delegatedReadEnabled,delegatedScope,sameReadScope,delegatedListRequest,delegatedFileRequest,delegatedLifecycleEnabled,delegatedLifecycleScope,lifecycleListRequest,lifecycleChangeRequest,delegatedWriteEnabled,delegatedWriteScope,delegatedUploadRequest,delegatedRenameRequest,delegatedTransferEnabled,delegatedTransferScope,delegatedTransferRequest,delegatedVersionEnabled,delegatedVersionScope,delegatedVersionRequest,delegatedVersionUploadRequest,delegatedEmailEnabled,delegatedEmailScope,delegatedEmailRequest,delegatedIncomingEnabled,subfolderBlock,subfolderBlocks,subfolderBlockKey,subfolderOperationDenial,subfolderOperationDenials,subfolderOperationKey,delegatedSubfolderWriteEnabled,delegatedSubfolderCreateRequest,delegatedSubfolderUploadRequest,delegatedSubfolderTransferEnabled,delegatedSubfolderTransferRequest} from '../../../lib/admin/document-policy-plan';
import {canAccessDocuments} from '../../../lib/admin/document-pages';
import {randomUUID as driveRegistryUUID} from 'node:crypto';
import {pilotEnabled,pilotToken,reserveDriveId,validatePilotFile,readLimited,writePilot,verifyRegistered,downloadPilot,publicFolders,departmentEnabled,organizationEnabled,organizationCategories,organizationName,ensureOrganizationFolder,validatedRename,renameRegistered,moveRegistered,registeredCopyName,prepareRegisteredCopy,writeRegisteredCopy,verifyNamedRegistered} from '../../../lib/admin/drive-documents';
import {permissions,registers,isModule,ownAccess} from '../../../lib/admin/modules';
import {organizationPages} from '../../../lib/admin/organization-pages';
import {sendStaffInvitation} from '../../../lib/server/messaging';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const S='welmity_admin.';
// Opaque primary-assignment version: never include employee identifiers in role directory DTOs.
const primaryVersion=`(select md5(coalesce(string_agg(u.id::text||':'||u.active::text,',' order by u.id),'')) from welmity_admin.users u where u.role_id=r.id and not u.qa_account)`;
const cookieName='welmity_admin_session';
type Actor={id:string;email:string;display_name:string;role_name:string;is_owner:boolean;permissions:string[];must_change_password:boolean;role_id:string;qa_account?:boolean;qa_mfa_exempt?:boolean;qa_status?:string};
class HttpError extends Error{constructor(public status:number,message:string){super(message)}}
function fail(status:number,message:string):never{throw new HttpError(status,message)}
const out=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer','Vary':'Cookie'}});
function error(e:unknown){if(e instanceof HttpError)return out({error:e.message},e.status);if((e as {code?:string})?.code==='23505')return out({error:'That identifier or name already exists.'},409);if((e as {code?:string})?.code==='23514'||(e as {code?:string})?.code==='22P02')return out({error:'Check the supplied values.'},400);console.error('Welmity admin request failed');return out({error:'Admin service unavailable or not configured.'},503)}
const can=(a:Actor,p:string)=>a.is_owner||a.permissions.includes(p);
function adminRegisterPage(a:Actor,m:string){
 if(String(m).startsWith('search-')||m==='clinical-editorial'||m==='translations')return false; // Never expose generic record reads or writes.
 const page=scopedRegister(m)?emsAreas[m]+'/'+m:m==='users'||m==='roles'?'administration/'+m:m==='audit'?'governance/audit':undefined;
 if(page&&!adminPageAllowed(a,page))return false;
 if(m!=='dashboard'&&['hospitals','doctors','treatments','enquiries','cases','referrals','treatment-pricing','packages','cms','media','seo','settings','users','roles','audit','hospital-credentials','hospital-commercial','doctor-credentials','doctor-affiliations','doctor-schedules','doctor-commercial'].includes(m)&&!kpiAuthorized(a,m))return false;
 return true;
}
function requirePermission(a:Actor,m:string,write=false){if(!adminRegisterPage(a,m))fail(403,'Page not authorized.');if(!isModule(m)||!can(a,`${m}.read`)||(write&&!can(a,`${m}.write`)))fail(403,'Access denied.');if((m==='portal-accounts'||write&&['users','roles'].includes(m))&&!a.is_owner)fail(403,'Only the owner manages access.');}
function str(v:unknown,max=150,min=1){if(typeof v!=='string'||v.trim().length<min||v.trim().length>max)fail(400,'Check required fields and lengths.');return v.trim()}
function password(v:unknown){if(typeof v!=='string'||!meetsPasswordPolicy(v))fail(400,passwordHelp);return v}
function email(v:unknown){const e=str(v,254).toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))fail(400,'Invalid email.');return e}
function validated<T>(fn:()=>T):T{try{return fn()}catch(e){fail(400,e instanceof Error?e.message:'Invalid identifier.')}}
function uuid(v:unknown){const s=str(v,36);if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s))fail(400,'Invalid identifier.');return s}
function slug(v:unknown){const s=str(v,100);if(!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(s))fail(400,'Use a lowercase hyphenated slug.');return s}
function choice(v:unknown,options:string[]){if(typeof v!=='string'||!options.includes(v))fail(400,'Invalid option.');return v}
function bool(v:unknown){if(typeof v!=='boolean')fail(400,'Invalid toggle.');return v}
function optional(v:unknown,max=2000){return str(v??'',max,0)}
function integer(v:unknown){if(typeof v!=='number'||!Number.isInteger(v)||v<0||v>100000)fail(400,'Invalid sort order.');return v}
function leadScope(r:NextRequest,a:Actor){
 return sha(JSON.stringify(['lead-cache-v2',r.cookies.get(cookieName)?.value,a.id,a.role_id,a.is_owner,a.qa_account,'administratorRevision' in a?a.administratorRevision:null,[...a.permissions].sort()]));
}
function removalPages(a:Actor & {administratorRevision?:string;administratorResources?:ReadonlySet<string>}){
 if(a.qa_account||a.must_change_password)return [];
 return ['hospitals','doctors'].filter(page=>a.is_owner||!!a.administratorRevision&&a.administratorResources?.has(page)&&
  ['read','write','edit','verify'].every(k=>a.permissions.includes(page+'.'+k)));
}
function protectedOwner(a:Actor){
 return a.is_owner&&!a.qa_account&&!a.must_change_password&&a.email==='admin@varadanexus.com';
}
async function ownerProfile(c:PoolClient,a:Actor){
 if(!protectedOwner(a))fail(403,'Primary Owner required.');
 const {portrait_sha,...card}=(await c.query('select welmity_admin.owner_profile_v1() as card')).rows[0].card;
 const folder=pilotEnabled()&&departmentEnabled()&&canAccessDocuments(a)?publicFolders().find(f=>f.name==='01 Corporate & Administration')?.id:undefined;
 let photoRevision='';
 if(folder&&card.portrait){
  const row=(await c.query(`select id,drive_id,name,mime,size_bytes,sha256,status,folder_id,subfolder_id,subfolder_name,version_no
   from welmity_admin.drive_document_registry where id=$1 and created_by=$2 and sha256=$3 and folder_id=$4
   and subfolder_id is null and mime='image/jpeg' and status='ready'`,[card.portrait,a.id,portrait_sha,folder])).rows[0];
  if(row)photoRevision=driveMailRevision(row);
 }
 return {...card,folder,photoRevision};
}
async function updateOwnerProfile(c:PoolClient,a:Actor,body:unknown){
 const before=await ownerProfile(c,a);
 const keys=['full_name','display_name','designation','department','username','business_mobile','office_phone','work_email','portrait'];
 if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).sort().join()!==[...keys,'revision'].sort().join())fail(400,'Invalid profile fields.');
 const data=body as Record<string,unknown>;
 if(data.revision!==before.revision)fail(409,'Profile changed. Reopen the editor before saving.');
 const p:Record<string,string>={};
 for(const k of keys){
  const v=data[k];
  if(typeof v!=='string'||/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(v)||v.trim().length>(k==='work_email'?254:k==='full_name'?150:100))fail(400,'Check '+k.replaceAll('_',' ')+'.');
  p[k]=v.trim();
 }
 if(p.full_name.length<2||p.display_name.length<2)fail(400,'Enter a full name and display name of at least two characters.');
 p.username=validated(()=>normalizeUsername(p.username))??'';
 for(const key of ['business_mobile','office_phone'])p[key]=validated(()=>normalizeMobile(p[key]))??'';
 if(p.work_email)p.work_email=email(p.work_email);
 if(p.portrait!==before.portrait&&p.portrait&&(!before.folder||!validId(p.portrait)))fail(400,'Choose a verified profile photograph.');
 if(!before.fresh&&(p.username!==before.username||p.business_mobile!==before.business_mobile))fail(409,'Sign in again to change your username or professional mobile.');
 try{
  await c.query('select welmity_admin.owner_profile_v1($1::jsonb)',[{...p,revision:before.revision}]);
  if(p.designation!==before.designation&&canAccessEmail(a)){
   await c.query(`insert into ${personal} as prefs(employee,id,kind,value) values($1,$1,'settings',$2)
    on conflict(employee,kind,id) do update set value=prefs.value||excluded.value,updated_at=now()`,[a.id,{designation:p.designation}]);
  }
 }catch(e){
  const code=(e as {code?:string}).code;
  if(code==='23505')fail(409,'Username already in use. Choose another username.');
  if(code==='P0557')fail(409,'Sign in again to change security-sensitive details.');
  if(code==='40001')fail(409,'Profile changed. Reopen the editor.');
  if(code==='P0001')fail(409,'Check the profile fields and photograph availability.');
  throw e;
 }
 return ownerProfile(c,a);
}
function jsonActor(a:Actor){return {...a,permissions:a.is_owner?permissions:a.permissions};}
import {touchSession} from '../../../lib/admin/session-centre';
// A request has one parsed selector. Every actor recheck, including after provider I/O,
// re-evaluates the same operation against the current database role.
const sensitiveTransfers=new WeakSet<NextRequest>();
const ownerOnlyStaffRequests=new WeakSet<NextRequest>();
import {resolveAdministrator} from '../../../lib/admin/administrator';
const documentRequests=new WeakMap<NextRequest,string>();
function bindDocumentOperation(r:NextRequest,selector:unknown,variant?:unknown){const op=documentOperation(selector,variant);if(op==='unregistered')fail(400,'Unknown document operation.');if(op)documentRequests.set(r,op);}
async function actor(c:PoolClient,r:NextRequest,operation:Parameters<typeof qaAccessAllowed>[1]='other',fence?:'read'|'write'):Promise<Actor>{
 const t=r.cookies.get(cookieName)?.value;
 const qa=isQaSession(t);
 if(!t||(!qa&&!validAdminSessionToken(t,process.env.NODE_ENV,adminOrigin().origin,process.env.WELMITY_ADMIN_OTP_LOGIN_ENABLED)))fail(401,'Sign in required.');
 if(fence&&!qa)await c.query("select set_config('welmity.register_session',$1,true)",[sha(sessionLookupInput(t))]);
 const {rows}=await c.query<Actor>(`select u.id,u.email,u.display_name,u.role_id,u.must_change_password,u.qa_account,u.qa_mfa_exempt,u.qa_status,r.name as role_name,r.is_owner,${effectiveGrants} as permissions from ${S}sessions s join ${S}users u on u.id=s.user_id join ${S}roles r on r.id=u.role_id where s.token_hash=$1 and s.expires_at>now() and u.active and u.qa_account=$2 and (not u.qa_account or u.qa_status='active')`,[sha(sessionLookupInput(t)),qa]);
 if(!rows[0])fail(401,'Session expired.');
 if(ownerOnlyStaffRequests.has(r)&&(!rows[0].is_owner||qa||rows[0].must_change_password))fail(403,'Owner access required.');
 await c.query("select set_config('welmity.register_session',$1,true)",[sha(sessionLookupInput(t))]);
 if(fence&&!qa&&!rows[0].is_owner)await employeeProjection(c,fence==='write');
 if(!qa&&!rows[0].is_owner&&!rows[0].must_change_password)await resolveAdministrator(c,rows[0]);

 if(!qaAccessAllowed(rows[0],operation)||(rows[0].qa_account&&await mfaActive(c,rows[0].id)))fail(403,'Workspace unavailable.');
 if(!rows[0].is_owner&&!qa&&process.env.NODE_ENV==='development'&&process.env.WELMITY_ADMIN_ORIGIN==='http://localhost:3000'&&(await c.query("select to_regprocedure('welmity_admin.governance_activity(text)') is not null ready")).rows[0].ready){const policy=(await c.query('select welmity_admin.governance_activity($1) blocked',[sha(sessionLookupInput(t))])).rows[0];if(policy.blocked&&sensitiveTransfers.has(r))fail(403,'Transfer blocked by role security policy.');}
 const documentKey=documentRequests.get(r);if(documentKey&&!allowedDocumentOperation(rows[0],documentKey))fail(403,'Document operation unavailable.');
 if(documentKey)await bindDrive(c,rows[0],documentKey,fail);
 if(mfaSessionToken(t,process.env))await touchSession(c,sha(t));return rows[0]}
// G9B.1. Only authenticated custom-session actors can reach the policy reader.
// Keep the original owner-only canAccessDocuments guard unchanged in every legacy route.
async function delegatedDocumentScope(c:PoolClient,a:Actor){
 if(!delegatedReadEnabled()||!pilotEnabled()||a.is_owner||a.must_change_password)return null;
 const all=publicFolders();
 await c.query("select set_config('welmity.drive_policy_reader',$1,true),set_config('welmity.drive_subfolder_context','v2',true)",[a.id]);
 const plan=(await c.query('select revision,rules from welmity_admin.drive_policy_plan where singleton=true')).rows[0];
 const scope=delegatedScope(a,plan,driveFolders(a),true,all);
 return scope&&{...scope,folders:scope.folders.map(f=>({...f,download:f.download&&driveCan(a,'download')})),access:sha(JSON.stringify(driveAuthority(a)))};
}
// G9B.2A: read the same private policy through the restricted runtime. No new grants.
async function delegatedDocumentLifecycleScope(c:PoolClient,a:Actor){
 if(!delegatedLifecycleEnabled()||!pilotEnabled()||a.is_owner||a.must_change_password)return null;
 const all=publicFolders();
 await c.query("select set_config('welmity.drive_policy_reader',$1,true),set_config('welmity.drive_subfolder_context','v2',true)",[a.id]);
 const plan=(await c.query('select revision,rules from welmity_admin.drive_policy_plan where singleton=true')).rows[0];
 const scope=delegatedLifecycleScope(a,plan,driveFolders(a),true,all);
 return scope&&{...scope,access:sha(JSON.stringify(driveAuthority(a))),folders:scope.folders.map(f=>({...f,archive:f.archive&&(driveCan(a,'archive')||driveCan(a,'recycle')),restore:f.restore&&driveCan(a,'restore')}))};
}
// Include the exact registry update timestamp to reject stale lifecycle actions, including archive/restore cycles.
function lifecycleRevision(row:Parameters<typeof driveMailRevision>[0]&{changed_at:string}){return sha(JSON.stringify([driveMailRevision(row),row.changed_at]));}
// G9B.3B: only assigned primary inbox, no arbitrary message body, sent folder or mailbox management.
async function assignedDriveMailbox(c:PoolClient,a:Actor,id:string,direction:'read'|'send'){
 const assignment=(await c.query('select welmity_admin.email_assignment($1) v',[a.id])).rows[0]?.v;
 if(assignment?.mailbox!==id||assignment[direction]!==true)return null;
 return (await c.query('select id,address from welmity_admin.email_mailboxes where id=$1 and active and (address=$2 or $3::boolean)',[id,a.email,assignment.shared===true])).rows[0];
}
async function delegatedIncomingScope(c:PoolClient,a:Actor){
 if(!delegatedIncomingEnabled()||!pilotEnabled()||!zohoReadEnabled()||!zohoAttachmentsEnabled()||a.is_owner||a.must_change_password)return null;
 const mailboxId=driveMailbox(a,'incoming');if(!mailboxId)return null;
 const mailbox=await assignedDriveMailbox(c,a,mailboxId,'read');
 if(!mailbox||!zohoReadConfig().has(mailbox.address))return null;
 const read=await delegatedDocumentScope(c,a);if(!read||!read.folders.length)return null;
 const write=await delegatedDocumentWriteScope(c,a);
 const folders=write?.revision===read.revision?write.folders.filter(f=>f.upload).map(f=>({id:f.id,name:f.name})):[];
 const nested=organizationEnabled();
 const subfolders:{id:string;department:string;name:string}[]=nested&&folders.length?(await c.query("select drive_id as id,department_id as department,folder_name as name from welmity_admin.drive_folder_registry where department_id=any($1::text[]) and welmity_admin.drive_resource_allowed(department_id,drive_id,null) and welmity_admin.drive_subfolder_operation_allowed(department_id,drive_id,folder_name,'upload') order by department_id,folder_name limit 1000",[folders.map(f=>f.id)])).rows.map(x=>({id:String(x.id),department:String(x.department),name:String(x.name)})):[];
 return {revision:read.revision,mailbox:{id:String(mailbox.id),address:String(mailbox.address)},folders,subfolders};
}
async function authorizeIncoming(c:PoolClient,r:NextRequest,mailboxId:string,revision:number,folderId?:string,expectedActor?:string,expectedAddress?:string,subfolderId?:string){
 const a=await actor(c,r),scope=await delegatedIncomingScope(c,a);
 if(!scope||scope.mailbox.id!==mailboxId||expectedActor!==undefined&&a.id!==expectedActor||expectedAddress!==undefined&&scope.mailbox.address!==expectedAddress)fail(403,'Incoming mailbox access denied.');
 if(scope.revision!==revision)fail(409,'Policy changed. Refresh.');if(folderId!==undefined&&!scope.folders.some(f=>f.id===folderId))fail(403,'Destination access denied.');
 if(folderId!==undefined&&subfolderId===undefined&&!rootAccess(a,folderId))fail(403,'Department destination denied.');
 const subfolder=subfolderId===undefined?null:scope.subfolders.find(f=>f.id===subfolderId&&f.department===folderId);if(subfolderId!==undefined&&!subfolder)fail(403,'Subfolder destination unavailable.');return {a,scope,subfolder};
}

async function delegatedIncomingSave(file:ReturnType<typeof validatePilotFile>,owner:string,authorize:(c:PoolClient)=>Promise<void>,source:{mailboxId:string;messageId:string;attachmentId:string|null}){
 if(Boolean(file.subfolderName)!==Boolean(file.subfolderId))fail(400,'Invalid destination.');
 await transaction(authorize);
 let token:string,driveId:string;try{token=await pilotToken();driveId=await reserveDriveId(token,fetch,file.folderId);}catch{fail(502,'Storage unavailable.');}
 await transaction(authorize);
 const id=driveRegistryUUID();
 // Commit a durable reservation before any file write. The global checksum lock also covers versions.
 await transaction(async c=>{await c.query('select pg_advisory_xact_lock(61702842)');await authorize(c);await c.query('select pg_advisory_xact_lock(61702831)');
  if((await c.query('select 1 from welmity_admin.drive_document_registry where sha256=$1 union all select 1 from welmity_admin.drive_document_versions where sha256=$1 limit 1',[file.sha])).rowCount)fail(409,'Upload could not be reserved. Ask the owner to review.');
  const result=await c.query('insert into welmity_admin.drive_document_registry(id,drive_id,name,mime,sha256,size_bytes,created_by,folder_id,subfolder_id,subfolder_name) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) on conflict(sha256) where copy_of is null do nothing returning id',[id,driveId,file.name,file.mime,file.sha,file.bytes.length,owner,file.folderId,file.subfolderId??null,file.subfolderName??null]);if(!result.rowCount)fail(409,'Upload could not be reserved. Ask the owner to review.');await log(c,owner,'drive_delegated_incoming_reserved','document-management',JSON.stringify({id,...source}));
 });documentSnapshotCache.invalidate();
 // Hold the policy and document locks across provider write/readback, just as for owner rename.
 // A failed transaction leaves the durable pending reservation for owner reconciliation.
 const ready=await transaction(async c=>{await c.query('select pg_advisory_xact_lock(61702842)');await authorize(c);
  const row=(await c.query("select id,drive_id,name,mime,sha256,size_bytes,folder_id,subfolder_id,subfolder_name from welmity_admin.drive_document_registry where id=$1 and status='pending' and created_by=$2 and folder_id=$3 and subfolder_id is not distinct from $4::text and subfolder_name is not distinct from $5::text and welmity_admin.drive_subfolder_operation_allowed(folder_id,subfolder_id,subfolder_name,'upload') for update nowait",[id,owner,file.folderId,file.subfolderId??null,file.subfolderName??null])).rows[0];
  if(!row||row.drive_id!==driveId||row.name!==file.name||row.sha256!==file.sha||row.mime!==file.mime||Number(row.size_bytes)!==file.bytes.length||(row.subfolder_id??null)!==(file.subfolderId??null)||(row.subfolder_name??null)!==(file.subfolderName??null))fail(409,'Upload reservation changed. Ask the owner to review.');
  await authorize(c);
  let verified=false;try{await writePilot(token,driveId,file);await verifyNamedRegistered(token,row);verified=true;}catch{}
  const changed=await c.query("update welmity_admin.drive_document_registry set status=$2,updated_at=now() where id=$1 and welmity_admin.drive_subfolder_operation_allowed(folder_id,subfolder_id,subfolder_name,'upload') returning id",[id,verified?'ready':'uncertain']);if(!changed.rowCount)fail(409,'Storage outcome requires owner review.');await log(c,owner,verified?'drive_delegated_incoming_verified':'drive_delegated_incoming_uncertain','document-management',id);return verified;
 });documentSnapshotCache.invalidate();
 await transaction(async c=>{await authorize(c);});
 return out({id,status:ready?'ready':'uncertain'},ready?201:202);
}
// One active personal or approved shared mailbox, independently granted for Drive.
// No delegated inbox, reply, arbitrary local attachment, mailbox administration or drafts.
async function delegatedDocumentEmailScope(c:PoolClient,a:Actor){
 if(!delegatedEmailEnabled()||!pilotEnabled()||!departmentEnabled()||!zohoOutgoingAttachmentsEnabled()||a.is_owner||a.must_change_password)return null;
 const mailboxId=driveMailbox(a,'outgoing');if(!mailboxId)return null;
 const mailbox=await assignedDriveMailbox(c,a,mailboxId,'send');
 if(!mailbox||!zohoSendConfig().has(mailbox.address))return null;
 const all=publicFolders();await c.query("select set_config('welmity.drive_policy_reader',$1,true)",[a.id]);
 const plan=(await c.query('select revision,rules from welmity_admin.drive_policy_plan where singleton=true')).rows[0];const scope=delegatedEmailScope(a,plan,driveFolders(a),true,all);
 if(!scope)return null;
 const nested=organizationEnabled();
 if(nested)await c.query("select set_config('welmity.drive_subfolder_context','v2',true)");
 return {...scope,nested,mailbox:{id:String(mailbox.id),address:String(mailbox.address)}};
}
async function authorizeDelegatedEmail(c:PoolClient,r:NextRequest,q:NonNullable<ReturnType<typeof delegatedEmailRequest>>,expectedActor?:string,expectedAddress?:string){
 const a=await actor(c,r);const scope=await delegatedDocumentEmailScope(c,a);
 if(!scope||scope.mailbox.id!==q.mailboxId||expectedActor!==undefined&&a.id!==expectedActor||expectedAddress!==undefined&&scope.mailbox.address!==expectedAddress)fail(403,'Document email access denied.');
 if(scope.revision!==q.policyRevision)fail(409,'Policy changed. Refresh.');const allowed=scope.folders.map(f=>f.id);if(!allowed.length)fail(403,'Document email access denied.');
 const row=(await c.query("select id,drive_id,name,mime,size_bytes,sha256,status,folder_id,subfolder_id,subfolder_name,version_no from welmity_admin.drive_document_registry where id=$1 and status='ready' and folder_id=any($2::text[])"+(scope.nested?" and welmity_admin.drive_subfolder_operation_allowed(folder_id,subfolder_id,subfolder_name,'email')":" and subfolder_id is null and subfolder_name is null"),[q.id,allowed])).rows[0];
 if(!row||driveMailRevision(row)!==q.revision||!outgoingSizeAllowed([Number(row.size_bytes)]))fail(409,'Document unavailable or changed. Refresh.');
 return {a,row,mailbox:scope.mailbox};
}
// G9B.2C2: independent version authorization; never relax legacy owner routes.
async function delegatedDocumentVersionScope(c:PoolClient,a:Actor){
 if(!delegatedVersionEnabled()||!pilotEnabled()||!departmentEnabled()||!versionsEnabled()||a.is_owner||a.must_change_password)return null;
 const all=publicFolders();await c.query("select set_config('welmity.drive_policy_reader',$1,true)",[a.id]);
 const plan=(await c.query('select revision,rules from welmity_admin.drive_policy_plan where singleton=true')).rows[0];const scope=delegatedVersionScope(a,plan,driveFolders(a),true,all);if(!scope)return null;
 const nested=organizationEnabled();
 if(nested)await c.query("select set_config('welmity.drive_subfolder_context','v2',true)");
 return {...scope,nested,folders:scope.folders.map(f=>({...f,upload:f.upload&&(driveCan(a,'version-upload')||driveCan(a,'version-activate'))}))};
}
async function authorizeDelegatedVersion(c:PoolClient,r:NextRequest,q:{id:string;policyRevision:number;revision:string},upload=false,expectedActor?:string){
 const a=await actor(c,r);const scope=await delegatedDocumentVersionScope(c,a);if(!scope||expectedActor!==undefined&&a.id!==expectedActor)fail(403,'Version access denied.');if(scope.revision!==q.policyRevision)fail(409,'Policy changed. Refresh.');
 const allowed=scope.folders.filter(f=>!upload||f.upload).map(f=>f.id);if(!allowed.length)fail(403,'Version access denied.');
 const row=(await c.query("select * from welmity_admin.drive_document_registry where id=$1 and status='ready' and folder_id=any($2::text[])"+(scope.nested?" and welmity_admin.drive_subfolder_operation_allowed(folder_id,subfolder_id,subfolder_name,'version')"+(upload?" and welmity_admin.drive_subfolder_operation_allowed(folder_id,subfolder_id,subfolder_name,'upload')":""):" and subfolder_id is null and subfolder_name is null")+" for update nowait",[q.id,allowed])).rows[0];
 if(!row)fail(404,'Document unavailable or restricted.');if(driveMailRevision(row)!==q.revision)fail(409,'Document changed. Refresh.');return {a,row};
}
async function delegatedVersionUpload(r:NextRequest){
 if(!r.headers.get('content-type')?.startsWith('application/json'))fail(415,'JSON required.');
 await transaction(async c=>{const a=await actor(c,r);if(!(await delegatedDocumentVersionScope(c,a))?.folders.some(f=>f.upload))fail(403,'Version upload denied.');});
 let raw:unknown;try{raw=JSON.parse((await readLimited(r,3*1024*1024)).toString('utf8'));}catch{fail(400,'Invalid or oversized version request.');}const q=delegatedVersionUploadRequest(raw);if(!q)fail(400,'Invalid or unconfirmed version upload.');
 const reservation=await transaction(async c=>{
  await c.query('select pg_advisory_xact_lock(61702842)');await c.query('select pg_advisory_xact_lock(61702831)');
  const {a,row}=await authorizeDelegatedVersion(c,r,q,true);
  const prior=(await c.query('select * from welmity_admin.drive_document_versions where id=$1',[q.operationId])).rows[0];
  if(prior){let file:ReturnType<typeof versionFile>;try{file=versionFile(row,prior.version_no,q.data,q.mime,q.notes,q.nonConfidential);}catch{fail(409,'Version reference unavailable.');}if(prior.document_id!==q.id||prior.created_by!==a.id||prior.sha256!==file.sha||prior.name!==file.name||prior.notes!==q.notes||!sameVersionLocation(row,prior))fail(409,'Version reference unavailable.');return {existing:true as const,status:prior.status==='ready'?'ready':'uncertain',version:prior.version_no};}
  const n=Number((await c.query('select coalesce(max(version_no),1)+1 as n from welmity_admin.drive_document_versions where document_id=$1',[q.id])).rows[0].n);
  let file:ReturnType<typeof versionFile>;try{file=versionFile(row,n,q.data,q.mime,q.notes,q.nonConfidential);}catch{fail(400,'Invalid version file.');}
  if((await c.query('select 1 from welmity_admin.drive_document_registry where sha256=$1 union all select 1 from welmity_admin.drive_document_versions where sha256=$1 limit 1',[file.sha])).rowCount)fail(409,'Identical content is already retained.');
  let token:string,driveId:string;try{token=await pilotToken();await verifyNamedRegistered(token,row);driveId=await reserveDriveId(token,fetch,row.folder_id);}catch{fail(502,'Document or storage unavailable.');}
  await authorizeDelegatedVersion(c,r,q,true,a.id);
  await c.query("insert into welmity_admin.drive_document_versions(id,document_id,version_no,drive_id,name,mime,sha256,size_bytes,folder_id,subfolder_id,subfolder_name,status,notes,created_by,created_at) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'ready','Original registered file',$12,$13) on conflict(document_id,version_no) do nothing",[driveRegistryUUID(),q.id,row.version_no,row.drive_id,row.name,row.mime,row.sha256,row.size_bytes,row.folder_id,row.subfolder_id,row.subfolder_name,row.created_by,row.created_at]);
  await c.query('insert into welmity_admin.drive_document_versions(id,document_id,version_no,drive_id,name,mime,sha256,size_bytes,folder_id,subfolder_id,subfolder_name,notes,created_by) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)',[q.operationId,q.id,n,driveId,file.name,file.mime,file.sha,file.bytes.length,file.folderId,file.subfolderId??null,file.subfolderName??null,q.notes,a.id]);await log(c,a.id,'drive_delegated_version_reserved','document-management',q.id);return {existing:false as const,owner:a.id,driveId,version:n,file};
 });
 if(reservation.existing)return out({id:q.operationId,status:reservation.status,version:reservation.version},reservation.status==='ready'?200:202);
 const ready=await transaction(async c=>{
  await c.query('select pg_advisory_xact_lock(61702842)');const {row}=await authorizeDelegatedVersion(c,r,q,true,reservation.owner);
  const v=(await c.query("select * from welmity_admin.drive_document_versions where id=$1 and document_id=$2 and status='pending' for update nowait",[q.operationId,q.id])).rows[0];
  if(!v||v.created_by!==reservation.owner||v.drive_id!==reservation.driveId||v.version_no!==reservation.version||v.sha256!==reservation.file.sha||v.name!==reservation.file.name||v.mime!==reservation.file.mime||Number(v.size_bytes)!==reservation.file.bytes.length||!sameVersionLocation(row,v))fail(409,'Reservation changed. Ask the owner to review.');
  let token:string;try{token=await pilotToken();await verifyNamedRegistered(token,row);}catch{fail(502,'Storage unavailable. Ask the owner to review the pending reservation.');}
  await authorizeDelegatedVersion(c,r,q,true,reservation.owner);
  let verified=false;try{await writeRegisteredCopy(token,reservation.driveId,reservation.file);verified=true;}catch{}
  await c.query('update welmity_admin.drive_document_versions set status=$2,updated_at=now() where id=$1',[q.operationId,verified?'ready':'uncertain']);await log(c,reservation.owner,verified?'drive_delegated_version_verified':'drive_delegated_version_uncertain','document-management',q.id);return verified;
 });documentSnapshotCache.invalidate();
 await transaction(async c=>{await authorizeDelegatedVersion(c,r,q,true,reservation.owner);});return out({id:q.operationId,status:ready?'ready':'uncertain',version:reservation.version},ready?201:202);
}
// G9B.2C1: transfer scope never widens legacy owner routes.
async function delegatedDocumentTransferScope(c:PoolClient,a:Actor){
 if(!delegatedTransferEnabled()||!pilotEnabled()||!departmentEnabled()||a.is_owner||a.must_change_password)return null;
 const all=publicFolders();await c.query("select set_config('welmity.drive_policy_reader',$1,true)",[a.id]);
 const plan=(await c.query('select revision,rules from welmity_admin.drive_policy_plan where singleton=true')).rows[0];
 const scope=delegatedTransferScope(a,plan,driveFolders(a),true,all);
 return scope&&{...scope,folders:scope.folders.map(f=>({...f,move:f.move&&(driveCan(a,'move')||driveCan(a,'subfolder-move')),copy:f.copy&&(driveCan(a,'copy')||driveCan(a,'subfolder-copy'))}))};
}
async function authorizeDelegatedTransfer(c:PoolClient,r:NextRequest,q:NonNullable<ReturnType<typeof delegatedTransferRequest>>,sourceFolder?:string,expectedActor?:string){
 const a=await actor(c,r);const scope=await delegatedDocumentTransferScope(c,a);
 if(!scope||expectedActor!==undefined&&a.id!==expectedActor)fail(403,'Document transfer access denied.');
 if(scope.revision!==q.policyRevision)fail(409,'Policy changed. Refresh.');
 const allowed=scope.folders.filter(f=>f[q.operation]).map(f=>f.id);
 if(!rootAccess(a,q.targetFolder))fail(403,'Department destination denied.');
 if(!allowed.length||!scope.folders.some(f=>f.id===q.targetFolder&&f[q.operation])||sourceFolder!==undefined&&!allowed.includes(sourceFolder))fail(403,'Document transfer access denied.');
 return {a,allowed};
}
// G9B.2B: no owner bypass, no delegated provider IDs or caller-defined subfolders.
async function delegatedDocumentWriteScope(c:PoolClient,a:Actor){
 if(!delegatedWriteEnabled()||!pilotEnabled()||a.is_owner||a.must_change_password)return null;
 const all=publicFolders();
 await c.query("select set_config('welmity.drive_policy_reader',$1,true),set_config('welmity.drive_subfolder_context','v2',true)",[a.id]);
 const plan=(await c.query('select revision,rules from welmity_admin.drive_policy_plan where singleton=true')).rows[0];
 return delegatedWriteScope(a,plan,driveFolders(a),true,all);
}
async function authorizeDelegatedWrite(c:PoolClient,r:NextRequest,revision:number,operation:'upload'|'rename',folderId?:string,expectedActor?:string){
 const a=await actor(c,r);const scope=await delegatedDocumentWriteScope(c,a);
 if(!scope||expectedActor!==undefined&&a.id!==expectedActor)fail(403,'Document modification access denied.');
 if(scope.revision!==revision)fail(409,'Policy changed. Refresh.');
 const allowed=scope.folders.filter(f=>f[operation]).map(f=>f.id);
 if(operation==='upload'&&(!folderId||!rootAccess(a,folderId)))fail(403,'Department upload denied.');
 if(!allowed.length||folderId!==undefined&&!allowed.includes(folderId))fail(403,'Document modification access denied.');
 return {a,allowed};
}
async function delegatedPilotUpload(r:NextRequest){
 if(!r.headers.get('content-type')?.startsWith('application/json'))fail(415,'JSON required.');
 // Refuse unauthenticated or disabled requests before reading the larger body.
 await transaction(async c=>{const a=await actor(c,r);const scope=await delegatedDocumentWriteScope(c,a);if(!scope?.folders.some(f=>f.upload))fail(403,'Upload access denied.');});
 let raw:unknown;try{raw=JSON.parse((await readLimited(r,3*1024*1024)).toString('utf8'));}catch{fail(400,'Invalid or oversized upload.');}
 const q=delegatedUploadRequest(raw);if(!q)fail(400,'Invalid or unconfirmed upload.');
 let file:ReturnType<typeof validatePilotFile>;try{file=validatePilotFile(q.file);}catch{fail(400,'Only approved non-confidential PDF, PNG or JPEG files up to 2 MiB are accepted.');}
 const owner=await transaction(async c=>{const {a}=await authorizeDelegatedWrite(c,r,q.policyRevision,'upload',file.folderId);return a.id;});
 let token:string,driveId:string;try{token=await pilotToken();driveId=await reserveDriveId(token,fetch,file.folderId);}catch{fail(502,'Storage unavailable.');}
 const id=driveRegistryUUID();
 // Commit a durable reservation before any file write. The global checksum lock also covers versions.
 await transaction(async c=>{await c.query('select pg_advisory_xact_lock(61702842)');const {a}=await authorizeDelegatedWrite(c,r,q.policyRevision,'upload',file.folderId,owner);await c.query('select pg_advisory_xact_lock(61702831)');
  if((await c.query('select 1 from welmity_admin.drive_document_registry where sha256=$1 union all select 1 from welmity_admin.drive_document_versions where sha256=$1 limit 1',[file.sha])).rowCount)fail(409,'Upload could not be reserved. Ask the owner to review.');
  const result=await c.query('insert into welmity_admin.drive_document_registry(id,drive_id,name,mime,sha256,size_bytes,created_by,folder_id,subfolder_id,subfolder_name) values($1,$2,$3,$4,$5,$6,$7,$8,null,null) on conflict(sha256) where copy_of is null do nothing returning id',[id,driveId,file.name,file.mime,file.sha,file.bytes.length,a.id,file.folderId]);if(!result.rowCount)fail(409,'Upload could not be reserved. Ask the owner to review.');await log(c,a.id,'drive_delegated_upload_reserved','document-management',id);
 });documentSnapshotCache.invalidate();
 // Hold the policy and document locks across provider write/readback, just as for owner rename.
 // A failed transaction leaves the durable pending reservation for owner reconciliation.
 const ready=await transaction(async c=>{await c.query('select pg_advisory_xact_lock(61702842)');await authorizeDelegatedWrite(c,r,q.policyRevision,'upload',file.folderId,owner);
  const row=(await c.query("select id,drive_id,name,mime,sha256,size_bytes,folder_id,subfolder_id,subfolder_name from welmity_admin.drive_document_registry where id=$1 and status='pending' and created_by=$2 and folder_id=$3 for update nowait",[id,owner,file.folderId])).rows[0];
  if(!row||row.drive_id!==driveId||row.name!==file.name||row.sha256!==file.sha||row.mime!==file.mime||Number(row.size_bytes)!==file.bytes.length||row.subfolder_id||row.subfolder_name)fail(409,'Upload reservation changed. Ask the owner to review.');
  await authorizeDelegatedWrite(c,r,q.policyRevision,'upload',file.folderId,owner);
  let verified=false;try{await writePilot(token,driveId,file);await verifyNamedRegistered(token,row);verified=true;}catch{}
  await c.query('update welmity_admin.drive_document_registry set status=$2,updated_at=now() where id=$1',[id,verified?'ready':'uncertain']);await log(c,owner,verified?'drive_delegated_upload_verified':'drive_delegated_upload_uncertain','document-management',id);return verified;
 });documentSnapshotCache.invalidate();
 await transaction(async c=>{await authorizeDelegatedWrite(c,r,q.policyRevision,'upload',file.folderId,owner);});
 return out({id,status:ready?'ready':'uncertain'},ready?201:202);
}
async function delegatedNavigation(c:PoolClient,a:Actor){
 if(!delegatedReadEnabled()||!pilotEnabled()||a.is_owner||a.must_change_password)return false;
 // A policy/schema outage must hide delegated navigation, not break the rest of the admin login.
 await c.query('savepoint delegated_navigation');
 try{await bindDrive(c,a,'document_ops.list',fail);const v=!!(await delegatedDocumentScope(c,a))?.folders.length;await c.query('release savepoint delegated_navigation');return v;}
 catch{await c.query('rollback to savepoint delegated_navigation');await c.query('release savepoint delegated_navigation');return false;}
}
async function staffWhatsAppNavigation(c:PoolClient,a:Actor){
 if(a.is_owner||a.must_change_password)return false;
 // An unavailable read plan must not suppress the authorized workspace.
 await c.query('savepoint whatsapp_staff_navigation');
 try{
  await c.query("select set_config('welmity.whatsapp_actor',$1,true)",[a.id]);
  const allowed=await staffReadReleased(c);
  await c.query("select set_config('welmity.whatsapp_actor','',true)");
  await c.query('release savepoint whatsapp_staff_navigation');
  return allowed;
 }catch{
  await c.query('rollback to savepoint whatsapp_staff_navigation');
  await c.query('release savepoint whatsapp_staff_navigation');
  return false;
 }
}
async function log(c:PoolClient,a:string|null,action:string,module:string,target=''){await c.query(`insert into ${S}audit(actor_id,action,module,target) values($1,$2,$3,$4)`,[a,action,module,target]);}
async function lock(c:PoolClient){await c.query('select pg_advisory_xact_lock(784392613)')}
async function newSession(c:PoolClient,id:string,qa:boolean){
 if(!qa&&(await c.query(`select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id
  join welmity_admin.admin_mfa_role_policies p on p.role_id=r.id
  where u.id=$1 and not r.is_owner and p.required and (p.trial_user_id=u.id or to_jsonb(p)->>'role_wide'='true')
  and greatest(p.updated_at,u.created_at)+make_interval(days=>p.grace_days)<=clock_timestamp()
  and not exists(select from welmity_admin.admin_mfa_active a where a.user_id=u.id)`,[id])).rowCount)
  fail(403,'The MFA enrollment deadline has passed. Contact the owner to restore enrollment access.');
 const t=(qa?'QA.':'')+token();
 await c.query(`delete from ${S}sessions where expires_at<=now()`);
 await c.query(`insert into ${S}sessions(token_hash,user_id,expires_at) values($1,$2,now()+interval '8 hours')`,[sha(sessionLookupInput(t)),id]);
 return t;
}
function withCookie(response:NextResponse,t:string){response.cookies.set(cookieName,t,{httpOnly:true,secure:adminOrigin().protocol==='https:',sameSite:'strict',path:'/',maxAge:t?28800:0});return response}
async function reserve(identifier:string){return authTransaction(async c=>{const matched=await c.query<{email:string}>(`select email from ${S}users where email=$1 or username=$1`,[identifier]);const emailAddress=matched.rows[0]?.email??identifier;await c.query(`delete from ${S}login_limits where expires_at<=now()`);let allowed=true;for(const [b,max,minutes] of [['global',60,5],[sha(emailAddress),6,15]] as const){const {rows}=await c.query(`insert into ${S}login_limits as lim(bucket,attempts,expires_at) values($1,1,now()+$2::int*interval '1 minute') on conflict(bucket) do update set attempts=case when lim.expires_at<=now() then 1 else least(lim.attempts+1,100000) end,expires_at=case when lim.expires_at<=now() then excluded.expires_at else lim.expires_at end returning attempts`,[b,minutes]);if(rows[0].attempts>max)allowed=false}return allowed})}
async function list(c:PoolClient,a:Actor,m:string){if(m==='hospital-agreements'||m==='hospital-documents')return fail(403,'Use the scoped register.');if(m==='whatsapp-dashboard'){if(!a.is_owner||a.must_change_password)fail(403,'Owner access required.');return whatsappDashboard(c,a.id);}if(m==='whatsapp-test-register'){if(!a.is_owner||a.must_change_password)fail(403,'Owner access required.');return whatsappRegister(c,a.id);}if(m==='whatsapp-test-composer'){if(!a.is_owner||a.must_change_password)fail(403,'Owner access required.');return whatsappComposer(c,a.id);}if(m==='whatsapp-test-inbound'){if(!a.is_owner||a.must_change_password)fail(403,'Owner access required.');return whatsappInbound(c,a.id);}if(m==='whatsapp-test-history'){if(!a.is_owner||a.must_change_password)fail(403,'Owner access required.');return whatsappHistory(c,a.id);}if(m==='whatsapp-test-consent'){if(!a.is_owner||a.must_change_password)fail(403,'Owner access required.');return whatsappConsent(c,a.id);}if(m==='whatsapp-operational-control'){if(!a.is_owner||a.must_change_password)fail(403,'Owner access required.');return whatsappOperations(c,a.id);}if(m==='whatsapp-operational-recipients'){if(!a.is_owner||a.must_change_password)fail(403,'Owner access required.');return whatsappOperationalRecipients(c,a.id);}if(m==='whatsapp-operational-template-checks'){if(!a.is_owner||a.must_change_password)fail(403,'Owner access required.');return whatsappTemplateCheckSnapshot(c,a.id);}if(m==='whatsapp-webhook-security'){if(!a.is_owner||a.must_change_password)fail(403,'Owner access required.');return whatsappWebhookSecurity(c,a.id);}if(m==='whatsapp-dispatch-rehearsal'){if(!a.is_owner||a.must_change_password)fail(403,'Owner access required.');return whatsappDispatchRehearsal(c,a.id);}if(m==='whatsapp-release-review'){if(!a.is_owner||a.must_change_password)fail(403,'Owner access required.');await lock(c);return whatsappReleaseReview(c,a.id);}if(m==='whatsapp-test-delivery-counts'){if(!a.is_owner||a.must_change_password)fail(403,'Owner access required.');return whatsappDeliveryCounts(c,a.id);}if(m==='whatsapp-readiness'){if(!a.is_owner||a.must_change_password)fail(403,'Owner access required.');return whatsappReadiness();}if(m==='whatsapp-provider-probe-status'){if(!a.is_owner||a.must_change_password)fail(403,'Owner access required.');const latest=(await c.query("select created_at from welmity_admin.audit where module='whatsapp' and action='provider_probe_attempt' order by created_at desc limit 1")).rows[0];return {enabled:whatsappProviderProbeEnabled(),configured:whatsappProviderProbeConfigured(),latestAttempt:latest?.created_at??null};}const emailScope=emailModule(m);if(emailScope!==null){if(!canAccessEmail(a))fail(403,'Owner access required.');return emailSnapshot(c,emailScope);}const directoryScope=directoryModule(m);if(directoryScope!==null){if(!canAccessDirectory(a,directoryScope))fail(403,'Directory access required.');if(a.is_owner&&!a.must_change_password)await c.query(`select set_config('welmity.lead_owner',$1,true)`,[a.id]);return listContactDirectory(c,directoryScope,a.is_owner);}
 if(m==='amity-live-enquiries')fail(410,'Open Leads Workspace.');if(m==='amity-live-activity'){if(!a.is_owner||a.must_change_password)fail(403,'Owner access required.');return listLiveActivity(c);}if(m==='amity-enterprise'){if(!a.is_owner||a.must_change_password)fail(403,'Owner access required.');return enterpriseOverview(c);}if(m==='amity-performance'){if(!a.is_owner)fail(403,'Access denied.');return listAmityPerformance(c);}if(m==='amity-conversion'){if(!canReadReport(a,m))fail(403,'Access denied.');return listAmityConversion(c);}if(m==='amity-analytics'){if(!canReadReport(a,m))fail(403,'Access denied.');return listAmityAnalytics(c);}if(m==='amity-leads'){if(!a.is_owner)fail(403,'Access denied.');return listAmityTestLeads(c);}if(m==='amity-engagement'){if(!a.is_owner)fail(403,'Access denied.');return engagementOverview(c);}if(m==='amity-languages'){if(!a.is_owner)fail(403,'Access denied.');return languageOverview(c);}if(m==='amity-knowledge'){if(!a.is_owner)fail(403,'Access denied.');return knowledgeOverview();}if(m==='amity-personality'){if(!a.is_owner)fail(403,'Access denied.');return personalityOverview(c);}if(m==='amity-control'){if(!a.is_owner)fail(403,'Access denied.');return amityOverview(c);}requirePermission(a,m);const ep=!a.is_owner&&['users','roles','audit'].includes(m)?await employeeProjection(c):null;if(m==='portal-accounts')return listTestPortals(c);if(m==='cms')return listCms(c);if(isOperationsModule(m))return listOperations(c,a,m);if(isPricingModule(m))return listPricing(c,m);if(isDoctorModule(m))return listDoctors(c,m);if(isHospitalModule(m))return hospitalDesk(c,a,{page:m,op:m==='hospitals'?'list':'children'},fail);
 if(m==='treatments')return {rows:(await c.query('select slug,name,category,icon,description,questions,sort_order,published from public.welmity_care_guides order by sort_order,slug limit 500')).rows};
 if(m==='doctors')return {rows:(await c.query('select slug,name,city,description,specialty_slugs,website,verified_at,published from public.welmity_providers where kind=$1 order by name limit 500',['doctor'])).rows};
 if(m==='users'&&ep?.restricted)return {rows:(await c.query('select x from welmity_admin.employee_cards(null) x')).rows.map(r=>r.x),roles:[]};
 if(m==='users')return {rows:(await c.query(`select u.id,u.email,u.username,case when $1::boolean then u.mobile_e164 else null end as mobile_e164,u.display_name,u.role_id,r.name as role_name,r.is_owner,u.active,to_jsonb(u)->>'inactive_reason' as inactive_reason,u.must_change_password,u.qa_account,u.qa_mfa_exempt,u.qa_status,u.qa_created_at,u.qa_created_by,u.last_login_at,case when $1::boolean then exists(select 1 from welmity_admin.sessions s where s.user_id=u.id and s.expires_at>now()) end as session_active,u.created_at,(u.email_verified_at is not null) as email_verified,(u.mobile_verified_at is not null) as mobile_verified from ${S}users u join ${S}roles r on r.id=u.role_id where not u.qa_account or $1 order by u.created_at desc`,[a.is_owner])).rows,roles:a.is_owner?(await c.query(`select id,name from ${S}roles where not is_owner order by name`)).rows:[]};
 if(m==='roles')return {rows:(await c.query(`select r.id,r.name,r.permissions,r.is_owner,${a.is_owner?primaryVersion:'null'} assignment_version,exists(select from ${S}users u where u.role_id=r.id and u.qa_account) qa_role,(select count(*)::int from ${S}users u where u.role_id=r.id and not u.qa_account ${ep?.restricted?'and welmity_admin.employee_visible(u.id)':''}) assigned_count from ${S}roles r order by r.is_owner desc,r.name`)).rows};
 if(m==='audit'&&ep?.restricted)return {rows:(await c.query("select a.id,a.action,a.module,a.created_at from welmity_admin.audit a where $1::int>=2 and a.module='users' and welmity_admin.employee_visible(a.actor_id) and exists(select from welmity_admin.users t where t.id::text=a.target and welmity_admin.employee_visible(t.id)) order by a.created_at desc,a.id desc limit 500",[ep.security])).rows};
 if(m==='audit')return {rows:(await c.query(`select a.id,u.display_name as actor,a.action,a.module,a.target,a.created_at from ${S}audit a left join ${S}users u on u.id=a.actor_id order by a.created_at desc limit 500`)).rows};
 if((m==='media'||m==='seo')&&(await c.query("select to_regprocedure('welmity_admin.register_rows(text)') is not null installed")).rows[0].installed)return {rows:(await c.query('select x from welmity_admin.register_rows($1) x',[m])).rows.map(r=>r.x)};
 if(registers.includes(m))return {rows:(await c.query(`select id,title,status,detail,updated_at from ${S}records where module=$1 order by updated_at desc limit 500`,[m])).rows};fail(404,'Unknown module.')}
async function mutate(c:PoolClient,a:Actor,m:string,b:Record<string,unknown>){requirePermission(a,m,true);if(m==='directory-business')fail(400,'Use the directory workflow.');if(m==='users'&&Object.hasOwn(b,'lifecycle')&&!(await c.query("select 1 from information_schema.columns where table_schema='welmity_admin' and table_name='users' and column_name='inactive_reason'")).rowCount)fail(409,'Apply the approved L13D migration before changing account lifecycle.');if(m==='portal-accounts'){const result=await saveTestPortal(c,a,b);if('error' in result)fail(result.status,result.error!);await log(c,a.id,result.action!,m,result.target!);return {ok:true};}if(m==='cms'){const result=await changeCms(c,a,b);if(result.status!==200)fail(result.status,result.error??'CMS request rejected.');await log(c,a.id,result.action??'cms_change','cms',result.key??'');return {ok:true};}if(isOperationsModule(m)){const result=await changeOperations(c,a,m,b);if('error' in result)fail(result.status,result.error!);await log(c,a.id,result.action!,m,result.target!);return {ok:true};}if(isPricingModule(m)){const result=await changePricing(c,a,m,b);if('error' in result)fail(result.status,result.error??'Pricing request rejected.');await log(c,a.id,result.action??'pricing_change',m,result.target??'');return {ok:true};}if(isDoctorModule(m)){const result=await changeDoctor(c,a,m,b);if('error' in result)fail(result.status,result.error!);await log(c,a.id,result.action!,m,result.target!);return {ok:true};}if(isHospitalModule(m)){const result=await changeHospital(c,a,m,b);if('error' in result)fail(result.status,result.error!);await log(c,a.id,result.action!,m,result.target!);return {ok:true};}let target='';const action='save';const existing=b.edit===true;
 if(m==='treatments'){target=slug(b.slug);const args=[target,str(b.name),choice(b.category,['Medical','Surgical','Wellness']),choice(b.icon,['heart','shield','bone','digest','brain','eye','spark','people']),str(b.description,2000),str(b.questions,2000),integer(b.sort_order),bool(b.published)];const res=existing?await c.query('update public.welmity_care_guides set name=$2,category=$3,icon=$4,description=$5,questions=$6,sort_order=$7,published=$8 where slug=$1',args):await c.query('insert into public.welmity_care_guides(slug,name,category,icon,description,questions,sort_order,published) values($1,$2,$3,$4,$5,$6,$7,$8)',args);if(!res.rowCount)fail(404,'Record not found.')}
 else if(m==='doctors'){target=slug(b.slug);const kind='doctor';const specialties=optional(b.specialty_slugs,2000).split(',').map(s=>s.trim()).filter(Boolean).map(slug);const website=optional(b.website,500);if(website){try{const u=new URL(website);if(u.protocol!=='https:'||u.username||u.password)throw Error()}catch{fail(400,'Use a valid HTTPS website.')}}const verified=bool(b.verified);const published=bool(b.published);if(published&&!verified)fail(400,'Verify provider credentials before publishing.');const args=[target,str(b.name),kind,str(b.city),str(b.description,2000),specialties,website||null,verified,published];const res=existing?await c.query('update public.welmity_providers set name=$2,city=$4,description=$5,specialty_slugs=$6,website=$7,verified_at=case when $8::boolean then coalesce(verified_at,now()) else null end,published=$9 where slug=$1 and kind=$3',args):await c.query("insert into public.welmity_providers(slug,name,kind,city,description,specialty_slugs,website,verified_at,published) values($1,$2,$3,$4,$5,$6,$7,case when $8::boolean then now() else null end,$9)",args);if(!res.rowCount)fail(404,'Record not found.')}
 else if(m==='roles'){const name=str(b.name,80,2);if(!Array.isArray(b.permissions)||b.permissions.some(p=>typeof p!=='string'||!registeredIds.includes(p)))fail(400,'Invalid permissions.');const p=[...new Set(b.permissions as string[])];if(p.some(k=>k.startsWith('campaign_ops.'))&&!(await c.query("select to_regprocedure('welmity_admin.wa_scoped_operator(text,uuid,timestamptz)') is not null ready")).rows[0].ready)fail(409,'Campaign authority migration required.');if(p.some(k=>k.startsWith('org_'))&&!await orgInstalled(c))fail(409,'Organization authorization migration is not installed.');if(p.some(k=>!assignable.includes(k)||dependencies(k).some(d=>!p.includes(d))))fail(400,'Owner-only grant or missing prerequisite.');const prior:string[]=existing?(await c.query(`select permissions from ${S}roles where id=$1 for update`,[uuid(b.id)])).rows[0]?.permissions??[]:[];if(existing){target=uuid(b.id);const r=await c.query(`update ${S}roles set name=$2,permissions=$3 where id=$1 and not is_owner and not exists(select from ${S}users q where q.role_id=$1 and q.qa_account)`,[target,name,p]);if(!r.rowCount)fail(403,'Protected and QA-assigned roles cannot be edited.');}else{target=(await c.query(`insert into ${S}roles(name,permissions) values($1,$2) returning id`,[name,p])).rows[0].id}await c.query(`insert into ${S}audit(actor_id,action,module,target,access_change) values($1,'role_grants','roles',$2,$3::jsonb)`,[a.id,target,JSON.stringify({added:p.filter(x=>!prior.includes(x)),removed:prior.filter(x=>!p.includes(x))})]);}
  else if(m==='users'){const name=str(b.display_name,100);const em=email(b.email);const hasUsername=Object.hasOwn(b,'username'),hasMobile=Object.hasOwn(b,'mobile_e164');const username=validated(()=>normalizeUsername(b.username)),mobile=validated(()=>normalizeMobile(b.mobile_e164));const role=uuid(b.role_id);if(!(await c.query(`select 1 from ${S}roles where id=$1 and not is_owner`,[role])).rowCount)fail(400,'Select a non-owner role.');const active=bool(b.active);const qa=Object.hasOwn(b,'qa_account')?bool(b.qa_account):false;
    const reason=active?null:choice(b.inactive_reason??'suspended',['invited','suspended','deactivated']);let before=null;
    if(b.qa_mfa_exempt===true)fail(409,'QA MFA exemption is not permitted.');
   if(existing){
    const old=(await c.query('select u.qa_account,u.active,u.inactive_reason,r.name as role from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id=$1 for update of u',[uuid(b.id)])).rows[0];
    if(old)before={role:old.role,status:old.active?'active':old.inactive_reason??'inactive'};if(!old||old.qa_account!==qa)fail(409,'Classification changes require a separate security review.');
   }
    const qaExempt=false,qaStatus=qa?(active?'active':'suspended'):'not_qa',effectiveActive=active;
   const ph=b.password?await hashPassword(password(b.password)):null;await c.query(`select set_config('welmity.lead_owner',$1,true)`,[a.id]);if(existing){target=uuid(b.id);const r=await c.query(`update ${S}users u set display_name=$2,email=$3,role_id=$4,active=$5,inactive_reason=$15,password_hash=coalesce($6,password_hash),must_change_password=case when $6::text is not null then true else must_change_password end,username=case when $7::boolean then $8::text else u.username end,mobile_e164=case when $9::boolean then $10::text else u.mobile_e164 end,qa_account=$11,qa_mfa_exempt=$12,qa_status=$13,qa_created_at=case when $11 and not u.qa_account then now() when not $11 then null else u.qa_created_at end,qa_created_by=case when $11 and not u.qa_account then $14 when not $11 then null else u.qa_created_by end from ${S}roles old where u.role_id=old.id and not old.is_owner and u.id=$1`,[target,name,em,role,effectiveActive,ph,hasUsername,username,hasMobile,mobile,qa,qaExempt,qaStatus,a.id,reason]);if(!r.rowCount)fail(403,'Owner account cannot be edited.');await c.query(`delete from ${S}sessions where user_id=$1`,[target]);}else{if(!ph)fail(400,'Temporary password required.');target=(await c.query(`insert into ${S}users(display_name,email,role_id,active,password_hash,username,mobile_e164,qa_account,qa_mfa_exempt,qa_status,qa_created_at,qa_created_by,inactive_reason) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,case when $8 then now() else null end,case when $8 then $11::uuid else null end,$12) returning id`,[name,em,role,effectiveActive,ph,username,mobile,qa,qaExempt,qaStatus,a.id,reason])).rows[0].id;}await c.query(`insert into ${S}audit(actor_id,module,target,action,access_change) select $1,'users',$2,'staff_access_saved',jsonb_build_object('before',$3::jsonb,'after',jsonb_build_object('role',r.name,'status',$4::text)) from ${S}roles r where r.id=$5`,[a.id,target,JSON.stringify(before),active?'active':reason,role]);if(qa)await log(c,a.id,existing?'qa_account_updated':'qa_account_created',m,target);}
 else if(registers.includes(m)){const title=str(b.title),status=choice(b.status,['draft','active','archived']),detail=optional(b.detail);if(existing){target=uuid(b.id);
 if((m==='media'||m==='seo')&&(await c.query("select to_regclass('welmity_admin.register_policy') is not null installed")).rows[0].installed){if(Object.keys(b).some(k=>!['action','edit','module','id','title','status','detail'].includes(k)))fail(400,'Unexpected register field.');const r=await c.query('select welmity_admin.register_edit($1,$2,$3::jsonb) ok',[m,target,JSON.stringify({title,status,...Object.hasOwn(b,'detail')?{detail}:{}})]);if(!r.rows[0].ok)fail(404,'Record not found.');}
 else{const r=await c.query(`update ${S}records set title=$3,status=$4,detail=$5,updated_at=now(),updated_by=$6 where id=$1 and module=$2`,[target,m,title,status,detail,a.id]);if(!r.rowCount)fail(404,'Record not found.')}}else{target=(await c.query(`insert into ${S}records(module,title,status,detail,updated_by) values($1,$2,$3,$4,$5) returning id`,[m,title,status,detail,a.id])).rows[0].id}}
 else fail(403,'Read only module.');await log(c,a.id,action,m,target);return {ok:true}}
export async function GET(r:NextRequest){
 if(adminMaintenanceEnabled())return adminMaintenanceResponse();
try{
 const profile=runtimeProfile();if(profile==='request')fail(403,'Scoped administration is not released.');
 if(profile!=='operations'&&profile!=='transition')fail(403,'Request service required.');
 adminOrigin();return out(await transaction(async c=>{const query=r.nextUrl.searchParams;if([...query.keys()].some(k=>k!=='module')||query.getAll('module').length>1||query.get('module')==='')fail(400,'Invalid module selector.');const m=query.get('module');const a=await actor(c,r,m?'other':'identity',m&&(m.startsWith('overview:')||['dashboard','users','roles','audit','communications-foundation','call-management','follow-up-centre'].includes(m))?'read':undefined);
 if(m==='administration-overview'){
  if(a.qa_account||a.must_change_password||!(can(a,'users.read')&&adminRegisterPage(a,'users')||can(a,'roles.read')&&adminRegisterPage(a,'roles')))fail(403,'Administration access required.');
  return administrationOverview(c,a);
 }
 if(!m&&a.qa_account)return {actor:{...jsonActor(a),document_read:false,whatsapp_staff_read:false}};
 if(m==='dashboard'){
  if(a.qa_account||a.must_change_password)fail(403,'Dashboard unavailable.');
  requirePermission(a,m);
  const part=r.headers.get('x-welmity-summary');
  if(part!==null){
   if(part!=='work'&&part!=='activity'&&part!=='inbox')return fail(400,'Invalid summary.');
   if(r.headers.get('x-welmity-scope')!==leadScope(r,a)||part==='inbox'&&!a.is_owner)return fail(403,'Access changed.');
   return commandSummary(c,a,part);
  }
  return dashboardMetrics(c,a);
 }
 if(m?.startsWith('overview:')){
  const source=m.slice('overview:'.length);
  if(!kpiAuthorized(a,source))fail(403,'Overview unavailable.');
  return workspaceMetrics(c,a,source);
 }
 if(m==='communications-foundation'||m==='call-management'||m==='follow-up-centre'){
  const result=await communicationMetrics(c,a,m);
  if(!result)fail(403,'Overview unavailable.');
  return result;
 }
 if(m&&!a.is_owner&&canReadReport(a,m)){
  if(m==='amity-personality')return personalityOverview(c);
  if(m==='amity-engagement')return engagementOverview(c);
  if(m==='amity-knowledge')return {...await knowledgeOverview(),history:[]};
  if(m==='amity-languages')return languageOverview(c);
  if(m==='amity-performance')return {...await listAmityPerformance(c),publicControl:null};
   if(m==='amity-analytics')return listAmityAnalytics(c);
   if(m==='amity-conversion')return listAmityConversion(c);
 }
 if(!m)return {actor:{ownerCard:protectedOwner(a)?{...await ownerProfile(c,a),fresh:false}:undefined,...await securityAccess(c,a,r.cookies.get(cookieName)!.value),...jsonActor({...a,...await emsNavigation(c,a)}),removalPages:removalPages(a),leadScope:leadScope(r,a),document_read:await delegatedNavigation(c,a),whatsapp_staff_read:await staffWhatsAppNavigation(c,a)}};if(a.must_change_password)fail(403,'Change your temporary password first.');if(m==='security-activity')return {rows:(await c.query(`select id,action,created_at,case when action like 'security_notice_%' then target else '' end as target from ${S}audit where actor_id=$1 and module='users' and action=any($2::text[]) order by created_at desc limit 100`,[a.id,["login","login_otp_success_email","login_otp_success_whatsapp","password_changed","password_recovered_email","password_recovered_whatsapp","recovery_otp_requested_email","recovery_otp_requested_whatsapp","recovery_otp_provider_accepted","recovery_otp_delivery_failed","recovery_otp_invalid","recovery_otp_attempts_exhausted","login_otp_attempts_exhausted","security_notice_prepared","security_notice_claimed","security_notice_provider_accepted","security_notice_unknown","mfa_trial_started","mfa_trial_verified","mfa_trial_exhausted","mfa_activated","mfa_deactivated","mfa_settings_invalid","mfa_challenge_started","mfa_challenge_invalid","mfa_challenge_exhausted","mfa_login_success_password","mfa_login_success_email","mfa_login_success_whatsapp","mfa_recovery_codes_generated","mfa_recovery_codes_invalid","mfa_recovery_code_used_password","mfa_recovery_code_used_email","mfa_recovery_code_used_whatsapp","mfa_contact_requested_email","mfa_contact_requested_whatsapp","mfa_contact_provider_accepted","mfa_contact_delivery_failed","mfa_contact_login_email_after_password","mfa_contact_login_whatsapp_after_password","mfa_contact_login_email_after_whatsapp","mfa_contact_login_whatsapp_after_email","session_revoked_other","session_revoked_others","device_registered","device_renamed","device_removed","device_recognized_login","device_unrecognized_login","device_registration_invalid"]])).rows};const directory=directoryModule(m);if(!a.is_owner&&directory!==null){const access=await emsPolicy(c,a);if(!access.allows('directory-business')||!canAccessDirectory(a,directory)||directory!=='overview'&&!adminPageAllowed(a,'contact-directory/'+m))fail(403,'Directory unavailable.');return listContactDirectory(c,directory,false,'',0,access.ids('directory-business'))}if(!a.is_owner&&scopedRegister(m)){const policy=await emsPolicy(c,a);if(!policy.allows(m)||m==='directory-business')fail(403,'Register unavailable.');return policy.project(m,await list(c,a,m) as {rows:Record<string,unknown>[];roles?:Record<string,unknown>[]})}return list(c,a,m)}))}catch(e){return error(e)}}
// Explicit version reservation; no mutation of the current document or existing Drive objects.
async function versionUpload(r:NextRequest){
 const owner=await transaction(async c=>{const a=await actor(c,r);if(!canAccessDocuments(a)||!pilotEnabled()||!departmentEnabled()||!versionsEnabled())fail(403,'Version storage disabled or access denied.');return a.id;});
 if(!r.headers.get('content-type')?.startsWith('application/json'))fail(415,'JSON required.');
 let b:Record<string,unknown>;try{b=JSON.parse((await readLimited(r,3*1024*1024)).toString('utf8'));}catch{fail(400,'Invalid or oversized version request.');}
 if(!b||Object.keys(b).sort().join(',')!=='data,documentId,expectedVersion,mime,nonConfidential,notes,operationId'||!versionUuid(b.documentId)||!versionUuid(b.operationId)||!Number.isSafeInteger(b.expectedVersion)||Number(b.expectedVersion)<1)fail(400,'Invalid version request.');
 const id=b.documentId,operationId=b.operationId;
 const source=await transaction(async c=>{const a=await actor(c,r);if(a.id!==owner||!canAccessDocuments(a)||!pilotEnabled()||!departmentEnabled()||!versionsEnabled())fail(403,'Access changed.');const row=(await c.query('select * from welmity_admin.drive_document_registry where id=$1',[id])).rows[0];if(!row||row.status!=='ready'||row.version_no!==b.expectedVersion)fail(409,'Current document changed. Refresh history.');return row;});
 let token:string,driveId:string;try{token=await pilotToken();await verifyNamedRegistered(token,source);driveId=await reserveDriveId(token,fetch,source.folder_id);}catch{fail(502,'Current document or Drive location could not be verified.');}
 const reservation=await transaction(async c=>{
  const a=await actor(c,r);if(a.id!==owner||!canAccessDocuments(a)||!pilotEnabled()||!departmentEnabled()||!versionsEnabled())fail(403,'Access changed.');
  // Share the checksum lock with ordinary uploads. No provider writes inside the reservation transaction.
  await c.query('select pg_advisory_xact_lock(61702831)');
  const row=(await c.query('select * from welmity_admin.drive_document_registry where id=$1 for update nowait',[id])).rows[0];
  if(!row||row.status!=='ready'||row.version_no!==b.expectedVersion||row.drive_id!==source.drive_id||row.sha256!==source.sha256||row.name!==source.name||!sameVersionLocation(row,source))fail(409,'Current document changed. Refresh history.');
  const existing=(await c.query('select * from welmity_admin.drive_document_versions where id=$1',[operationId])).rows[0];
  if(existing){let file:ReturnType<typeof versionFile>;try{file=versionFile(row,existing.version_no,b.data,b.mime,b.notes,b.nonConfidential);}catch{fail(400,'Invalid version data.');}if(existing.document_id!==id||existing.created_by!==a.id||existing.sha256!==file.sha||existing.notes!==b.notes||existing.name!==file.name||!sameVersionLocation(row,existing))fail(409,'Version operation reference already used.');return {existing:true,status:existing.status,version:existing.version_no,file};}
  const n=Number((await c.query('select coalesce(max(version_no),1)+1 as n from welmity_admin.drive_document_versions where document_id=$1',[id])).rows[0].n);
  let file:ReturnType<typeof versionFile>;try{file=versionFile(row,n,b.data,b.mime,b.notes,b.nonConfidential);}catch(e){fail(400,e instanceof Error?e.message:'Invalid version file.');}
  const dup=await c.query('select 1 from welmity_admin.drive_document_registry where sha256=$1 union all select 1 from welmity_admin.drive_document_versions where sha256=$1 limit 1',[file.sha]);if(dup.rowCount)fail(409,'Identical content is already retained. Use the existing document or version.');
  await c.query("insert into welmity_admin.drive_document_versions(id,document_id,version_no,drive_id,name,mime,sha256,size_bytes,folder_id,subfolder_id,subfolder_name,status,notes,created_by,created_at) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'ready','Original registered file',$12,$13) on conflict(document_id,version_no) do nothing",[driveRegistryUUID(),id,row.version_no,row.drive_id,row.name,row.mime,row.sha256,row.size_bytes,row.folder_id,row.subfolder_id,row.subfolder_name,row.created_by,row.created_at]);
  await c.query('insert into welmity_admin.drive_document_versions(id,document_id,version_no,drive_id,name,mime,sha256,size_bytes,folder_id,subfolder_id,subfolder_name,notes,created_by) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)',[operationId,id,n,driveId,file.name,file.mime,file.sha,file.bytes.length,file.folderId,file.subfolderId??null,file.subfolderName??null,b.notes,a.id]);await log(c,a.id,'drive_version_reserved','document-management',id);return {existing:false,status:'pending',version:n,file};
 });
 if(reservation.existing)return out({id:operationId,status:reservation.status,version:reservation.version},reservation.status==='ready'?200:202);
 let ready=false;try{await writeRegisteredCopy(token,driveId,reservation.file);ready=true;}catch{}
 await transaction(async c=>{const result=await c.query("update welmity_admin.drive_document_versions set status=$2,updated_at=now() where id=$1 and status in ('pending','uncertain')",[operationId,ready?'ready':'uncertain']);if(result.rowCount)await log(c,owner,ready?'drive_version_verified':'drive_version_uncertain','document-management',id);});documentSnapshotCache.invalidate();
 await transaction(async c=>{const a=await actor(c,r);if(a.id!==owner||!canAccessDocuments(a)||!pilotEnabled()||!departmentEnabled()||!versionsEnabled())fail(403,'Access changed.');});
 return out({id:operationId,status:ready?'ready':'uncertain',version:reservation.version},ready?201:202);
}

// Pilot-specific upload entry point; original JSON limits remain unchanged.
async function pilotUpload(r:NextRequest){
 const owner=await transaction(async c=>{const a=await actor(c,r);if(!canAccessDocuments(a)||!pilotEnabled())fail(403,'Document pilot disabled or access denied.');return a.id;});
 if(!r.headers.get('content-type')?.startsWith('application/json'))fail(415,'JSON required.');
 let file:ReturnType<typeof validatePilotFile>;try{file=validatePilotFile(JSON.parse((await readLimited(r,3*1024*1024)).toString('utf8')));}catch(e){fail(400,e instanceof Error?e.message:'Invalid file.');}
 return persistPilotUpload(r,owner,file);
}
type AttachmentSource={mailboxId:string;address:string;folder:'inbox'|'sent';messageId:string;attachmentId:string};
async function persistPilotUpload(r:NextRequest,owner:string,file:ReturnType<typeof validatePilotFile>,source?:AttachmentSource){
 const existing=await transaction(async c=>{const a=await actor(c,r);if(a.id!==owner||!canAccessDocuments(a)||!pilotEnabled())fail(403,'Access changed.');if(source){if(!canAccessEmail(a)||!zohoAttachmentsEnabled()||!departmentEnabled()||!(await c.query('select 1 from welmity_admin.email_mailboxes where id=$1 and address=$2 and active',[source.mailboxId,source.address])).rowCount)fail(403,'Attachment access changed.');}return (await c.query('select id,status from welmity_admin.drive_document_registry where sha256=$1 union all select document_id as id,status from welmity_admin.drive_document_versions where sha256=$1 limit 1',[file.sha])).rows[0];});
 if(existing)fail(409,'Identical file is already registered or awaiting verification. Review Upload history.');
 let token:string,driveId:string;try{token=await pilotToken();driveId=await reserveDriveId(token,fetch,file.folderId);}catch{fail(502,'Google Drive is unavailable or the selected folder is not writable.');}
 if(file.subfolderName){
  const name=file.subfolderName;
  const lookup=async()=>transaction(async c=>{const a=await actor(c,r);if(a.id!==owner||!canAccessDocuments(a)||!organizationEnabled())fail(403,'Organized storage disabled or access changed.');if(source&&(!canAccessEmail(a)||!zohoAttachmentsEnabled()||!(await c.query('select 1 from welmity_admin.email_mailboxes where id=$1 and address=$2 and active',[source.mailboxId,source.address])).rowCount))fail(403,'Attachment access changed.');return (await c.query('select drive_id from welmity_admin.drive_folder_registry where department_id=$1 and folder_name=$2',[file.folderId,name])).rows[0]?.drive_id as string|undefined;});
  let folderId=await lookup();
  if(!folderId){let candidate:string;try{candidate=await reserveDriveId(token,fetch,file.folderId);}catch{fail(502,'Unable to reserve folder ID.');}
   folderId=await transaction(async c=>{const a=await actor(c,r);if(a.id!==owner||!canAccessDocuments(a)||!organizationEnabled())fail(403,'Organized storage disabled or access changed.');if(source&&(!canAccessEmail(a)||!zohoAttachmentsEnabled()||!(await c.query('select 1 from welmity_admin.email_mailboxes where id=$1 and address=$2 and active',[source.mailboxId,source.address])).rowCount))fail(403,'Attachment access changed.');const result=await c.query('insert into welmity_admin.drive_folder_registry(department_id,folder_name,drive_id,created_by) values($1,$2,$3,$4) on conflict(department_id,folder_name) do nothing returning drive_id',[file.folderId,name,candidate,a.id]);if(result.rowCount)await log(c,a.id,'drive_folder_reserved','document-management',candidate);const row=(await c.query('select drive_id from welmity_admin.drive_folder_registry where department_id=$1 and folder_name=$2',[file.folderId,name])).rows[0];if(!row)fail(409,'Folder reservation unavailable. Retry.');return row.drive_id as string;});
  }
  try{file.subfolderId=await ensureOrganizationFolder(token,file.folderId,name,folderId);}catch{fail(502,'Organized folder unavailable or name conflicts. Review Drive before retrying; the reserved ID is retained.');}
 }
 const id=driveRegistryUUID();
 await transaction(async c=>{const a=await actor(c,r);if(a.id!==owner||!canAccessDocuments(a)||!pilotEnabled()||(file.subfolderName&&!organizationEnabled()))fail(403,'Access changed.');if(source){if(!canAccessEmail(a)||!zohoAttachmentsEnabled()||!departmentEnabled()||!(await c.query('select 1 from welmity_admin.email_mailboxes where id=$1 and address=$2 and active',[source.mailboxId,source.address])).rowCount)fail(403,'Attachment access changed.');}await c.query('select pg_advisory_xact_lock(61702831)');if((await c.query('select 1 from welmity_admin.drive_document_versions where sha256=$1 limit 1',[file.sha])).rowCount)fail(409,'Identical file is already retained in version history.');const result=await c.query('insert into welmity_admin.drive_document_registry(id,drive_id,name,mime,sha256,size_bytes,created_by,folder_id,subfolder_id,subfolder_name) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) on conflict(sha256) where copy_of is null do nothing returning id',[id,driveId,file.name,file.mime,file.sha,file.bytes.length,a.id,file.folderId,file.subfolderId??null,file.subfolderName??null]);if(!result.rowCount)fail(409,'Identical file is already registered.');await log(c,a.id,'drive_upload_reserved','document-management',id);if(source)await log(c,a.id,'zoho_attachment_storage_reserved','document-management',JSON.stringify({documentId:id,mailboxId:source.mailboxId,folder:source.folder,messageId:source.messageId,attachmentId:source.attachmentId}));});
 documentSnapshotCache.invalidate();
 let ready=false;try{await writePilot(token,driveId,file);ready=true;}catch{}
 // Persist outcome even if session changes; never retry ambiguous uploads automatically.
 await transaction(async c=>{await c.query('update welmity_admin.drive_document_registry set status=$2,updated_at=now() where id=$1',[id,ready?'ready':'uncertain']);await log(c,owner,ready?'drive_upload_verified':'drive_upload_uncertain','document-management',id);});
 documentSnapshotCache.invalidate();
 await transaction(async c=>{const a=await actor(c,r);if(a.id!==owner||!canAccessDocuments(a)||!pilotEnabled())fail(403,'Access changed.');if(source){if(!canAccessEmail(a)||!zohoAttachmentsEnabled()||!departmentEnabled()||!(await c.query('select 1 from welmity_admin.email_mailboxes where id=$1 and address=$2 and active',[source.mailboxId,source.address])).rowCount)fail(403,'Attachment access changed.');}});
 return out({id,status:ready?'ready':'uncertain'},ready?201:202);
}

type MailAction=Extract<CommunicationAction,`email-${string}`>;

import {liveList,liveMessage,type LiveFolder} from '../../../lib/admin/zoho-connectivity';
type LiveIdentity={id:string;address:string;mailbox:string;parent:string;alias:boolean;binding:string;revision:string;signature:string};
const personal='welmity_admin.mail_personal_167';
async function mailContext(c:PoolClient,r:NextRequest,b:Record<string,unknown>,existing?:Actor){
 const a=existing??await actor(c,r);
 if(a.must_change_password||a.qa_account||!a.is_owner&&!zohoKeys.some(k=>permitsCommunication(a,k))&&!a.permissions.includes('workspace_summary.mail_counts'))fail(403,'Mail unavailable.');
 const allowed=(key:MailAction)=>permitsCommunication(a,key);
 const boxes=(await c.query<LiveIdentity>('select * from welmity_admin.mail_book_167()')).rows;
 const scope=sha(JSON.stringify([r.cookies.get(cookieName)?.value,a.id,a.is_owner,[...a.permissions].sort(),boxes,zohoReadEnabled(),zohoSendEnabled(),zohoAttachmentsEnabled(),zohoLocalAttachmentsEnabled()]));
 if(b.op!=='init'&&scope!==b.scope)fail(403,'Mail access changed. Reopen Mail.');
 const box=boxes.find(x=>x.id===b.mailbox);
 return {a,allowed,scope,boxes,box};
}
async function personalMail(c:PoolClient,r:NextRequest,b:Record<string,unknown>){
 const {a,allowed,scope,boxes,box}=await mailContext(c,r,b);
 const need=(k:MailAction)=>{if(!allowed(k))fail(403,'Mail permission required.')};
 const op=b.op;
 if(op==='init'){
  const access=a.is_owner||zohoKeys.some(k=>permitsCommunication(a,k));
  const {lastMailbox,...settings}=(await c.query(`select value from ${personal} where employee=$1 and kind='settings' and id=$1`,[a.id])).rows[0]?.value??{};
  if(settings.preferred&&!boxes.some(x=>x.id===settings.preferred))delete settings.preferred;
  const selected=access?(boxes.find(x=>x.id===lastMailbox)??boxes.find(x=>x.id===settings.preferred)??boxes[0])?.id:null;
  return {owner:a.is_owner,displayName:a.display_name,scope,selected,boxes:access?boxes.map(({address,id,signature})=>({address,id,signature:allowed('email-compose.send')||allowed('email-accounts.view')?signature:''})):[],settings,upload:zohoLocalAttachmentsEnabled()&&allowed('email-compose.attach'),drive:a.is_owner&&pilotEnabled()&&zohoOutgoingAttachmentsEnabled(),registered:a.is_owner?new Set(boxes.map(x=>x.mailbox)).size:null};
 }
 if(op==='verify')return {scope};
 if(op==='selectMailbox'){
  if(!box||!a.is_owner&&!zohoKeys.some(k=>permitsCommunication(a,k)))fail(403,'Mailbox no longer authorized. Reopen Mail.');
  await c.query(`insert into ${personal} as current_settings(employee,id,kind,value) values($1,$1,'settings',$2) on conflict(employee,kind,id) do update set value=current_settings.value||excluded.value,updated_at=now()`,[a.id,{lastMailbox:box.id}]);
  return {ok:true};
 }
 if(op==='settings'){
  need('email-settings.view');const value=b.value as Record<string,unknown>;
  if(!value||typeof value!=='object'||Object.entries(value).some(([k,v])=>['compact','plain','autoRead','notify','autoFiles','signatureOn'].includes(k)?typeof v!=='boolean':k==='designation'?!validDesignation(v):k==='signature'?typeof v!=='string'||v.length>2000:k==='preferred'?v!==''&&!boxes.some(x=>x.id===v):true))fail(400,'Invalid settings.');
  await c.query(`insert into ${personal} as current_settings(employee,id,kind,value) values($1,$1,'settings',$2) on conflict(employee,kind,id) do update set value=excluded.value||jsonb_strip_nulls(jsonb_build_object('lastMailbox',current_settings.value->'lastMailbox')),updated_at=now()`,[a.id,value]);return {ok:true};
 }
 if(op==='templates'){
  if(!allowed('email-compose.send')&&!allowed('email-inbox.reply')&&!allowed('email-compose.forward'))fail(403,'Compose unavailable.');
  return {rows:(await c.query(`select id,subject,body from welmity_admin.email_preparations where kind='template' and state='draft' and not trashed and expires_at>now() order by subject limit 500`)).rows};
 }
 if(op==='history'||op==='scheduled'){
  need(op==='history'?'email-delivery.reports':'email-scheduled.view');
  if(op==='scheduled'&&!box)fail(403,'Choose an address.');
  const offset=Number(b.offset??0);if(!Number.isSafeInteger(offset)||offset<0)fail(400,'Invalid page.');
  const fields=['search','from','employee','status','after','before'].map(k=>String(b[k]??'').slice(0,200));
  const rows=(await c.query(`select id,employee,stamp,details-'fingerprint'-'draft' as details,outcome from welmity_admin.mail_history_167() where
   ($1::text is null or (details->>'from'=$1 and details->>'schedule' is not null and outcome in ('zoho_send_accepted','zoho_send_unknown')))
   and ($2='' or strpos(lower(concat_ws(' ',details->>'subject',details->>'to',details->>'from')),lower($2))>0)
   and ($3='' or strpos(lower(details->>'from'),lower($3))>0) and ($4='' or strpos(lower(employee),lower($4))>0)
   and ($5='' or outcome=$5) and ($6='' or (stamp at time zone 'Asia/Kolkata')::date>=nullif($6,'')::date)
   and ($7='' or (stamp at time zone 'Asia/Kolkata')::date<=nullif($7,'')::date) order by stamp desc,id limit 26 offset $8`,[op==='scheduled'?box?.address:null,...fields,offset])).rows;
  return {rows:rows.slice(0,25),more:rows.length>25};
 }
 if(!box)fail(403,'Address unavailable.');
 if(op==='drafts'){
  need('email-drafts.view');const rows=(await c.query(`select id,revision,value,updated_at from ${personal} where employee=$1 and identity_id=$2 and kind='draft' order by updated_at desc`,[a.id,box.id])).rows;
  const legacy=(await c.query(`select id,revision,jsonb_build_object('to',recipient,'subject',subject,'content',body,'plain',true) value,updated_at,true legacy from welmity_admin.email_preparations where kind='draft' and state='draft' and not trashed and expires_at>now() and (delegated_address=$1 or ($2 and mailbox_id=$3 and delegated_address is null))`,[box.id,a.is_owner&&!box.alias,box.mailbox])).rows;
  return {rows:[...rows,...legacy]};
 }
 const id=uuid(b.id),rev=Number(b.revision);
 if(!Number.isSafeInteger(rev)||rev<0)fail(400,'Draft version required.');
 if(op==='discard'){
  if(b.legacy===true||!allowed('email-compose.send'))need('email-drafts.trash');const removed=b.legacy===true?await c.query(`update welmity_admin.email_preparations set trashed=true,state='archived',revision=revision+1,expires_at=least(expires_at,now()+interval '7 days') where id=$1 and revision=$2 and kind='draft' and state='draft' and (delegated_address=$3 or ($4 and mailbox_id=$5 and delegated_address is null))`,[id,rev,box.id,a.is_owner&&!box.alias,box.mailbox]):await c.query(`delete from ${personal} where employee=$1 and id=$2 and identity_id=$3 and kind='draft' and revision=$4`,[a.id,id,box.id,rev]);
  if(!removed.rowCount)fail(409,'Draft changed.');await log(c,a.id,'email_draft_discard','email',id);return {ok:true};
 }
 if(op!=='save')fail(400,'Unknown operation.');
 const v=b.value as Record<string,unknown>;
 if(!v||typeof v!=='object'||Array.isArray(v)||Object.entries(v).some(([k,x])=>['branded','plain','missing','includeFiles'].includes(k)?typeof x!=='boolean':k==='designation'?!validDesignation(x):!['subject','to','cc','bcc','content','when','template','intent','original','folder','quote'].includes(k)||typeof x!=='string'||x.length>24000)||JSON.stringify(v).length>48000)fail(400,'Invalid or oversized draft.');
 if(!allowed('email-compose.send')&&!(v.intent==='reply'&&allowed('email-inbox.reply'))&&!(v.intent==='forward'&&allowed('email-compose.forward')))need(rev?'email-drafts.edit':'email-drafts.create');
 if(b.legacy===true)fail(409,'Open as a copy before saving this legacy draft.');
 if(!rev)await c.query('select welmity_admin.mail_expire_167()');
 const saved=rev?await c.query(`update ${personal} set value=$4,revision=revision+1,updated_at=now() where employee=$1 and id=$2 and identity_id=$3 and revision=$5 and kind='draft' returning revision`,[a.id,id,box.id,v,rev]):await c.query(`insert into ${personal}(employee,id,identity_id,value,kind) select $1,$2,$3,$4,'draft' where (select count(*) from ${personal} where kind='draft' and employee=$1)<500 on conflict do nothing returning revision`,[a.id,id,box.id,v]);
 if(!saved.rowCount)fail(409,'Draft changed elsewhere or draft limit reached.');await log(c,a.id,'email_draft_saved','email',id);return saved.rows[0];
}
async function liveReservation(c:PoolClient,r:NextRequest,b:Record<string,unknown>,send=false){
 const {a,allowed,box}=await mailContext(c,r,b);if(!box)fail(403,'Address unavailable.');
 const channels=a.is_owner?await credentialsFor(c,{id:box.mailbox,address:box.parent}):await resolveAddress(c,box.id);
 const ch=channels?.[send?'send':'read'];if(!ch||a.is_owner&&sha(JSON.stringify(channels))!==box.binding)fail(409,'Connection unavailable. Check the account in Email Accounts.');
 const credential={...ch,delegation:{alias:box.alias,parent:box.parent}};
 return {...box,actorId:a.id,credential,owner:a.is_owner,allowed,a};
}
type Reservation=Awaited<ReturnType<typeof liveReservation>>;
function liveGateway(r:NextRequest,b:Record<string,unknown>,m:Reservation,send=false,extra?:(c:PoolClient)=>Promise<void>){
 const authorize=async(c:PoolClient,a?:Actor)=>{await mailContext(c,r,b,a);if(extra)await extra(c)};
 return {...zohoProviderGateway(r,m,!send,send,authorize,send?'send':'read',true),authorize};
}
async function liveRead(r:NextRequest,b:Record<string,unknown>){
 const op=choice(b.op,['list','body','files','drive','download','read','unread','star','unstar','archive','unarchive','trash','restoreTrash']);
 const folder=choice(b.folder,['inbox','sent','trash','archive']) as LiveFolder;
 const view=choice(b.view,['inbox','sent','archive','trash','starred']);
 const m=await transaction(c=>liveReservation(c,r,b)),can=m.allowed;
 const destination=choice(b.destinationFolder??'inbox',['inbox','sent']);
 if(!zohoReadEnabled()||!can(`email-${view}.view` as MailAction)||!can(`email-${folder}.view` as MailAction)||folder!==view&&!((view==='inbox'||view==='sent')&&(folder==='inbox'||folder==='sent'))&&(!['archive','starred'].includes(view)||folder==='trash')||folder==='trash'&&(!can('email-inbox.view')||!can('email-sent.view')))fail(403,'Folder unavailable.');
 if(['files','download','drive'].includes(op)){
  const access=(f:'inbox'|'sent')=>can(`email-${f}.${op==='files'?'attachments':'download'}` as MailAction);
  if(!zohoAttachmentsEnabled()||!m.owner&&!(folder==='inbox'||folder==='sent'?access(folder):access('inbox')&&access('sent'))||op==='drive'&&(!m.owner||!canAccessDocuments(m.a)||!pilotEnabled()||!departmentEnabled()||folder!=='inbox'&&folder!=='sent'))fail(403,'Attachment access denied.');
 }else if(op==='restoreTrash'||op==='unarchive'){
  if(op==='restoreTrash'?(folder!=='trash'||!can('email-trash.restore')):(!can('email-archive.restore')||view!=='archive'))fail(403,'Restore unavailable.');
  if(op==='unarchive'&&folder==='archive'&&!can(`email-${destination}.view` as MailAction))fail(403,'Restore destination is not authorized.');
 }else if(!['list','body'].includes(op)&&(!m.owner&&(folder!=='inbox'&&folder!=='sent'||!can(`email-${folder}.manage` as MailAction))||folder==='trash'&&['trash','archive'].includes(op)))fail(403,'Message action unavailable.');
 const start=Number(b.start??1),filter=choice(b.filter??'all',['all','read','unread']),term=String(b.search??'').trim(),field=choice(b.field??'entire',['entire','sender','to','subject','content']),thread=String(b.thread??'');
 if(!Number.isSafeInteger(start)||start<1||start>10001||term.length>120||/[:\r\n]/.test(term)||thread&&!/^\d{1,32}$/.test(thread))fail(400,'Invalid search or page.');
 const folders:LiveFolder[]=view==='starred'||view==='archive'||thread&&['inbox','sent'].includes(view)?(['inbox','sent',...(view==='archive'?['archive']:[])] as LiveFolder[]).filter(f=>can(`email-${f}.view` as MailAction)):[folder];
 const gateway=liveGateway(r,b,m),message=String(b.message??'');
 let reason=op==='list'?'Zoho message retrieval failed. Refresh the folder to retry.':'Zoho did not confirm this request. Check the address, file size and folder.';
 const result=await (op==='list'?liveList(m.address,m.credential,gateway.request,folders,view,start,filter,term,field,thread).then(data=>({kind:'list' as const,...data})):liveMessage(m.address,m.credential,gateway.request,folder,message,op,String(b.attachment??''),destination)).catch((e:unknown)=>{if(e instanceof ZohoFailure)reason=e.message;return null});
 await transaction(async c=>{await gateway.authorize(c);await log(c,m.actorId,'mail_'+op+(result?'':'_unconfirmed'),'email',m.id)});
 if(!result)fail(gateway.state.message?429:502,gateway.state.message||reason);
 if(result.kind!=='binary')return out(result);
 if(op==='drive'){
  const d=b.destination as Record<string,unknown>;
  if(!d||typeof d.name!=='string'||typeof d.folderId!=='string'||d.nonConfidential!==true||!result.verifiedMime||attachmentMime(d.name)!==result.verifiedMime||d.name.slice(d.name.lastIndexOf('.')).toLowerCase()!==result.row.name.slice(result.row.name.lastIndexOf('.')).toLowerCase())fail(400,'Confirm a non-confidential file and preserve its extension.');
  const file=validatePilotFile({name:d.name,mime:result.verifiedMime,data:result.bytes.toString('base64'),folderId:d.folderId,nonConfidential:true,...('organization' in d?{organization:d.organization}:{})});
  return persistPilotUpload(r,m.actorId,file,{mailboxId:m.mailbox,address:m.parent,folder:folder as 'inbox'|'sent',messageId:message,attachmentId:result.row.id});
 }
 let at=0;const stream=new ReadableStream<Uint8Array>({pull(controller){if(at>=result.bytes.length)return controller.close();controller.enqueue(new Uint8Array(result.bytes.subarray(at,at+65536)));at+=65536}});
 return new NextResponse(stream,{headers:{'Content-Type':'application/octet-stream','Content-Disposition':'attachment','Cache-Control':'private, no-store','Vary':'Cookie','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox",'X-Welmity-Attachment-Mime':result.verifiedMime??'application/octet-stream'}});
}
import {cleanRich,escaped} from '../../../lib/admin/mail-rich';
import {validDesignation,type MailBrand} from '../../../lib/admin/mail-brand';
import {attachmentMatches} from '../../../lib/admin/zoho-connectivity';
async function liveSend(r:NextRequest,b:Record<string,unknown>,uploads:File[]){
 const d=validateZohoSend(b.message),intent=choice(b.intent,['new','reply','forward']);
 if(!d||!!d.replyId!==(intent==='reply')||d.mailboxId!==b.mailbox||/\{\{[^}]+\}\}/.test(d.subject+d.content))fail(400,'Check addresses, subject, placeholders and schedule (2 minutes to 30 days ahead).');
 d.id=d.id.toLowerCase();
 const drive=b.drive?validateDriveMailSelection(b.drive):[];
 if(!drive||uploads.length+drive.length>3||uploads.reduce((n,f)=>n+f.size,0)>4194304)fail(413,'Use up to three files and 4 MiB total local uploads.');
 const m=await transaction(c=>liveReservation(c,r,b,true));
 if(!zohoSendEnabled()||!m.allowed(intent==='reply'?'email-inbox.reply':intent==='forward'?'email-compose.forward':'email-compose.send')||d.schedule&&!m.allowed('email-scheduled.send'))fail(403,'Sending unavailable.');
 if(uploads.length&&(!m.allowed('email-compose.attach')||!zohoLocalAttachmentsEnabled())||drive.length&&(!canAccessDocuments(m.a)||!pilotEnabled()||!zohoOutgoingAttachmentsEnabled()))fail(403,'Attachment upload unavailable.');
 if(b.rich===true){d.format='html';d.content=cleanRich(d.content);if(!d.content.trim()||/<img /i.test(d.content)&&(!zohoLocalAttachmentsEnabled()||!m.allowed('email-compose.attach')))fail(400,'Empty message or inline image unavailable.');}
 const files:OutgoingZohoFile[]=[];
 for(const f of uploads){const bytes=Buffer.from(await f.arrayBuffer()),mime=attachmentMime(f.name);if(!mime||!attachmentMatches(f.name,bytes)||!/^[a-z0-9][a-z0-9 ._()-]{0,119}$/i.test(f.name)||f.name.includes('..'))fail(400,'Use PDF, JPEG or PNG with a simple filename.');files.push({name:f.name,mime,bytes})}
 const docs=async(c:PoolClient)=>{
  const allowed=publicFolders().filter(f=>departmentEnabled()||f.name==='16 Templates').map(f=>f.id),rows=[];
  for(const x of drive){const row=(await c.query(`select id,drive_id,name,mime,size_bytes,sha256,status,folder_id,subfolder_id,subfolder_name,version_no from welmity_admin.drive_document_registry where id=$1 and status='ready' and folder_id=any($2::text[])`,[x.id,allowed])).rows[0];if(!row||driveMailRevision(row)!==x.revision)fail(409,'Drive selection changed.');rows.push(row)}return rows;
 };
 if(drive.length){const rows=await transaction(docs);if(!outgoingSizeAllowed(rows.map(x=>Number(x.size_bytes))))fail(413,'Drive attachment limit exceeded.');const token=await pilotToken();for(const row of rows){const bytes=await downloadPilot(token,row);if(bytes.length!==Number(row.size_bytes))fail(409,'Drive selection changed.');files.push({name:row.name,mime:row.mime,bytes})}}
 const gateway=liveGateway(r,b,m,true,drive.length?async c=>{await docs(c)}:undefined);
 if(intent!=='new'){
  const folder=choice(b.folder,['inbox','sent']) as 'inbox'|'sent';
  if(!m.allowed(`email-${folder}.view`)||!zohoReadEnabled()||intent==='reply'&&folder!=='inbox')fail(403,'Original message unavailable.');
  const read=await transaction(c=>liveReservation(c,r,b)),g=liveGateway(r,b,read);
  const source=await liveMessage(m.address,read.credential,g.request,folder,String(d.replyId??b.original),'body','','').catch(()=>null);
  if(source?.kind!=='body')fail(409,g.state.message||'Cannot verify the original message.');
  if(intent==='forward'&&b.includeFiles===true){
   if(!zohoAttachmentsEnabled()||!zohoOutgoingAttachmentsEnabled()||!m.allowed('email-compose.attach')||!m.allowed(`email-${folder}.download`))fail(403,'Forward attachments unavailable.');
   const fetchFile=(id:string)=>liveMessage(m.address,read.credential,g.request,folder,String(b.original),id?'download':'files',id,'inbox');
   const info=await fetchFile('');if(info.kind!=='files'||!info.rows.length||files.length+info.rows.length>3||info.rows.some(x=>!x.mime||x.size>4194304)||files.reduce((n,x)=>n+x.bytes.length,0)+info.rows.reduce((n,x)=>n+x.size,0)>6291456)fail(400,'Original files exceed the supported count, type or size. Review before forwarding without them.');
   for(const x of info.rows){const f=await fetchFile(x.id);if(f.kind!=='binary'||!f.verifiedMime)fail(400,'Cannot verify original files.');files.push({bytes:f.bytes,name:f.row.name,mime:f.verifiedMime})}
  }
  if(intent==='reply'){
   const sender=source.row.from.trim().toLowerCase();
   const recipients=new Set([sender,...(source.row.to+','+source.row.cc).split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map(t=>t.trim().replace(/^[^<>]*<([^<>]+)>$/,'$1').toLowerCase())]);
   if(d.to.toLowerCase()!==sender||d.bcc||d.cc.split(',').some(x=>x&&!recipients.has(x.toLowerCase())))fail(400,'Only verified original participants can receive replies.');
  }else if(![source.quoteText,source.body].some(text=>{
   const prefix=text?.trim().slice(0,500);
   return prefix&&d.content.includes(b.rich===true?escaped(prefix):prefix);
  }))fail(400,'Include the verified original in your forward.');
 }
 const fingerprint=sha(JSON.stringify([m.address,d.to,d.cc,d.bcc,d.subject,d.content,d.schedule,files.map(f=>f.name)]));
 let brand:MailBrand|undefined;
 if(b.branded===true){
  if(!validDesignation(b.designation)||typeof b.quote!=='string'||b.quote.length>12000||d.format==='formatted')fail(400,'Invalid branded email.');
  const suffix=b.rich===true?escaped(b.quote):b.quote;
  if(!d.content.endsWith(suffix)||intent==='new'&&suffix)fail(400,'Invalid quoted message.');
  d.content=d.content.slice(0,d.content.length-suffix.length);
  brand={name:m.a.display_name,designation:b.designation,quote:b.quote};
 }
 if(files.reduce((n,x)=>n+x.bytes.length,0)>6291456||new Set(files.map(x=>x.name.toLowerCase())).size!==files.length)fail(400,'Use unique filenames and no more than 6 MiB combined.');
 const draft=b.draft?uuid(b.draft):null;
 await transaction(async c=>{
  await gateway.authorize(c);await c.query('select pg_advisory_xact_lock(784392638)');
  if((await c.query(`select 1 from welmity_admin.audit where module='email' and lower(target)=$1 and action='zoho_send_reserved' limit 1`,[d.id])).rowCount)fail(409,'Already submitted. Review Delivery History before retrying.');
  if(draft&&!(await c.query(`select 1 from ${personal} where employee=$1 and kind='draft' and id=$2 and identity_id=$3 and revision=$4 for update`,[m.actorId,draft,m.id,b.revision])).rowCount)fail(409,'Draft changed. Reopen Drafts.');
  if((await c.query(`select 1 from ${personal} p where employee=$1 and kind='submission' and ((value->>'fingerprint'=$2 and ($3 or created_at>now()-interval '90 seconds')) or value->>'draft'=$4) and not exists(select from welmity_admin.audit where actor_id=$1 and target=p.id::text and module='email' and action in ('zoho_send_rejected','zoho_send_not_submitted'))`,[m.actorId,fingerprint,!!d.schedule,draft])).rowCount)fail(409,'Possible duplicate. Check Zoho and Delivery History.');
  await c.query(`insert into ${personal}(employee,id,identity_id,kind,value) values($1,$2,$3,'submission',$4)`,[m.actorId,d.id,m.id,{from:m.address,to:d.to,subject:d.subject,intent,schedule:d.schedule,fingerprint,draft}]);
  await log(c,m.actorId,'zoho_send_reserved','email',d.id);
 });
 const result=await sendZohoMail(m.address,m.credential,d,gateway.request,files,false,brand);
 await transaction(async c=>{await log(c,m.actorId,'zoho_send_'+result,'email',d.id);if(result==='accepted'&&d.schedule)await log(c,m.actorId,'zoho_scheduled','email',d.schedule)});
 await transaction(async c=>{await gateway.authorize(c);if(result==='accepted'&&draft)await c.query(`delete from ${personal} where employee=$1 and kind='draft' and id=$2 and identity_id=$3 and revision=$4`,[m.actorId,draft,m.id,b.revision])});
 return out({result,rateNotice:gateway.state.message});
}

type MailBoxRef={id:string;address:string};
async function control(c:PoolClient,op:string,values:object={}){
 return (await c.query('select welmity_admin.mail_control_v1($1::jsonb) v',[JSON.stringify({...values,op})])).rows[0].v;
}
async function credentialsFor(c:PoolClient,m:MailBoxRef):Promise<MailCredentials>{
 const saved=await control(c,'binding',{mailbox:m.id});
 return saved?.sealed?unsealMail(m.id,saved.sealed):configuredMail(m.address);
}
async function ownerChannels(c:PoolClient,mode:'read'|'send'){
 const map=mode==='read'?zohoReadConfig():zohoSendConfig();
 const links:{id:string;linked:boolean;probe?:{identity:string}}[]=await control(c,'status');
 for(const x of links){
  if(!x.linked&&!(mode==='read'&&x.probe?.identity==='alias'))continue;
  const m=(await c.query('select id,address from welmity_admin.email_mailboxes where id=$1',[x.id])).rows[0];
  if(!m)continue;
  map.delete(m.address);
  if(mode==='read'&&x.probe?.identity==='alias')continue;
  const channel=(await credentialsFor(c,m))[mode];if(channel)map.set(m.address,channel);
 }
 return map;
}
type AddressChoice={id:string;name:string;alias:boolean;assigned:boolean;business:boolean;parent?:string;mailboxLabel?:string};
type AddressBook={items:AddressChoice[];wide:boolean;version:string|null;selected:string|null};
async function delegate(c:PoolClient,op:string,params:object={}){
 return (await c.query('select welmity_admin.mail_delegate($1::jsonb) v',[JSON.stringify({...params,op})])).rows[0].v;
}
async function resolveAddress(c:PoolClient,id?:string){
 const row=await delegate(c,'resolve',{id}) as {id:string;address:string;parent:string;mailbox:string;revision:string;label:string;alias:boolean;sealed:string|null;binding:string}|null;
 if(!row)return null;
 const {sealed,binding,...box}=row;
 const channels=sealed?unsealMail(box.mailbox,sealed):configuredMail(box.parent);
 if(sha(JSON.stringify(channels))!==binding)return null;
 const decorate=(key:'send'|'read')=>channels[key]&&{...channels[key],delegation:{parent:box.parent,alias:box.alias}};
 return {...box,read:decorate('read'),send:decorate('send')};
}

const flowCookie='__Host-welmity-zoho-flow',returnCookie='__Host-welmity-zoho-return';
const oauthCookie={httpOnly:true,secure:true,sameSite:'strict' as const,path:'/'};
function oauthProof(r:NextRequest,data:string){
 const client=zohoServerClient(),session=r.cookies.get(cookieName)?.value;
 if(!session)fail(401,'Sign in again before connecting Zoho.');
 if(!client||adminOrigin().origin!==new URL(zohoRedirect).origin)fail(503,'Configure the Zoho India server application and its WELMITY callback first.');
 const mac=(purpose:string)=>createHmac('sha256',client.clientSecret).update(JSON.stringify([purpose,session,client.clientId,data])).digest('base64url');
 return {state:mac('state'),verifier:mac('pkce'),clientId:client.clientId};
}
function startOAuth(r:NextRequest,flow:Record<string,unknown>,scopes:readonly string[]){
 const data=Buffer.from(JSON.stringify({...flow,until:Date.now()+300000,nonce:oauthRandom(32).toString('base64url')})).toString('base64url');
 const {state,clientId,verifier}=oauthProof(r,data);
 const params=new URLSearchParams({client_id:clientId,redirect_uri:zohoRedirect,response_type:'code',access_type:'offline',prompt:'consent',state,code_challenge_method:'S256',code_challenge:Buffer.from(sha(verifier),'hex').toString('base64url'),scope:scopes.join(',')});
 const response=out({authorization:'https://accounts.zoho.in/oauth/v2/auth?'+params});
 response.cookies.set(flowCookie,data,{...oauthCookie,maxAge:300});return response;
}
async function finishOAuth(r:NextRequest){
 const data=r.cookies.get(flowCookie)?.value??'',proof=oauthProof(r,data);
 let result:Record<string,string>,flow:Record<string,unknown>;
 try{
  result=JSON.parse(Buffer.from(r.cookies.get(returnCookie)?.value??'','base64url').toString());
  flow=JSON.parse(Buffer.from(data,'base64url').toString());
 }catch{throw new HttpError(400,'Authorization expired. Start again from Email accounts.')}
 if(!flow||!result||typeof flow.until!=='number'||flow.until<Date.now()||typeof result.state!=='string'||!/^[\w-]{43}$/.test(result.state)||!oauthEqual(Buffer.from(result.state),Buffer.from(proof.state)))fail(403,'Invalid or expired Zoho request. Restart in this browser, one mailbox at a time.');
 try{
  if(flow.kind==='campaign'){
   const problem=(error:string)=>out({campaign:true,error},409);
   if(result.issue||!result.code)return problem(result.issue==='denied'?'Campaigns consent declined. No changes made.':'Zoho did not authorize Campaigns. Check the India account and permissions.');
   const input={page:'email-campaign-settings',actor:flow.actor,revision:flow.revision,confirm:true};
   try{
    await transaction(async c=>{
     const a=await actor(c,r,'other','write');
     await outbound(c,a,{...input,op:'connect'},false);
     const key=sha(proof.state);
     if((await c.query(`select 1 from welmity_admin.audit where module='email' and action='zoho_oauth_used' and target=$1 and created_at>now()-interval '10 minutes'`,[key])).rowCount)fail(409,'Already processed');
     await log(c,a.id,'zoho_oauth_used','email',key);
    });
    const sealed=await authorizeCampaign(result.code,proof.verifier);
    await transaction(async c=>outbound(c,await actor(c,r,'other','write'),{...input,op:'link'},false,sealed));
    return out({campaign:true,ok:true});
   }catch(e){return problem(e instanceof MailProblem?e.message:'Campaigns authorization failed. Check Owner access and Zoho India list permissions, then reconnect.')}
  }
  if(result.issue==='denied')fail(409,'Zoho consent was declined. Your mailbox was not changed.');
  if(result.issue==='region')fail(409,'Choose a mailbox hosted in Zoho India.');
  if(result.issue==='scope')fail(409,'Zoho rejected the requested Mail scopes. Check the India application permissions.');
  if(result.issue||!result.code)fail(409,'Zoho did not authorize access. Check the India client, redirect URI and Mail scopes.');
  return await manageAccount(r,{...flow,confirm:true},{...proof,code:result.code});
 }catch(e){
  if(!(e instanceof HttpError)||e.status!==409&&e.status!==429)throw e;
  await transaction(async c=>{const a=await actor(c,r);if(!a.is_owner||a.qa_account||a.must_change_password)fail(403,'Owner access required.');});
  return out({error:e.message,retry:{mailbox:flow.mailbox,address:flow.address,version:flow.version,revision:flow.revision,popup:flow.popup}},e.status);
 }
}
async function manageAccount(r:NextRequest,b:Record<string,unknown>,grant?:{code:string;verifier:string;state:string}){
 const op=grant?'link':choice(b.op,['status','probe','connect','disconnect']);
 const popup=(op==='connect'||grant)&&b.popup?uuid(b.popup):undefined;
 const load=async(c:PoolClient)=>{
  const a=await actor(c,r);if(!canAccessEmail(a)||a.qa_account)fail(403,'Owner access required.');
  const info:{id:string;approved:boolean;version:string|null;eligible:boolean;binding:string|null;checked:string|null;probe?:Awaited<ReturnType<typeof inspectZoho>>}[]=await control(c,'status');
  return {a,info};
 };
 if(op==='status')return out(await transaction(async c=>{
  const {info}=await load(c),{accounts}=await emailSnapshot(c,'accounts');
  const register=(await c.query<LiveIdentity>('select mailbox,address,alias from welmity_admin.mail_book_167()')).rows;
  const rows=[];
  for(const m of accounts){
   const x=info.find(i=>i.id===m.id),channels=await credentialsFor(c,m);
   const saved=m.active&&zohoEnabled()&&x?.binding===sha(JSON.stringify(channels))?x?.probe:null;
   const identities=register.filter(i=>i.mailbox===m.id);
   const probe=saved?{identity:saved.identity,primary:identities.find(i=>!i.alias)?.address,aliases:identities.filter(i=>i.alias).map(i=>i.address),read:saved.read==='primary inbox only'?'Verify to check reading':saved.read,send:saved.send}:null;
   rows.push({...m,approved:x?.approved,version:x?.version,eligible:x?.eligible,checked:x?.checked,probe,
    configured:!!(channels.account||channels.read||channels.send),read:!m.active||!zohoReadEnabled()?'disabled':probe?.read??(channels.read?'configured':'not configured'),send:!m.active||!zohoSendEnabled()?'disabled':probe?.send??(channels.send?'configured':'not configured')});
  }
  return {rows,enabled:zohoEnabled()};
 }));
 const mailbox=uuid(b.mailbox);
 const reservation=await transaction(async c=>{
  const {a,info}=await load(c),x=info.find(i=>i.id===mailbox);
  const m=(await c.query('select id,address,revision,active from welmity_admin.email_mailboxes where id=$1',[mailbox])).rows[0];
  if(!m||!x||b.confirm!==true)fail(409,'Refresh accounts.');
  if(b.revision!==m.revision||b.version!==x.version)fail(409,'Mailbox changed. Refresh accounts.');
   // OAuth has its own provider authentication, session-bound state and PKCE.
   // Do not block the authorization bootstrap on the mailbox-security step-up
   // check; the owner/session checks below and final server-side identity
   // verification still protect the credential write. Keep the freshness gate
   // for other mailbox-security mutations.
   if(op!=='probe'&&op!=='connect'&&op!=='link'&&!(await c.query(`select 1 from welmity_admin.sessions where token_hash=current_setting('welmity.register_session',true) and created_at>now()-interval '10 minutes'`)).rowCount)fail(403,'Sign in again to change mailbox security.');
  const channels=await credentialsFor(c,m);
  if(op!=='probe'&&op!=='link'&&op!=='connect'){
   await control(c,op,{mailbox,version:x.version,revision:m.revision,confirm:true,binding:sha(JSON.stringify(channels)),folder:b.folder,message:b.message});return null;
  }
  if(!zohoEnabled())fail(409,'Zoho connectivity is disabled.');
  if(grant||op==='connect'){
   if(!a.is_owner||a.must_change_password||m.address!==b.address)fail(403,'Owner access and an unchanged mailbox are required.');
   if(grant){
    const key=sha(grant.state);
    await c.query('select pg_advisory_xact_lock(784392636)');
    if((await c.query(`select 1 from welmity_admin.audit where module='email' and action='zoho_oauth_used' and target=$1 and created_at>now()-interval '10 minutes'`,[key])).rowCount)fail(409,'Authorization already processed. Refresh Email accounts.');
    await log(c,a.id,'zoho_oauth_used','email',key);
   }
  }
  await c.query('select pg_advisory_xact_lock(784392636)');await log(c,a.id,'zoho_probe_reserved','email',mailbox);
  return {id:mailbox,address:String(m.address),revision:m.revision,actorId:a.id,channels};
 });
 if(!reservation)return out({ok:true});
 if(op==='connect')return startOAuth(r,{mailbox,popup,address:reservation.address,revision:reservation.revision,version:b.version},mailScopes);
 const gateway=zohoProviderGateway(r,reservation,false);
 const stop=(e:unknown):never=>fail(gateway.state.message?429:409,gateway.state.message||(e instanceof ZohoFailure?e.message:'Zoho authorization could not be completed securely.'));
 const issued=grant?await linkZoho(mailbox,grant.code,grant.verifier,gateway.request).catch(stop):undefined;
 const sealed=issued?.sealed;
 const channels=sealed?unsealMail(mailbox,sealed):reservation.channels;
 if(issued&&!channels.account)fail(409,'The new mailbox credential could not be decrypted. Check the server client configuration.');
 const actual=new Set<string>();
 const probe=await inspectZoho(reservation.address,channels,gateway.request,id=>actual.add(id),issued?.access).catch(stop);
 if(gateway.state.message)fail(429,gateway.state.message);
 if(probe.identity==='unverified'){
  await transaction(async c=>{const {a}=await load(c);if(!a.is_owner||a.id!==reservation.actorId||a.must_change_password)fail(403,'Owner session changed.');});
  const expected=reservation.address;
  const verified=actual.size===1?[...actual][0]:null;
  const message=verified?`Expected ${expected}. Zoho verified ${verified} instead. The requested address was not confirmed as a primary address or alias.`:`Zoho returned no unique confirmed primary or alias match for ${expected}.`;
   return out({error:message+' No connection was changed.',expected,verified,retry:grant?{mailbox,address:expected,version:b.version,revision:reservation.revision,popup}:undefined},409);
 }
 await transaction(async c=>{
  // Serialize the duplicate check with mail_control_v1's credential write.
  await c.query('select pg_advisory_xact_lock(784392635)');
  const {a,info}=await load(c);if(a.id!==reservation.actorId)fail(403,'Owner session changed.');
  const prior=info.find(x=>x.id===mailbox);
  if(!probe.providerKey||prior?.probe?.providerKey&&prior.probe.providerKey!==probe.providerKey)fail(409,'The verified Zoho account ID changed. The current connection was preserved.');
  if(prior?.probe?.identity==='alias'&&probe.identity==='primary')fail(409,'This address was previously an alias. Review its mailbox scope before connecting it as a primary account.');
  if(prior?.probe?.identity==='primary'&&probe.identity==='alias')fail(409,'This connection requires its verified primary mailbox. Zoho returned only an alias. Existing assignments were preserved.');
  const active=await c.query<{id:string;address:string}>('select id,address from welmity_admin.email_mailboxes where active and id<>$1',[mailbox]);
  for(const other of active.rows){
   const existing=info.find(x=>x.id===other.id)?.probe;
   if(!existing||existing.identity==='unverified')continue;
   // Pre-fingerprint connections retain the original confirmed address set.
   if(existing.providerKey===probe.providerKey||probe.addresses.includes(other.address)||existing.aliases?.includes(reservation.address))
    fail(409,`This Zoho mailbox is already connected as ${other.address}. Verify that connection to refresh its aliases. No duplicate was created.`);
  }
  await control(c,op,{mailbox,address:reservation.address,version:b.version,revision:reservation.revision,confirm:true,sealed,probe,binding:sha(JSON.stringify(channels))});
 });
 return out({ok:true,popup,mailbox,probe:{identity:probe.identity,aliases:probe.aliases,read:probe.read,send:probe.send}});
}
async function mailOperation(r:NextRequest,b:Record<string,unknown>){
 const op=choice(b.op,['starred','archiveList','trashList','body','trashBody','read','unread','star','unstar','archive','unarchive','trash','restoreTrash']);
 const folder=choice(b.folder,['inbox','sent']) as 'inbox'|'sent',id=uuid(b.mailbox),message=String(b.message??''),start=Number(b.start??1);
 const list=['starred','archiveList','trashList'].includes(op),trash=['trashList','trashBody','restoreTrash'].includes(op);
 if(!Number.isSafeInteger(start)||start<1||start>1001||!list&&!/^\d{1,32}$/.test(message))fail(400,'Invalid message.');
 const check=async(c:PoolClient)=>{
  const a=await actor(c,r);if(!zohoReadEnabled()||!permitsCommunication(a,`email-${folder}.view`))fail(403,'Folder unavailable.');
  const needs:Partial<Record<string,MailAction>>={starred:'email-starred.view',archiveList:'email-archive.view',trashList:'email-trash.view',trashBody:'email-trash.view',restoreTrash:'email-trash.restore',unarchive:'email-archive.restore'};
  const key=needs[op];if(key&&!permitsCommunication(a,key)||!list&&op!=='body'&&op!=='trashBody'&&!permitsCommunication(a,`email-${folder}.manage`))fail(403,'Operation denied.');
  const m=(await c.query('select id,address from welmity_admin.email_mailboxes where id=$1 and active',[id])).rows[0];
  if(!a.is_owner){ const box=await resolveAddress(c);if(!box?.read||box.id!==id||trash&&(!permitsCommunication(a,'email-inbox.view')||!permitsCommunication(a,'email-sent.view')))fail(403,'Mailbox unavailable.');return {...box,credential:box.read,actorId:a.id,owner:false};} if(!m)fail(403,'Mailbox unavailable.');
  const credential=(await credentialsFor(c,m)).read;if(!credential)fail(403,'Connect Zoho reading first.');
  return {id,address:String(m.address),credential,actorId:a.id,owner:a.is_owner};
 };
 const m=await transaction(check),authorize=async(c:PoolClient)=>{const current=await check(c);if(JSON.stringify(current)!==JSON.stringify(m))fail(403,'Mailbox access changed.');};
 const gateway=zohoProviderGateway(r,m,true,false,m.owner?undefined:authorize,'read');
 const value=await mailboxOperation(m.address,m.credential,gateway.request,folder,op,message,start).catch(()=>null);
 await transaction(async c=>{await authorize(c);await log(c,m.actorId,'mail_'+op+(value?'':'_unconfirmed'),'email',id)});
 if(!value)fail(gateway.state.message?429:502,gateway.state.message||'Zoho did not confirm the operation. Refresh the folder and check message permissions.');
 return out(value);
}


// Summary access does not imply visibility of other folders or mailboxes.
async function mailIndicators(c:PoolClient,a:Actor){
 if(a.qa_account||a.must_change_password||!adminPageAllowed(a,'email/summary'))fail(403,'Summary unavailable.');
 if(a.is_owner)return (await emailSnapshot(c,'overview')).counts;
 const values:Record<string,number>={};
 if(permitsCommunication(a,'email-templates.view')){
  values.templates=(await c.query(`select count(*)::int n from welmity_admin.email_preparations
    where kind='template' and state='draft' and expires_at>now()`)).rows[0].n;
 }
 const accounts=permitsCommunication(a,'email-accounts.view');
 const drafts=permitsCommunication(a,'email-drafts.view');
 const archived=permitsCommunication(a,'email-archive.view');
 if(!accounts&&!drafts&&!archived)return values;
 await c.query('select pg_advisory_xact_lock(784392635)');
 const box=await resolveAddress(c);if(!box)return values;
 if(accounts){values.accounts=1;values.activeAccounts=1;}

 for(const [key,state,allowed] of [['drafts','draft',drafts],['archived','archived',archived]] as const){
  if(allowed)values[key]=(await c.query(`select count(*)::int n from welmity_admin.email_preparations
   where delegated_address=$1 and kind='draft' and state=$2 and not trashed and expires_at>now()`,[box.id,state])).rows[0].n;
 }
 return values;
}
async function mailDesk(c:PoolClient,r:NextRequest,b:Record<string,unknown>){
 const a=await actor(c,r);
 if(a.qa_account||a.must_change_password)fail(403,'Access denied.');
 const op=b.op;
 if(op==='choices'||op==='choose'){
  if(a.is_owner||!zohoKeys.some(k=>permitsCommunication(a,k)))fail(403,'Mailbox permission required.');
  if(op==='choose'&&b.confirm!==true)fail(400,'Confirm selection.');
  if(op==='choose')return out(await delegate(c,'choose',{id:uuid(b.mailbox),version:uuid(b.version)}));
  const book:AddressBook=await delegate(c,'choices');
  return out({items:book.items.map(({id,name})=>({id,name})),version:book.version,selected:book.selected});

 }
 if(op==='history'||op==='schedule'){
  if(!permitsCommunication(a,op==='history'?'email-delivery.reports':'email-scheduled.view'))fail(403,'History unavailable.');
  return out({rows:(await c.query(`select action,created_at,case when action='zoho_scheduled' then target end scheduled from welmity_admin.audit where actor_id=$1 and module='email' and created_at>=now()-interval '30 days' and (action='zoho_scheduled' or ($2 and action in ('zoho_send_accepted','zoho_send_unknown','zoho_send_not_submitted'))) order by created_at desc limit 500`,[a.id,op==='history'])).rows});
 }
 if(op==='settings'){
  if(!permitsCommunication(a,'email-settings.view'))fail(403,'Settings unavailable.');
  return out({reading:zohoReadEnabled(),sending:zohoSendEnabled(),attachments:zohoAttachmentsEnabled(),upload:zohoLocalAttachmentsEnabled()});
 }
 if(a.is_owner&&(op==='trashDraft'||op==='restoreTrash'||op==='restoreArchive')){
  const trash=op==='trashDraft';
  if(!(await c.query(`update welmity_admin.email_preparations set revision=revision+1,updated_at=now(),state=$3,trashed=$4,expires_at=case when $4 then least(expires_at,now()+interval '7 days') else expires_at end where id=$1 and revision=$2 and expires_at>now() and state=$5 and trashed=$6 and (kind='draft' or not $4)`,[uuid(b.id),b.revision,trash?'archived':'draft',trash,trash?'draft':'archived',op==='restoreTrash'])).rowCount)fail(409,'Record changed.');
  await log(c,a.id,'email_'+op,'email',uuid(b.id));return out({ok:true});
 }
 const requireKey=(k:MailAction)=>{if(!permitsCommunication(a,k))fail(403,'Mail permission required.');};
 if(op==='reports'){
  requireKey('email-delivery.reports');
  return out({rows:(await c.query(`select action,count(*)::int n from welmity_admin.audit where actor_id=$1 and module='email' and action in ('zoho_send_accepted','zoho_send_unknown','zoho_send_not_submitted') and created_at>=now()-interval '30 days' group by action`,[a.id])).rows});
 }
 await c.query('select pg_advisory_xact_lock(784392635)');
 const box=a.is_owner?null:await resolveAddress(c);
 if(!box)fail(403,'Active assigned mailbox required.');
 const m=(await c.query('select id,address,label,signature,active,revision,exists(select 1 from welmity_admin.users u where lower(u.email)=lower(email_mailboxes.address)) as protected_login from welmity_admin.email_mailboxes where id=$1 and active for share',[box.mailbox])).rows[0];
 if(!m)fail(403,'Mailbox disconnected.');

 const done=async(id:string)=>{await log(c,a.id,'email_'+op,'email',id);return out({ok:true});};
 if((box.alias||m.protected_login)&&op!=='accounts'&&['label','signature','details'].includes(String(op)))fail(403,'Administrator details are private.');
 if(op==='accounts'||op==='signature'||op==='label'||op==='details'){
  requireKey('email-accounts.view');if(op==='accounts')return out({account:{...m,id:box.id,label:box.label,address:box.address,signature:box.alias||m.protected_login?'':m.signature,locked:box.alias||m.protected_login},mailbox:box.id});
  if(b.mailbox!==box.id)fail(409,'Mailbox changed.');
  if(op==='details'){
   requireKey('email-accounts.label');requireKey('email-accounts.signature');
   const fields=b.value as {label?:unknown;signature?:unknown}|null;
   const account=validateEmailAccount({...m,revision:b.revision,label:fields?.label,signature:fields?.signature});
   if(!account||account.revision===null||!await saveEmailAccount(c,account))fail(409,'Invalid or stale mailbox.');
   return done(m.id);
  }
  requireKey(op==='label'?'email-accounts.label':'email-accounts.signature');
  const account=validateEmailAccount({...m,[op]:b.value,revision:b.revision});
  if(!account||account.revision===null||!await saveEmailAccount(c,{...m,revision:account.revision,[op]:account[op]}))fail(409,'Invalid or stale mailbox.');
  return done(m.id);
 }

 if(op==='drafts'||op==='archive'||op==='trash'){
  requireKey(op==='drafts'?'email-drafts.view':op==='archive'?'email-archive.view':'email-trash.view');
  const q=typeof b.search==='string'?b.search.trim().slice(0,120):'';if(q)requireKey('email-drafts.search');
  const rows=(await c.query(`select id,revision,subject,body,recipient,expires_at from welmity_admin.email_preparations p where mailbox_id=$1 and kind='draft' and state=$2 and trashed=$3 and expires_at>now() and strpos(lower(subject||' '||recipient),lower($4))>0 and delegated_address=$5 order by updated_at desc limit 500`,[m.id,op==='drafts'?'draft':'archived',op==='trash',q,box.id])).rows;
  await log(c,a.id,'email_'+op+'_view','email',m.id);return out({rows,mailbox:box.id});
 }
 if(b.mailbox!==box.id)fail(403,'Mailbox changed.');
 if(op==='save'){
  const d=validateEmailDraft({kind:'draft',id:b.id,revision:b.revision,mailboxId:m.id,subject:b.subject,recipient:b.recipient,body:b.body,state:'draft',starred:false,plannedAt:null});
  if(!d)fail(400,'Invalid draft.');requireKey(d.revision===null?'email-drafts.create':'email-drafts.edit');
  if(d.revision!==null){const row=(await c.query(`select starred from welmity_admin.email_preparations where id=$1 and mailbox_id=$2 and state='draft' and revision=$3 and kind='draft' and delegated_address=$4 for update`,[d.id,m.id,d.revision,box.id])).rows[0];if(!row)fail(409,'Draft changed.');d.starred=row.starred;}
  if(!await saveEmailItem(c,d,false))fail(409,'Draft not saved.');
  if(d.revision===null&&!(await c.query('update welmity_admin.email_preparations set delegated_address=$2 where id=$1 and mailbox_id=$3',[d.id,box.id,m.id])).rowCount)fail(409,'Draft not saved.');
  return done(d.id);
 }
 if(typeof b.id!=='string'||!Number.isSafeInteger(b.revision))fail(400,'Invalid record.');
 if(op!=='archiveDraft'&&op!=='trashDraft'&&op!=='restoreArchive'&&op!=='restoreTrash')fail(400,'Invalid action.');
 requireKey(op==='archiveDraft'?'email-drafts.archive':op==='trashDraft'?'email-drafts.trash':op==='restoreArchive'?'email-archive.restore':'email-trash.restore');
 const restore=op.startsWith('restore');
 if(!(await c.query(`update welmity_admin.email_preparations set revision=revision+1,updated_at=now(),state=$4,trashed=$5,expires_at=least(expires_at,now()+interval '7 days') where id=$1 and revision=$2 and mailbox_id=$3 and kind='draft' and expires_at>now() and delegated_address=$8 and state=$6 and trashed=$7`,[b.id,b.revision,m.id,restore?'draft':'archived',op==='trashDraft',restore?'archived':'draft',op==='restoreTrash',box.id])).rowCount)fail(409,'Draft unavailable.');return done(b.id);
}
async function assignedMail(c:PoolClient,r:NextRequest,key:MailAction,expected?:{actorId:string;id:string;address:string},sender?:string){
 const a=await actor(c,r),sending=key==='email-compose.send'||key==='email-compose.forward'||key==='email-inbox.reply';
 if(a.is_owner||!permitsCommunication(a,key)||expected&&a.id!==expected.actorId)fail(403,'Mail access changed.');
 const box=await resolveAddress(c,sender),credential=box?.[sending?'send':'read'];
 if(!box||!credential||expected&&(expected.id!==box.id||expected.address!==box.address))fail(403,'Select an assigned address with an active Zoho connection.');
 if(key==='email-inbox.reply'&&(!box.read||!zohoReadEnabled()||!permitsCommunication(a,'email-inbox.view')))fail(403,'Inbox unavailable.');
 return {...box,actorId:a.id,credential,readChannel:box.read,attach:permitsCommunication(a,'email-compose.attach')};

}

// Use the existing gateway, rate limiter, send reservation namespace and audit outcomes.
async function employeeMail(r:NextRequest,b:Record<string,unknown>){
 if(b.action==='zoho-attachment-list'||b.action==='zoho-attachment-download'){
  const q=validateAttachmentQuery(b.query),list=b.action==='zoho-attachment-list';
  if(!q||list!==(q.attachmentId===null)||!zohoAttachmentsEnabled())fail(403,'Attachment unavailable.');
  const check=async(c:PoolClient)=>{
   const m=await assignedMail(c,r,`email-${q.folder}.${list?'attachments':'download'}`);
   if(m.id!==q.mailboxId||!zohoAttachmentsEnabled())fail(403,'Access changed.');return m;
  };
  const m=await transaction(check),authorize=async(c:PoolClient)=>{const current=await check(c);if(current.actorId!==m.actorId||current.revision!==m.revision)fail(403,'Access changed.');};
  const gateway=zohoProviderGateway(r,m,true,false,authorize,'read');
  const result=await readZohoAttachment(m.address,m.credential,q,gateway.request);
  await transaction(async c=>{await authorize(c);await log(c,m.actorId,list?'email_attachment_list':'email_attachment_download','email',m.id);});
  if(result.kind==='list')return out({rows:result.rows});
  return new NextResponse(new Uint8Array(result.bytes),{headers:{'Cache-Control':'private, no-store','Content-Disposition':'attachment','Content-Type':'application/octet-stream','X-Content-Type-Options':'nosniff','X-Welmity-Attachment-Mime':result.verifiedMime??'application/octet-stream'}});
 }
 const send=b.action==='zoho-send-mail',read=b.action==='zoho-read-mail';
 const d=send?validateZohoSend(b.message):null,q=read?validateZohoRead(b.query):null;
 if(d)d.id=d.id.toLowerCase();
 const sending=send||b.action==='zoho-send-status',folder=q?.folder??b.folder;
 const files=b.localAttachments===undefined?[]:validateLocalMailFiles(b.localAttachments);
 const source=b.forward===undefined?null:validateAttachmentQuery(b.forward);
 if(!files||files.length&&(!d||d.replyId)||b.forward!==undefined&&(!source||!d||d.replyId||source.attachmentId!==null||source.mailboxId!==d.mailboxId)||send&&(!d||Object.keys(b).some(k=>!['action','message','localAttachments','forward','replyProof'].includes(k)))||read&&(!q||Object.keys(b).length!==2)||!sending&&folder!=='inbox'&&folder!=='sent')fail(400,'Invalid mail operation.');
 const key:MailAction=sending?(d?.replyId||!send&&b.intent==='reply'?'email-inbox.reply':source||!send&&b.intent==='forward'?'email-compose.forward':'email-compose.send'):folder==='sent'?'email-sent.view':'email-inbox.view';
 if(sending&&!send&&key==='email-compose.send')return out(await transaction(async c=>{
  const a=await actor(c,r);if(a.is_owner||!permitsCommunication(a,key))fail(403,'Compose unavailable.');
  const book:AddressBook=await delegate(c,'choices'),mailboxes=[];
  for(const {id} of book.items){const box=await resolveAddress(c,id);if(box?.send)mailboxes.push({id,address:box.address,label:box.label});}
  mailboxes.sort((x,y)=>Number(y.id===book.selected)-Number(x.id===book.selected));
  return {enabled:zohoSendEnabled(),mailboxes,outgoingAttachments:false,localAttachments:permitsCommunication(a,'email-compose.attach')&&zohoLocalAttachmentsEnabled(),composerLibrary:false};
 }));
 const check=async(c:PoolClient)=>{
  const m=await assignedMail(c,r,key,undefined,key=== 'email-compose.send'?d?.mailboxId:undefined);
  if(d?.schedule&&(source||!permitsCommunication(await actor(c,r),'email-scheduled.send')))fail(403,'Scheduling unavailable.');

  if(files.length&&(!m.attach||!zohoLocalAttachmentsEnabled()))fail(403,'Local attachments disabled.');
  if(source){
   if(!permitsCommunication(await actor(c,r),'email-compose.forward')||!zohoReadEnabled())fail(403,'Forward unavailable.');
   await assignedMail(c,r,`email-${source.folder}.view`,m);
  }
  return m;
 };
 const reservation=await transaction(async c=>{
  const m=await check(c);
  if((d||q)&&(d??q)?.mailboxId!==m.id)fail(403,'Mailbox unavailable.');
  if(d){
   if(!zohoSendEnabled())fail(403,'Sending disabled.');
   await c.query('select pg_advisory_xact_lock(784392638)');
   if((await c.query(`select 1 from welmity_admin.audit where module='email' and lower(target)=$1 and action in ('zoho_send_reserved','zoho_send_accepted','zoho_send_unknown','zoho_send_not_submitted') limit 1`,[d.id])).rowCount)fail(409,'Already reserved. Verify delivery before retrying.');
   await log(c,m.actorId,'zoho_send_reserved','email',d.id);
  }else if(q){
   if(!zohoReadEnabled())fail(403,'Reading disabled.');
   await log(c,m.actorId,'zoho_read_reserved','email',m.id);
  }
  return m;
 });
 const {actorId,id,address,label}=reservation,mailboxes=[{id,address,label}];
 if(!d&&!q){
  if(sending)return out({enabled:zohoSendEnabled(),mailboxes,outgoingAttachments:false,localAttachments:reservation.attach&&zohoLocalAttachmentsEnabled(),composerLibrary:false});
  const used=await transaction(async c=>(await c.query(`select count(*)::int n from welmity_admin.audit where module='email' and action='zoho_api_attempt' and created_at>=now()-interval '60 seconds'`)).rows[0].n);
  return out({enabled:zohoReadEnabled(),mailboxes,used,limit:30,cacheScope:sha(JSON.stringify([key,actorId,id,address,reservation.revision,r.cookies.get(cookieName)?.value,reservation.credential]))});
 }
 const authorize=async(c:PoolClient)=>{const m=await check(c);if(m.actorId!==actorId||m.address!==address||m.id!==id||m.revision!==reservation.revision||JSON.stringify(m.credential)!==JSON.stringify(reservation.credential))fail(403,'Access changed.');};
  const replyProof=(message:string,recipient:string)=>{
  const credential=reservation.readChannel;
  if(!credential)fail(403,'Inbox unavailable.');
  return createHmac('sha256',credential.clientSecret).update(JSON.stringify(['mail-reply',r.cookies.get(cookieName)?.value,actorId,id,reservation.revision,message,recipient.trim().toLowerCase()])).digest('hex');
 };
 if(d?.replyId&&(d.cc||d.bcc||b.replyProof!==replyProof(d.replyId,d.to)))fail(403,'Reply only to the original sender. Refresh your inbox.');
 const gateway=zohoProviderGateway(r,reservation,!sending,sending,authorize,sending?'send':'read');
 if(d){
  let verified=true;
  if(d.replyId||source){
   const readCredential=reservation.readChannel;
   const inbox=zohoProviderGateway(r,reservation,true,false,authorize,'read');
   const original=readCredential&&await readZohoMailbox(address,readCredential,{mailboxId:id,folder:source?.folder??'inbox',filter:'all',threadId:null,start:1,messageId:source?.messageId??d.replyId},inbox.request,false,true);
   verified=original?.ok===true&&original.kind==='message';
   if(source&&original?.ok&&original.kind==='message'){
    // A forward-only grant cannot be used as a new-message endpoint.
    const copy=original.body.trim().slice(0,1000);
    verified=!!copy&&d.content.includes(copy);
   }
  }
  const result=verified?await sendZohoMail(address,reservation.credential,d,gateway.request,files,false):'not_submitted';
  await transaction(async c=>{await log(c,actorId,'zoho_send_'+result,'email',d.id);if(d.schedule&&result==='accepted')await log(c,actorId,'zoho_scheduled','email',d.schedule)});
  await transaction(authorize);
  return out({result,duplicate:false,rateNotice:gateway.state.message});
 }
 if(!q)fail(400,'Invalid mail request.');
 const result=await readZohoMailbox(address,reservation.credential,q,gateway.request,false,true);
 await transaction(async c=>{await authorize(c);if(!zohoReadEnabled())fail(403,'Reading disabled.');await log(c,actorId,result.ok?'zoho_read_ok':'zoho_read_failed','email',id);});
 if(!result.ok)fail(gateway.state.message?429:502,gateway.state.message||'Mailbox unavailable.');

 if(result.kind==='list'&&q.folder==='inbox')return out({...result,rows:result.rows.map(m=>({...m,replyProof:replyProof(m.id,m.from.replace(/^<|>$/g,''))})),rateNotice:gateway.state.message});
 return out({...result,rateNotice:gateway.state.message});
}
const publicationDeadlines=new WeakMap<NextRequest,number>();
// The trigger marks material changes inside this transaction. No row data crosses the boundary.
import {withDeskReads} from '../../../lib/server/publication-reads';
async function publicationSave<T>(request:NextRequest,module:unknown,work:(c:PoolClient)=>Promise<T>){
 if((module!=='cms'&&module!=='treatments'&&module!=='clinical-editorial'&&module!=='translations'&&module!=='search')||!indexKey(request))return transaction(work);
 const {result,pending}=await transaction(async c=>{
  const result=await work(c);
  const pending=(await c.query("select current_setting('welmity.search_pending',true)='yes' as queued")).rows[0]?.queued===true;
  return {result,pending};
 });
 // Never turn a committed save into a reported failure. Recovery also covers dropped callbacks.
 if(pending){
  const deadline=publicationDeadlines.get(request)??0;
  try{after(async()=>{try{await dispatchSearch(process.env.WELMITY_OUTBOUND_BUILD!,deadline)}catch{console.warn('Search delivery deferred')}})}
  catch{console.warn('Search delivery deferred')}
 }
 return result;
}
export async function POST(r:NextRequest){
 publicationDeadlines.set(r,Date.now()+27000);
 if(adminMaintenanceEnabled())return adminMaintenanceResponse();
try{
 const profile=runtimeProfile();if(profile==='request')fail(403,'Scoped administration is not released.');
 if(profile==='worker'||profile==='auth'&&r.nextUrl.search)fail(403,'Operation unavailable in this service.');
 if(r.headers.get('origin')!==adminOrigin().origin)fail(403,'Invalid request origin.');const selectors=[...r.nextUrl.searchParams];if(selectors.length&&(selectors.length!==1||selectors[0][1]!=='1'||!['document-upload','document-version-upload','document-delegated-upload','document-delegated-version-upload','document-delegated-subfolder-upload'].includes(selectors[0][0])))fail(400,'Invalid upload selector.');if(selectors.length)bindDocumentOperation(r,selectors[0][0]);if(r.nextUrl.searchParams.get('document-delegated-version-upload')==='1')return await delegatedVersionUpload(r);if(r.nextUrl.searchParams.get('document-delegated-upload')==='1')return await delegatedPilotUpload(r);if(r.nextUrl.searchParams.get('document-version-upload')==='1')return await versionUpload(r);if(r.nextUrl.searchParams.get('document-delegated-subfolder-upload')==='1')return await delegatedSubfolderUpload(r);if(r.nextUrl.searchParams.get('document-upload')==='1')return await pilotUpload(r);const multipart=r.headers.get('content-type')?.startsWith('multipart/form-data');
 if(!multipart&&!r.headers.get('content-type')?.startsWith('application/json'))fail(415,'JSON required.');
 if(multipart&&Number(r.headers.get('content-length'))>4450000)fail(413,'Upload limit exceeded.');
 const form=multipart?await r.formData():null;const raw=form?String(form.get('payload')):await r.text();if(raw.length>4300000)fail(413,'Request too large.');let b:Record<string,unknown>;try{const v:unknown=JSON.parse(raw);if(!v||typeof v!=='object'||Array.isArray(v))throw Error();b=v as Record<string,unknown>}catch{fail(400,'Invalid request.')}
 if(form&&(b.action!=='mail-live'||b.op!=='send'))fail(400,'Invalid upload.');
  if(b.action==='hospital-documents'&&['upload','replace','preview','download'].includes(String(b.op))){
   if(profile==='auth'||form)fail(403,'Document transfer unavailable.');
   const writing=b.op==='upload'||b.op==='replace';
   if(raw.length>(writing?2810000:4096))fail(413,'Document request too large.');
   sensitiveTransfers.add(r);
   return out(await confidentialFiles(b,work=>transaction(async c=>{
    if(writing)await lock(c);
    return work(c,await actor(c,r,'other',writing?'write':'read'));
   }),fail));
  }
  if(b.action==='hospital-media'){
   if(profile==='auth'||form)fail(403,'Hospital files unavailable.');
   const writing=['upload','replace','remove'].includes(String(b.op));
   if(raw.length>(writing?2810000:4096))fail(413,'Hospital file request too large.');
   if(b.op!=='list')sensitiveTransfers.add(r);
   return out(await hospitalMedia(b,work=>transaction(async c=>{
    if(writing)await lock(c);
    return work(c,await actor(c,r,'other',writing?'write':'read'));
   }),fail));
  }
  if(b.action==='translations'&&b.op==='write'){
  if(new TextEncoder().encode(raw).byteLength>256*1024)fail(413,'Translation draft exceeds 256 KiB.');
 }else if(b.action==='outbound'?raw.length>3100000:b.action==='mail-live'?raw.length>60000:raw.length>20000&&(b.action!=='zoho-send-mail'||!zohoLocalAttachmentsEnabled()||!Array.isArray(b.localAttachments)||JSON.stringify({...b,localAttachments:null}).length>20000))fail(413,'Request too large.');
 if(b.action==='zoho-attachment-download'||b.action==='zoho-send-mail'&&b.localAttachments)sensitiveTransfers.add(r);
 const authAction=['login','password','logout'].includes(String(b.action));
 if(b.action==='leads'&&(b.op==='export'||b.export===true))sensitiveTransfers.add(r);
 if(deferredAction(b.action))fail(403,'Operation not available in this release.');
 if(['owner-profile','staff-profile','staff-rename','staff-revoke-sessions'].includes(String(b.action)))ownerOnlyStaffRequests.add(r);
 if(profile==='auth'&&!authAction||profile==='operations'&&authAction)fail(403,'Operation unavailable in this service.');
  bindDocumentOperation(r,b.action,b.operation);
  if(b.action==='owner-profile'){
   if(form||(b.op!=='read'&&b.op!=='save')||Object.keys(b).sort().join()!==(b.op==='read'?'action,op':'action,op,profile'))fail(400,'Invalid profile request.');
   return out(await transaction(async c=>{
    if(b.op==='save')await lock(c);
    const a=await actor(c,r,'other',b.op==='save'?'write':'read');
    if(!protectedOwner(a))fail(403,'Primary Owner required.');
    return b.op==='read'?ownerProfile(c,a):updateOwnerProfile(c,a,b.profile);
   }));
  }
  if(b.action==='provider-removal'){
   const {page,op,keys,reason,confirmation,revision}=b;
   if((page!=='doctors'&&page!=='hospitals')||!['inspect','delete','cleanup'].includes(String(op))||typeof op!=='string')fail(400,'Invalid provider operation.');
   if(op==='cleanup'&&page!=='hospitals')fail(400,'Invalid cleanup.');
   if(op!=='cleanup'&&(!Array.isArray(keys)||!keys.length||keys.length>25||new Set(keys).size!==keys.length||keys.some(k=>typeof k!=='string'||!k||k.length>160)))fail(400,'Select 1–25 providers.');
   if(op==='delete'&&(typeof reason!=='string'||reason.trim().length<8||reason.length>500||!Array.isArray(keys)||confirmation!=='DELETE '+keys.length||typeof revision!=='string'||!/^[a-f0-9]{64}$/.test(revision)))fail(400,'Enter a reason and the exact confirmation.');
   return out(await transaction(async c=>{
    if(op==='delete')await lock(c);
    const a=await actor(c,r,'other','write');
    if(!removalPages(a).includes(page))fail(403,'Administrator access required.');
    const policy=await emsPolicy(c,a);
    if(policy.ids(page)!==null||!policy.allows(page,'edit')||!policy.allows(page,'verify'))fail(403,'Full register scope required.');
    if(op==='cleanup'){
     if(!policy.allows(page,'file-remove')||!policy.allows(page,'file-view'))fail(403,'Media removal unavailable.');
     const job=(await c.query('select welmity_admin.provider_cleanup(null) as job')).rows[0].job;
     if(!job)return {processed:false};
     try{await hospitalTransfer(await pilotToken(),job,undefined,true)}
     catch{fail(502,'Media cleanup pending. Verify Drive access and file location before retrying.')}
     await c.query('select welmity_admin.provider_cleanup($1)',[job.file.id]);
     return {processed:true};
    }
    const {rows}=await c.query('select welmity_admin.provider_removal($1,$2,$3,$4,$5,$6) as result',
      [page,op,keys,op==='delete'?reason:null,op==='delete'?confirmation:null,op==='delete'?revision:null])
     .catch((e:{code?:string})=>fail(e.code==='42501'?403:409,'Provider selection or access changed. Review it again.'));
    return rows[0].result;
   }));
  }
  if(b.action==='hospital-agreements'||b.action==='hospital-documents'){
   const read=['list','detail','history','parties','versions','parents','file-sites','file-partners','file-agreements','activity'].includes(String(b.op));
   sensitiveTransfers.add(r);
   return out(await transaction(async c=>{
    if(!read)await lock(c);
    const a=await actor(c,r,'other',read?'read':'write');
    return agreements(c,a,b,fail);
   }));
  }
  if(b.action==='hospital-partnerships'){
   const read=['overview','list','lookup','detail','history','terms','export','calculate'].includes(String(b.op));
   sensitiveTransfers.add(r);
   return out(await transaction(async c=>{
    if(!read)await lock(c);
    const a=await actor(c,r,'other',read?'read':'write');
    return partnerships(c,a,b,fail);
   }));
  }
  if(b.action==='hospital-outreach'){
   const reading=['list','summary','detail','history','lookup','preview','export','recipients','handover'].includes(String(b.op));
   if(['import','export','preview','recipients'].includes(String(b.op)))sensitiveTransfers.add(r);
   return out(await transaction(async c=>{
    if(!reading)await lock(c);
    const a=await actor(c,r,'other',reading?'read':'write');
    return outreach(c,a,b,fail);
   }));
  }
  if(b.action==='hospital-desk'){
   if(typeof b.op!=='string')fail(400,'Invalid site request.');
   const reading=siteReads.includes(b.op);
   if(['import','export','preview'].includes(b.op))sensitiveTransfers.add(r);
   return out(await transaction(async c=>{
    if(!reading)await lock(c);
    const a=await actor(c,r,'other',reading?'read':'write');
    return hospitalDesk(c,a,b,fail);
   }));
  }
  if(b.action==='search'&&b.page==='search-performance')return out(await performanceAction(r,b,fail,async c=>{
   const a=await actor(c,r,'other',b.op==='list'?'read':'write');
   return {a,log:(op,key)=>log(c,a.id,op,'search-performance',key)};
  }));
  if(b.action==='search')return out(await publicationSave(r,'search',async c=>{
   const reading=b.op==='list'||b.op==='history'||b.op==='inspect';
   if(!reading)await lock(c);
   const a=await actor(c,r,'other',reading?'read':'write');
   const page=String(b.page);
   if(a.qa_account||a.must_change_password||!page.startsWith('search-')||!adminPageAllowed(a,'search/'+page)||!can(a,page+'.read'))fail(403,'Search page unavailable.');
   return withDeskReads(()=>searchAction(c,a,b,fail,(op,key)=>log(c,a.id,op,page,key),!!indexKey(r)));
  }));
  if(b.action==='translations')return out(await publicationSave(r,'translations',async c=>{
   const reading=b.op==='list'||b.op==='open';
   if(!reading)await lock(c);
   const a=await actor(c,r,'other',reading?'read':'write');
   if(a.qa_account||a.must_change_password||!adminPageAllowed(a,'website/translations')||!can(a,'translations.read'))fail(403,'Translations unavailable.');
   return translationAction(c,a,b,fail,(action,path)=>log(c,a.id,action,'translations',path));
  }));
  if(b.action==='clinical-editorial')return out(await publicationSave(r,'clinical-editorial',async c=>{
    const reading=b.op==='open'||b.op==='list'||b.op==='history'||b.op==='bulk-readiness';
   if(!reading)await lock(c);
   const a=await actor(c,r,'other',reading?'read':'write');
   if(a.qa_account||a.must_change_password||!adminPageAllowed(a,'website/clinical-editorial')||!can(a,'clinical-editorial.read'))fail(403,'Editorial workspace unavailable.');
   return clinicalAction(c,a,b,fail,(action,path)=>log(c,a.id,action,'clinical-editorial',path));
  }));
  if(b.action==='outbound'){
   if(['open','import','save','send','schedule','contacts','history','deliveries'].includes(String(b.op)))sensitiveTransfers.add(r);
   try{const response=await transaction(async c=>{
    await c.query('set transaction isolation level read committed');
    const a=await actor(c,r,'other',b.op==='load'?'read':'write');
    return outbound(c,a,b,a.is_owner&&canAccessDocuments(a)&&pilotEnabled()&&zohoOutgoingAttachmentsEnabled());
   });
   if(b.op==='connect'&&b.page==='email-campaign-settings'&&response&&'campaignStart' in response&&response.campaignStart)return startOAuth(r,{kind:'campaign',actor:b.actor,revision:b.revision},campaignScopes);
   if(b.op==='send')await dispatchEmail(b.page==='email-zepto-compose'?'zepto':'campaign',String(b.id)).catch(()=>undefined);
   return out(response)}catch(e){if(e instanceof MailProblem)fail(400,e.message);throw e}
  }
  if(b.action==='employee-access'){
   const op=choice(b.op,['people','inspect','save','threads','mail-review']);
   let step=op;
   try{return out(await transaction(async c=>{
   await c.query('set transaction isolation level read committed');
   await lock(c);
   const a=await actor(c,r,'other','write');
   if(a.qa_account||a.must_change_password||!a.is_owner&&(!adminRegisterPage(a,'roles')||!can(a,'roles.edit')))fail(403,'Access administration required.');
   if(op==='people')return {people:(await c.query(`select u.id,u.display_name name,r.name preset
    from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id
    join welmity_admin.business_role_scope s on s.role_id=r.id and s.approved and not s.archived
    where u.active and not u.qa_account and not r.is_owner and welmity_admin.employee_target_v1(u.id)
    order by u.display_name,u.id`)).rows};
   const id=uuid(b.employee);
   if(op==='threads')return {items:(await c.query('select welmity_admin.wa_assignments_v1($1,$2,null,null,null) items',[id,b.after?uuid(b.after):null])).rows[0].items};
   const manageMail=a.is_owner;
   // Match mail_delegate's step-up window. Never substitute a client timestamp
   // for the database check, including after a sign-in in the review dialog.
   const freshMailSession=async()=>!!(await c.query(`select 1 from welmity_admin.sessions where token_hash=current_setting('welmity.register_session',true) and user_id=$1 and expires_at>clock_timestamp() and created_at>clock_timestamp()-interval '10 minutes'`,[a.id])).rowCount;
   if(op==='mail-review'){
    if(!manageMail)fail(403,'Sign in as the Administrator who reviewed these assignments.');
    return {administrator:a.id,fresh:await freshMailSession()};
   }
   const threads=a.is_owner||permitsCommunication(a,'whatsapp-inbox.assign')||permitsCommunication(a,'whatsapp-inbox.reassign');
   const documents=a.is_owner||a.permissions.includes('document_ops.list')&&adminPageAllowed(a,'document-management/documents-registry');
   await c.query('select pg_advisory_xact_lock(28410,77)');
    const inspect=async(id:string)=>{
     const row=(await c.query(`select ${effectiveGrants} permissions,welmity_admin.employee_campaign_v1(u.id) campaign,u.xmin::text revision,r.xmin::text preset,s.version,
     (select array_agg(t.xmin::text order by permission) from welmity_admin.staff_permission_terms t where t.user_id=u.id) terms
     from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id join welmity_admin.business_role_scope s on s.role_id=r.id
     where u.id=$1 and u.active and not r.is_owner and not u.qa_account and s.approved and not s.archived
     and welmity_admin.employee_target_v1(u.id)
     for update of u for share of r`,[id])).rows[0];
     if(!row)fail(409,'Employee access changed.');
     const mail:AddressBook|undefined=manageMail?await delegate(c,'inspect',{employee:id}):undefined;
    const mailVersion=mail?sha(JSON.stringify([id,mail])):undefined;
    return {administrator:a.id,campaignReady:row.campaign?.central===true,mail,mailVersion,threads,documents,version:sha(JSON.stringify([a.id,id,row,a.permissions,manageMail])),permissions:row.permissions as string[],owner:a.is_owner,allowed:a.is_owner?undefined:[...new Set([...a.permissions,...(a.permissions.includes('whatsapp-inbox.all')?['whatsapp-inbox.assigned']:[]),...['cases','leads'].filter(m=>a.permissions.includes(m+'.view_all')).map(m=>m+'.view_assigned')])].filter(k=>!k.startsWith('roles.')&&!k.startsWith('users.'))};
   };
   step='inspect';
   const prior=await inspect(id);
   if(op==='inspect')return prior;
   if(prior.version!==b.version||b.confirm!==true)fail(409,'Refresh the employee before saving.');
   if(!Array.isArray(b.permissions)||!b.permissions.every(k=>typeof k==='string'))fail(400,'Invalid grants.');
   const next=new Set<string>(b.permissions),before=new Set(prior.permissions);
   const changes=[...new Set([...before,...next])].filter(k=>next.has(k)!==before.has(k));
   if(!a.is_owner&&changes.some(k=>!prior.allowed?.includes(k)))fail(403,'Outside your delegated authority.');
   if(changes.some(k=>!assignable.includes(k)||!next.has(k)&&(k.endsWith('.explicit')||k.endsWith('.selected'))))fail(403,'Protected permission or scope.');
   for(const k of next)if(!k.endsWith('.selected')&&roleDependencies(k,next).some(d=>!next.has(d)&&(!before.has(k)||before.has(d))))fail(400,'Missing page or scope for '+k);
   if(!Array.isArray(b.drive)||b.drive.length>200)fail(400,'Invalid document assignments.');
   if(b.drive.length){
    if(!documents||!next.has('document_ops.list')||!next.has('document_ops.explicit'))fail(403,'Document access required.');
    await c.query('select pg_advisory_xact_lock(61702842)');
    const initial=(await c.query('select welmity_admin.drive_access($1) v',[id])).rows[0].v;
    if(b.drive.some(x=>!x||!['grant','revoke'].includes(x.op)||x.generation!==initial.generation))fail(409,'Document assignments changed.');
   }
   const campaignGrant=changes.some(k=>k.startsWith('whatsapp-campaigns.')||k==='page:whatsapp/whatsapp-campaigns.open')&&next.has('whatsapp-campaigns.view')&&(!next.has('pages.explicit')||next.has('page:whatsapp/whatsapp-campaigns.open'));
   if(!Array.isArray(b.boxes)||!Array.isArray(b.threads)||b.threads.length>500||b.boxes.length>500)fail(400,'Invalid assignments.');
   const mailKey=(k:string)=>(k.startsWith('email-')||k.startsWith('page:email/'))&&!k.startsWith('email-accounts.assign');
   const delegation=b.delegation as {wide:boolean;ids:string[];pool:string[]}|undefined;
   const pending:{id:string;version:string|null;add:string[];drop:string[];target:Set<string>}[]=[];
   if(b.boxes.length||b.wide!==undefined)fail(409,'Refresh Employee Access before saving.');
   if(delegation){
    if(!a.is_owner||!prior.mail||prior.mailVersion!==b.mailVersion)fail(409,'Refresh mailbox settings before saving.');
    if(!await freshMailSession())fail(428,'Sign in again to confirm mailbox assignments. Your changes are still selected.');
    if(typeof delegation.wide!=='boolean'||!Array.isArray(b.group)||b.group.length>200)fail(400,'Invalid employee selection.');
    if(delegation.wide&&Array.isArray(delegation.ids)&&delegation.ids.length)fail(400,'Choose either Entire Inbox or individual addresses.');
    for(const list of [delegation.ids,delegation.pool])if(!Array.isArray(list)||list.length>500||new Set(list).size!==list.length||list.some(x=>!prior.mail?.items.some(m=>m.id===x)))fail(409,'Refresh available addresses.');
    const keys=[...next].filter(mailKey);
    if((delegation.wide||delegation.ids.length)&&!keys.some(k=>k.startsWith('email-')))fail(400,'Select Email actions first.');
    const seen=new Set([id]);
    for(const entry of b.group){
     const employee=uuid(entry?.id);if(seen.has(employee))fail(400,'Duplicate employee.');seen.add(employee);
     const other=await inspect(employee);
     if(!other.mail||entry.version!==other.version||entry.mailVersion!==other.mailVersion)fail(409,'An employee changed. Reload before saving.');
     const target=new Set([...other.permissions.filter(k=>!mailKey(k)),...keys]);
     const add=keys.filter(k=>!other.permissions.includes(k)),drop=other.permissions.filter(k=>!target.has(k));
     if([...add,...drop].some(k=>!assignable.includes(k))||[...target].some(k=>!k.endsWith('.selected')&&roleDependencies(k,target).some(d=>!target.has(d)&&(add.includes(k)||drop.includes(d)))))fail(409,'Check Email page permissions for the selected employees.');
     pending.push({id:employee,version:other.mail.version,add,drop,target});
    }
    pending.push({id,version:prior.mail.version,add:[],drop:[],target:next});
   }else if(manageMail&&changes.some(mailKey))fail(409,'Refresh Email access before saving.');
   step='grants';
   if(changes.length)await c.query('select welmity_admin.employee_grants_v1($1::uuid,$2::text[],$3::text[],$4::boolean)',[id,changes.filter(k=>next.has(k)),changes.filter(k=>!next.has(k)),campaignGrant]);
   step='mailboxes';
   for(const p of pending){
    if(p.add.length||p.drop.length)await c.query('select welmity_admin.employee_grants_v1($1::uuid,$2::text[],$3::text[],false)',[p.id,p.add,p.drop]);
    await delegate(c,'save',{employee:p.id,version:p.version,ids:delegation!.ids,pool:delegation!.pool,wide:delegation!.wide});
    const result=await inspect(p.id);
    const expected=new Set(delegation!.ids),shared=new Set(delegation!.pool);
    if(!result.mail||result.mail.wide!==delegation!.wide||result.mail.items.some(x=>x.assigned!==expected.delete(x.id)||x.business!==shared.delete(x.id))||expected.size||shared.size)fail(409,'Mailbox assignments changed. No changes saved. Review the selected addresses.');
    if(result.permissions.length!==p.target.size||result.permissions.some(k=>!p.target.has(k)))fail(409,'Email grants differ. No changes saved.');
   }
   step='conversations';
   for(const item of b.threads){
    if(!threads||typeof item?.add!=='boolean'||!Number.isSafeInteger(item.revision))fail(400,'Invalid conversation assignment.');
    await c.query('select welmity_admin.wa_assignments_v1($1,null,$2,$3,$4)',[id,uuid(item.chat),item.revision,item.add]);
   }
   step='documents';
   for(const x of b.drive){
    const current=(await c.query('select welmity_admin.drive_access($1) v',[id])).rows[0].v;
    await administerDrive(c,{op:x.op,employee:id,kind:x.kind,id:x.id,department:x.department,child:x.child,ends:x.ends,generation:current.generation,revision:x.revision,confirm:true},fail);
   }
   step='verify';
   const saved=await inspect(id);
   if(campaignGrant&&!saved.campaignReady||saved.permissions.length!==next.size||saved.permissions.some(k=>!next.has(k)))fail(409,'Effective permissions differ. No changes saved.');
   return saved;
  }));}catch(e){
    if(e instanceof HttpError)throw e;
    const code=String((e as {code?:string})?.code??'');
    console.error('Employee access failed',{op,step,sqlstate:/^[A-Z0-9]{5}$/.test(code)?code:'unknown'});
    if(code==='42501')fail(403,step==='mailboxes'?'Sign in again and check mailbox management authority.':'Employee access change not authorized. Check your scope.');
    if(['40001','40P01','55P03','P0002','23503','23505'].includes(code))fail(409,'Employee access or assignments changed. Refresh and review before retrying.');
    if(['23514','22P02','22023'].includes(code))fail(400,'Check the permission and assignment selections.');
    fail(503,`Employee access failed at ${step}. Refresh the employee before retrying.`);
   }
  }
  if(b.action==='ems-access')return out(await transaction(async c=>{await lock(c);return emsAdmin(c,await actor(c,r,'other','write'),b,fail)}));
  if(b.action==='drive-access')return out(await transaction(async c=>{
   const a=await actor(c,r);
   if(a.qa_account||a.must_change_password||!a.is_owner&&(!can(a,'roles.edit')||!adminRegisterPage(a,'roles')||!a.permissions.includes('document_ops.list')||!adminPageAllowed(a,'document-management/documents-registry')||b.op==='people'||!(await c.query('select welmity_admin.employee_target_v1($1) ok',[uuid(b.employee)])).rows[0].ok))fail(403,'Document management required.');
   try{return await administerDrive(c,b,fail)}catch(e){
    const code=(e as {code?:string}).code;
    if(code==='42501'||code==='P0002')fail(403,'Sign in again and verify resource eligibility.');
    if(code==='40001'||code==='23505'||code==='40P01')fail(409,'Access changed. Refresh and review.');
    if(code==='42883'||code==='42P01'||code==='42703')fail(503,'Document access controls unavailable.');
    throw e;
   }
  }));
  if(b.action==='business-admin'){
   const result=await transaction(c=>businessAdmin(c,r,b));
   if(!('dispatch' in result)||!result.dispatch)return out(result);
   const {address,secret,expires,id}=result.dispatch;
   let accepted=false;
   try{
    await sendStaffInvitation(address,`${adminOrigin().origin}/admin/invitation#${secret}`,expires);
    accepted=true;
   }catch{/* Provider errors can contain secrets. Never log or retry them. */}
   const settled=await transaction(async c=>(await c.query('select welmity_admin.staff_invitation_delivery($1,$2,$3) ok',[id,sha(secret),accepted])).rows[0]?.ok);
   if(!settled)fail(409,'Invitation changed. Refresh before reissuing.');
   return out({ok:true,invited:true,id,expires_at:expires,delivery:accepted?'accepted':'failed'},accepted?200:202);
  }
  if(b.action==='mail-oauth-finish'){
   const response=await finishOAuth(r).catch(error);
   for(const name of [flowCookie,returnCookie])response.cookies.set(name,'',{...oauthCookie,maxAge:0});
   return response;
  }
  if(b.action==='mail-live'){
   if(['download','drive','send'].includes(String(b.op)))sensitiveTransfers.add(r);
   if(b.op==='send')return await liveSend(r,b,(form?.getAll('file')??[]).filter((v):v is File=>typeof v!=='string'));
   if(['init','verify','selectMailbox','drafts','save','discard','settings','templates','scheduled','history'].includes(String(b.op)))return out(await transaction(c=>personalMail(c,r,b)));
   return await liveRead(r,b);
  }
  if(b.action==='mail-account')return await manageAccount(r,b);
  if(b.action==='mail-operation')return await mailOperation(r,b);
  if(b.action==='email-desk')return await transaction(c=>mailDesk(c,r,b));
  if(typeof b.action==='string'&&['zoho-read-status','zoho-read-mail','zoho-send-status','zoho-send-mail','zoho-attachment-list','zoho-attachment-download'].includes(b.action)){
  const owner=await transaction(async c=>(await actor(c,r)).is_owner);
  if(!owner)return await employeeMail(r,b);
  if(b.action==='zoho-read-status'&&(b.folder==='inbox'||b.folder==='sent'))delete b.folder;
 }
 if(b.action==='campaign-plan'&&b.op==='export'||['drive-delegated-download','drive-delegated-version-download','drive-delegated-incoming-download'].includes(String(b.action)))sensitiveTransfers.add(r);
 if(b.action==='organization-read')return out(await transaction(async c=>{
  const a=await actor(c,r);
  if(!a.is_owner||a.qa_account||a.must_change_password)fail(403,'Owner access required.');
  const resource=organizationPages.find(p=>p.id===b.page);
  if(!resource||Object.keys(b).some(k=>!['action','page','after','section'].includes(k)))fail(400,'Unknown organization request.');
  const section=b.section??resource.sections[0];
  if(typeof section!=='string'||!resource.sections.includes(section))fail(400,'Unknown organization section.');
  const after=b.after==null?null:uuid(b.after);
  await c.query("select set_config('welmity.org_session',$1,true)",[sha(sessionLookupInput(r.cookies.get(cookieName)!.value))]);
  const org=(await c.query('select welmity_admin.org_discover() id')).rows[0].id;
  if(!org)return {configured:false};
  if(section==='chart'){
   const overview=(await c.query('select welmity_admin.org_overview($1) info',[org])).rows[0].info;
   return {configured:true,rows:(await c.query('select v from welmity_admin.org_chart($1,$2::date) v',[org,overview.day])).rows.map(x=>x.v),next:null};
  }
  const rows=(await c.query('select v from welmity_admin.org_page($1,$2,$3,51) v',[org,section,after])).rows.map(x=>x.v);
  return {configured:true,rows:rows.slice(0,50),next:rows.length>50?rows[49].id:null};
 }));
 if(b.action==='pause-ai-routing')return out(await transaction(async c=>{
  await lock(c);const a=await actor(c,r);if(!allowsOperation(a,'pause-ai-routing','')||b.confirm!==true)fail(403,'Pause not authorized.');
  await liveLock(c);if(!await enterpriseEditable(c))fail(404,'Enterprise editing disabled.');const v=await enterpriseOverview(c);if(v.revision!==b.revision||v.config.paused)fail(409,'Routing state changed.');const result=await saveEnterprise(c,v.revision,{...v.config,paused:true},null);if(!result.ok)fail(409,'Routing configuration changed.');await log(c,a.id,'enterprise_routing_paused','amity-enterprise',String(result.revision));return {values:{revision:result.revision}};}));
 if(b.action==='email-preparation-save')return out(await transaction(async c=>{
  await lock(c);const a=await actor(c,r),p=validateEmailDraft(b.item);if(!p||b.confirm!==true)fail(400,'Invalid or unconfirmed preparation.');if(!allowsOperation(a,'email-preparation-save',p.kind))fail(403,'Preparation not assigned.');if(!await saveEmailItem(c,p,false))fail(409,'Record changed or unavailable.');await log(c,a.id,'email_preparation_'+p.kind+'_saved','email',p.id);return {ok:true};}));
 if(b.action==='campaign-review-gate')return out(await transaction(async c=>{
  const a=await actor(c,r),op=choice(b.op,['status','limit','review','approve','groups']);if(a.qa_account||a.must_change_password)fail(403,'Campaign access unavailable.');
  if(!a.is_owner&&(!a.permissions.includes('campaign_ops.view')||op==='limit'||op==='groups'&&!a.permissions.includes('campaign_ops.manage_groups')||['review','approve'].includes(op)&&!a.permissions.includes('campaign_ops.plan_approve')))fail(403,'Campaign operation not assigned.');
  if(!(await c.query("select to_regprocedure('welmity_admin.wa_plan_review(uuid,integer,uuid)') is not null ready")).rows[0].ready)fail(409,'Campaign review migration required.');
  await c.query("select set_config('welmity.campaign_session',$1,true)",[sha(sessionLookupInput(r.cookies.get(cookieName)!.value))]);
  if(op==='status')return {result:(await c.query('select welmity_admin.wa_run_status($1) v',[uuid(b.id)])).rows[0].v};
  if(op==='limit'){if(!a.is_owner||b.confirm!==true)fail(403,'Owner confirmation required.');const until=b.until===null?null:new Date(str(b.until,60)).toISOString();await c.query('select welmity_admin.wa_plan_limit($1,$2,$3,$4)',[uuid(b.employee),until?integer(b.maximum):null,until?str(b.units,18):null,until]);return {result:{saved:true}};}
  if(op==='groups'){const action=choice(b.groupAction,['list','create','rename','archive','restore','add','remove']);if(action!=='list'&&b.confirm!==true)fail(400,'Confirm group change.');const existing=!['list','create'].includes(action),source=['add','create'].includes(action);return {result:(await c.query('select welmity_admin.wa_audience_manage($1,$2,$3,$4,$5,$6,$7) v',[action,existing?uuid(b.group):null,source?uuid(b.id):null,['add','remove'].includes(action)?uuid(b.member):null,existing?integer(b.expected):null,source?integer(b.revision):null,['create','rename'].includes(action)?str(b.label,100):null])).rows[0].v};}
  if(op==='approve'&&b.confirm!==true)fail(400,'Confirm the planning review.');return {result:(await c.query('select welmity_admin.wa_plan_review($1,$2,$3) v',[uuid(b.id),integer(b.revision),op==='approve'?uuid(b.ticket):null])).rows[0].v};}));
 if(b.action==='campaign-plan')return out(await transaction(async c=>{
  const a=await actor(c,r),op=choice(b.op,['create','edit','audience','recipients','template','export']);
  if(a.is_owner||a.qa_account||a.must_change_password||!a.permissions.includes('campaign_ops.view')||!a.permissions.includes('campaign_ops.'+op)||b.confirm!==true)fail(403,'Delegated planning not authorized.');
  if(!(await c.query("select to_regprocedure('welmity_admin.wa_plan_action(text,uuid,integer,uuid,jsonb)') is not null ready")).rows[0].ready)fail(409,'Delegated planning migration required.');
  const id=uuid(b.id),revision=integer(b.revision),other=['audience','recipients','template'].includes(op)?uuid(b.other):null;
  const fields=op==='create'?{name:str(b.name,100),category:choice(b.category,['UTILITY','MARKETING'])}:op==='edit'?{reference:str(b.reference,64,0),tags:str(b.tags,160,0),zone:str(b.zone,80),intended:b.intended===null?null:new Date(str(b.intended,60)).toISOString()}:op==='audience'?{groupRevision:integer(b.groupRevision)}:op==='recipients'?{excluded:bool(b.excluded)}:{};
  await c.query("select set_config('welmity.campaign_session',$1,true)",[sha(sessionLookupInput(r.cookies.get(cookieName)!.value))]);
  const v=(await c.query('select welmity_admin.wa_plan_action($1,$2,$3,$4,$5) result',[op,id,revision,other,JSON.stringify(fields)])).rows[0].result;
  if(op==='export'){const {cell}=await import('../../../lib/server/whatsapp-campaign-report');return {csv:['reference,state,attempts',...v.map((row:{reference:string;state:string;attempts:number})=>[row.reference,row.state,row.attempts].map(cell).join(','))].join('\r\n')};}return {values:v};}));
 if(b.action==='staff-access-layers')return out(await transaction(async c=>{if(!layerDev())fail(403,'Development only.');await lock(c);const a=await actor(c,r,'other','write'),id=uuid(b.id);if(!a.is_owner||a.qa_account||a.must_change_password||a.id===id)fail(403,'Independent owner required.');return manageLayers(c,id,sha(sessionLookupInput(r.cookies.get(cookieName)!.value)),b,fail);}));
 if(b.action==='staff-duty')return out(await transaction(async c=>{await lock(c);const a=await actor(c,r,'other','write');return staffDuty(c,a,sha(sessionLookupInput(r.cookies.get(cookieName)!.value)),b,fail);}));
 if(b.action==='register-policy')return out(await transaction(async c=>{await lock(c);const a=await actor(c,r,'other','write');if(!a.is_owner||a.qa_account||a.must_change_password)fail(403,'Owner required.');if(!(await c.query("select to_regprocedure('welmity_admin.register_config(jsonb)') is not null ready")).rows[0].ready)fail(409,'Register policy schema required.');if(b.op==='review')return {entries:(await c.query('select * from welmity_admin.register_review($1,$2)',[choice(b.module,['media','seo']),b.after?uuid(b.after):null])).rows};if(b.confirm!==true)fail(400,'Confirmation required.');const row=await c.query('select welmity_admin.register_config($1::jsonb) id',[JSON.stringify(b)]);return {id:row.rows[0].id};}));
 if(b.action==='authorization-release')return out(await transaction(async c=>{
  await lock(c);const a=await actor(c,r,'other','write');if(!a.is_owner||a.qa_account||a.must_change_password)fail(403,'Independent owner required.');
  const key=choice(b.feature,['staff_role_review','employee_dispatch']);
  if(!(await c.query("select to_regprocedure('welmity_admin.release_change(text,boolean,bigint,text)') is not null ready")).rows[0].ready)fail(409,'Release schema unavailable.');
  if(b.op==='review')return (await c.query('select * from welmity_admin.release_status($1)',[key])).rows[0];
  if(b.op!=='change'||b.confirm!==true||typeof b.enabled!=='boolean'||!/^\d{1,18}$/.test(String(b.prior)))fail(400,'Reviewed activation decision required.');
  if(key==='employee_dispatch'&&b.enabled)fail(409,'Independent employee worker is not releaseable.');
  await c.query('select welmity_admin.release_change($1,$2,$3,$4)',[key,b.enabled,b.prior,str(b.reason,240)]);return {ok:true};
 }));
 if(b.action==='staff-limit'||b.action==='staff-administration')return out(await transaction(async c=>{
  await c.query("set local lock_timeout='1500ms'");
  await lock(c);const a=await actor(c,r,'other','write');if(a.qa_account||a.must_change_password||b.confirm!==true)fail(403,'Not authorized.');
  if(!(await c.query("select to_regprocedure('welmity_admin.staff_limit_check(uuid,text)') is not null ready")).rows[0].ready)fail(409,'Staff ceiling migration required.');
  if((b.action==='staff-limit'||['role_edit','role_edit_choices'].includes(String(b.op)))&&!(await c.query("select to_regprocedure('welmity_admin.staff_review_fence(uuid)') is not null ready")).rows[0].ready)fail(409,'Staff review boundary migration required.');
  await c.query("select set_config('welmity.campaign_session',$1,true)",[sha(sessionLookupInput(r.cookies.get(cookieName)!.value))]);
  if(b.action==='staff-administration'&&b.op==='role_edit_choices'){if((await employeeProjection(c))?.restricted&&!(await scopedMutationReady(c)))return {choices:[]};
   if(!(await c.query("select enabled from welmity_admin.release_status('staff_role_review')")).rows[0]?.enabled)return {choices:[]};
   if(!adminRegisterPage(a,'roles')||a.is_owner||!['staff_admin.role_edit','users.read','roles.read'].every(k=>a.permissions.includes(k)))return {choices:[]};
   if(!(await c.query("select to_regprocedure('welmity_admin.staff_role_edit_choices()') is not null ready")).rows[0].ready)return {choices:[]};
   const base=(await c.query('select x from welmity_admin.staff_role_edit_choices() x')).rows.map(r=>r.x);const admin=(await c.query("select to_regprocedure('welmity_admin.admin_role_choices()') is not null ready")).rows[0].ready?(await c.query('select x from welmity_admin.admin_role_choices() x')).rows.map(r=>r.x):[];return {choices:[...base,...admin]};
  }
  const role=uuid(b.role);
  if(b.action==='staff-limit'){if(!a.is_owner)fail(403,'Owner required.');await c.query('select welmity_admin.staff_limit_config($1,$2,$3)',[uuid(b.manager),role,b.until===null?null:new Date(str(b.until,60)).toISOString()]);return {ok:true};}
  const op=choice(b.op,['create','activate','suspend','deactivate','assign','exception','role_edit']);if(a.is_owner||!a.permissions.includes('staff_admin.'+op)||!a.permissions.includes('users.read'))fail(403,'Not delegated.');
  if(!adminRegisterPage(a,op==='role_edit'?'roles':'users'))fail(403,'Page not authorized.');
  const policy=await employeeProjection(c,true);if(b.projectionRevision!==undefined&&(!policy?.restricted||b.projectionRevision!==policy.revision))fail(409,'Reviewed employee policy changed.');if(policy?.restricted){if(!(await scopedMutationReady(c))||policy.security!==3||!['role_edit','activate','suspend','deactivate','assign'].includes(op))fail(403,'Operation unavailable under employee policy.');if(op!=='role_edit'&&(b.projectionRevision!==policy.revision||!(await c.query('select welmity_admin.employee_visible($1) ok',[uuid(b.id)])).rows[0].ok))fail(409,'Employee scope or revision changed.');}
  const adminEdit=op==='role_edit'&&b.domain==='admin';
  if(op!=='role_edit'){
   const targets=op==='assign'?[role,uuid(b.destination)]:[role];
   if(!(await c.query("select to_regprocedure('welmity_admin.staff_legacy_bounds(uuid[],uuid)') is not null ready")).rows[0].ready||!(await c.query('select welmity_admin.staff_legacy_bounds($1,$2) ok',[targets,op==='create'?null:uuid(b.id)])).rows[0].ok)fail(403,'Individual ceilings or layered authority require a reviewed staff-duty operation.');
  }
  if(op==='role_edit'){
   try{await c.query('select welmity_admin.staff_review_fence($1)',[role]);}catch(e){if((e as {code?:string}).code==='55P03')fail(409,'Staff authority is changing. Review again.');throw e;}
  }
  await checkRegisterDelegation(c,['create','role_edit'].includes(op)?null:uuid(b.id),op==='assign'?[role,uuid(b.destination)]:[role],fail);
  if(!adminEdit&&await layerReady(c)){const ids=[role,...op==='assign'?[uuid(b.destination)]:[]];for(const rid of ids)if(!(await c.query('select welmity_admin.layer_delegation_clear($1,$2) ok',[['create','role_edit'].includes(op)?null:uuid(b.id),rid])).rows[0].ok)fail(403,'Layered access requires owner review.');}
  const ceiling=async(rid:string)=>{const row=(await c.query('select welmity_admin.staff_limit_check($1,$2) who',[rid,op])).rows[0];if(row.who!==a.id)fail(403,'Target outside delegation ceiling.');};await ceiling(role);
   if(op==='create')fail(403,'Use reviewed staff invitations.');
  if(op==='role_edit'){
   if(!a.permissions.includes('roles.read'))fail(403,'Role directory required.');
   const old:string[]=(await c.query('select permissions from welmity_admin.roles where id=$1 and not is_owner for update',[role])).rows[0].permissions;
   const adminEvidence=adminEdit?(await c.query('select welmity_admin.admin_role_evidence($1) snapshot',[role])).rows[0].snapshot:null;const ordinary:string[]=adminEdit?adminEvidence.keys:['media.read','seo.read'];if(!Array.isArray(b.expected)||JSON.stringify([...old].sort())!==JSON.stringify([...b.expected].sort())||!Array.isArray(b.selected)||b.selected.some(k=>!ordinary.includes(String(k))||!a.permissions.includes(String(k))))fail(409,'Invalid or stale role change.');
   if(!adminEdit&&(await c.query('select from welmity_admin.users u join welmity_admin.staff_permission_terms t on t.user_id=u.id where u.role_id=$1 limit 1',[role])).rowCount)fail(403,'Role has exception-bearing users.');
   const next=[...new Set([...old.filter(k=>!ordinary.includes(k)),...b.selected as string[]])];if(next.some(k=>dependencies(k).some(d=>!next.includes(d)))||a.permissions.every(k=>next.includes(k)))fail(403,'Role ceiling or prerequisites exceeded.');
   if(!(await c.query("select to_regprocedure('welmity_admin.staff_role_population(uuid)') is not null ready")).rows[0].ready)fail(409,'Affected-employee review schema required.');
   const population=adminEvidence??(await c.query('select welmity_admin.staff_role_population($1) snapshot',[role])).rows[0].snapshot;
   const gate=(await c.query("select revision from welmity_admin.release_status('staff_role_review') where enabled")).rows[0];if(!gate)fail(403,'Role editing is not active.');
   const revision=sha(JSON.stringify([a.id,role,gate.revision,policy?.revision,population,[...old].sort(),[...next].sort()]));
   if(b.review===true)return {revision,employees:population.employees,before:old,after:next,until:population.until};
   if(b.revision!==revision)fail(409,'Affected employees, nomination or grants changed. Review the proposed change again.');
   const changed=await c.query(`update welmity_admin.roles set permissions=$1 where id=$2 and welmity_admin.staff_limit_check($2,'role_edit')=$3 ${policy?.restricted?'and welmity_admin.employee_role_allowed($2)':''}`,[next,role,a.id]);if(changed.rowCount!==1)fail(409,'Nomination is no longer current.');
   await c.query('delete from welmity_admin.sessions where user_id=any($1::uuid[])',[population.employees.map((e:{id:string})=>e.id)]);await log(c,a.id,'delegated_role_grants','roles',role);return {ok:true};}
  const id=uuid(b.id);if(id===a.id)fail(403,'Self-administration is not allowed.');const target=(await c.query('select u.active,u.inactive_reason from welmity_admin.users u join welmity_admin.roles t on t.id=u.role_id where u.id=$1 and u.role_id=$2 and not t.is_owner and not u.qa_account for update of u',[id,role])).rows[0];if(!target)fail(403,'Protected or changed target.');
  if(op==='exception'){const key=String(b.permission);if(!a.permissions.includes(key)||!(await c.query('select welmity_admin.staff_term_within_limit($1,$2,$3,$4) ok',[id,key,b.effect==='remove'?null:new Date(str(b.end,60)).toISOString(),role])).rows[0].ok)fail(403,'Exception exceeds ceiling.');return changeTerm(c,a.id,id,b,fail);}
  if((await c.query('select from welmity_admin.staff_permission_terms where user_id=$1 limit 1',[id])).rowCount)fail(403,'Target has individual terms.');
  if(op==='assign'){const dest=uuid(b.destination);await ceiling(dest);if(!(await c.query(`update welmity_admin.users set role_id=$2 where id=$1 and welmity_admin.staff_limit_check(role_id,'assign')=$3 and welmity_admin.staff_limit_check($2,'assign')=$3 ${policy?.restricted?'and welmity_admin.employee_visible(id)':''}`,[id,dest,a.id])).rowCount)fail(409,'Authorization changed.');}
  else{if(b.expected!==(target.active?'active':target.inactive_reason))fail(409,'Lifecycle changed.');if(!(await c.query(`update welmity_admin.users set active=$2,inactive_reason=$3 where id=$1 and welmity_admin.staff_limit_check(role_id,$4)=$5 ${policy?.restricted?'and welmity_admin.employee_visible(id)':''}`,[id,op==='activate',op==='activate'?null:op==='suspend'?'suspended':'deactivated',op,a.id])).rowCount)fail(409,'Authorization changed.');}
  await c.query('delete from welmity_admin.sessions where user_id=$1',[id]);await log(c,a.id,'delegated_'+op,'users',id);return {ok:true};}));
 if(b.action==='campaign-draft-metadata')return out(await transaction(async c=>{
  const a=await actor(c,r);if(a.qa_account||a.must_change_password||!a.is_owner&&(!a.permissions.includes('campaign_ops.view')||!a.permissions.includes('campaign_ops.draft_metadata')))fail(403,'Draft editing not assigned.');
  const name=str(b.name,100),detail=str(b.description,400,0);if(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(name+detail)||!Number.isSafeInteger(b.revision)||b.confirm!==true)fail(400,'Review the draft and revision.');
  await c.query("select set_config('welmity.campaign_session',$1,true)",[sha(sessionLookupInput(r.cookies.get(cookieName)!.value))]);
  const row=(await c.query('select welmity_admin.wa_draft_metadata($1,$2,$3,$4) revision',[uuid(b.id),b.revision,name,detail])).rows[0];return {values:{revision:row.revision}};}));
 if(b.action==='campaign-resource-policy')return out(await transaction(async c=>{
  const a=await actor(c,r);if(!a.is_owner||a.qa_account||a.must_change_password||b.confirm!==true)fail(403,'Owner confirmation required.');
  if(!(await c.query("select to_regprocedure('welmity_admin.wa_scoped_operator(text,uuid,timestamptz)') is not null ready")).rows[0].ready)fail(409,'Campaign resource-sharing migration required.');
  const op=String(b.op),kind=String(b.kind),scope=String(b.scope);if(!['share','withdraw','scope','assign','unassign'].includes(op)||!['campaign','report','audience','recipients','template'].includes(kind)||op==='scope'&&!['none','assigned','team','department','branch','organization'].includes(scope))fail(400,'Invalid resource policy.');
  const optional=(v:unknown)=>v==null||v===''?null:uuid(v);
  await c.query("select set_config('welmity.campaign_session',$1,true)",[sha(sessionLookupInput(r.cookies.get(cookieName)!.value))]);
  await c.query('select welmity_admin.wa_resource_config($1,$2,$3,$4,$5,$6,$7,$8)',[op,kind,['scope','assign','unassign'].includes(op)?uuid(b.employee):null,op==='scope'?null:uuid(b.resource),op==='scope'?scope:null,optional(b.team),optional(b.department),optional(b.branch)]);return {ok:true};}));
 if(b.action==='workspace-summary')return out(await transaction(async c=>{const a=await actor(c,r),op=String(b.op);if(!allowsOperation(a,'workspace-summary',op))fail(403,'Summary unavailable.');if(op==='mail_counts')return {values:await mailIndicators(c,a)};if(op==='ai_config')return {values:await routingSummary(c)};fail(403,'Unknown summary.');}));
 if(b.action==='campaign-operator')return out(await transaction(async c=>{
  const a=await actor(c,r),op=String(b.op);if(!['view','pause','cancel','reports'].includes(op)||a.qa_account||a.must_change_password||!a.is_owner&&(!a.permissions.includes('campaign_ops.view')||!a.permissions.includes('campaign_ops.'+op)))fail(403,'Campaign operation unavailable.');
  if((op==='pause'||op==='cancel')&&(b.confirm!==true||typeof b.expected!=='string'))fail(400,'Review the current run and confirm.');
  if(!(await c.query("select to_regprocedure('welmity_admin.wa_scoped_operator(text,uuid,timestamptz)') is not null ready")).rows[0].ready)fail(409,'Campaign authority migration required.');
  await c.query("select set_config('welmity.campaign_session',$1,true)",[sha(sessionLookupInput(r.cookies.get(cookieName)!.value))]);
  const row=(await c.query('select welmity_admin.wa_scoped_operator($1,$2,$3) result',[op,op==='view'?null:uuid(b.id),op==='pause'||op==='cancel'?b.expected:null])).rows[0];return {result:row.result};}));
 if(b.action==='security-governance'){
  const result=await transaction(async c=>{await lock(c);const a=await actor(c,r,'other',['overview','register','directory','inspect','events','roles','sessions'].includes(String(b.op))?'read':'write');await c.query("select set_config('welmity.governance_session',$1,true)",[sha(sessionLookupInput(r.cookies.get(cookieName)!.value))]);return governance(c,a,b,fail);});
  if('denied' in result)return out({error:'Security operation not authorized.'},403);return out(result);
 }
 if(b.action==='own-access')return out(await transaction(async c=>{
  const a=await actor(c,r);
  if(a.must_change_password||!can(a,ownAccess))fail(403,'Access not assigned.');
  if(Object.keys(b).length!==1)fail(400,'This operation accepts no target or options.');
  return {role:a.role_name,owner:a.is_owner,permissions:jsonActor(a).permissions};
 }));
 if(b.action==='staff-revoke-sessions'||b.action==='staff-rename')return out(await transaction(async c=>{await lock(c);const a=await actor(c,r,'other','write'),rename=b.action==='staff-rename',grant=rename?'staff_profile.rename':'staff_sessions.revoke';if(!adminRegisterPage(a,'users')||a.qa_account||a.must_change_password||!a.is_owner&&(!a.permissions.includes(grant)||!a.permissions.includes('users.read')))fail(403,'Access not assigned.');const id=uuid(b.id);const ep=a.is_owner?null:await employeeProjection(c,true);if(!a.is_owner){if(b.projectionRevision!==undefined&&(!ep?.restricted||ep.revision!==b.projectionRevision))fail(409,'Employee policy changed. Reopen the profile.');if(ep?.restricted&&((rename?ep.name!==3:ep.security!==3||!(await scopedMutationReady(c)))||b.projectionRevision!==ep.revision||!(await c.query('select welmity_admin.employee_visible($1) ok',[id])).rows[0].ok))fail(403,'Staff projection changed or field is not editable.');if(!(await c.query("select to_regprocedure('welmity_admin.staff_named_target(uuid)') is not null ready")).rows[0].ready||!(await c.query('select welmity_admin.staff_named_target($1) ok',[id])).rows[0].ok)fail(403,'An active target-role nomination is required.');await checkRegisterDelegation(c,id,[],fail);if(await layerReady(c)&&!(await c.query('select welmity_admin.layer_delegation_clear($1,null) ok',[id])).rows[0].ok)fail(403,'Layered access requires owner review.');const eligible=await c.query(`select 1 from welmity_admin.sessions s join welmity_admin.users me on me.id=s.user_id join welmity_admin.roles mine on mine.id=me.role_id join welmity_admin.users u on u.id=$2 join welmity_admin.roles target on target.id=u.role_id where s.token_hash=$1 and me.id=$3 and s.created_at>=clock_timestamp()-interval '10 minutes' and s.expires_at>clock_timestamp() and me.active and not me.must_change_password and mine.permissions @> array[$4::text,'users.read'] and not u.qa_account and not target.is_owner and u.role_id<>me.role_id and target.permissions <@ mine.permissions and not (mine.permissions <@ target.permissions) and ('pages.explicit'=any(mine.permissions))=('pages.explicit'=any(target.permissions)) and ('document_ops.explicit'=any(mine.permissions))=('document_ops.explicit'=any(target.permissions)) and not exists(select from welmity_admin.staff_permission_terms t where t.user_id in (me.id,u.id)) for share of s,me,mine,u,target`,[sha(sessionLookupInput(r.cookies.get(cookieName)!.value)),id,a.id,grant]);if(!eligible.rowCount)fail(403,'Target outside delegation ceiling or recent sign-in required.');}if(id===a.id||!(await c.query('select u.id from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id=$1 and not r.is_owner and not u.qa_account for update of u',[id])).rowCount)fail(403,'Protected account.');if(rename){const name=str(b.name,80,2);if(b.confirm!==true||typeof b.expected!=='string'||/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(name))fail(400,'Invalid profile change.');if(!(await c.query(`update welmity_admin.users set display_name=$1 where id=$2 and display_name=$3 ${!a.is_owner?'and welmity_admin.staff_named_target(id)':''} ${ep?.restricted?'and welmity_admin.employee_visible(id)':''} returning id`,[name,id,b.expected])).rowCount)fail(409,'Profile changed.');await log(c,a.id,'staff_display_name_changed','users',id);return {ok:true};}if(!a.is_owner&&!(await c.query('select welmity_admin.staff_named_target($1) ok',[id])).rows[0].ok)fail(403,'Nomination expired.');if(ep?.restricted){const removed=await c.query(`with eligible as materialized (select $1::uuid id where welmity_admin.employee_visible($1) and welmity_admin.staff_named_target($1)), removed as (delete from welmity_admin.sessions s using eligible e where s.user_id=e.id returning 1) select id from eligible`,[id]);if(!removed.rowCount)fail(403,'Scope or nomination expired.');}else await c.query('delete from welmity_admin.sessions where user_id=$1',[id]);await log(c,a.id,'staff_sessions_revoked','users',id);return {ok:true};}));
 if(b.action==='role-history')return out(await transaction(async c=>{const a=await actor(c,r);if(!a.is_owner||a.qa_account||a.must_change_password)fail(403,'Owner required.');const id=uuid(b.id);return {events:(await c.query("select created_at,access_change->'added' added,access_change->'removed' removed from welmity_admin.audit where module='roles' and target=$1 order by created_at desc,id desc limit 50",[id])).rows};}));
 if(b.action==='staff-profile'||b.action==='staff-term')return out(await transaction(async c=>{const a=await actor(c,r,'other','write');if(b.action==='staff-profile'&&!a.is_owner&&!a.qa_account&&!a.must_change_password&&adminRegisterPage(a,'users')){requirePermission(a,'users');if((await employeeProjection(c))?.restricted){const card=(await c.query('select x from welmity_admin.employee_cards($1) x',[uuid(b.id)])).rows[0]?.x;if(!card)fail(404,'Staff member unavailable.');const policy=await employeeProjection(c);return {employee:{...card,session_editable:policy?.security===3&&await scopedMutationReady(c)}};}}if(!a.is_owner||a.qa_account||a.must_change_password)fail(403,'Owner access required.');const id=uuid(b.id);if(b.action==='staff-term'){await lock(c);return changeTerm(c,a.id,id,b,fail);}const result=await staffProfile(c,id);if(!result)fail(404,'Staff member unavailable.');return result;}));
 if(b.action==='organization')return out(await transaction(async c=>{
  const a=await actor(c,r,'other',b.op==='save'?'write':'read');if(a.qa_account||a.must_change_password)fail(403,'Organization access denied.');if(b.op==='ready'){if(!a.is_owner&&!a.permissions.some(k=>k.startsWith('org_')))fail(403,'Organization access denied.');return {installed:await orgInstalled(c)};}
  return organization(c,sha(sessionLookupInput(r.cookies.get(cookieName)!.value)),a,b,fail);
 }));
 if(b.action==='leads')return out(await transaction(async c=>{
  const a=await actor(c,r,'leads',['activity','export','list','assignments','reports','overview','detail'].includes(String(b.op))?'read':undefined),scope=leadScope(r,a);
  if(b.leadScope!==undefined&&b.leadScope!==scope)fail(403,'Session changed.');
  const data=await leadRequest(c,a,b,fail);
  if(!b.leadScope||b.export===true||!['list','overview','reports','assignments','activity','policy'].includes(String(b.op)))return data;
  // A validator never bypasses actor, RLS, assignment, retention or audit checks.
  const tag=sha(scope+JSON.stringify(data));
  return b.tag===tag?{tag,unchanged:true}:{tag,data};
 }));
 if(b.action==='login'){
  const em=validated(()=>normalizeLoginIdentifier(b.identifier??b.email));
  if(typeof b.password!=='string'||Buffer.byteLength(b.password)>256)fail(400,'Invalid credentials.');
  const p=b.password;
  if(!await reserve(em))fail(429,'Too many sign-in attempts. Try again later.');
  const result=await authTransaction(async c=>{
   await lock(c);
   const {rows}=await c.query(`select u.id,u.password_hash,u.active,u.must_change_password,u.qa_account,u.qa_status,u.qa_mfa_exempt,r.is_owner,r.permissions
    from ${S}users u join ${S}roles r on r.id=u.role_id where u.email=$1 or u.username=$1`,[em]);
   const u=rows[0];
   const ok=await verifyPassword(p,u?.password_hash??dummyHash);
   if(rows.length!==1||!ok||!u.active){await log(c,null,'login_password_denied','security-governance');return null;}
   if(u.qa_account===false){
    const pending=await beginMfa(c,u.id,'password');if(pending)return {pending};
   }else{
    if(!qaPasswordEligible(u)||await mfaActive(c,u.id))return null;
    await log(c,u.id,'qa_password_login','users',u.id);
   }
   const t=await newSession(c,u.id,u.qa_account===true);await log(c,u.id,'login','users',u.id);return t;
  });
  if(!result)fail(401,'Invalid credentials.');
  if(typeof result!=='string')return pendingResponse(out({mfaRequired:true}),result.pending);
  return clearPending(withCookie(out({ok:true}),result));
 }
 if(b.action==='logout'){await authTransaction(async c=>{const t=r.cookies.get(cookieName)?.value;if(t)await c.query(`delete from ${S}sessions where token_hash=$1`,[sha(sessionLookupInput(t))])});return clearPending(withCookie(out({ok:true}),''))}
 if(b.action==='password'){const t=await authTransaction(async c=>{await lock(c);const a=await actor(c,r,'password');if(typeof b.current!=='string'||Buffer.byteLength(b.current)>256)fail(400,'Invalid current password.');const row=(await c.query(`select password_hash from ${S}users where id=$1`,[a.id])).rows[0];if(!await verifyPassword(b.current,row.password_hash))fail(403,'Incorrect current password.');const next=password(b.password);if(next===b.current)fail(400,'Choose a different password.');await c.query(`update ${S}users set password_hash=$2,must_change_password=false where id=$1`,[a.id,await hashPassword(next)]);await c.query(`delete from ${S}sessions where user_id=$1`,[a.id]);await log(c,a.id,'password_changed','users',a.id);const session=await mfaActive(c,a.id)?'':await newSession(c,a.id,a.qa_account===true);return {session,notice:a.qa_account?null:await prepareSecurityNotice(c,a.id,'password_changed')}});await dispatchSecurityNotice(t.notice);return withCookie(out({ok:true}),t.session)}
 if(b.action==='whatsapp-test-contact-create'||b.action==='whatsapp-test-conversation-create'||b.action==='whatsapp-test-conversation-status'){return out(await transaction(async c=>{await lock(c);const a=await actor(c,r);if(!a.is_owner||a.must_change_password)fail(403,'Owner access required.');const result=await whatsappRegisterChange(c,a.id,b);if(!result.ok)fail(result.status,result.error);await log(c,a.id,result.event,'whatsapp',result.target);return {ok:true};}));}
 if(b.action==='whatsapp-test-template-toggle'||b.action==='whatsapp-test-draft-save'||b.action==='whatsapp-test-draft-discard'){return out(await transaction(async c=>{await lock(c);const a=await actor(c,r);if(!a.is_owner||a.must_change_password)fail(403,'Owner access required.');const result=await whatsappComposerChange(c,a.id,b);if(!result.ok)fail(result.status,result.error);await log(c,a.id,result.event,'whatsapp',result.target);return {ok:true};}));}
 if(b.action==='whatsapp-test-inbound-create'||b.action==='whatsapp-test-inbound-read'){return out(await transaction(async c=>{await lock(c);const a=await actor(c,r);if(!a.is_owner||a.must_change_password)fail(403,'Owner access required.');const result=await whatsappInboundChange(c,a.id,b);if(!result.ok)fail(result.status,result.error);if(result.event)await log(c,a.id,result.event,'whatsapp',result.target);return {ok:true,replayed:result.replayed,changed:result.changed};}));}
 if(b.action==='whatsapp-test-delivery-create'||b.action==='whatsapp-test-delivery-transition'){return out(await transaction(async c=>{await lock(c);const a=await actor(c,r);if(!a.is_owner||a.must_change_password)fail(403,'Owner access required.');const result=await whatsappHistoryChange(c,a.id,b);if(!result.ok)fail(result.status,result.error);if(result.event)await log(c,a.id,result.event,'whatsapp',result.target);return {ok:true,replayed:result.replayed};}));}
 if(b.action==='whatsapp-test-consent-record'){return out(await transaction(async c=>{await lock(c);const a=await actor(c,r);if(!a.is_owner||a.must_change_password)fail(403,'Owner access required.');const result=await whatsappConsentChange(c,a.id,b);if(!result.ok)fail(result.status,result.error);await log(c,a.id,result.event,'whatsapp',result.target);return {ok:true};}));}
 if(b.action==='whatsapp-provider-probe'){
  const reservation=await transaction(async c=>{await lock(c);const a=await actor(c,r);if(!a.is_owner||a.must_change_password)fail(403,'Owner access required.');if(!whatsappProviderProbeEnabled())fail(403,'Local provider verification is disabled.');if(Object.keys(b).length!==2||b.confirmReadOnly!==true)fail(400,'Explicit read-only confirmation required.');if(!whatsappProviderProbeConfigured())fail(409,'Provider configuration incomplete.');
   const usage=(await c.query("select count(*) filter(where created_at>=now()-interval '60 seconds')::int as recent,count(*)::int as daily from welmity_admin.audit where module='whatsapp' and action in ('provider_probe_attempt','operational_template_check_attempt') and created_at>=now()-interval '24 hours'")).rows[0];
   const quota=whatsappProbeQuota(usage?.recent,usage?.daily);if(quota==='daily_limit')fail(429,'Provider verification limit reached (8 attempts per 24 hours).');if(quota==='cooldown')fail(429,'Wait 60 seconds before repeating the provider check.');if(quota!=='allowed')fail(503,'Provider verification quota unavailable.');
   await log(c,a.id,'provider_probe_attempt','whatsapp','metadata_only');return a.id;
  });
  const result=await whatsappProviderProbe();
  await transaction(async c=>{const a=await actor(c,r);if(!a.is_owner||a.must_change_password||a.id!==reservation)fail(403,'Access changed.');await log(c,a.id,'provider_probe_result','whatsapp',[result.account,result.template,result.category,result.senderCheck,result.sender].join('|'));});
  return out({ok:true,result});
 }
 if(b.action==='whatsapp-operational-policy-save'||b.action==='whatsapp-operational-template-map'||b.action==='whatsapp-operational-template-clear'){return out(await transaction(async c=>{await lock(c);const a=await actor(c,r);if(!a.is_owner||a.must_change_password)fail(403,'Owner access required.');const result=await whatsappOperationsChange(c,a.id,b);if(!result.ok)fail(result.status,result.error);await log(c,a.id,result.event,'whatsapp',result.target);return {ok:true};}));}
 if(b.action==='whatsapp-operational-recipient-create'||b.action==='whatsapp-operational-recipient-consent'||b.action==='whatsapp-operational-recipient-archive'){return out(await transaction(async c=>{await lock(c);const a=await actor(c,r);if(!a.is_owner||a.must_change_password)fail(403,'Owner access required.');const result=await whatsappOperationalRecipientsChange(c,a.id,b);if(!result.ok)fail(result.status,result.error);await log(c,a.id,result.event,'whatsapp',result.target);return {ok:true};}));}
 if(b.action==='whatsapp-operational-template-check'){
  const reservation=await transaction(async c=>{await lock(c);const a=await actor(c,r);if(!a.is_owner||a.must_change_password)fail(403,'Owner access required.');const result=await reserveOperationalTemplateCheck(c,a.id,b);if(!result.ok)fail(result.status,result.error);await log(c,a.id,'operational_template_check_attempt','whatsapp',result.purpose);return result;});
  const providerResult=await checkOperationalTemplateApproval(reservation.sid);
  return out(await transaction(async c=>{await lock(c);const a=await actor(c,r);if(!a.is_owner||a.must_change_password||a.id!==reservation.actorId)fail(403,'Access changed.');const result=await completeOperationalTemplateCheck(c,a.id,reservation,providerResult);if(!result.ok)fail(result.status,result.error);await log(c,a.id,'operational_template_check_result','whatsapp',reservation.purpose+'|'+result.result.outcome+'|'+result.result.category+'|'+result.result.contentKind);return {ok:true};}));
 }
 if(b.action==='whatsapp-webhook-security-rehearse'){return out(await transaction(async c=>{await lock(c);const a=await actor(c,r);if(!a.is_owner||a.must_change_password)fail(403,'Owner access required.');const result=await whatsappWebhookSecurityRun(c,a.id,b);if(!result.ok)fail(result.status,result.error);await log(c,a.id,result.event,'whatsapp',result.target);return {ok:true,result:result.result};}));}
 if(b.action==='whatsapp-dispatch-rehearse'){return out(await transaction(async c=>{await lock(c);const a=await actor(c,r);if(!a.is_owner||a.must_change_password)fail(403,'Owner access required.');const result=await whatsappDispatchRehearsalRun(c,a.id,b);if(!result.ok)fail(result.status,result.error);if(result.event)await log(c,a.id,result.event,'whatsapp',result.target);return {ok:true,result:result.result};}));}
 // G10.3: owner-only, bounded metadata review. No deletion, repair, or status changes.
 if(b.action==='drive-reconciliation-options'||b.action==='drive-reconciliation-scan'){
  let reviewOwnerId:string|undefined;
  const guard=async(c:PoolClient)=>{const a=await actor(c,r);if((reviewOwnerId!==undefined&&a.id!==reviewOwnerId)||!canAccessDocuments(a)||process.env.WELMITY_GDRIVE_RECONCILIATION_ENABLED!=='true'||process.env.WELMITY_GDRIVE_RETENTION_ENABLED!=='true'||!pilotEnabled())fail(403,'Reconciliation disabled or access changed.');reviewOwnerId=a.id;return a;};
  const available=()=>publicFolders().filter(f=>departmentEnabled()||f.name==='16 Templates');
  const options=async(c:PoolClient)=>{const departments=available();const folders=(await c.query<{drive_id:string;folder_name:string;department_id:string}>('select drive_id,folder_name,department_id from welmity_admin.drive_folder_registry where department_id=any($1::text[]) order by department_id,folder_name limit 501',[departments.map(f=>f.id)])).rows;if(folders.length>500)fail(409,'Too many registered folders for bounded review.');return {departments,folders};};
  if(b.action==='drive-reconciliation-options'){
   if(Object.keys(b).length!==1)fail(400,'Invalid review request.');return out(await transaction(async c=>{await guard(c);const o=await options(c);const history=(await c.query("select target,created_at from welmity_admin.audit where module='document-management' and action='drive_reconciliation_review' order by created_at desc limit 20")).rows;await guard(c);return {...o,history};}));
  }
  const reason=b.reason;if(Object.keys(b).sort().join(',')!=='action,confirmed,departmentId,reason,subfolderId'||b.confirmed!==true||!retentionReason(reason))fail(400,'Confirm review and enter a reason of 10–250 characters.');
  const snapshot=async(c:PoolClient)=>{const a=await guard(c);const o=await options(c);const loc=scanLocation(b.departmentId,b.subfolderId,o.folders);if(!loc||!o.departments.some(f=>f.id===loc.departmentId))fail(400,'Folder is not available for review.');
   await c.query("select set_config('welmity.drive_retention_admin','yes',true)");const p=(await c.query('select revision,rules,holds from welmity_admin.drive_retention_plan where singleton=true')).rows[0];const state=retentionState(p?.rules,p?.holds,publicFolders().map(f=>f.id));if(!p||!state||!retentionRevision(p.revision))fail(503,'Retention configuration unavailable.');
   const rows=(await c.query<ScanObject>(`with objects as (
    select d.id::text as object_id,d.id::text as document_id,d.drive_id,d.name,d.mime,d.sha256,d.size_bytes,d.status,'current' as kind,d.created_at,d.status as parent_status,d.inactive_at,d.folder_id,d.subfolder_id,d.subfolder_name,
    (case when v.drive_id is not null then (v.document_id<>d.id or v.version_no<>d.version_no or v.name<>d.name or v.mime<>d.mime or v.sha256<>d.sha256 or v.size_bytes<>d.size_bytes or v.folder_id<>d.folder_id or v.subfolder_id is distinct from d.subfolder_id or v.subfolder_name is distinct from d.subfolder_name or v.status<>'ready') else d.version_no>1 end) as mismatch
    from welmity_admin.drive_document_registry d left join welmity_admin.drive_document_versions v on v.drive_id=d.drive_id
    union all
    select v.id::text,d.id::text,v.drive_id,v.name,v.mime,v.sha256,v.size_bytes,v.status,'historical',v.created_at,d.status,d.inactive_at,v.folder_id,v.subfolder_id,v.subfolder_name,
    (v.version_no=d.version_no or v.folder_id<>d.folder_id or v.subfolder_id is distinct from d.subfolder_id or v.subfolder_name is distinct from d.subfolder_name)
    from welmity_admin.drive_document_versions v join welmity_admin.drive_document_registry d on d.id=v.document_id where not exists(select 1 from welmity_admin.drive_document_registry x where x.drive_id=v.drive_id)
   ) select o.*, (select count(*)::int from welmity_admin.drive_document_versions v where v.document_id=o.document_id::uuid and v.status<>'ready') as unresolved_count from objects o where folder_id=$1 and subfolder_id is not distinct from $2::text order by object_id limit 101`,[loc.departmentId,loc.subfolderId])).rows;
   if(rows.length>scanLimit)fail(409,'Folder exceeds the bounded registry review limit. No partial result.');return {actorId:a.id,loc,state,revision:p.revision,rows};};
  const first=await transaction(snapshot);const credential=driveCredential();if(!credential)fail(503,'Drive metadata credentials unavailable.');
  let files:Awaited<ReturnType<typeof inventory>>;
  const guardedFetch:typeof fetch=async(input,init)=>{await transaction(guard);return fetch(input,init);};
  try{const token=await getDriveToken(credential,guardedFetch);files=await inventory(token,first.loc,guardedFetch);}catch(e){if(e instanceof HttpError)throw e;fail(502,'Folder metadata review failed or was incomplete. No conclusions recorded.');}
  return out(await transaction(async c=>{const current=await snapshot(c);if(JSON.stringify(current)!==JSON.stringify(first))fail(409,'Registry or retention changed during review. Run a new review.');const ids=files.map(f=>String(f.id));const known=(await c.query<{drive_id:string}>('select drive_id from welmity_admin.drive_document_registry where drive_id=any($1::text[]) union select drive_id from welmity_admin.drive_document_versions where drive_id=any($1::text[])',[ids])).rows.map(x=>x.drive_id);const now=new Date();const result=reconciliation(current.rows,files,known,current.state,now);await guard(c);await log(c,current.actorId,'drive_reconciliation_review','document-management',JSON.stringify({department:current.loc.departmentId,subfolder:current.loc.subfolderId,revision:current.revision,reason,summary:result.summary}));await guard(c);return {mode:'review-only',checkedAt:now.toISOString(),location:current.loc,...result};}));
 }
 // G10.2 owner-only retention plan. No deletion, archive or provider calls.
 if(b.action==='drive-retention-list'||b.action==='drive-retention-change')return out(await transaction(async c=>{
  const a=await actor(c,r);if(!canAccessDocuments(a))fail(403,'Owner access required.');
  if(process.env.WELMITY_GDRIVE_RETENTION_ENABLED!=='true')fail(403,'Retention manager disabled.');
  const saving=b.action==='drive-retention-change',keys=Object.keys(b).sort().join(',');
  const departments=publicFolders(),departmentIds=departments.map(f=>f.id);
  const change=saving?retentionChange(b.change,departmentIds):null;
  if(saving?(keys!=='action,change,confirmed,reason,revision'||b.confirmed!==true||!retentionRevision(b.revision)||!retentionReason(b.reason)||!change):(keys!=='action,cursor'||(b.cursor!==null&&!retentionUUID(b.cursor))))fail(400,'Invalid retention request.');
  await c.query("select set_config('welmity.drive_retention_admin','yes',true)");
  const row=(await c.query('select revision,rules,holds from welmity_admin.drive_retention_plan where singleton=true'+(saving?' for update':''))).rows[0];
  const state=retentionState(row?.rules,row?.holds,departmentIds);if(!row||!state||!retentionRevision(row.revision))fail(503,'Retention configuration unavailable or invalid.');
  const again=async()=>{const fresh=await actor(c,r);if(fresh.id!==a.id||!canAccessDocuments(fresh)||process.env.WELMITY_GDRIVE_RETENTION_ENABLED!=='true')fail(403,'Access changed.');};
  if(saving&&change){
   if(b.revision!==row.revision)fail(409,'Retention plan changed. Reload and review.');
   const target=change.type==='rule-set'?change.rule:change;
   if((('scope' in target&&target.scope==='document')||change.type==='hold-place'||change.type==='hold-release')&&!(await c.query('select 1 from welmity_admin.drive_document_registry where id=$1 and folder_id=any($2::text[])',[target.id,departmentIds])).rowCount)fail(404,'Registered document not found.');
   const reason=b.reason;if(!retentionReason(reason))fail(400,'Invalid retention reason.');
   const next=applyRetentionChange(state,change,reason,a.id,new Date(),departmentIds);if(!next)fail(409,'Invalid, duplicate or unavailable change, or retention plan capacity reached.');
   await again();const updated=(await c.query('update welmity_admin.drive_retention_plan set rules=$1::jsonb,holds=$2::jsonb,revision=revision+1,updated_at=now(),updated_by=$3 where singleton=true and revision=$4 returning revision',[JSON.stringify(next.rules),JSON.stringify(next.holds),a.id,row.revision])).rows[0];
   if(!updated)fail(409,'Retention plan changed. Reload and review.');
   await log(c,a.id,'drive_retention_'+change.type.replaceAll('-','_'),'document-management',JSON.stringify({change,reason,revision:updated.revision,previous:change.type==='hold-release'?state.holds.find(x=>x.id===change.id):undefined}));await again();return {ok:true,revision:updated.revision};
  }
  const now=new Date();const rows=(await c.query(`select d.id::text as id,d.name,d.folder_id,d.subfolder_name,d.status,d.inactive_at,(select count(*)::int from welmity_admin.drive_document_versions v where v.document_id=d.id and v.version_no<>d.version_no and v.status='ready') as historical_count,(select min(v.created_at) from welmity_admin.drive_document_versions v where v.document_id=d.id and v.version_no<>d.version_no and v.status='ready') as oldest_historical,(select count(*)::int from welmity_admin.drive_document_versions v where v.document_id=d.id and v.status<>'ready') as unresolved_count from welmity_admin.drive_document_registry d where d.folder_id=any($1::text[]) and ($2::uuid is null or d.id>$2::uuid) order by d.id limit 101`,[departmentIds,b.cursor])).rows as RetentionRow[];
  const page=rows.slice(0,100);const history=(await c.query("select action,target,created_at from welmity_admin.audit where module='document-management' and action in ('drive_retention_rule_set','drive_retention_rule_remove','drive_retention_hold_place','drive_retention_hold_release') order by created_at desc limit 30")).rows;
  await again();return {mode:'review-only',revision:row.revision,departments,state,rows:page.map(d=>({...d,...retentionReview(state,d,now,true)})),nextCursor:rows.length>100?page.at(-1)?.id??null:null,history,checkedAt:now.toISOString()};
 }));
 if(b.action==='directory-query')return out(await transaction(async c=>{const a=await actor(c,r);const p=validateDirectoryQuery(b.query);if(!p||Object.keys(b).length!==2)fail(400,'Invalid directory query.');const access=await emsPolicy(c,a);if(p.scope!=='overview'&&!adminPageAllowed(a,'contact-directory/'+String((b.query as Record<string,unknown>).module)))fail(403,'Directory page unavailable.');if(!canAccessDirectory(a,p.scope)){
  if(p.scope==='business'&&canBrowseBusinessLabels(a))return businessLabels(c,p.query,p.offset,access.ids('directory-business'));
  fail(403,'Directory access required.');
 }if(a.is_owner&&!a.must_change_password)await c.query(`select set_config('welmity.lead_owner',$1,true)`,[a.id]);if(!access.allows('directory-business'))fail(403,'Contact scope required.');return listContactDirectory(c,p.scope,a.is_owner,p.query,p.offset,access.ids('directory-business'));}));
 if(b.action==='directory-history')return out(await transaction(async c=>{const a=await actor(c,r);if(!canAccessDirectory(a,'business'))fail(403,'Directory access required.');if(!validId(b.id)||Object.keys(b).length!==2)fail(400,'Invalid contact reference.');if(!(await emsPolicy(c,a)).allows('directory-business','history',b.id))fail(403,'History unavailable.');return {rows:await businessContactHistory(c,b.id)};}));
 if(b.action==='directory-save')return out(await transaction(async c=>{const a=await actor(c,r);if(!canWriteDirectory(a))fail(403,'Directory write access required.');const p=validateDirectoryDraft(b.contact);if(!p||Object.keys(b).length!==2)fail(400,'Invalid contact or permission details.');const access=await emsPolicy(c,a);if(p.revision===null?access.ids('directory-business')!==null||!access.allows('directory-business','create'):!access.allows('directory-business','edit',p.id))fail(403,'Contact outside scope.');if(!await saveBusinessContact(c,p))fail(409,'Contact changed, expired, archived or already exists. Refresh.');await log(c,a.id,p.revision===null?'directory_created':'directory_updated','directory-business',p.id);return {ok:true};}));
 if(b.action==='directory-archive'||b.action==='directory-erase'||b.action==='directory-purge')return out(await transaction(async c=>{
  const a=await actor(c,r),purge=b.action==='directory-purge',erase=b.action==='directory-erase';
  if(!canAccessDirectory(a,'business')||a.qa_account||!adminPageAllowed(a,'contact-directory/directory-business')||(!purge&&!canWriteDirectory(a))||erase&&!can(a,'directory-business.erase')||purge&&!can(a,'directory-business.purge'))fail(403,'Directory operation denied.');
  const access=await emsPolicy(c,a);if(purge){if(access.ids('directory-business')!==null||!access.allows('directory-business','purge'))fail(403,'Full purge scope required.');if(Object.keys(b).length!==1)fail(400,'Invalid purge request.');const removed=await purgeBusinessContacts(c);await log(c,a.id,'directory_expired_purged','directory-business',String(removed));return {ok:true,removed};}
  const p=validateDirectoryRef(b.contact);if(!p||Object.keys(b).length!==2)fail(400,'Invalid contact reference.');
  if(!access.allows('directory-business',erase?'erase':'archive',p.id))fail(403,'Contact outside scope.');const ok=erase?await eraseBusinessContact(c,p.id,p.revision):await archiveBusinessContact(c,p.id,p.revision);if(!ok)fail(409,'Contact changed or missing. Refresh.');await log(c,a.id,erase?'directory_erased':'directory_archived','directory-business',p.id);return {ok:true};
 }));
 if(b.action==='drive-delegated-subfolder-transfer-list')return await subfolderTransferList(r,b);
 if(b.action==='drive-delegated-subfolder-move'||b.action==='drive-delegated-subfolder-copy')return await delegatedSubfolderTransfer(r,b);
 if(b.action==='drive-delegated-subfolder-write-list'){if(Object.keys(b).length!==1)fail(400,'Invalid request.');return await delegatedSubfolderWriteList(r);}
 if(b.action==='drive-delegated-subfolder-create')return await delegatedSubfolderCreate(r,b);
 // G9C.2: owner-only granular operation denials. All saves share the existing policy revision and lock.
 if(b.action==='drive-subfolder-operations-read'||b.action==='drive-subfolder-operations-add'||b.action==='drive-subfolder-operations-remove')return out(await transaction(async c=>{
  const a=await actor(c,r);if(!canAccessDocuments(a)||process.env.WELMITY_GDRIVE_POLICY_PLANNING_ENABLED!=='true')fail(403,'Owner policy planning unavailable.');
  const saving=b.action!=='drive-subfolder-operations-read';const keys=Object.keys(b).sort().join(',');
  if(saving?(keys!=='action,confirmed,revision,rule'||b.confirmed!==true||!policyRevision(b.revision)):keys!=='action')fail(400,'Invalid or unconfirmed folder restriction request.');
  const rule=saving?subfolderOperationDenial(b.rule):null;if(saving&&!rule)fail(400,'Invalid folder restriction.');
  await c.query("select set_config('welmity.drive_policy_admin','yes',true)");
  if(saving)await c.query('select pg_advisory_xact_lock(61702842)');
  const departments=publicFolders();
  const folders=(await c.query('select drive_id as id,department_id,folder_name as name from welmity_admin.drive_folder_registry where department_id=any($1::text[]) order by department_id,folder_name limit 1001',[departments.map(f=>f.id)])).rows as {id:string;department_id:string;name:string}[];
  const roles=(await c.query('select id::text as id,name as label from welmity_admin.roles where not is_owner order by name,id limit 501')).rows as {id:string;label:string}[];
  const users=(await c.query('select u.id::text as id,u.email as label,u.role_id::text as role_id from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.active and not r.is_owner order by u.email,u.id limit 501')).rows as {id:string;label:string;role_id:string}[];
  if(folders.length>1000||roles.length>500||users.length>500)fail(409,'Folder or subject directory exceeds the planning limit.');
  const row=(await c.query('select revision,rules,subfolder_blocks,subfolder_operation_denials from welmity_admin.drive_policy_plan where singleton=true')).rows[0];
  if(!row||!policyRevision(row.revision))fail(503,'Policy plan unavailable.');const blocks=subfolderBlocks(row.subfolder_blocks);const denials=subfolderOperationDenials(row.subfolder_operation_denials);if(!blocks||!denials)fail(503,'Folder restrictions invalid. Ask the administrator to review.');
  if(!saving)return {mode:'subfolder-operations',liveRead:delegatedReadEnabled(),revision:row.revision,rules:row.rules,blocks,denials,departments,folders,roles,users};
  if(row.revision!==b.revision)fail(409,'Policy changed. Reload before editing.');
  const key=subfolderOperationKey(rule!);const existing=denials.some(v=>subfolderOperationKey(v)===key);
  let next=denials;
  if(b.action==='drive-subfolder-operations-add'){
   if(existing)fail(409,'Restriction already exists.');if(!folders.some(f=>f.id===rule!.folderId)||!(rule!.kind==='role'?roles:users).some(x=>x.id===rule!.subject))fail(400,'Unknown folder or subject.');
   next=[...denials,rule!];
  }else{if(!existing)fail(409,'Restriction no longer exists.');next=denials.filter(v=>subfolderOperationKey(v)!==key);}
  const validated=subfolderOperationDenials(next);if(!validated)fail(400,'Too many folder restrictions.');
  const updated=(await c.query('update welmity_admin.drive_policy_plan set subfolder_operation_denials=$1::jsonb,revision=revision+1,updated_at=now(),updated_by=$2 where singleton=true and revision=$3 returning revision',[JSON.stringify(validated),a.id,b.revision])).rows[0];
  if(!updated)fail(409,'Policy changed. Reload before editing.');
  await log(c,a.id,b.action==='drive-subfolder-operations-add'?'drive_subfolder_operation_denied':'drive_subfolder_operation_denial_removed','document-management',JSON.stringify({rule,revision:updated.revision}));
  return {mode:'subfolder-operations',liveRead:delegatedReadEnabled(),revision:updated.revision,rules:row.rules,blocks,denials:validated,departments,folders,roles,users};
 }));
 // G9C.1: owner-only restrictive folder overrides. All saves share the existing policy revision and lock.
 if(b.action==='drive-subfolder-blocks-read'||b.action==='drive-subfolder-blocks-add'||b.action==='drive-subfolder-blocks-remove')return out(await transaction(async c=>{
  const a=await actor(c,r);if(!canAccessDocuments(a)||process.env.WELMITY_GDRIVE_POLICY_PLANNING_ENABLED!=='true')fail(403,'Owner policy planning unavailable.');
  const saving=b.action!=='drive-subfolder-blocks-read';const keys=Object.keys(b).sort().join(',');
  if(saving?(keys!=='action,confirmed,revision,rule'||b.confirmed!==true||!policyRevision(b.revision)):keys!=='action')fail(400,'Invalid or unconfirmed folder restriction request.');
  const rule=saving?subfolderBlock(b.rule):null;if(saving&&!rule)fail(400,'Invalid folder restriction.');
  await c.query("select set_config('welmity.drive_policy_admin','yes',true)");
  if(saving)await c.query('select pg_advisory_xact_lock(61702842)');
  const departments=publicFolders();
  const folders=(await c.query('select drive_id as id,department_id,folder_name as name from welmity_admin.drive_folder_registry where department_id=any($1::text[]) order by department_id,folder_name limit 1001',[departments.map(f=>f.id)])).rows as {id:string;department_id:string;name:string}[];
  const roles=(await c.query('select id::text as id,name as label from welmity_admin.roles where not is_owner order by name,id limit 501')).rows as {id:string;label:string}[];
  const users=(await c.query('select u.id::text as id,u.email as label,u.role_id::text as role_id from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.active and not r.is_owner order by u.email,u.id limit 501')).rows as {id:string;label:string;role_id:string}[];
  if(folders.length>1000||roles.length>500||users.length>500)fail(409,'Folder or subject directory exceeds the planning limit.');
  const row=(await c.query('select revision,rules,subfolder_blocks from welmity_admin.drive_policy_plan where singleton=true')).rows[0];
  if(!row||!policyRevision(row.revision))fail(503,'Policy plan unavailable.');const blocks=subfolderBlocks(row.subfolder_blocks);if(!blocks)fail(503,'Folder restrictions invalid. Ask the administrator to review.');
  if(!saving)return {mode:'subfolder-blocks',liveRead:delegatedReadEnabled(),revision:row.revision,rules:row.rules,blocks,departments,folders,roles,users};
  if(row.revision!==b.revision)fail(409,'Policy changed. Reload before editing.');
  const key=subfolderBlockKey(rule!);const existing=blocks.some(v=>subfolderBlockKey(v)===key);
  let next=blocks;
  if(b.action==='drive-subfolder-blocks-add'){
   if(existing)fail(409,'Restriction already exists.');if(!folders.some(f=>f.id===rule!.folderId)||!(rule!.kind==='role'?roles:users).some(x=>x.id===rule!.subject))fail(400,'Unknown folder or subject.');
   next=[...blocks,rule!];
  }else{if(!existing)fail(409,'Restriction no longer exists.');next=blocks.filter(v=>subfolderBlockKey(v)!==key);}
  const validated=subfolderBlocks(next);if(!validated)fail(400,'Too many folder restrictions.');
  const updated=(await c.query('update welmity_admin.drive_policy_plan set subfolder_blocks=$1::jsonb,revision=revision+1,updated_at=now(),updated_by=$2 where singleton=true and revision=$3 returning revision',[JSON.stringify(validated),a.id,b.revision])).rows[0];
  if(!updated)fail(409,'Policy changed. Reload before editing.');
  await log(c,a.id,b.action==='drive-subfolder-blocks-add'?'drive_subfolder_block_added':'drive_subfolder_block_removed','document-management',JSON.stringify({rule,revision:updated.revision}));
  return {mode:'subfolder-blocks',liveRead:delegatedReadEnabled(),revision:updated.revision,rules:row.rules,blocks:validated,departments,folders,roles,users};
 }));
 // G9A: policy design only. All existing document and email access gates remain unchanged.
 if(b.action==='drive-policy-plan-read'||b.action==='drive-policy-plan-save')return out(await transaction(async c=>{
  const a=await actor(c,r);if(!canAccessDocuments(a)||process.env.WELMITY_GDRIVE_POLICY_PLANNING_ENABLED!=='true')fail(403,'Owner policy planning unavailable.');
  const saving=b.action==='drive-policy-plan-save';const keys=Object.keys(b).sort().join(',');const liveRead=delegatedReadEnabled(),liveLifecycle=delegatedLifecycleEnabled(),liveWrite=delegatedWriteEnabled(),liveTransfer=delegatedTransferEnabled(),liveVersions=delegatedVersionEnabled(),liveEmail=delegatedEmailEnabled();const expectedSaveKeys=['action','revision','rules',...(liveRead?['liveReadConfirmed']:[]),...(liveLifecycle?['liveLifecycleConfirmed']:[]),...(liveWrite?['liveWriteConfirmed']:[]),...(liveTransfer?['liveTransferConfirmed']:[]),...(liveVersions?['liveVersionsConfirmed']:[]),...(liveEmail?['liveEmailConfirmed']:[])].sort().join(',');if(saving?(keys!==expectedSaveKeys||liveRead&&b.liveReadConfirmed!==true||liveLifecycle&&b.liveLifecycleConfirmed!==true||liveWrite&&b.liveWriteConfirmed!==true||liveTransfer&&b.liveTransferConfirmed!==true||liveVersions&&b.liveVersionsConfirmed!==true||liveEmail&&b.liveEmailConfirmed!==true):keys!=='action')fail(400,'Policy mode or request changed. Reload the planner and confirm.');
  const departments=publicFolders();
  const roles=(await c.query('select id::text as id,name as label from welmity_admin.roles where not is_owner order by name,id limit 501')).rows as {id:string;label:string}[];
  const users=(await c.query('select u.id::text as id,u.email as label,u.role_id::text as role_id from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.active and not r.is_owner order by u.email,u.id limit 501')).rows as {id:string;label:string;role_id:string}[];
  if(roles.length>500||users.length>500)fail(409,'Subject directory exceeds the planning limit.');
  await c.query("select set_config('welmity.drive_policy_admin','yes',true)");
  if(saving){await c.query('select pg_advisory_xact_lock(61702842)');const rules=policyRules(b.rules,departments.map(f=>f.id),roles.map(x=>x.id),users.map(x=>x.id));if(!rules||!policyRevision(b.revision))fail(400,'Invalid rules, subject, department or revision.');
   const updated=(await c.query('update welmity_admin.drive_policy_plan set rules=$1::jsonb,revision=revision+1,updated_at=now(),updated_by=$2 where singleton=true and revision=$3 returning rules,revision,updated_at',[JSON.stringify(rules),a.id,b.revision])).rows[0];
   if(!updated)fail(409,'Policy changed in another session. Reload before editing.');await log(c,a.id,'drive_policy_plan_saved','document-management',String(updated.revision));return {mode:'planning-only',liveRead,liveLifecycle,liveWrite,liveTransfer,liveVersions,liveEmail,departments,roles,users,...updated};
  }
  const row=(await c.query('select rules,revision,updated_at from welmity_admin.drive_policy_plan where singleton=true')).rows[0];if(!row)fail(503,'Policy plan unavailable.');return {mode:'planning-only',liveRead,liveLifecycle,liveWrite,liveTransfer,liveVersions,liveEmail,departments,roles,users,...row};
 }));
 // G9B.3B: inbox attachment workflow. No legacy mail read permissions are relaxed.
 if(b.action==='drive-delegated-incoming-scope')return out(await transaction(async c=>{if(Object.keys(b).length!==1)fail(400,'Invalid request.');const a=await actor(c,r),scope=await delegatedIncomingScope(c,a);if(!scope)fail(403,'Incoming mailbox unavailable.');return {...scope,folders:scope.folders.filter(f=>rootAccess(a,f.id))};}));
 if(b.action==='drive-delegated-incoming-messages'||b.action==='drive-delegated-incoming-list'||b.action==='drive-delegated-incoming-download'||b.action==='drive-delegated-incoming-save'){
  const messages=b.action==='drive-delegated-incoming-messages',list=b.action==='drive-delegated-incoming-list',save=b.action==='drive-delegated-incoming-save';
  if(Object.keys(b).sort().join(',')!==(save?'action,destination,policyRevision,query':'action,policyRevision,query')||typeof b.policyRevision!=='number'||!Number.isSafeInteger(b.policyRevision)||b.policyRevision<0)fail(400,'Invalid incoming request.');
  const revision=b.policyRevision;const mq=messages?validateZohoRead(b.query):null;const aq=messages?null:validateAttachmentQuery(b.query);
  if(messages?(!mq||mq.folder!=='inbox'||mq.messageId!==null||mq.threadId!==null||mq.filter!=='all'):(!aq||aq.folder!=='inbox'||(list?aq.attachmentId!==null:aq.attachmentId===null)))fail(400,'Invalid inbox reference.');
  const mailboxId=(mq??aq)!.mailboxId;
  const d=save?b.destination as Record<string,unknown>:undefined;
  if(save&&(!d||typeof d!=='object'||Array.isArray(d)||!['folderId,name,nonConfidential','folderId,name,nonConfidential,subfolderId'].includes(Object.keys(d).sort().join(','))||('subfolderId' in d&&(typeof d.subfolderId!=='string'||! /^[a-zA-Z0-9_-]{10,160}$/.test(d.subfolderId)))||d.nonConfidential!==true||typeof d.folderId!=='string'||typeof d.name!=='string'))fail(400,'Confirm the non-confidential file and destination.');
  const folderId=save?String(d!.folderId):undefined;const subfolderId=save&&typeof d!.subfolderId==='string'?d!.subfolderId:undefined;
  const reservation=await transaction(async c=>{const {a,scope,subfolder}=await authorizeIncoming(c,r,mailboxId,revision,folderId,undefined,undefined,subfolderId);const credential=zohoReadConfig().get(scope.mailbox.address);if(!credential)fail(403,'Mailbox unavailable.');return {actorId:a.id,id:scope.mailbox.id,address:scope.mailbox.address,credential,subfolder};});
  const authorize=async(c:PoolClient)=>{const {subfolder}=await authorizeIncoming(c,r,mailboxId,revision,folderId,reservation.actorId,reservation.address,subfolderId);if((subfolder?.id??null)!==(reservation.subfolder?.id??null)||(subfolder?.name??null)!==(reservation.subfolder?.name??null))fail(409,'Destination changed. Refresh.');};
  const gateway=zohoProviderGateway(r,reservation,true,false,authorize,'read');
  if(messages){const v=await readZohoMailbox(reservation.address,reservation.credential,mq!,gateway.request,false);await transaction(authorize);if(!v.ok||v.kind!=='list')fail(gateway.state.message?429:502,'Inbox unavailable.');return out({rows:v.rows.map(x=>({id:x.id,subject:x.subject,from:x.from,date:x.date,attachment:x.attachment})),hasMore:v.hasMore});}
  let result:Awaited<ReturnType<typeof readZohoAttachment>>;try{result=await readZohoAttachment(reservation.address,reservation.credential,aq!,gateway.request);}catch{fail(gateway.state.message?429:502,'Attachment unavailable.');}
  await transaction(async c=>{await authorize(c);await log(c,reservation.actorId,list?'drive_delegated_incoming_list':'drive_delegated_incoming_retrieved','email',JSON.stringify({mailboxId,messageId:aq!.messageId,attachmentId:aq!.attachmentId}));});
  if(list){if(result.kind!=='list')fail(502,'Attachment metadata unavailable.');return out({rows:result.rows});}
  if(result.kind!=='file'||!result.verifiedMime)fail(400,'Unsupported or unverified attachment.');
  if(!save)return new NextResponse(new Uint8Array(result.bytes),{headers:{'Content-Type':'application/octet-stream','Content-Disposition':'attachment','Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','X-Welmity-Attachment-Mime':result.verifiedMime,'Content-Security-Policy':"default-src 'none'; sandbox",'Referrer-Policy':'no-referrer','Vary':'Cookie'}});
  const name=String(d!.name);if(attachmentMime(name)!==result.verifiedMime||name.slice(name.lastIndexOf('.')).toLowerCase()!==result.row.name.slice(result.row.name.lastIndexOf('.')).toLowerCase())fail(400,'Preserve the verified extension.');
  let file:ReturnType<typeof validatePilotFile>;try{file=validatePilotFile({name,mime:result.verifiedMime,data:result.bytes.toString('base64'),folderId,nonConfidential:true});}catch{fail(400,'Invalid attachment or destination.');}
  if(reservation.subfolder){file.subfolderId=reservation.subfolder.id;file.subfolderName=reservation.subfolder.name;}
  return await delegatedIncomingSave(file,reservation.actorId,authorize,{mailboxId,messageId:aq!.messageId,attachmentId:aq!.attachmentId});
 }
 // G9B.3A: a narrow, independently authorized document transmission route.
 if(b.action==='drive-delegated-email-scope')return out(await transaction(async c=>{if(Object.keys(b).length!==1)fail(400,'Invalid request.');const a=await actor(c,r);const scope=await delegatedDocumentEmailScope(c,a);if(!scope)fail(403,'Document email unavailable.');
  const nestedIds=scope.nested?(await c.query("select id from welmity_admin.drive_document_registry where status='ready' and folder_id=any($1::text[]) and subfolder_id is not null and welmity_admin.drive_subfolder_operation_allowed(folder_id,subfolder_id,subfolder_name,'email') order by updated_at desc,id limit 1000",[scope.folders.map(f=>f.id)])).rows.map(x=>String(x.id)):[];
  return {revision:scope.revision,folders:scope.folders,mailbox:scope.mailbox,nestedIds};}));
 if(b.action==='drive-delegated-email-send'){
  const q=delegatedEmailRequest(b);if(!q)fail(400,'Invalid or unconfirmed transmission.');
  const d=validateZohoSend({id:q.operationId,mailboxId:q.mailboxId,replyId:null,to:q.to,cc:'',bcc:'',subject:q.subject,content:q.content,confirmed:true});if(!d)fail(400,'Invalid email.');
  const reservation=await transaction(async c=>{await c.query('select pg_advisory_xact_lock(61702842)');const {a,row,mailbox}=await authorizeDelegatedEmail(c,r,q);const credential=zohoSendConfig().get(mailbox.address);if(!credential)fail(403,'Sending unavailable.');
   await c.query('select pg_advisory_xact_lock(784392638)');const target=JSON.stringify({operationId:q.operationId,documentId:q.id,mailboxId:q.mailboxId});
   const prior=(await c.query("select 1 from welmity_admin.audit where module='email' and action='drive_delegated_email_reserved' and actor_id=$1 and target=$2 limit 1",[a.id,q.operationId])).rowCount;
   if(prior)fail(409,'Operation already reserved. Ask the owner to review; do not retry.');
   await log(c,a.id,'drive_delegated_email_reserved','email',q.operationId);await log(c,a.id,'drive_delegated_email_document','email',target);return {actorId:a.id,id:mailbox.id,address:mailbox.address,credential,row,target};
  });
  let result:Awaited<ReturnType<typeof sendZohoMail>>='not_submitted';
  const gateway=zohoProviderGateway(r,reservation,false,true,async c=>{await authorizeDelegatedEmail(c,r,q,reservation.actorId,reservation.address);});
  try{
   await transaction(async c=>{await authorizeDelegatedEmail(c,r,q,reservation.actorId,reservation.address);});
   const token=await pilotToken();await verifyNamedRegistered(token,reservation.row);const bytes=await downloadPilot(token,reservation.row);if(bytes.length!==Number(reservation.row.size_bytes))throw Error('Size changed.');
   await transaction(async c=>{await authorizeDelegatedEmail(c,r,q,reservation.actorId,reservation.address);});
   // The shared provider gateway reauthorizes the current file, actor, mailbox and revision before EACH request.
   result=await sendZohoMail(reservation.address,reservation.credential,d,gateway.request,[{name:reservation.row.name,mime:reservation.row.mime,bytes}]);
  }catch{result='not_submitted';}
  await transaction(async c=>{await log(c,reservation.actorId,'drive_delegated_email_'+result,'email',reservation.target);});
  return out({result});
 }
 // G9B.2C2: same-root history, verified download and activation. No delegated reconciliation.
 if(b.action==='drive-delegated-version-scope')return out(await transaction(async c=>{if(Object.keys(b).length!==1)fail(400,'Invalid request.');const a=await actor(c,r);const scope=await delegatedDocumentVersionScope(c,a);if(!scope)fail(403,'Version access denied.');
  const nestedDocuments=scope.nested?(await c.query("select id,folder_id,welmity_admin.drive_subfolder_operation_allowed(folder_id,subfolder_id,subfolder_name,'upload') as upload from welmity_admin.drive_document_registry where status='ready' and folder_id=any($1::text[]) and subfolder_id is not null and welmity_admin.drive_subfolder_operation_allowed(folder_id,subfolder_id,subfolder_name,'version') order by updated_at desc,id limit 1000",[scope.folders.map(f=>f.id)])).rows.map(x=>({id:String(x.id),upload:x.upload===true&&scope.folders.some(f=>f.id===x.folder_id&&f.upload)})):[];
  return {revision:scope.revision,folders:scope.folders,nestedDocuments};}));
 if(b.action==='drive-delegated-version-list'||b.action==='drive-delegated-version-download'||b.action==='drive-delegated-version-activate'){
  const q=delegatedVersionRequest(b);if(!q)fail(400,'Invalid version reference.');
  const result=await transaction(async c=>{
   await c.query('select pg_advisory_xact_lock(61702842)');const {a,row}=await authorizeDelegatedVersion(c,r,q,q.operation==='activate');
   if(q.operation==='list'){
    const versions=(await c.query("select id,version_no,name,mime,sha256,size_bytes,status,folder_id,subfolder_id,subfolder_name,drive_id from welmity_admin.drive_document_versions where document_id=$1 and status='ready' and folder_id=$2 and subfolder_id is not distinct from $3::text and subfolder_name is not distinct from $4::text order by version_no desc limit 200",[q.id,row.folder_id,row.subfolder_id??null,row.subfolder_name??null])).rows;
    await authorizeDelegatedVersion(c,r,q,false,a.id);
    return {kind:'json' as const,value:{current:row.version_no,rows:versions.filter(v=>sameVersionLocation(row,v)&&v.mime===row.mime).map(v=>({id:v.id,version_no:v.version_no,name:v.version_no===row.version_no?row.name:v.name,mime:v.mime,size_bytes:Number(v.version_no===row.version_no?row.size_bytes:v.size_bytes),current:v.version_no===row.version_no,canActivate:canActivateVersion(row,v)}))}};
   }
   const v=(await c.query("select * from welmity_admin.drive_document_versions where id=$1 and document_id=$2 and folder_id=$3 and status='ready' and subfolder_id is not distinct from $4::text and subfolder_name is not distinct from $5::text for update nowait",[q.versionId,q.id,row.folder_id,row.subfolder_id??null,row.subfolder_name??null])).rows[0];
   if(!v||!sameVersionLocation(row,v)||v.mime!==row.mime)fail(404,'Version unavailable.');
   const current=v.version_no===row.version_no,target=current?row:v;
   if(current&&(v.drive_id!==row.drive_id||v.sha256!==row.sha256))fail(409,'Current version record inconsistent. Ask the owner to review.');
   if(q.operation==='download'){
    let bytes:Buffer;try{const token=await pilotToken();await verifyNamedRegistered(token,target);bytes=await downloadPilot(token,target);}catch{fail(502,'Version content could not be verified.');}
    await authorizeDelegatedVersion(c,r,q,false,a.id);await log(c,a.id,'drive_delegated_version_downloaded','document-management',String(v.id));return {kind:'download' as const,bytes,name:String(target.name)};
   }
   if(!canActivateVersion(row,v))fail(409,'Version cannot be activated.');
   try{const token=await pilotToken();await verifyNamedRegistered(token,row);await verifyNamedRegistered(token,v);await downloadPilot(token,v);}catch{fail(502,'Activation blocked: files could not be verified.');}
   await authorizeDelegatedVersion(c,r,q,true,a.id);
   const old=await c.query('update welmity_admin.drive_document_versions set name=$3,folder_id=$4,subfolder_id=$5,subfolder_name=$6,updated_at=now() where document_id=$1 and version_no=$2 and drive_id=$7 and sha256=$8 returning id',[q.id,row.version_no,row.name,row.folder_id,row.subfolder_id,row.subfolder_name,row.drive_id,row.sha256]);if(!old.rowCount)fail(409,'Current version record missing.');
   await c.query('update welmity_admin.drive_document_registry set drive_id=$2,name=$3,mime=$4,sha256=$5,size_bytes=$6,version_no=$7,updated_at=now() where id=$1',[q.id,v.drive_id,v.name,v.mime,v.sha256,v.size_bytes,v.version_no]);await log(c,a.id,'drive_delegated_version_activated','document-management',String(v.id));return {kind:'json' as const,value:{id:q.id,current:v.version_no}};
  });
  if(q.operation==='activate')documentSnapshotCache.invalidate();
  if(result.kind==='download'){const name=result.name.replace(/[^A-Za-z0-9 ._()-]/g,'_').slice(0,120)||'document';return new NextResponse(new Uint8Array(result.bytes),{headers:{'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="'+name+'"','Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox",'Referrer-Policy':'no-referrer','Vary':'Cookie'}});}
  return out(result.value);
 }
 // G9B.2C1: root-only transfers, independent policy confirmation and durable copy reservation.
 if(b.action==='drive-delegated-transfer-scope')return out(await transaction(async c=>{
  if(Object.keys(b).length!==1)fail(400,'Invalid request.');const a=await actor(c,r);const scope=await delegatedDocumentTransferScope(c,a);if(!scope)fail(403,'Document transfer access denied.');return {...scope,folders:scope.folders.map(f=>({...f,upload:f.upload&&rootAccess(a,f.id)}))};
 }));
 if(b.action==='drive-delegated-move'||b.action==='drive-delegated-copy'){
  const q=delegatedTransferRequest(b);if(!q)fail(400,'Invalid or unconfirmed transfer.');
  const destination={folder_id:q.targetFolder,subfolder_id:null,subfolder_name:null};
  const lookup=async(c:PoolClient,allowed:string[],locked=false)=>{
   const row=(await c.query("select id,drive_id,name,mime,sha256,size_bytes,status,folder_id,subfolder_id,subfolder_name,version_no from welmity_admin.drive_document_registry where id=$1 and folder_id=any($2::text[]) and status='ready' and subfolder_id is null and subfolder_name is null"+(locked?' for update nowait':''),[q.id,allowed])).rows[0];
   if(!row)fail(404,'Document unavailable. Only department-root files can be transferred.');if(driveMailRevision(row)!==q.revision)fail(409,'Document changed. Refresh.');
   if(q.operation==='move'&&(Number(row.version_no)!==1||(await c.query('select 1 from welmity_admin.drive_document_versions where document_id=$1 limit 1',[q.id])).rowCount))fail(409,'Files with version history must be managed by the owner.');
   return row;
  };
  const source=await transaction(async c=>{const {a,allowed}=await authorizeDelegatedTransfer(c,r,q);const row=await lookup(c,allowed);return {owner:a.id,folderId:String(row.folder_id)};});
  let token:string;try{token=await pilotToken();}catch{fail(502,'Storage unavailable.');}
  if(q.operation==='move'){
   await transaction(async c=>{await c.query('select pg_advisory_xact_lock(61702842)');const {a,allowed}=await authorizeDelegatedTransfer(c,r,q,source.folderId,source.owner);const row=await lookup(c,allowed,true);
    await authorizeDelegatedTransfer(c,r,q,row.folder_id,source.owner);
    try{await moveRegistered(token,row,destination);}catch{fail(502,'Move could not be verified. Ask the owner to review before retrying.');}
    if(row.folder_id!==q.targetFolder){await c.query('update welmity_admin.drive_document_registry set folder_id=$2,subfolder_id=null,subfolder_name=null,updated_at=now() where id=$1',[q.id,q.targetFolder]);await log(c,a.id,'drive_delegated_move_verified','document-management',q.id);}
   });documentSnapshotCache.invalidate();
   await transaction(async c=>{await authorizeDelegatedTransfer(c,r,q,source.folderId,source.owner);});return out({id:q.id,status:'ready'});
  }
  const operationId=q.operationId!;
  // Check replay before reserving provider ID. An existing reservation never triggers a second write.
  const replay=async(c:PoolClient,row:Awaited<ReturnType<typeof lookup>>)=>{
   const prior=(await c.query('select id,copy_of,created_by,name,sha256,mime,size_bytes,status,folder_id,subfolder_id,subfolder_name from welmity_admin.drive_document_registry where id=$1',[operationId])).rows[0];
   if(!prior)return null;
   if(prior.copy_of!==q.id||prior.created_by!==source.owner||prior.name!==registeredCopyName(row)||prior.sha256!==row.sha256||prior.mime!==row.mime||Number(prior.size_bytes)!==Number(row.size_bytes)||prior.folder_id!==q.targetFolder||prior.subfolder_id!==null||prior.subfolder_name!==null||isInactiveDocument(prior.status))fail(409,'Copy reference unavailable. Ask the owner to review.');
   return prior.status==='ready'?'ready':'uncertain';
  };
  const existing=await transaction(async c=>{const {allowed}=await authorizeDelegatedTransfer(c,r,q,source.folderId,source.owner);return replay(c,await lookup(c,allowed));});
  if(existing)return out({id:operationId,status:existing},existing==='ready'?200:202);
  let driveId:string;try{driveId=await reserveDriveId(token,fetch,q.targetFolder);}catch{fail(502,'Destination unavailable.');}
  const reserved=await transaction(async c=>{await c.query('select pg_advisory_xact_lock(61702842)');const {a,allowed}=await authorizeDelegatedTransfer(c,r,q,source.folderId,source.owner);const row=await lookup(c,allowed,true);const prior=await replay(c,row);if(prior)return prior;
   const name=registeredCopyName(row);const inserted=await c.query('insert into welmity_admin.drive_document_registry(id,drive_id,name,mime,sha256,size_bytes,created_by,folder_id,subfolder_id,subfolder_name,copy_of) values($1,$2,$3,$4,$5,$6,$7,$8,null,null,$9) on conflict(id) do nothing returning id',[operationId,driveId,name,row.mime,row.sha256,row.size_bytes,a.id,q.targetFolder,q.id]);if(!inserted.rowCount)fail(409,'Copy reference unavailable. Ask the owner to review.');await log(c,a.id,'drive_delegated_copy_reserved','document-management',operationId);return 'new';
  });documentSnapshotCache.invalidate();
  if(reserved!=='new')return out({id:operationId,status:reserved},reserved==='ready'?200:202);
  const ready=await transaction(async c=>{await c.query('select pg_advisory_xact_lock(61702842)');const {allowed}=await authorizeDelegatedTransfer(c,r,q,source.folderId,source.owner);const row=await lookup(c,allowed,true);
   const pending=(await c.query("select id,drive_id,copy_of,created_by,name,mime,sha256,size_bytes,folder_id,subfolder_id,subfolder_name from welmity_admin.drive_document_registry where id=$1 and status='pending' for update nowait",[operationId])).rows[0];
   if(!pending||pending.drive_id!==driveId||pending.copy_of!==q.id||pending.created_by!==source.owner||pending.name!==registeredCopyName(row)||pending.mime!==row.mime||pending.sha256!==row.sha256||Number(pending.size_bytes)!==Number(row.size_bytes)||pending.folder_id!==q.targetFolder||pending.subfolder_id!==null||pending.subfolder_name!==null)fail(409,'Copy reservation changed. Ask the owner to review.');
   let verified=false;let file:Awaited<ReturnType<typeof prepareRegisteredCopy>>;
   try{file=await prepareRegisteredCopy(token,row,destination);}catch{fail(502,'Source or destination could not be verified. Ask the owner to review the pending reservation.');}
   await authorizeDelegatedTransfer(c,r,q,row.folder_id,source.owner);
   try{await writeRegisteredCopy(token, driveId, file);verified=true;}catch{}
   await c.query('update welmity_admin.drive_document_registry set status=$2,updated_at=now() where id=$1',[operationId,verified?'ready':'uncertain']);await log(c,source.owner,verified?'drive_delegated_copy_verified':'drive_delegated_copy_uncertain','document-management',operationId);return verified;
  });documentSnapshotCache.invalidate();
  await transaction(async c=>{await authorizeDelegatedTransfer(c,r,q,source.folderId,source.owner);});return out({id:operationId,status:ready?'ready':'uncertain'},ready?201:202);
 }
 // G9B.2B: separate staff upload capability and metadata-only rename routes.
 if(b.action==='drive-delegated-write-scope')return out(await transaction(async c=>{
  if(Object.keys(b).length!==1)fail(400,'Invalid request.');const a=await actor(c,r);const scope=await delegatedDocumentWriteScope(c,a);if(!scope)fail(403,'Document modification access denied.');return {...scope,folders:scope.folders.map(f=>({...f,upload:f.upload&&rootAccess(a,f.id)&&driveCan(a,'upload'),rename:f.rename&&driveCan(a,'rename')}))};
 }));
 if(b.action==='drive-delegated-rename'){
  const q=delegatedRenameRequest(b);if(!q)fail(400,'Invalid or unconfirmed rename.');
  const owner=await transaction(async c=>{const {a,allowed}=await authorizeDelegatedWrite(c,r,q.policyRevision,'rename');const row=(await c.query("select id from welmity_admin.drive_document_registry where id=$1 and folder_id=any($2::text[]) and status='ready' and welmity_admin.drive_subfolder_operation_allowed(folder_id,subfolder_id,subfolder_name,'rename')",[q.id,allowed])).rows[0];if(!row)fail(404,'Document unavailable.');return a.id;});
  let token:string;try{token=await pilotToken();}catch{fail(502,'Storage unavailable.');}
  const result=await transaction(async c=>{await c.query('select pg_advisory_xact_lock(61702842)');const {a,allowed}=await authorizeDelegatedWrite(c,r,q.policyRevision,'rename',undefined,owner);
   const row=(await c.query("select id,drive_id,name,mime,sha256,size_bytes,status,folder_id,subfolder_id,subfolder_name,version_no from welmity_admin.drive_document_registry where id=$1 and folder_id=any($2::text[]) and status='ready' and welmity_admin.drive_subfolder_operation_allowed(folder_id,subfolder_id,subfolder_name,'rename') for update nowait",[q.id,allowed])).rows[0];
   if(!row)fail(404,'Document unavailable.');if(driveMailRevision(row)!==q.revision)fail(409,'Document changed. Refresh.');
   let name:string;try{name=validatedRename(row,q.stem);}catch{fail(400,'Invalid file name. Preserve the extension.');}
   await authorizeDelegatedWrite(c,r,q.policyRevision,'rename',row.folder_id,owner);
   try{await renameRegistered(token,row,q.stem);}catch{fail(502,'Rename could not be verified. Ask the owner to review or retry the same name.');}
   if(name!==row.name){await c.query("update welmity_admin.drive_document_registry set updated_at=now(),name=$2 where id=$1 and welmity_admin.drive_subfolder_operation_allowed(folder_id,subfolder_id,subfolder_name,'rename')",[q.id,name]);await log(c,a.id,'drive_delegated_rename_verified','document-management',q.id);}
   return {id:q.id,name,folderId:String(row.folder_id)};
  });documentSnapshotCache.invalidate();
  await transaction(async c=>{await authorizeDelegatedWrite(c,r,q.policyRevision,'rename',result.folderId,owner);});return out({id:result.id,name:result.name});
 }
 // G9B.2A: separate, limited lifecycle endpoints; all legacy owner routes remain owner-only.
 if(b.action==='drive-delegated-lifecycle-list')return out(await transaction(async c=>{
  const a=await actor(c,r);const q=lifecycleListRequest(b);if(!q)fail(400,'Invalid lifecycle search.');
  const scope=await delegatedDocumentLifecycleScope(c,a);if(!scope)fail(403,'Lifecycle access denied.');
  const allowed=scope.folders.filter(f=>q.view==='ready'?f.archive:f.restore).map(f=>f.id);
  const rows=allowed.length?(await c.query("select id,drive_id,name,mime,size_bytes,sha256,status,folder_id,subfolder_id,subfolder_name,version_no,extract(epoch from updated_at)::text as changed_at from welmity_admin.drive_document_registry where status=$1 and folder_id=any($2::text[]) and welmity_admin.drive_subfolder_operation_allowed(folder_id,subfolder_id,subfolder_name,case when $1='ready' then 'archive' else 'restore' end) and ($3='' or strpos(lower(name),lower($3))>0 or strpos(lower(coalesce(subfolder_name,'')),lower($3))>0) order by updated_at desc,id limit 201",[q.view,allowed,q.query])).rows:[];
  const again=await actor(c,r);const fresh=await delegatedDocumentLifecycleScope(c,again);if(again.id!==a.id||!fresh||JSON.stringify(fresh)!==JSON.stringify(scope))fail(403,'Access changed. Refresh.');
  return {policyRevision:scope.revision,folders:scope.folders,truncated:rows.length>200,rows:rows.slice(0,200).map(row=>({id:row.id,name:row.name,status:row.status,folder_id:row.folder_id,subfolder_name:row.subfolder_name,size_bytes:Number(row.size_bytes),revision:lifecycleRevision(row)}))};
 }));
 if(b.action==='drive-delegated-lifecycle-change'){
  const q=lifecycleChangeRequest(b);if(!q)fail(400,'Invalid or unconfirmed lifecycle request.');
  const result=await transaction(async c=>{
   // Serialize policy saves with lifecycle writes. Authorize only after the lock is acquired.
   await c.query('select pg_advisory_xact_lock(61702842)');
   const a=await actor(c,r);const scope=await delegatedDocumentLifecycleScope(c,a);if(!scope)fail(403,'Lifecycle access denied.');if(scope.revision!==q.policyRevision)fail(409,'Policy changed. Refresh.');
   const allowed=scope.folders.filter(f=>q.operation==='restore'?f.restore:f.archive).map(f=>f.id);if(!allowed.length)fail(403,'Lifecycle access denied.');
   const statuses=q.operation==='restore'?['archived','recycled']:['ready'];
   const row=(await c.query('select id,drive_id,name,mime,size_bytes,sha256,status,folder_id,subfolder_id,subfolder_name,version_no,extract(epoch from updated_at)::text as changed_at from welmity_admin.drive_document_registry where id=$1 and folder_id=any($2::text[]) and status=any($3::text[]) and welmity_admin.drive_subfolder_operation_allowed(folder_id,subfolder_id,subfolder_name,$4) for update nowait',[q.id,allowed,statuses,q.operation==='restore'?'restore':'archive'])).rows[0];
   if(!row)fail(404,'Document unavailable.');if(lifecycleRevision(row)!==q.revision)fail(409,'Document changed. Refresh.');
   const target=lifecycleTarget(row.status,q.operation);if(!target)fail(409,'Invalid transition.');
   // Restore verifies the original provider file; archive/recycle never call Google or delete bytes.
   if(q.operation==='restore'){try{await verifyNamedRegistered(await pilotToken(),row);}catch{fail(502,'Original file could not be verified. Ask the owner to review.');}}
   const again=await actor(c,r);const fresh=await delegatedDocumentLifecycleScope(c,again);if(again.id!==a.id||!fresh||JSON.stringify(fresh)!==JSON.stringify(scope))fail(403,'Access changed.');
   const updated=await c.query("update welmity_admin.drive_document_registry set status=$2,inactive_at=case when $2='ready' then null else now() end,inactive_by=case when $2='ready' then null else $3::uuid end,updated_at=now() where id=$1 and status=$4 and welmity_admin.drive_subfolder_operation_allowed(folder_id,subfolder_id,subfolder_name,$5) returning id,status",[q.id,target,a.id,row.status,q.operation==='restore'?'restore':'archive']);if(!updated.rowCount)fail(409,'Document changed. Refresh.');
   await log(c,a.id,'drive_delegated_'+(q.operation==='restore'?'restored':q.operation==='archive'?'archived':'recycled'),'document-management',q.id);
   const finalActor=await actor(c,r);const finalScope=await delegatedDocumentLifecycleScope(c,finalActor);if(finalActor.id!==a.id||!finalScope||JSON.stringify(finalScope)!==JSON.stringify(scope))fail(403,'Access changed.');
   return {ok:true};
  });documentSnapshotCache.invalidate();return out(result);
 }
 // G9B.1: separate staff endpoints. Only ready, current files in view-authorized departments.
 if(b.action==='drive-delegated-list')return out(await transaction(async c=>{
  const a=await actor(c,r);const q=delegatedListRequest(b);if(!q)fail(400,'Invalid document search.');
  const scope=await delegatedDocumentScope(c,a);if(!scope||!scope.folders.length)fail(403,'Document access denied.');
  const allowed=scope.folders.map(f=>f.id);await c.query("select set_config('welmity.document_actor',$1,true)",[a.id]);
  const fields=`d.id,d.drive_id,d.name,d.mime,d.size_bytes,d.sha256,d.status,d.folder_id,d.subfolder_id,d.subfolder_name,d.version_no,d.updated_at,p.starred_at,p.last_accessed_at,coalesce(p.access_count,0)::int as access_count,welmity_admin.drive_subfolder_operation_allowed(d.folder_id,d.subfolder_id,d.subfolder_name,'download') as subfolder_download,welmity_admin.drive_subfolder_operation_allowed(d.folder_id,d.subfolder_id,d.subfolder_name,'rename') as subfolder_rename`;
  const clause=q.view==='favorites'?'and p.starred_at is not null order by p.starred_at desc,d.id':q.view==='recent'?'and p.last_accessed_at is not null order by p.last_accessed_at desc,d.id':q.view==='frequent'?'and p.access_count>0 order by p.access_count desc,p.last_accessed_at desc,d.id':'order by d.updated_at desc,d.id';
  const rows=(await c.query(`select ${fields} from welmity_admin.drive_document_registry d left join welmity_admin.drive_document_preferences p on p.document_id=d.id and p.user_id=$1 where d.status='ready' and d.folder_id=any($2::text[]) and ($3='' or strpos(lower(d.name),lower($3))>0 or strpos(lower(coalesce(d.subfolder_name,'')),lower($3))>0) ${clause} limit 201`,[a.id,allowed,q.query])).rows;
  const counts=(await c.query("select folder_id,count(*)::int as count,coalesce(sum(size_bytes),0)::text as bytes from welmity_admin.drive_document_registry where status='ready' and folder_id=any($1::text[]) group by folder_id",[allowed])).rows;
  const again=await actor(c,r);const fresh=await delegatedDocumentScope(c,again);if(again.id!==a.id||!fresh||scope.access!==fresh.access||!sameReadScope(scope,fresh))fail(403,'Access changed. Refresh the document list.');
  return {revision:scope.revision,scopeKey:sha(JSON.stringify([a.id,a.role_id,r.cookies.get(cookieName)?.value,scope.revision,scope.access])),starEnabled:driveCan(a,'star'),incomingEnabled:driveCan(a,'incoming-scope')&&process.env.WELMITY_GDRIVE_DELEGATED_INCOMING_ENABLED==='true',emailEnabled:driveCan(a,'email-scope')&&process.env.WELMITY_GDRIVE_DELEGATED_EMAIL_ENABLED==='true',lifecycleEnabled:driveCan(a,'lifecycle-list')&&process.env.WELMITY_GDRIVE_DELEGATED_LIFECYCLE_ENABLED==='true',subfolderWriteEnabled:driveCan(a,'subfolder-write-list')&&process.env.WELMITY_GDRIVE_ORGANIZATION_ENABLED==='true'&&process.env.WELMITY_GDRIVE_DELEGATED_WRITE_ENABLED==='true',writeEnabled:driveCan(a,'write-scope')&&process.env.WELMITY_GDRIVE_DELEGATED_WRITE_ENABLED==='true',subfolderTransferEnabled:driveCan(a,'subfolder-transfer-list')&&process.env.WELMITY_GDRIVE_DELEGATED_SUBFOLDER_TRANSFER_ENABLED==='true'&&process.env.WELMITY_GDRIVE_ORGANIZATION_ENABLED==='true'&&process.env.WELMITY_GDRIVE_DELEGATED_TRANSFER_ENABLED==='true',transferEnabled:driveCan(a,'transfer-scope')&&process.env.WELMITY_GDRIVE_DELEGATED_TRANSFER_ENABLED==='true',versionEnabled:driveCan(a,'version-scope')&&process.env.WELMITY_GDRIVE_DELEGATED_VERSIONS_ENABLED==='true'&&process.env.WELMITY_GDRIVE_VERSIONS_ENABLED==='true',folders:scope.folders.map(f=>({...f,count:Number(counts.find(x=>x.folder_id===f.id)?.count??0),bytes:String(counts.find(x=>x.folder_id===f.id)?.bytes??'0')})),truncated:rows.length>200,rows:rows.slice(0,200).map(row=>({id:row.id,name:row.name,mime:row.mime,size_bytes:Number(row.size_bytes),folder_id:row.folder_id,subfolder_name:row.subfolder_name,updated_at:row.updated_at,starred_at:row.starred_at,last_accessed_at:row.last_accessed_at,access_count:row.access_count,revision:driveMailRevision(row),download:row.subfolder_download===true&&scope.folders.some(f=>f.id===row.folder_id&&f.download),rename:driveCan(a,'rename')&&row.subfolder_rename===true}))};
 }));
 if(b.action==='drive-delegated-download'||b.action==='drive-delegated-star'){
  const q=delegatedFileRequest(b);if(!q)fail(400,'Invalid document reference.');const downloading=b.action==='drive-delegated-download';
  const reservation=await transaction(async c=>{
   const a=await actor(c,r);const scope=await delegatedDocumentScope(c,a);if(!scope)fail(403,'Document access denied.');
   const allowed=scope.folders.filter(f=>!downloading||f.download).map(f=>f.id);if(!allowed.length)fail(403,'Document access denied.');
   const row=(await c.query("select id,drive_id,name,mime,size_bytes,sha256,status,folder_id,subfolder_id,subfolder_name,version_no from welmity_admin.drive_document_registry where id=$1 and status='ready' and folder_id=any($2::text[]) and welmity_admin.drive_subfolder_operation_allowed(folder_id,subfolder_id,subfolder_name,$3)",[q.id,allowed,downloading?'download':'view'])).rows[0];
   if(!row)fail(404,'Document unavailable.');if(driveMailRevision(row)!==q.revision)fail(409,'Document changed. Refresh before retrying.');return {row,actorId:a.id};
  });
  let bytes:Buffer|null=null;
  if(downloading){try{const token=await pilotToken();await verifyNamedRegistered(token,reservation.row);bytes=await downloadPilot(token,reservation.row);}catch{fail(502,'Drive content could not be verified.');}}
  await transaction(async c=>{
   const a=await actor(c,r);const scope=await delegatedDocumentScope(c,a);if(a.id!==reservation.actorId||!scope)fail(403,'Access changed.');
   const allowed=scope.folders.filter(f=>!downloading||f.download).map(f=>f.id);if(!allowed.length)fail(403,'Access changed.');
   const row=(await c.query("select id,drive_id,name,mime,size_bytes,sha256,status,folder_id,subfolder_id,subfolder_name,version_no from welmity_admin.drive_document_registry where id=$1 and status='ready' and folder_id=any($2::text[]) and welmity_admin.drive_subfolder_operation_allowed(folder_id,subfolder_id,subfolder_name,$3) for update nowait",[q.id,allowed,downloading?'download':'view'])).rows[0];
   if(!row||driveMailRevision(row)!==q.revision)fail(409,'Document changed or access revoked.');
   await c.query("select set_config('welmity.document_actor',$1,true)",[a.id]);
   if(downloading){await c.query("insert into welmity_admin.drive_document_preferences as p (user_id,document_id,last_accessed_at,access_count) values($1,$2,now(),1) on conflict(user_id,document_id) do update set last_accessed_at=now(),access_count=case when p.access_count<2147483647 then p.access_count+1 else p.access_count end",[a.id,q.id]);await log(c,a.id,'drive_delegated_download_verified','document-management',q.id);}
   else {await c.query("insert into welmity_admin.drive_document_preferences as p (user_id,document_id,starred_at) values($1,$2,case when $3::boolean then now() else null end) on conflict(user_id,document_id) do update set starred_at=case when $3::boolean then coalesce(p.starred_at,now()) else null end",[a.id,q.id,q.starred]);await log(c,a.id,q.starred?'drive_delegated_starred':'drive_delegated_unstarred','document-management',q.id);}
   const again=await actor(c,r);const fresh=await delegatedDocumentScope(c,again);if(again.id!==a.id||!fresh||scope.access!==fresh.access||!sameReadScope(scope,fresh))fail(403,'Access changed.');
  });
  if(!downloading)return out({ok:true});if(!bytes)fail(502,'Document unavailable.');
  const name=String(reservation.row.name).replace(/[^A-Za-z0-9 ._()-]/g,'_').slice(0,120)||'document';
  return new NextResponse(new Uint8Array(bytes),{headers:{'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="'+name+'"','Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox",'Referrer-Policy':'no-referrer','Vary':'Cookie'}});
 }
 if(b.action==='drive-storage-analytics')return out(await transaction(async c=>{
  const a=await actor(c,r);if(!canAccessDocuments(a))fail(403,'Owner access required.');if(Object.keys(b).join(',')!=='action')fail(400,'Invalid analytics request.');
  const now=new Date(),cutoff=new Date(now.getTime()-30*86400000);
  const rows=(await c.query(storageAnalyticsSQL,[cutoff.toISOString(),now.toISOString()])).rows;
  const again=await actor(c,r);if(again.id!==a.id||!canAccessDocuments(again))fail(403,'Access changed.');
  return storageAnalytics(rows,publicFolders(),now,storageBudget(process.env.WELMITY_GDRIVE_REGISTERED_BUDGET_MIB,process.env.WELMITY_GDRIVE_STORAGE_WARNING_PERCENT));
 }));
 if(b.action==='drive-registry')return out(await transaction(async c=>{const a=await actor(c,r);if(!canAccessDocuments(a))fail(403,'Owner access required.');const keys=Object.keys(b).sort().join(',');if(keys!=='action'&&(keys!=='action,refresh'||b.refresh!==true))fail(400,'Invalid request.');const pilot=pilotEnabled(),departments=departmentEnabled();const key=sha(JSON.stringify(['drive-registry-v4',a.id,r.cookies.get(cookieName)?.value,pilot,departments,organizationEnabled(),versionsEnabled()]));return documentSnapshotCache.read(key,b.refresh===true,async()=>{await c.query("select set_config('welmity.document_actor',$1,true)",[a.id]);const allowed=publicFolders().filter(f=>departments||f.name==='16 Templates').map(f=>f.id);const fields='d.id,d.name,d.mime,d.size_bytes,d.status,d.created_at,d.updated_at,d.folder_id,d.subfolder_id,d.subfolder_name,p.starred_at,p.last_accessed_at,coalesce(p.access_count,0)::int as access_count';const rows=(await c.query(`select ${fields} from welmity_admin.drive_document_registry d left join welmity_admin.drive_document_preferences p on p.document_id=d.id and p.user_id=$1 and d.folder_id=any($2::text[]) where d.status in ('pending','ready','uncertain') order by d.created_at desc limit 200`,[a.id,allowed])).rows;const quickFor=async(view:'favorites'|'recent'|'frequent')=>{if(!pilot)return [];const clause=view==='favorites'?'p.starred_at is not null order by p.starred_at desc,d.id':view==='recent'?'p.last_accessed_at is not null order by p.last_accessed_at desc,d.id':'p.access_count>0 order by p.access_count desc,p.last_accessed_at desc,d.id';return (await c.query(`select ${fields} from welmity_admin.drive_document_preferences p join welmity_admin.drive_document_registry d on d.id=p.document_id where p.user_id=$1 and d.folder_id=any($2::text[]) and d.status='ready' and ${clause} limit 200`,[a.id,allowed])).rows;};const quickLists={favorites:await quickFor('favorites'),recent:await quickFor('recent'),frequent:await quickFor('frequent')};const inactiveRows=(await c.query("select id,name,mime,size_bytes,status,created_at,updated_at,folder_id,subfolder_id,subfolder_name,inactive_at,inactive_by from welmity_admin.drive_document_registry where status='archived' order by inactive_at desc limit 200")).rows;const recycledRows=(await c.query("select id,name,mime,size_bytes,status,created_at,updated_at,folder_id,subfolder_id,subfolder_name,inactive_at,inactive_by from welmity_admin.drive_document_registry where status='recycled' order by inactive_at desc limit 200")).rows;const lifecycleCounts=(await c.query("select count(*) filter(where status='archived')::int as archived,count(*) filter(where status='recycled')::int as recycled,(coalesce(sum(size_bytes) filter(where status in ('ready','archived','recycled')),0)+(select coalesce(sum(v.size_bytes),0) from welmity_admin.drive_document_versions v join welmity_admin.drive_document_registry d on d.id=v.document_id where v.status='ready' and v.version_no<>d.version_no))::text as retained_bytes from welmity_admin.drive_document_registry")).rows[0];const counts=(await c.query("select count(*)::int as total,count(*) filter (where status='ready')::int as ready,count(*) filter (where status<>'ready')::int as unresolved,coalesce(sum(size_bytes) filter (where status='ready'),0)::text as bytes from welmity_admin.drive_document_registry where status in ('pending','ready','uncertain')")).rows[0];const grouped=(await c.query("select folder_id,count(*)::int as total,count(*) filter (where status='ready')::int as ready,count(*) filter (where status<>'ready')::int as unresolved,coalesce(sum(size_bytes) filter (where status='ready'),0)::text as bytes from welmity_admin.drive_document_registry where status in ('pending','ready','uncertain') group by folder_id")).rows;const all=publicFolders();const departmentSummary=all.map(f=>{const v=grouped.find(x=>x.folder_id===f.id);return {id:f.id,name:f.name,total:Number(v?.total??0),ready:Number(v?.ready??0),unresolved:Number(v?.unresolved??0),bytes:String(v?.bytes??'0'),enabled:pilot&&(departments||f.name==='16 Templates')};});const history=(await c.query("select action,target,created_at from welmity_admin.audit where module='document-management' and action in ('drive_folder_reserved','drive_upload_reserved','drive_upload_verified','drive_upload_uncertain','drive_upload_reconciled','drive_download_verified','drive_rename_verified','drive_move_verified','drive_copy_reserved','drive_copy_verified','drive_copy_uncertain','drive_document_archived','drive_document_recycled','drive_document_restored','drive_version_reserved','drive_version_verified','drive_version_uncertain','drive_version_reconciled','drive_version_downloaded','drive_version_activated') order by created_at desc limit 100")).rows;const categories=all.filter(f=>departments||f.name==='16 Templates');return {rows,quickLists,counts,history,inactiveRows,recycledRows,lifecycleCounts,pilot,versions:versionsEnabled()&&pilot&&departments,categories:categories.map(f=>({...f,organizationCategories:organizationCategories(f.id)})),departments,organization:organizationEnabled(),departmentSummary,checkedAt:new Date().toISOString()};});}));
 if(b.action==='drive-document-star'){
  const request=starRequest(b);if(!request)fail(400,'Select 1–50 distinct verified documents and an explicit star or unstar action.');
  const result=await transaction(async c=>{
   const a=await actor(c,r);if(!canAccessDocuments(a)||!pilotEnabled())fail(403,'Document pilot disabled or access denied.');
   const allowed=publicFolders().filter(f=>departmentEnabled()||f.name==='16 Templates').map(f=>f.id);
   await c.query("select set_config('welmity.document_actor',$1,true)",[a.id]);
   const rows=(await c.query("select id from welmity_admin.drive_document_registry where id=any($1::uuid[]) and status='ready' and folder_id=any($2::text[]) order by id for update nowait",[request.ids,allowed])).rows;
   if(rows.length!==request.ids.length)fail(409,'One or more files are no longer active, verified or authorized. No preferences changed. Refresh and try again.');
   await c.query("insert into welmity_admin.drive_document_preferences as p (user_id,document_id,starred_at) select $1::uuid,x.id,case when $3::boolean then now() else null end from unnest($2::uuid[]) as x(id) where true on conflict(user_id,document_id) do update set starred_at=case when $3::boolean then coalesce(p.starred_at,now()) else null end",[a.id,request.ids,request.starred]);
   return {ids:request.ids,starred:request.starred};
  });documentSnapshotCache.invalidate();return out(result);
 }
 if(b.action==='drive-version-list'||b.action==='drive-version-download'||b.action==='drive-version-verify'||b.action==='drive-version-activate'){
  const action=b.action,list=action==='drive-version-list',activate=action==='drive-version-activate';
  const keys=Object.keys(b).sort().join(',');if(keys!==(list?'action,documentId':activate?'action,documentId,expectedVersion,versionId':'action,documentId,versionId')||!versionUuid(b.documentId)||(!list&&!versionUuid(b.versionId))||(activate&&(!Number.isSafeInteger(b.expectedVersion)||Number(b.expectedVersion)<1)))fail(400,'Invalid version reference.');
  const id=b.documentId;
  const result=await transaction(async c=>{
   const a=await actor(c,r);if(!canAccessDocuments(a)||!pilotEnabled()||!departmentEnabled()||!versionsEnabled())fail(403,'Version storage disabled or access denied.');
   const row=(await c.query('select * from welmity_admin.drive_document_registry where id=$1 for update nowait',[id])).rows[0];if(!row||row.status!=='ready')fail(409,'Only an active verified document has accessible versions.');if(!publicFolders().some(f=>f.id===row.folder_id))fail(403,'Department not permitted.');
   if(list){const rows=(await c.query('select id,version_no,name,mime,sha256,size_bytes,status,notes,created_by,created_at,folder_id,subfolder_id,subfolder_name from welmity_admin.drive_document_versions where document_id=$1 order by version_no desc limit 200',[id])).rows.map(v=>({...v,...(v.version_no===row.version_no?{name:row.name,folder_id:row.folder_id,subfolder_id:row.subfolder_id,subfolder_name:row.subfolder_name}:{}),current:v.version_no===row.version_no,canActivate:canActivateVersion(row,v)}));return {kind:'json' as const,value:{current:row.version_no,currentName:row.name,rows}};}
   const v=(await c.query('select * from welmity_admin.drive_document_versions where id=$1 and document_id=$2 for update nowait',[b.versionId,id])).rows[0];if(!v)fail(404,'Version not found.');
   const current=v.version_no===row.version_no;const target=current?row:v;
   if(action==='drive-version-verify'){
    if(current||!['pending','uncertain','ready'].includes(v.status))fail(409,'Version cannot be reconciled.');try{await verifyNamedRegistered(await pilotToken(),target);}catch{fail(502,'Version remains unverified. Do not re-upload automatically.');}await c.query("update welmity_admin.drive_document_versions set status='ready',updated_at=now() where id=$1",[v.id]);await log(c,a.id,'drive_version_reconciled','document-management',id);return {kind:'json' as const,value:{id:v.id,status:'ready'}};
   }
   if(v.status!=='ready')fail(409,'Verify this version first.');
   if(action==='drive-version-download'){
    let bytes:Buffer;try{const token=await pilotToken();await verifyNamedRegistered(token,target);bytes=await downloadPilot(token,target);}catch{fail(502,'Version content could not be verified.');}
    const again=await actor(c,r);if(again.id!==a.id||!canAccessDocuments(again)||!pilotEnabled()||!departmentEnabled()||!versionsEnabled())fail(403,'Access changed.');await log(c,a.id,'drive_version_downloaded','document-management',id);return {kind:'download' as const,bytes,name:String(target.name)};
   }
   if(row.version_no!==b.expectedVersion||!canActivateVersion(row,v))fail(409,'Current version or location changed. Activation requires the same registered folder.');
   // Keep the current registry identity. Verify BOTH files before switching the pointer.
   try{const token=await pilotToken();await verifyNamedRegistered(token,row);await verifyNamedRegistered(token,v);await downloadPilot(token,v);}catch{fail(502,'Activation blocked: current or target file could not be verified.');}
   const again=await actor(c,r);if(again.id!==a.id||!canAccessDocuments(again)||!pilotEnabled()||!departmentEnabled()||!versionsEnabled())fail(403,'Access changed.');
   // A current version may have been renamed/moved by existing explorer operations; capture the latest metadata before switching.
   const old=await c.query('update welmity_admin.drive_document_versions set name=$3,folder_id=$4,subfolder_id=$5,subfolder_name=$6,updated_at=now() where document_id=$1 and version_no=$2 and drive_id=$7 and sha256=$8 returning id',[id,row.version_no,row.name,row.folder_id,row.subfolder_id,row.subfolder_name,row.drive_id,row.sha256]);if(!old.rowCount)fail(409,'Current version record missing.');
   await c.query('update welmity_admin.drive_document_registry set drive_id=$2,name=$3,mime=$4,sha256=$5,size_bytes=$6,version_no=$7,updated_at=now() where id=$1',[id,v.drive_id,v.name,v.mime,v.sha256,v.size_bytes,v.version_no]);await log(c,a.id,'drive_version_activated','document-management',id);return {kind:'json' as const,value:{id,current:v.version_no,name:v.name}};
  });
  if(!list)documentSnapshotCache.invalidate();
  if(result.kind==='download')return new NextResponse(new Uint8Array(result.bytes),{headers:{'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="'+result.name+'"','Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox",'Referrer-Policy':'no-referrer','Vary':'Cookie'}});
  return out(result.value);
 }
 if(b.action==='drive-document-lifecycle'){
  if(Object.keys(b).sort().join(',')!=='action,expectedStatus,id,operation'||typeof b.id!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(b.id)||!['archive','recycle','restore'].includes(String(b.operation))||!['ready','archived','recycled'].includes(String(b.expectedStatus)))fail(400,'Invalid document lifecycle request.');
  const id=b.id,operation=String(b.operation),expected=String(b.expectedStatus);
  const result=await transaction(async c=>{
   const a=await actor(c,r);if(!canAccessDocuments(a)||!pilotEnabled())fail(403,'Document storage disabled or access denied.');
   const row=(await c.query('select id,drive_id,name,mime,sha256,size_bytes,status,folder_id,subfolder_id,subfolder_name from welmity_admin.drive_document_registry where id=$1 for update nowait',[id])).rows[0];
   if(!row)fail(404,'Document not found.');if(!publicFolders().some(f=>f.id===row.folder_id)||(row.folder_id!=='1wM2LBerqlY4CFsJNHf8hvJmNLLKqqyht'&&!departmentEnabled()))fail(403,'Department unavailable.');
   if(row.status!==expected)fail(409,'Document status changed. Refresh before retrying.');
   const target=lifecycleTarget(row.status,operation);if(!target)fail(409,'Document lifecycle transition not allowed.');
   // No provider mutation. Restore only after verifying existing location, name and checksum metadata.
   if(operation==='restore'){try{await verifyNamedRegistered(await pilotToken(),row);}catch{fail(502,'Restore blocked: original file or location could not be verified. Review Google Drive.');}}
   const updated=await c.query("update welmity_admin.drive_document_registry set status=$2,inactive_at=case when $2='ready' then null else now() end,inactive_by=case when $2='ready' then null else $3::uuid end,updated_at=now() where id=$1 and status=$4 returning id,status",[id,target,a.id,expected]);
   if(!updated.rowCount)fail(409,'Document status changed. Refresh.');
   await log(c,a.id,operation==='restore'?'drive_document_restored':operation==='archive'?'drive_document_archived':'drive_document_recycled','document-management',id);return updated.rows[0];
  });documentSnapshotCache.invalidate();return out(result);
 }
 if(b.action==='drive-document-copy'){
  const validRef=(x:unknown)=>typeof x==='string'&&/^[a-zA-Z0-9_-]{10,160}$/.test(x);
  const validUuid=(x:unknown):x is string=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(x);
  if(Object.keys(b).sort().join(',')!=='action,expectedFolder,expectedName,expectedSubfolder,id,operationId,targetFolder,targetSubfolder'||!validUuid(b.id)||!validUuid(b.operationId)||b.id===b.operationId||!validRef(b.expectedFolder)||!validRef(b.targetFolder)||!(b.expectedSubfolder===null||validRef(b.expectedSubfolder))||!(b.targetSubfolder===null||validRef(b.targetSubfolder))||typeof b.expectedName!=='string'||b.expectedName.length>120)fail(400,'Invalid copy request.');
  const id=b.id,operationId=b.operationId,targetFolder=String(b.targetFolder),targetSubfolder=b.targetSubfolder===null?null:String(b.targetSubfolder);
  const source=await transaction(async c=>{
   const a=await actor(c,r);if(!canAccessDocuments(a)||!pilotEnabled()||!departmentEnabled())fail(403,'Document storage disabled or access denied.');
   if(!publicFolders().some(f=>f.id===targetFolder))fail(400,'Destination not permitted.');
   const row=(await c.query('select id,drive_id,name,mime,sha256,size_bytes,status,folder_id,subfolder_id,subfolder_name from welmity_admin.drive_document_registry where id=$1',[id])).rows[0];
   if(!row)fail(404,'Document not found.');if(row.status!=='ready'||row.name!==b.expectedName||row.folder_id!==b.expectedFolder||(row.subfolder_id??null)!==b.expectedSubfolder)fail(409,'Source changed. Refresh before copying.');
   let name:string|null=null;if(targetSubfolder){const folder=(await c.query('select folder_name from welmity_admin.drive_folder_registry where department_id=$1 and drive_id=$2',[targetFolder,targetSubfolder])).rows[0];if(!folder)fail(400,'Destination not registered.');name=folder.folder_name;}
   const destination={folder_id:targetFolder,subfolder_id:targetSubfolder,subfolder_name:name};
   const copyName=registeredCopyName(row);
   const existing=(await c.query('select id,copy_of,created_by,name,sha256,status,folder_id,subfolder_id from welmity_admin.drive_document_registry where id=$1',[operationId])).rows[0];
   if(existing&&(existing.copy_of!==id||existing.created_by!==a.id||existing.name!==copyName||existing.sha256!==row.sha256||existing.folder_id!==targetFolder||(existing.subfolder_id??null)!==targetSubfolder))fail(409,'Copy reference already used. Review the registry.');
   return {row,owner:a.id,destination,copyName,existing};
  });
  // A previously reserved operation never triggers a second provider write. Reconcile uncertain results in the registry.
  if(source.existing&&isInactiveDocument(source.existing.status))fail(409,'Copy is archived or in recycle bin. Restore it first.');
  if(source.existing)return out({id:operationId,status:source.existing.status==='ready'?'ready':'uncertain',folder_id:targetFolder,subfolder_id:targetSubfolder},source.existing.status==='ready'?200:202);
  let token:string,file:Awaited<ReturnType<typeof prepareRegisteredCopy>>,driveId:string;
  try{token=await pilotToken();file=await prepareRegisteredCopy(token,source.row,source.destination);driveId=await reserveDriveId(token,fetch,targetFolder);}catch{fail(502,'Source or destination could not be verified. No copy was created.');}
  const reserved=await transaction(async c=>{
   const a=await actor(c,r);if(a.id!==source.owner||!canAccessDocuments(a)||!pilotEnabled()||!departmentEnabled())fail(403,'Access changed.');
   const row=(await c.query('select id,drive_id,name,mime,sha256,size_bytes,status,folder_id,subfolder_id,subfolder_name from welmity_admin.drive_document_registry where id=$1 for update nowait',[id])).rows[0];
   if(!row||row.status!=='ready'||row.drive_id!==source.row.drive_id||row.name!==source.row.name||row.sha256!==source.row.sha256||row.mime!==source.row.mime||row.size_bytes!==source.row.size_bytes||row.folder_id!==source.row.folder_id||(row.subfolder_id??null)!==(source.row.subfolder_id??null))fail(409,'Source changed. Refresh before copying.');
   const insert=await c.query('insert into welmity_admin.drive_document_registry(id,drive_id,name,mime,sha256,size_bytes,created_by,folder_id,subfolder_id,subfolder_name,copy_of) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) on conflict(id) do nothing returning id',[operationId,driveId,file.name,file.mime,file.sha,file.bytes.length,a.id,targetFolder,targetSubfolder,source.destination.subfolder_name,id]);
   if(!insert.rowCount){const existing=(await c.query('select copy_of,created_by,name,sha256,status,folder_id,subfolder_id from welmity_admin.drive_document_registry where id=$1',[operationId])).rows[0];if(!existing||existing.copy_of!==id||existing.created_by!==a.id||existing.name!==file.name||existing.sha256!==file.sha||existing.folder_id!==targetFolder||(existing.subfolder_id??null)!==targetSubfolder)fail(409,'Copy reference already used.');if(isInactiveDocument(existing.status))fail(409,'Copy is archived or in recycle bin. Restore it first.');return existing.status==='ready'?'ready':'uncertain';}
   await log(c,a.id,'drive_copy_reserved','document-management',operationId);return 'new';
  });
  documentSnapshotCache.invalidate();
  if(reserved!=='new')return out({id:operationId,status:reserved,folder_id:targetFolder,subfolder_id:targetSubfolder},reserved==='ready'?200:202);
  let ready=false;try{await writeRegisteredCopy(token,driveId,file);ready=true;}catch{}
  await transaction(async c=>{const result=await c.query("update welmity_admin.drive_document_registry set status=$2,updated_at=now() where id=$1 and status in ('pending','uncertain')",[operationId,ready?'ready':'uncertain']);if(result.rowCount)await log(c,source.owner,ready?'drive_copy_verified':'drive_copy_uncertain','document-management',operationId);});
  documentSnapshotCache.invalidate();
  await transaction(async c=>{const a=await actor(c,r);if(a.id!==source.owner||!canAccessDocuments(a)||!pilotEnabled()||!departmentEnabled())fail(403,'Access changed.');});
  return out({id:operationId,status:ready?'ready':'uncertain',folder_id:targetFolder,subfolder_id:targetSubfolder},ready?201:202);
 }
 if(b.action==='drive-document-move'){
  const validRef=(x:unknown)=>typeof x==='string'&&/^[a-zA-Z0-9_-]{10,160}$/.test(x);
  if(Object.keys(b).sort().join(',')!=='action,expectedFolder,expectedName,expectedSubfolder,id,targetFolder,targetSubfolder'||typeof b.id!=='string'||! /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(b.id)||!validRef(b.expectedFolder)||!validRef(b.targetFolder)||!(b.expectedSubfolder===null||validRef(b.expectedSubfolder))||!(b.targetSubfolder===null||validRef(b.targetSubfolder))||typeof b.expectedName!=='string'||b.expectedName.length>120)fail(400,'Invalid move request.');
  const id=b.id,targetFolder=String(b.targetFolder),targetSubfolder=b.targetSubfolder===null?null:String(b.targetSubfolder);
  const owner=await transaction(async c=>{const a=await actor(c,r);if(!canAccessDocuments(a)||!pilotEnabled()||!departmentEnabled())fail(403,'Document storage disabled or access denied.');return a.id;});
  let token:string;try{token=await pilotToken();}catch{fail(502,'Drive connection unavailable.');}
  const result=await transaction(async c=>{
   const a=await actor(c,r);if(a.id!==owner||!canAccessDocuments(a)||!pilotEnabled()||!departmentEnabled())fail(403,'Access changed.');
   if(!publicFolders().some(f=>f.id===targetFolder))fail(400,'Destination not permitted.');
   const row=(await c.query('select id,drive_id,name,mime,sha256,size_bytes,status,folder_id,subfolder_id,subfolder_name from welmity_admin.drive_document_registry where id=$1 for update nowait',[id])).rows[0];
   if(!row)fail(404,'Document not found.');if(row.status!=='ready'||row.name!==b.expectedName)fail(409,'Document changed. Refresh before moving.');
   const already=row.folder_id===targetFolder&&(row.subfolder_id??null)===targetSubfolder;
   if(!already&&(row.folder_id!==b.expectedFolder||(row.subfolder_id??null)!==b.expectedSubfolder))fail(409,'Document location changed. Refresh before moving.');
   let name:string|null=null;
   if(targetSubfolder){const folder=(await c.query('select folder_name from welmity_admin.drive_folder_registry where department_id=$1 and drive_id=$2',[targetFolder,targetSubfolder])).rows[0];if(!folder)fail(400,'Destination not registered.');name=folder.folder_name;}
   const destination={folder_id:targetFolder,subfolder_id:targetSubfolder,subfolder_name:name};
   try{await moveRegistered(token,row,destination);}catch{fail(502,'Move not verified. Retry the same destination or review the file in Drive.');}
   if(!already){await c.query('update welmity_admin.drive_document_registry set folder_id=$2,subfolder_id=$3,subfolder_name=$4,updated_at=now() where id=$1',[id,targetFolder,targetSubfolder,name]);await log(c,a.id,'drive_move_verified','document-management',id);}
   return {id,...destination};
  });documentSnapshotCache.invalidate();return out(result);
 }
 if(b.action==='drive-document-rename'){
  if(Object.keys(b).sort().join(',')!=='action,expectedName,id,stem'||typeof b.expectedName!=='string'||b.expectedName.length>120||typeof b.id!=='string'||! /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(b.id)||typeof b.stem!=='string'||b.stem.length>120)fail(400,'Invalid rename request.');
  const id=b.id,stem=b.stem,expectedName=b.expectedName;
  const owner=await transaction(async c=>{const a=await actor(c,r);if(!canAccessDocuments(a)||!pilotEnabled())fail(403,'Document storage disabled or access denied.');return a.id;});
  let token:string;try{token=await pilotToken();}catch{fail(502,'Drive connection unavailable.');}
  const result=await transaction(async c=>{
   const a=await actor(c,r);if(a.id!==owner||!canAccessDocuments(a)||!pilotEnabled())fail(403,'Access changed.');
   // Serialize renames across application instances; never accept a caller-supplied provider ID.
   const row=(await c.query('select id,drive_id,name,mime,sha256,size_bytes,status,folder_id,subfolder_id,subfolder_name from welmity_admin.drive_document_registry where id=$1 for update nowait',[id])).rows[0];
   if(!row)fail(404,'Document not found.');if(row.status!=='ready')fail(409,'Only verified documents can be renamed.');
   let name:string;try{name=validatedRename(row,stem);}catch{fail(400,'Invalid file name. Preserve the file extension.');}
   if(row.name!==expectedName&&row.name!==name)fail(409,'Document name changed. Refresh before renaming.');
   try{await renameRegistered(token,row,stem);}catch{fail(502,'Rename could not be verified. Retry the same name or review the file in Drive.');}
   // Provider readback succeeded; commit metadata and audit together.
   if(name!==row.name){await c.query('update welmity_admin.drive_document_registry set name=$2,updated_at=now() where id=$1',[id,name]);await log(c,a.id,'drive_rename_verified','document-management',id);}
   return {id,name};
  });
  documentSnapshotCache.invalidate();return out(result);
 }
 if(b.action==='drive-document-download'||b.action==='drive-document-reconcile'){
  if((Object.keys(b).sort().join(',')!=='action,id'&&!(b.action==='drive-document-download'&&Object.keys(b).sort().join(',')==='action,id,revision'&&typeof b.revision==='string'))||typeof b.id!=='string'||! /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(b.id))fail(400,'Invalid document reference.');
  const id=b.id;const reservation=await transaction(async c=>{const a=await actor(c,r);if(!canAccessDocuments(a)||!pilotEnabled())fail(403,'Document pilot disabled or access denied.');const row=(await c.query('select id,drive_id,name,mime,sha256,size_bytes,status,folder_id,subfolder_id,subfolder_name,version_no,copy_of from welmity_admin.drive_document_registry where id=$1',[id])).rows[0];if(!row)fail(404,'Document not found.');if(isInactiveDocument(row.status))fail(409,'Restore the document before retrieving or reconciling it.');if(b.action==='drive-document-download'&&row.status!=='ready')fail(409,'Document not verified.');if(b.revision!==undefined&&driveMailRevision(row)!==b.revision)fail(409,'Refresh Drive selection.');return {row,owner:a.id};});
  let data:Buffer|null=null;try{const token=await pilotToken();if(b.action==='drive-document-download')data=await downloadPilot(token,reservation.row);else if(reservation.row.copy_of)await verifyNamedRegistered(token,reservation.row);else await verifyRegistered(token,reservation.row);}catch{fail(502,'Drive content could not be verified. No file was changed.');}
  await transaction(async c=>{const a=await actor(c,r);if(a.id!==reservation.owner||!canAccessDocuments(a)||!pilotEnabled())fail(403,'Access changed.');const current=(await c.query('select status,name,folder_id,subfolder_id,sha256 from welmity_admin.drive_document_registry where id=$1 for update nowait',[id])).rows[0];if(!current||isInactiveDocument(current.status)||current.name!==reservation.row.name||current.folder_id!==reservation.row.folder_id||(current.subfolder_id??null)!==(reservation.row.subfolder_id??null)||current.sha256!==reservation.row.sha256||(b.action==='drive-document-download'&&current.status!=='ready'))fail(409,'Document changed during verification. Refresh before retrying.');if(b.action==='drive-document-reconcile'){await c.query("update welmity_admin.drive_document_registry set status='ready',updated_at=now() where id=$1",[id]);await log(c,a.id,'drive_upload_reconciled','document-management',id);}else {await log(c,a.id,'drive_download_verified','document-management',id);if(publicFolders().some(f=>f.id===current.folder_id&&(departmentEnabled()||f.name==='16 Templates'))){await c.query("select set_config('welmity.document_actor',$1,true)",[a.id]);await c.query("insert into welmity_admin.drive_document_preferences as p (user_id,document_id,last_accessed_at,access_count) values($1,$2,now(),1) on conflict(user_id,document_id) do update set last_accessed_at=now(),access_count=case when p.access_count<2147483647 then p.access_count+1 else p.access_count end",[a.id,id]);}}});
  documentSnapshotCache.invalidate();
  if(!data)return out({id,status:'ready'});
  return new NextResponse(new Uint8Array(data),{headers:{'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="'+reservation.row.name+'"','Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox",'Referrer-Policy':'no-referrer','Vary':'Cookie'}});
 }

 if(b.action==='drive-status')return out(await transaction(async c=>{const a=await actor(c,r);if(!canAccessDocuments(a))fail(403,'Owner access required.');if(Object.keys(b).length!==1)fail(400,'Invalid storage request.');return driveStatus();}));
 if(b.action==='drive-check'){
  const reservation=await transaction(async c=>{const a=await actor(c,r);if(!canAccessDocuments(a))fail(403,'Owner access required.');if(Object.keys(b).length!==1)fail(400,'Invalid storage request.');if(!driveEnabled())fail(403,'Drive connection disabled.');const credential=driveCredential();if(!credential)fail(409,'Valid service-account credential not configured.');await log(c,a.id,'drive_check_started','document-management');return {actorId:a.id,credential};});
  let result:Awaited<ReturnType<typeof checkDrive>>|null=null,reused=false;try{const health=await checkDriveCached(reservation.credential);result=health.result;reused=health.reused;}catch{}
  await transaction(async c=>{const a=await actor(c,r);if(!canAccessDocuments(a)||a.id!==reservation.actorId||!driveEnabled())fail(403,'Owner session or Drive access changed.');await log(c,a.id,reused?'drive_check_cached':result?.verified?'drive_check_verified':result?'drive_check_mapping_mismatch':'drive_check_failed','document-management');});
  if(!result)fail(502,'Google Drive verification failed. Check service-account access, Drive API and root mapping.');return out(result);
 }
 if(b.action==='email-query')return out(await transaction(async c=>{
  const a=await actor(c,r),p=validateEmailQuery(b.query);
  if(!p||Object.keys(b).length!==2)fail(400,'Invalid email query.');
  if(!canAccessEmail(a)&&(p.mode!=='templates'||!permitsCommunication(a,'email-templates.view')))fail(403,'Email view unavailable.');
  return emailSnapshot(c,p.mode,p.query,p.offset,!a.is_owner);
 }));
 if(b.action==='email-template-save'||b.action==='email-template-erase')return out(await transaction(async c=>{
  await lock(c);const a=await actor(c,r);
  if(Object.keys(b).length!==2)fail(400,'Invalid template request.');
  if(b.action==='email-template-erase'){
   const ref=validateEmailRef(b.item);if(!ref||!permitsCommunication(a,'email-templates.erase'))fail(403,'Template erase unavailable.');
   if(!await eraseActiveTemplate(c,ref.id,ref.revision))fail(409,'Template changed or unavailable.');
   await log(c,a.id,'email_preparation_erased','email',ref.id);
  }else{
   const p=validateEmailDraft(b.item);if(!p||p.kind!=='template')fail(400,'Invalid template.');
   const archive=p.state==='archived';
   if(!permitsCommunication(a,p.revision===null?'email-templates.create':archive?'email-templates.archive':'email-templates.edit'))fail(403,'Template change unavailable.');
   if(archive&&!(await c.query(`select 1 from welmity_admin.email_preparations where id=$1 and revision=$2 and kind='template' and state='draft' and subject=$3 and body=$4`,[p.id,p.revision,p.subject,p.body])).rowCount)fail(409,'Save edits before archiving.');
   if(!await saveEmailItem(c,p,false))fail(409,'Template changed or unavailable.');
   await log(c,a.id,archive?'email_preparation_archived':p.revision===null?'email_preparation_created':'email_preparation_updated','email',p.id);
  }
  return {ok:true};
 }));
 if(b.action==='email-item-save')return out(await transaction(async c=>{const a=await actor(c,r);if(!canAccessEmail(a))fail(403,'Owner access required.');const p=validateEmailDraft(b.item);if(!p||Object.keys(b).length!==2)fail(400,'Invalid preparation record.');if(!await saveEmailItem(c,p))fail(409,'Record changed, archived, expired, limit reached, mailbox inactive or planned date outside retention. Refresh and review.');await log(c,a.id,p.revision===null?'email_preparation_created':p.state==='archived'?'email_preparation_archived':'email_preparation_updated','email',p.id);return {ok:true};}));
 if(b.action==='email-account-save')return out(await transaction(async c=>{const a=await actor(c,r);if(!canAccessEmail(a))fail(403,'Owner access required.');const p=validateEmailAccount(b.account);if(!p||Object.keys(b).length!==2)fail(400,'Invalid mailbox.');if(p.revision===null?p.active:!(await c.query('select 1 from welmity_admin.email_mailboxes where id=$1 and active=$2',[p.id,p.active])).rowCount)fail(409,'Use the mailbox connection controls.');if(!await saveEmailAccount(c,p))fail(409,'Mailbox label changed, already exists or limit reached. Refresh.');await log(c,a.id,p.revision===null?'email_mailbox_label_created':'email_mailbox_label_updated','email',p.id);return {ok:true};}));
 if(b.action==='email-item-erase')return out(await transaction(async c=>{const a=await actor(c,r);if(!canAccessEmail(a))fail(403,'Owner access required.');const p=validateEmailRef(b.item);if(!p||Object.keys(b).length!==2)fail(400,'Invalid preparation reference.');if(!await eraseEmailItem(c,p.id,p.revision))fail(409,'Record changed or missing. Refresh.');await log(c,a.id,'email_preparation_erased','email',p.id);return {ok:true};}));
 if(b.action==='email-purge')return out(await transaction(async c=>{const a=await actor(c,r);if(!canAccessEmail(a))fail(403,'Owner access required.');if(Object.keys(b).length!==1)fail(400,'Invalid purge request.');const removed=await purgeEmailItems(c);await log(c,a.id,'email_preparation_purged','email',String(removed));return {ok:true,removed};}));
 if(b.action==='zoho-outgoing-drive-list')return out(await transaction(async c=>{const a=await actor(c,r);if(!canAccessEmail(a)||!canAccessDocuments(a)||!zohoOutgoingAttachmentsEnabled()||!pilotEnabled())fail(403,'Outgoing document attachments disabled or denied.');if(Object.keys(b).length!==1)fail(400,'Invalid request.');const allowed=publicFolders().filter(f=>departmentEnabled()||f.name==='16 Templates');const rows=(await c.query("select id,drive_id,name,mime,size_bytes,sha256,status,folder_id,subfolder_id,subfolder_name,version_no from welmity_admin.drive_document_registry where status='ready' and folder_id=any($1::text[]) order by updated_at desc limit 200",[allowed.map(f=>f.id)])).rows;return {rows:rows.map(row=>({id:row.id,name:row.name,mime:row.mime,size_bytes:row.size_bytes,folder_id:row.folder_id,subfolder_name:row.subfolder_name,version_no:row.version_no,revision:driveMailRevision(row)})),categories:allowed.map(f=>({id:f.id,name:f.name}))};}));
 if(b.action==='zoho-composer-load'||b.action==='zoho-composer-save-draft'||b.action==='zoho-composer-save-library'){
  if(!mailComposerLibraryEnabled())fail(403,'Saved composer data is disabled.');const req=composerRequest(b);if(!req)fail(400,'Invalid composer request.');
  return out(await transaction(async c=>{const a=await actor(c,r);if(!canAccessEmail(a)||!mailComposerLibraryEnabled())fail(403,'Owner access required.');
   const m=(await c.query('select id,address from welmity_admin.email_mailboxes where id=$1 and active',[req.mailboxId])).rows[0];if(!m||!(await credentialsFor(c,m)).send)fail(403,'Sender unavailable.');
   await c.query("select set_config('welmity.mail_actor',$1,true)",[a.id]);
   if(req.kind!=='load'){
    await c.query('insert into welmity_admin.mail_composer_library(user_id,mailbox_id) values($1,$2) on conflict do nothing',[a.id,req.mailboxId]);
    const params=[a.id,req.mailboxId,req.revision,req.value===null?null:JSON.stringify(req.value)];
    const updated=req.kind==='draft'?await c.query('update welmity_admin.mail_composer_library set draft=$4::jsonb,draft_revision=draft_revision+1,draft_updated_at=now() where user_id=$1 and mailbox_id=$2 and draft_revision=$3 returning draft_revision',params):await c.query('update welmity_admin.mail_composer_library set library=$4::jsonb,library_revision=library_revision+1 where user_id=$1 and mailbox_id=$2 and library_revision=$3 returning library_revision',params);
    if(updated.rows.length!==1)fail(409,'Saved data changed in another session. Reload it before saving.');
    // Never include message text, recipients, or template contents in the audit log.
    await log(c,a.id,req.kind==='draft'?(req.value===null?'zoho_draft_cleared':'zoho_draft_saved'):'zoho_composer_library_saved','email',req.mailboxId);
   }
   const saved=(await c.query('select draft,draft_revision,draft_updated_at,library,library_revision from welmity_admin.mail_composer_library where user_id=$1 and mailbox_id=$2',[a.id,req.mailboxId])).rows[0];
   return saved??{draft:null,draft_revision:0,draft_updated_at:null,library:{signature:'',templates:[]},library_revision:0};
  }));
 }
 if(b.action==='zoho-send-status')return out(await transaction(async c=>{const a=await actor(c,r);if(!canAccessEmail(a))fail(403,'Owner access required.');if(Object.keys(b).length!==1)fail(400,'Invalid request.');const config=await ownerChannels(c,'send');const {rows}=await c.query('select id,address,label from welmity_admin.email_mailboxes where active order by label,address limit 30');return {enabled:zohoSendEnabled(),outgoingAttachments:zohoOutgoingAttachmentsEnabled()&&canAccessDocuments(a)&&pilotEnabled(),localAttachments:zohoLocalAttachmentsEnabled(),composerLibrary:mailComposerLibraryEnabled(),mailboxes:rows.filter(m=>config.has(m.address))};}));
 if(b.action==='zoho-send-mail'){
  const reservation=await transaction(async c=>{const a=await actor(c,r);if(!canAccessEmail(a))fail(403,'Owner access required.');const d=validateZohoSend(b.message);const keys=Object.keys(b).sort().join(',');const allowedKeys=['action,message','action,attachments,message','action,localAttachments,message','action,attachments,localAttachments,message'];const selected='attachments' in b?validateDriveMailSelection(b.attachments):[];if(!d||!selected||!allowedKeys.includes(keys))fail(400,'Invalid or unconfirmed email.');if('localAttachments' in b&&(d.replyId||!zohoLocalAttachmentsEnabled()))fail(403,'Local attachments disabled or denied.');const local='localAttachments' in b?validateLocalMailFiles(b.localAttachments):[];if(!local||selected.length+local.length>3)fail(400,'Invalid local attachments or combined file count.');if(selected.length&&(d.replyId||!canAccessDocuments(a)||!pilotEnabled()||!zohoOutgoingAttachmentsEnabled()))fail(403,'Outgoing attachments disabled or denied.');if(!zohoSendEnabled())fail(403,'Sending is disabled.');const m=(await c.query('select id,address from welmity_admin.email_mailboxes where id=$1 and active',[d.mailboxId])).rows[0];if(!m)fail(404,'Active mailbox not found.');const credential=(await credentialsFor(c,m)).send;if(!credential)fail(409,'Send credential not configured.');
   // Serialize duplicate reservations across all application instances. Record UUID only, no body or recipients.
   await c.query('select pg_advisory_xact_lock(784392638)');const prior=(await c.query(`select action from welmity_admin.audit where module='email' and target=$1 and action in ('zoho_send_reserved','zoho_send_accepted','zoho_send_unknown','zoho_send_not_submitted') order by created_at desc,id desc limit 1`,[d.id])).rows[0];if(prior)return {duplicate:true as const,result:prior.action==='zoho_send_accepted'?'accepted':prior.action==='zoho_send_not_submitted'?'not_submitted':'unknown'};
   let draftRevision:number|null=null;if(mailComposerLibraryEnabled()&&!d.replyId){const value=draftValue({to:d.to,cc:d.cc,bcc:d.bcc,subject:d.subject,content:d.content,rich:d.format==='formatted',hasAttachments:!!(selected.length||local.length)});if(value){await c.query("select set_config('welmity.mail_actor',$1,true)",[a.id]);const row=(await c.query('select draft_revision from welmity_admin.mail_composer_library where user_id=$1 and mailbox_id=$2 and draft=$3::jsonb',[a.id,d.mailboxId,JSON.stringify(value)])).rows[0];draftRevision=row?Number(row.draft_revision):null;}}await log(c,a.id,'zoho_send_reserved','email',d.id);return {duplicate:false as const,actorId:a.id,id:String(m.id),address:String(m.address),credential,d,selected,local,draftRevision};});
  if(reservation.duplicate)return out({result:reservation.result,duplicate:true});
  let result:Awaited<ReturnType<typeof sendZohoMail>>='not_submitted';
  const gateway=zohoProviderGateway(r,reservation,false,true);
  try{
   const selected=reservation.selected;const local=reservation.local;
   const verifySelection=async()=>transaction(async c=>{const a=await actor(c,r);if(a.id!==reservation.actorId||!canAccessEmail(a)||!zohoOutgoingAttachmentsEnabled()||local.length&&!zohoLocalAttachmentsEnabled()||selected.length&&(!canAccessDocuments(a)||!pilotEnabled()))fail(403,'Attachment access changed.');const allowed=publicFolders().filter(f=>departmentEnabled()||f.name==='16 Templates').map(f=>f.id);const rows=[];for(const s of selected){const row=(await c.query("select id,drive_id,name,mime,size_bytes,sha256,status,folder_id,subfolder_id,subfolder_name,version_no from welmity_admin.drive_document_registry where id=$1 and status='ready' and folder_id=any($2::text[])",[s.id,allowed])).rows[0];if(!row||driveMailRevision(row)!==s.revision)fail(409,'Selected document changed. Refresh attachment selection.');rows.push(row);}if(selected.length&&!outgoingSizeAllowed(rows.map(row=>Number(row.size_bytes)))||!combinedMailFilesAllowed(rows.map(row=>({name:String(row.name),size_bytes:Number(row.size_bytes)})),local.map(file=>({name:file.name,size:file.bytes.length}))))fail(400,'Attachment size or duplicate filename invalid.');return rows;});
   if(selected.length||local.length){const rows=await verifySelection();const files:OutgoingZohoFile[]=[...local];if(rows.length){const token=await pilotToken();for(const row of rows){const bytes=await downloadPilot(token,row);if(bytes.length!==Number(row.size_bytes))throw Error('Size changed.');files.push({name:row.name,mime:row.mime,bytes});}}await verifySelection();
    // Reauthorize immediately before each provider request, including final send; the shared gateway still counts every call.
    const guarded:typeof fetch=async(input,init)=>{await verifySelection();return gateway.request(input,init);};
    await transaction(async c=>{const a=await actor(c,r);if(a.id!==reservation.actorId||!canAccessEmail(a)||!zohoOutgoingAttachmentsEnabled()||selected.length&&!canAccessDocuments(a)||local.length&&!zohoLocalAttachmentsEnabled())fail(403,'Access changed.');await log(c,a.id,'zoho_outgoing_documents_reserved','email',JSON.stringify({sendId:reservation.d.id,documentIds:selected.map(x=>x.id),localCount:local.length}));});
    result=await sendZohoMail(reservation.address,reservation.credential,reservation.d,guarded,files);
   }else result=await sendZohoMail(reservation.address,reservation.credential,reservation.d,gateway.request);
  }catch{result='not_submitted';}
  await transaction(async c=>{await log(c,reservation.actorId,'zoho_send_'+result,'email',reservation.d.id);if(reservation.d.schedule&&result==='accepted')await log(c,reservation.actorId,'zoho_scheduled','email',reservation.d.schedule);});if(result==='accepted'&&reservation.draftRevision!==null&&mailComposerLibraryEnabled()){try{await transaction(async c=>{const a=await actor(c,r);if(a.id!==reservation.actorId||!canAccessEmail(a))return;await c.query("select set_config('welmity.mail_actor',$1,true)",[a.id]);const cleared=await c.query('update welmity_admin.mail_composer_library set draft=null,draft_revision=draft_revision+1,draft_updated_at=now() where user_id=$1 and mailbox_id=$2 and draft_revision=$3 returning draft_revision',[a.id,reservation.d.mailboxId,reservation.draftRevision]);if(cleared.rows.length===1)await log(c,a.id,'zoho_draft_cleared_after_acceptance','email',reservation.d.mailboxId);});}catch{/* Accepted delivery is independent of draft cleanup; retain on any uncertainty. */}}await transaction(async c=>{const a=await actor(c,r);if(!canAccessEmail(a)||a.id!==reservation.actorId)fail(403,'Owner session changed.');});return out({result,duplicate:false,rateNotice:gateway.state.message});
 }
 if(b.action==='zoho-attachment-list'||b.action==='zoho-attachment-download'||b.action==='zoho-attachment-save'){
  const action=b.action,save=action==='zoho-attachment-save',list=action==='zoho-attachment-list';
  const q=validateAttachmentQuery(b.query);if(!q||(list?q.attachmentId!==null:q.attachmentId===null)||Object.keys(b).sort().join(',')!==(save?'action,destination,query':'action,query'))fail(400,'Invalid attachment request.');
  const reservation=await transaction(async c=>{const a=await actor(c,r);if(!canAccessEmail(a)||!zohoAttachmentsEnabled()||(save&&(!canAccessDocuments(a)||!pilotEnabled()||!departmentEnabled())))fail(403,'Attachment access disabled or denied.');const m=(await c.query('select id,address from welmity_admin.email_mailboxes where id=$1 and active',[q.mailboxId])).rows[0];if(!m)fail(404,'Active mailbox not found.');const credential=(await credentialsFor(c,m)).read;if(!credential)fail(409,'Read credential not configured.');return {actorId:a.id,id:String(m.id),address:String(m.address),credential};});
  const gateway=zohoProviderGateway(r,reservation,true);
  let result:Awaited<ReturnType<typeof readZohoAttachment>>;try{result=await readZohoAttachment(reservation.address,reservation.credential,q,gateway.request);}catch{if(gateway.state.message)fail(429,gateway.state.message);fail(502,'Attachment unavailable or too large. Check the mailbox and refresh.');}
  await transaction(async c=>{const a=await actor(c,r);if(a.id!==reservation.actorId||!canAccessEmail(a)||!zohoAttachmentsEnabled()||(save&&(!canAccessDocuments(a)||!pilotEnabled()||!departmentEnabled())))fail(403,'Access changed.');if(!(await c.query('select 1 from welmity_admin.email_mailboxes where id=$1 and address=$2 and active',[reservation.id,reservation.address])).rowCount)fail(403,'Mailbox disabled.');});
  if(result.kind==='list')return out({rows:result.rows,rateNotice:gateway.state.message});
  if(!save){await transaction(async c=>{const a=await actor(c,r);if(a.id!==reservation.actorId||!canAccessEmail(a)||!zohoAttachmentsEnabled())fail(403,'Access changed.');await log(c,a.id,'zoho_attachment_downloaded','email',JSON.stringify({mailboxId:q.mailboxId,folder:q.folder,messageId:q.messageId,attachmentId:q.attachmentId}));});return new NextResponse(new Uint8Array(result.bytes),{headers:{'Content-Type':'application/octet-stream','Content-Disposition':'attachment','Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','X-Welmity-Attachment-Mime':result.verifiedMime??'application/octet-stream','Content-Security-Policy':"default-src 'none'; sandbox",'Referrer-Policy':'no-referrer','Vary':'Cookie'}});}
  const d=b.destination as Record<string,unknown>|undefined;if(!d||typeof d!=='object'||Array.isArray(d)||!['folderId,name,nonConfidential','folderId,name,nonConfidential,organization'].includes(Object.keys(d).sort().join(','))||d.nonConfidential!==true||typeof d.name!=='string'||typeof d.folderId!=='string'||!result.verifiedMime||attachmentMime(d.name)!==result.verifiedMime||d.name.slice(d.name.lastIndexOf('.')).toLowerCase()!==result.row.name.slice(result.row.name.lastIndexOf('.')).toLowerCase())fail(400,'Confirm non-confidential content and preserve the supported attachment extension.');
  let file:ReturnType<typeof validatePilotFile>;try{file=validatePilotFile({name:d.name,mime:result.verifiedMime,data:result.bytes.toString('base64'),folderId:d.folderId,nonConfidential:true,...('organization' in d?{organization:d.organization}:{})});}catch(e){fail(400,e instanceof Error?e.message:'Invalid destination.');}
  return await persistPilotUpload(r,reservation.actorId,file,{mailboxId:q.mailboxId,address:reservation.address,folder:q.folder,messageId:q.messageId,attachmentId:q.attachmentId!});
 }
 if(b.action==='zoho-read-status')return out(await transaction(async c=>{const a=await actor(c,r);if(!canAccessEmail(a))fail(403,'Owner access required.');if(Object.keys(b).length!==1)fail(400,'Invalid request.');const config=await ownerChannels(c,'read');const {rows}=await c.query(`select id,address,label from welmity_admin.email_mailboxes where active order by label,address limit 30`);const count=(await c.query(`select count(*)::int as n from welmity_admin.audit where module='email' and action='zoho_api_attempt' and created_at>=now()-interval '60 seconds'`)).rows[0].n;const mailboxes=rows.filter(m=>config.has(m.address));const enabled=zohoReadEnabled();const cacheScope=enabled?sha(JSON.stringify(['welmity-mail-memory-v1',a.id,r.cookies.get(cookieName)?.value,[...config],mailboxes.map(m=>[m.id,m.address])])):null;return {enabled,mailboxes,used:count,limit:30,cacheScope};}));
 if(b.action==='zoho-read-mail'){
  const reservation=await transaction(async c=>{const a=await actor(c,r);if(!canAccessEmail(a))fail(403,'Owner access required.');const q=validateZohoRead(b.query);if(!q||Object.keys(b).length!==2)fail(400,'Invalid read request.');if(!zohoReadEnabled())fail(403,'Live read access is disabled.');await c.query('select pg_advisory_xact_lock(784392637)');const m=(await c.query('select id,address from welmity_admin.email_mailboxes where id=$1 and active',[q.mailboxId])).rows[0];if(!m)fail(404,'Active mailbox not found.');const credential=(await credentialsFor(c,m)).read;if(!credential)fail(409,'Read credential not configured.');await log(c,a.id,'zoho_read_reserved','email',m.id);return {actorId:a.id,address:String(m.address),id:String(m.id),credential,q};});
  const gateway=zohoProviderGateway(r,reservation,true);
  const result=await readZohoMailbox(reservation.address,reservation.credential,reservation.q,gateway.request,true);
  await transaction(async c=>{const a=await actor(c,r);if(!canAccessEmail(a)||a.id!==reservation.actorId||!zohoReadEnabled())fail(403,'Access changed.');const stillActive=(await c.query('select 1 from welmity_admin.email_mailboxes where id=$1 and address=$2 and active',[reservation.id,reservation.address])).rowCount;if(!stillActive)fail(403,'Mailbox disabled.');await log(c,a.id,result.ok?'zoho_read_ok':'zoho_read_failed','email',reservation.id);});
  if(!result.ok&&gateway.state.message)fail(429,gateway.state.message);if(!result.ok)fail(502,result.reason==='primary_required'?'A verified primary mailbox is required. Aliases do not have separate inboxes.':result.reason==='folder_unavailable'?'The requested system folder could not be verified.':'Zoho read unavailable. Check read scopes, authorization and plan eligibility.');return out({...result,rateNotice:gateway.state.message});
 }
 if(b.action==='amity-knowledge-lookup'){await transaction(async c=>{const a=await actor(c,r);if(!canReadReport(a,'amity-knowledge')||!can(a,'amity-knowledge.lookup'))fail(403,'Knowledge lookup unavailable.');});const query=str(b.query,160);const kind=choice(b.kind,['all','disease','medication','ambiguous']);return out(await lookupKnowledge(query,kind));}
 if(b.action==='amity-public-control')return out(await transaction(async c=>{const a=await actor(c,r);if(!a.is_owner||a.must_change_password)fail(403,'Owner access required.');return {control:await getPublicControl(c)};}));
 if(b.action==='amity-public-save')return out(await transaction(async c=>{const a=await actor(c,r);if(!a.is_owner||a.must_change_password)fail(403,'Owner access required.');if(Object.keys(b).length!==3)fail(400,'Invalid public control.');const p=validatePublicControl({enabled:b.enabled,revision:b.revision});if(!p)fail(400,'Invalid public control.');const result=await savePublicControl(c,p);if(!result)fail(409,'Control changed. Read current state before trying again.');await log(c,a.id,p.enabled?'public_amity_enabled':'public_amity_disabled','amity-control',String(result.revision));return {control:result};}));
 if(b.action==='amity-performance-control-save')return out(await transaction(async c=>{const a=await actor(c,r);if(!a.is_owner||a.must_change_password)fail(403,'Owner access required.');if(Object.keys(b).length!==3)fail(400,'Invalid performance control.');const p=validatePublicControl({enabled:b.enabled,revision:b.revision});if(!p)fail(400,'Invalid performance control.');const result=await savePerformanceControl(c,p);if(!result)fail(409,'Control changed. Refresh before retrying.');await log(c,a.id,p.enabled?'public_performance_enabled':'public_performance_disabled','amity-control',String(result.revision));return {control:result};}));
 if(b.action==='amity-live-flag-save')return out(await transaction(async c=>{const a=await actor(c,r);if(!a.is_owner||a.must_change_password)fail(403,'Owner access required.');const p=validateLiveFlag(b.control);if(!p||Object.keys(b).length!==2)fail(400,'Invalid feature control.');const flags=await updateLiveFlag(c,p);if(!flags)fail(409,'Feature control changed. Refresh.');await log(c,a.id,'live_'+p.flag+(p.enabled?'_enabled':'_disabled'),'amity-control',String(flags.revision)+(p.flag==='enquiries'&&p.enabled?':owner-readiness-attested':''));return {flags};}));
 if(b.action==='amity-live-enquiry-save')fail(410,'Use Leads Workspace.');
 if(b.action==='amity-live-enquiry-delete')fail(410,'Use Leads Workspace.');
 if(b.action==='amity-live-enquiry-purge')fail(410,'Use Leads Workspace.');
 if(b.action==='amity-enterprise-save')return out(await transaction(async c=>{const a=await actor(c,r);if(!a.is_owner||a.must_change_password)fail(403,'Owner access required.');await liveLock(c);if(!await enterpriseEditable(c))fail(404,'Enterprise editing disabled.');if(Object.keys(b).length!==4||typeof b.revision!=='number'||!Number.isSafeInteger(b.revision)||b.revision<0||b.revision>500||!(b.restore===null||(typeof b.restore==='number'&&Number.isSafeInteger(b.restore)&&b.restore>=1&&b.restore<=500)))fail(400,'Invalid revision.');const config=b.restore===null?validateEnterprise(b.config):null;if(b.restore===null&&!config||b.restore!==null&&b.config!==null)fail(400,'Invalid enterprise configuration.');const result=await saveEnterprise(c,b.revision as number,config,b.restore as number|null);if(result.ok)await log(c,a.id,'enterprise_revision_saved','amity-enterprise',String(result.revision));return result;}));
 if(b.action==='amity-form-metric'){if(process.env.NODE_ENV!=='development'||process.env.AMITY_MANAGED_POLICY!=='true')fail(404,'Local conversion analytics disabled.');const p=validateFormMetric(b.metric);if(!p||Object.keys(b).length!==2)fail(400,'Invalid form metric.');return out(await transaction(async c=>{const a=await actor(c,r);if(!a.is_owner||a.must_change_password)fail(403,'Owner access required.');await recordAmityForm(c,p);return {ok:true};}));}
 if(b.action==='amity-analytics-event'){if(process.env.NODE_ENV!=='development'||process.env.AMITY_MANAGED_POLICY!=='true')fail(404,'Local analytics disabled.');const p=validateAnalytics(b.event);if(!p||Object.keys(b).length!==2)fail(400,'Invalid analytics event.');return out(await transaction(async c=>{const a=await actor(c,r);if(!a.is_owner||a.must_change_password)fail(403,'Owner access required.');await recordAmityAnalytics(c,p);return {ok:true};}));}
 if(b.action==='amity-lead-workflow-save')return out(await transaction(async c=>{const a=await actor(c,r);if(!a.is_owner||a.must_change_password)fail(403,'Owner access required.');if(process.env.NODE_ENV!=='development')fail(403,'Test workflow is local only.');const p=validatePipelineEdit(b.workflow);if(!p)fail(400,'Invalid workflow settings.');const result=await saveAmityTestLead(c,p);if(result==='missing')fail(404,'Test enquiry not found.');if(result==='conflict')fail(409,'Test enquiry changed.');if(result==='transition')fail(400,'Invalid stage transition.');await log(c,a.id,'test_lead_'+p.stage,'amity-leads',p.reference);return {ok:true};}));
 if(b.action==='amity-engagement-save'||b.action==='amity-personality-save')return out(await transaction(async c=>{
  await lock(c);const a=await actor(c,r),page=b.action==='amity-engagement-save'?'amity-engagement':'amity-personality';
  if(!canReadReport(a,page)||!can(a,page+'.configure'))fail(403,'Configuration permission required.');
  if(page==='amity-engagement'){const p=validateEngagement(b.engagement);if(!p)fail(400,'Invalid engagement settings.');await saveEngagement(c,p);await log(c,a.id,'engagement_saved',page,'approved engagement preferences');}
  else{const p=validatePersonality(b.personality);if(!p)fail(400,'Invalid personality.');await savePersonality(c,p);await log(c,a.id,'personality_saved',page,'communication preferences');}
  return {ok:true};
 }));
 if(b.action==='amity-policy-save')return out(await transaction(async c=>{const a=await actor(c,r);if(!a.is_owner||a.must_change_password)fail(403,'Owner access required.');const p=validatePolicy(b.policy);if(!p)fail(400,'Invalid AMITY policy.');await saveAmityPolicy(c,p);await log(c,a.id,'policy_saved','amity-control','daily AI limits');return {ok:true};}));
  if(b.action==='save'&&b.module==='roles')return out(await transaction(c=>businessAdmin(c,r,{...b,action:'business-admin',op:b.edit===true?'edit':'create',role:b.id})));
  if(b.action==='save')return out(await publicationSave(r,b.module,async c=>{await lock(c);const a=await actor(c,r,'other',b.module==='users'||b.module==='roles'?'write':undefined);if(a.must_change_password)fail(403,'Change your temporary password first.');
   if(b.module==='roles'&&b.edit===true){
    if(!a.is_owner||a.qa_account)fail(403,'Use business administration for role changes.');
   const expected=b.expectedRole as {name?:unknown;permissions?:unknown;assigned?:unknown;version?:unknown}|undefined;
   const role=(await c.query(`select r.name,r.permissions,${primaryVersion} version,(select count(*)::int from ${S}users u where u.role_id=r.id and not u.qa_account) assigned from ${S}roles r where r.id=$1 and not r.is_owner and not exists(select from ${S}users q where q.role_id=r.id and q.qa_account) for update of r`,[uuid(b.id)])).rows[0];
   if(!role||!expected||expected.version!==role.version||expected.name!==role.name||expected.assigned!==role.assigned||!Array.isArray(expected.permissions)||expected.permissions.some(p=>typeof p!=='string')||JSON.stringify([...expected.permissions].sort())!==JSON.stringify([...role.permissions].sort()))fail(409,'Role or primary assignments changed. Reopen the role and review its impact.');
  }
  const m=str(b.module,40);
  if(scopedRegister(m)){
   if(m==='hospitals'||m==='hospital-outreach'||m==='hospital-partnerships'||m==='hospital-agreements'||m==='hospital-documents')fail(409,'Use the Hospital Management workspace.');
   requirePermission(a,m,true);
   const policy=await emsPolicy(c,a);
   if(await policy.transition(m,b,fail)){
    await log(c,a.id,String(b.operation),m,String(b.slug??b.id));return {ok:true};
   }
   if(!a.is_owner)await policy.write(m,b,fail);
  }
  return mutate(c,a,m,b)}));fail(400,'Unknown operation.')}catch(e){return error(e)}}

import {ordinaryBusinessKey} from '../../../lib/admin/access-registry';
async function businessAdmin(c:PoolClient,r:NextRequest,b:Record<string,unknown>){
 // UPDATE RLS on sessions is trial-only. Lock the principal and role, then
 // recheck the bound session after any waits before returning or committing.
 const result=await reviewedAdministration(c,r,b);
 if(!(await c.query(`select 1 from welmity_admin.sessions where token_hash=current_setting('welmity.register_session',true) and expires_at>clock_timestamp()`)).rowCount)fail(401,'Session expired.');
 return result;
}
async function reviewedAdministration(c:PoolClient,r:NextRequest,b:Record<string,unknown>){
 await lock(c);
 const a=await actor(c,r,'other','write'),m=choice(b.module,['users','roles']),op=str(b.op,24);
  // businessAdmin has its own positive operation allow-list. Do not route this
  // through the legacy module writer check, which intentionally keeps ordinary
  // users/roles saves owner-only and would make delegated lifecycle grants
  // unreachable. Read access and the selected operation are still required.
  if(!adminRegisterPage(a,m)||!can(a,`${m}.read`))fail(403,'Administration read access required.');
 const appointed=!a.is_owner&&'administratorRevision' in a&&!!a.administratorRevision;
 if(a.qa_account||a.must_change_password||!a.is_owner&&!appointed&&(await employeeProjection(c,true))?.restricted)fail(403,'Protected administration scope.');
 if(!(await c.query(`select to_regclass('welmity_admin.business_role_scope') is not null ready`)).rows[0].ready)fail(503,'Business administration proposal not installed.');
  const granular=(await c.query("select to_regprocedure('welmity_admin.delegation_v1(uuid,text,uuid,boolean,boolean)') is not null ready")).rows[0]?.ready===true;
  const allowed:string[]=m==='users'
    ?['invite','rename','activate','suspend','deactivate','assign','rotate','revoke']
   :['create','duplicate','edit','archive',...(a.is_owner?['approve','remove','restore']:[])];
 const ops=allowed.filter(k=>can(a,m+'.'+k));
 if(granular&&a.is_owner&&m==='users')ops.push('appoint','withdraw');
  const cutover=(await c.query("select to_regprocedure('welmity_admin.rbac_save_v1(uuid,uuid,text,text[],text)') is not null and to_regprocedure('welmity_admin.rbac_ordinary_v1(text[],text[])') is not null ready")).rows[0]?.ready===true;
  if(!a.is_owner&&!cutover&&m==='roles')for(const k of ['create','edit','duplicate']){const i=ops.indexOf(k);if(i>=0)ops.splice(i,1)}
  const deliveryReady=process.env.NODE_ENV==='development'&&process.env.WELMITY_ADMIN_ORIGIN==='http://localhost:3000';
  if(!deliveryReady&&['invite','issue','reissue'].includes(op))fail(403,'Invitation delivery is disabled.');
  const invitation=m==='users'&&['invite','issue','reissue','cancel','status'].includes(op);
  if(op!=='inspect'&&!ops.includes(invitation?'invite':op))fail(403,'Administration permission required.');
 await c.query('select pg_advisory_xact_lock(28410,77)');
 const me=(await c.query(`select r.permissions,s.created_at>=clock_timestamp()-interval '10 minutes' fresh from welmity_admin.sessions s join welmity_admin.users u on u.id=s.user_id join welmity_admin.roles r on r.id=u.role_id where s.token_hash=current_setting('welmity.register_session',true) and s.expires_at>clock_timestamp() and u.id=$1 and u.active and not u.must_change_password and not u.qa_account and r.id=$2 and r.is_owner=$3 and ($3 or not exists(select from welmity_admin.staff_permission_terms where user_id=u.id and ($4::boolean is not true or ends_at is null or ends_at>statement_timestamp()) and not ($5::boolean and effect='deny' and starts_at<=statement_timestamp()))) for share of u,r`,[a.id,a.role_id,a.is_owner,granular,granular&&m==='roles'])).rows[0];
  if(me&&appointed)me.permissions=a.permissions;
  else if(me&&!a.is_owner)me.permissions=me.permissions.filter((k:string)=>a.permissions.includes(k));
  if(!me||!a.is_owner&&(!me.permissions.includes(m+'.read')||op!=='inspect'&&!me.permissions.includes(m+'.'+(invitation?'invite':op))))fail(403,'Authority changed.');
  const explicitDelegate=!a.is_owner&&me.permissions.includes('pages.explicit');
  if(!a.is_owner&&(m==='roles'||explicitDelegate||invitation||op==='assign')&&!(await c.query(`select 1 from welmity_admin.business_role_scope b where b.role_id=$1 and b.approved and not b.archived and not exists(select from welmity_admin.users q where q.role_id=b.role_id and q.qa_account)`,[a.role_id])).rowCount)fail(403,'An active, eligible administrator role is required.');
  if(explicitDelegate&&!me.permissions.includes(`page:administration/${m}.open`))fail(403,'Administration page not assigned.');
  if(explicitDelegate&&m==='users'&&!cutover&&ops.includes('invite')){
   if(invitation)fail(403,'Page-scoped invitations require the updated invitation policy.');
   ops.splice(ops.indexOf('invite'),1);
  }
 // Migration 152 accepts only the legacy subset. Never delegate identity or release authority.
  const ordinaryActions=new Set(['read','write','verify','publish','view_assigned','view_all','assign','reassign','update','followups','notes','convert','reports','audit','settings',...(granular?['stage','close','review','history_assignments','phone','email','selected','create','edit','detail','financial','activate','archive','history','unpublish','link','follow-up']:[])]);
  const ordinary=a.is_owner?assignable:assignable.filter(k=>{
   if(granular)return ordinaryBusinessKey(k)&&can(a,k)&&me.permissions.includes(k)&&(!k.startsWith('page:')||explicitDelegate);
   if(explicitDelegate&&(k==='pages.explicit'||/^page:(hospitals|doctors|treatments|patients|referrals|pricing|website|governance|amity-ai|leads)\//.test(k)||k==='page:contact-directory/directory-business.open'))return can(a,k)&&me.permissions.includes(k);
   const [resource,action]=k.split('.');
   if(granular&&['leads.create','leads.contact','leads.call','leads.archive','leads.bulk_assign','leads.export'].includes(k))return can(a,k)&&me.permissions.includes(k);
    if(!scopedRegister(resource)&&!['read','write','verify','publish','view_assigned','view_all','assign','reassign','update','followups','notes','convert','reports','audit','settings'].includes(action)&&!['leads.phone','leads.email'].includes(k))return false;
   if(!resource||!action||!ordinaryActions.has(action)||resource.startsWith('page:')||resource.startsWith('staff_')||resource.startsWith('campaign_ops')||resource.startsWith('whatsapp-')||resource.startsWith('email-')||resource.startsWith('document_ops')||resource.startsWith('org_')||['users','roles','portal-accounts','account','pages'].includes(resource))return false;
   return can(a,k)&&me.permissions.includes(k);
  });
  const directory=(await c.query(`select r.id,r.name,r.permissions,s.approved,s.archived,s.version,coalesce((to_jsonb(s)->>'role_reads')::boolean,false) role_reads,coalesce((to_jsonb(s)->>'catalog_defaults')::boolean,false) catalog_defaults,r.xmin::text revision,(select count(*)::int from welmity_admin.users u where u.role_id=r.id) assigned_count,exists(select from welmity_admin.users u where u.role_id=r.id) occupied from welmity_admin.roles r left join welmity_admin.business_role_scope s on s.role_id=r.id where not r.is_owner and r.id<>$1 and not exists(select from welmity_admin.users q where q.role_id=r.id and q.qa_account) order by r.name for share of r`,[a.role_id])).rows;
  const protectedRoles=new Set<string>(granular&&!a.is_owner?(await c.query(`select distinct u.role_id from welmity_admin.users u join welmity_admin.delegation_directory_v1() d on d.employee=u.id where d.appointed`)).rows.map(r=>r.role_id):[]);
  const roles=directory.filter(x=>{
   if(a.is_owner)return true;
   if(!x.approved||x.archived||protectedRoles.has(x.id)||(!appointed||m!=='roles')&&(x.catalog_defaults||x.role_reads)||!x.permissions.every((p:string)=>ordinary.includes(p)))return false;
   const legacyReview=appointed&&m==='roles'&&ordinary.length===assignable.filter(ordinaryBusinessKey).length;
   if(!legacyReview&&explicitDelegate&&x.permissions.length&&!x.permissions.includes('pages.explicit'))return false;
   const targetGrants=new Set<string>(x.permissions);
   if(!legacyReview&&Object.keys(emsAreas).some(m=>me.permissions.includes(m+'.selected')&&targetGrants.has(m+'.read')&&!targetGrants.has(m+'.selected')))return false;
   if(!legacyReview&&targetGrants.has('page:document-management/documents-registry.open')&&!targetGrants.has('document_ops.explicit'))return false;
   if(x.permissions.some((k:string)=>roleDependencies(k,targetGrants).some(d=>!targetGrants.has(d))))return false;
   return true;
  });
 const people=m==='users'?(await c.query(`select u.id,u.display_name name,u.role_id,u.active,u.inactive_reason,u.xmin::text revision,
   u.role_id=any($3::uuid[]) and not exists(select from welmity_admin.staff_permission_terms t where t.user_id=u.id and (not $5::boolean or t.ends_at is null or t.ends_at>statement_timestamp())) invitation_eligible
   from welmity_admin.users u where u.id<>$1 and not u.qa_account and u.role_id=any($2::uuid[])
   and ($4::boolean or not exists(select from welmity_admin.staff_permission_terms t where t.user_id=u.id and (not $5::boolean or t.ends_at is null or t.ends_at>statement_timestamp()))) order by u.display_name,u.id`,
   [a.id,roles.map(x=>x.id),roles.filter(x=>x.approved&&!x.archived).map(x=>x.id),a.is_owner,granular])).rows:[];
  if(granular&&m==='users'){
   const states=(await c.query('select * from welmity_admin.delegation_directory_v1()')).rows;
   for(let n=people.length-1;n>=0;n--){
    const state=states.find(x=>x.employee===people[n].id);
    if(!a.is_owner&&state?.appointed)people.splice(n,1);
    else if(a.is_owner)Object.assign(people[n],{appointed:state?.appointed===true,appointmentRevision:state?.revision??null});
   }
  }
  if(a.is_owner&&m==='roles'){
   const limits=(await c.query(`select u.role_id,u.display_name,t.permission,t.ends_at from welmity_admin.staff_permission_terms t join welmity_admin.users u on u.id=t.user_id where t.effect='deny' and (t.ends_at is null or t.ends_at>clock_timestamp()) order by u.id,t.permission`)).rows;
   for(const x of directory)x.limits=limits.filter(l=>l.role_id===x.id);
  }
  const version=sha(JSON.stringify([a.id,a.role_id,a.is_owner,'administratorRevision' in a?a.administratorRevision:null,a.is_owner?null:me.permissions,cutover,granular,ops,ordinary,roles,people]));
  const invitationReady=m==='users'&&ops.includes('invite')&&(await c.query(`select to_regprocedure('welmity_admin.staff_invitation_manage(text,uuid,uuid,text,timestamptz)') is not null and to_regprocedure('welmity_admin.staff_invitation_delivery(uuid,text,boolean)') is not null and to_regprocedure('welmity_admin.staff_invitation_complete(text,text,text)') is not null ready`)).rows[0]?.ready===true;
  if(invitation&&(!invitationReady||!(await c.query(`select to_regprocedure('welmity_admin.staff_invitation_valid(text,text)') is not null and exists(select from pg_trigger where tgrelid='welmity_admin.users'::regclass and tgname='staff_invitation_boundary' and tgenabled in ('O','A') and tgfoid=to_regprocedure('welmity_admin.staff_invitation_guard()')) ready`)).rows[0]?.ready))fail(503,'Invitation proposal unavailable.');
  if(op==='status'&&invitation){
   if(b.version!==version)fail(409,'Refresh the staff register.');
   const rows=(await c.query(`select v from unnest($1::uuid[]) p(id) cross join lateral welmity_admin.staff_invitation_manage('status',p.id,null,null,null) v where v is not null`,[people.filter(p=>p.invitation_eligible).map(p=>p.id)])).rows.map(x=>x.v);
   return {rows};
  }
 if(op==='inspect')return {version,ops,cutover,invitationReady,deliveryReady,roles:(m==='roles'&&a.is_owner?directory:roles).map(x=>({...x,manageable:roles.includes(x),editAssigned:appointed&&m==='roles',permissions:m==='roles'?x.permissions:[]})),people,ordinary:m==='roles'?ordinary:[]};
 if(!me.fresh||b.confirm!==true||b.version!==version)fail(409,'Sign in again or refresh the reviewed scope.');
 const role=roles.find(x=>x.id===b.role),person=people.find(x=>x.id===b.employee);
 if(m==='users'&&(op==='appoint'||op==='withdraw')){
  if(!granular||!a.is_owner||!person||person.id===a.id||person.revision!==b.revision||person.appointmentRevision!==b.appointmentRevision||person.appointed===(op==='appoint'))fail(409,'Review the employee and Administrator status again.');
  await c.query('select welmity_admin.delegation_v1($1,$2,$3,$4,$5)',[person.id,person.revision,person.appointmentRevision,op==='appoint',b.confirm]);
  return {ok:true};
 }
 let target:string;
  if(m==='roles'){
  if(op!=='create'&&!role)fail(403,'Role not available.');
  if(['approve','archive','remove','restore'].includes(op)){
   await c.query('select welmity_admin.business_role_change($1,$2,$3)',[role.id,role.version,op]);return {ok:true};
  }
   const submitted:string[]=op==='duplicate'?role.permissions:Array.isArray(b.permissions)&&b.permissions.every((p:unknown):p is string=>typeof p==='string')?[...new Set<string>(b.permissions)]:fail(400,'Choose permissions.');
   if(explicitDelegate&&!submitted.includes('pages.explicit')){
    if(op==='duplicate'&&submitted.length)fail(403,'Cannot duplicate a broader role.');
    if(op==='duplicate')submitted.push('pages.explicit');else submitted.unshift('pages.explicit');
   }
   if(submitted.includes('cases.update')&&(op!=='edit'||!role.permissions.includes('cases.update')))fail(400,'Select stage, review and closure individually instead of legacy case updates.');
   const grants=op==='duplicate'?submitted:selection(submitted,submitted.filter(k=>op!=='edit'||!role.permissions.includes(k)),true);
   if(op==='edit'&&grants.some(k=>role.permissions.includes(k)&&!submitted.includes(k)))fail(409,'A removed permission is still required. Review the selected actions.');
   if(op==='create'&&Array.isArray(b.permissions)===false)fail(400,'Choose permissions.');
  const selected=new Set(grants),prior=new Set<string>(op==='edit'?role.permissions:[]);
  if(!a.is_owner&&selected.has('page:document-management/documents-registry.open')&&!selected.has('document_ops.explicit'))fail(403,'Select the permitted document operations.');
  for(const m of Object.keys(emsAreas)){
   if(prior.has(m+'.selected')&&selected.has(m+'.read')&&!selected.has(m+'.selected'))fail(409,'Keep the operation limit or revoke the entire register.');
   if(!a.is_owner&&me.permissions.includes(m+'.selected')&&selected.has(m+'.read')&&!selected.has(m+'.selected'))fail(403,'A delegated register must retain its operation limit.');
  }
  const retained=(k:string)=>a.is_owner&&op==='edit'&&prior.has(k)&&!ordinary.includes(k);
  if(!granular&&grants.some(k=>!prior.has(k)&&(k==='whatsapp-live-contacts.phone'||/^whatsapp-inbox\.(unsaved|status|archive|reopen|recycle|bin|restore)$/.test(k))))fail(409,'WhatsApp authorization is not installed.');
  for(const marker of ['pages.explicit','document_ops.explicit'])if(prior.has(marker)&&!selected.has(marker))fail(409,'Keep explicit access limits when editing a role.');
  if(grants.some(k=>k.startsWith('org_')&&!prior.has(k))&&!await orgInstalled(c))fail(409,'Organization authorization is not installed. No role changes were saved.');
  if(!granular&&grants.some(k=>!prior.has(k)&&['whatsapp-inbox.phone','whatsapp-inbox.pin','whatsapp-inbox.star','whatsapp-inbox.notifications','whatsapp-inbox.read_status','whatsapp-inbox.forward','cases.history_assignments','cases.stage','cases.review','cases.close'].includes(k)))fail(409,'Install the reviewed granular authorization policy before enabling these actions.');
  if(selected.has('whatsapp-inbox.send')&&!prior.has('whatsapp-inbox.send')&&!granular)fail(409,'The reviewed messaging authorization update is required.');
  if(selected.has('cases.update')&&['cases.stage','cases.close','cases.review'].some(k=>selected.has(k)))fail(400,'Remove legacy case updates before selecting individual case actions.');
  if([...prior].some(k=>!registeredIds.includes(k)&&!selected.has(k))||grants.some(k=>!retained(k)&&(!ordinary.includes(k)||dependencies(k).some(d=>!selected.has(d)&&!(a.is_owner&&prior.has(k)&&!prior.has(d)))))||role?.archived)fail(403,'A permission is unavailable, missing prerequisites or the role is archived.');
  if(op!=='duplicate'&&grants.some(k=>!submitted.includes(k)&&['leads.view_assigned','leads.view_all','cases.view_assigned','cases.view_all','whatsapp-inbox.assigned','whatsapp-inbox.all'].includes(k)))fail(400,'Choose record access before saving.');
  // Preserve existing narrowed grants without auto-expanding a legacy role on rename.
  if(op!=='duplicate'&&grants.some(k=>roleDependencies(k,selected).some(d=>!selected.has(d)&&(!prior.has(k)||prior.has(d)||!roleDependencies(k,prior).includes(d)))))fail(400,'Review the missing page or record scope in Effective access before saving.');
   if(!a.is_owner&&grants.some(k=>roleDependencies(k,selected).some(d=>!selected.has(d))))fail(403,'Select the required page and record scope.');
  const name=str(b.name,80,2);
  if(a.is_owner&&op!=='duplicate'){
   const hasRead=grants.some(k=>['whatsapp-live-contacts.view','whatsapp-inbox.assigned','whatsapp-inbox.all'].includes(k));
   if((b.reviewReads===true||b.adoptCatalog===true)&&!cutover)fail(409,'Refresh the role before saving.');
   if(b.reviewReads===true&&!hasRead||b.adoptCatalog===true&&!grants.some(k=>['hospitals.read','doctors.read','treatments.read','cms.read','media.read','seo.read'].includes(k)))fail(400,'Select the records to enable.');
   if(op==='edit'&&role.approved&&name===role.name&&grants.length===prior.size&&grants.every(k=>prior.has(k))){
    if(b.reviewReads===true||b.adoptCatalog===true)await c.query('select welmity_admin.rbac_adopt_v1($1,$2,$3)',[role.id,b.reviewReads===true,b.adoptCatalog===true]);
    return {ok:true,id:role.id};
   }
  }
   if(!a.is_owner){
    if(!cutover||op==='edit'&&(!role.approved||role.occupied&&!appointed))fail(403,'This role cannot be changed under your current authority.');
    target=(await c.query('select welmity_admin.rbac_save_v1($1,$2,$3,$4,$5) id',[role?.id??null,role?.version??null,name,grants,op])).rows[0]?.id;
    if(!target)fail(409,'Role changed. Review the current role.');
   }else if(op==='edit'){
   target=role.id;
   await c.query('update welmity_admin.roles set name=$2,permissions=$3 where id=$1',[target,name,grants]);
   }else{
    target=(await c.query('insert into welmity_admin.roles(name,permissions) values($1,$2) returning id',[name,grants])).rows[0].id;
    // Only the role initializer trigger can create the unapproved scope.
    if(!(await c.query('select 1 from welmity_admin.business_role_scope where role_id=$1 and not approved and not archived',[target])).rowCount)fail(503,'Role initialization unavailable.');
   }
  await c.query(`insert into welmity_admin.audit(actor_id,module,action,target,access_change) values($1,'roles',$2,$3,$4)`,[a.id,'business_'+op,target,JSON.stringify({added:grants.filter(k=>op!=='edit'||!role.permissions.includes(k)),removed:op==='edit'?role.permissions.filter((k:string)=>!grants.includes(k)):[]})]);
  if(a.is_owner){
   // The save trigger rotates the version. Never reuse the pre-edit approval token.
   const scope=(await c.query('select version from welmity_admin.business_role_scope where role_id=$1 and not approved and not archived',[target])).rows[0];
   if(!scope?.version)fail(409,'The saved role scope is unavailable. Refresh the register.');
   await c.query("select welmity_admin.business_role_change($1,$2,'approve')",[target,scope.version]);
   if(cutover&&op!=='duplicate'&&(b.reviewReads===true||b.adoptCatalog===true))await c.query('select welmity_admin.rbac_adopt_v1($1,$2,$3)',[target,b.reviewReads===true,b.adoptCatalog===true]);
   if(!(await c.query('select 1 from welmity_admin.business_role_scope where role_id=$1 and approved and not archived',[target])).rowCount)fail(409,'Approval did not complete.');
  }
  return {ok:true,id:target};
 }
  if((op==='invite'||op==='assign')&&(!role||role.archived||((op==='invite'||!a.is_owner)&&!role.approved)))fail(403,'Select an eligible, active role.');
  if(op==='invite'){
   const name=str(b.name??b.display_name,100),em=email(b.email);
   if(Object.hasOwn(b,'qa_account')||Object.hasOwn(b,'password')||Object.hasOwn(b,'username')||Object.hasOwn(b,'mobile_e164'))fail(403,'Delegated invitations cannot set protected identity or credentials.');
   if((await c.query(`select 1 from ${S}users where lower(email)=lower($1)`,[em])).rowCount)fail(409,'An employee with that email already exists.');
   // Never accept a delegated password or serialize the post-commit delivery payload.
    const temporary=await hashPassword('Aa1!'+token());
   target=(await c.query(`insert into ${S}users(display_name,email,role_id,active,password_hash,must_change_password,qa_account,qa_mfa_exempt,qa_status,inactive_reason) values($1,$2,$3,false,$4,true,false,false,'not_qa','invited') returning id`,[name,em,role.id,temporary])).rows[0].id;
   await log(c,a.id,'business_invite','users',target);
    return prepareInvitation(c,'issue',target,null);
  }else{
  if(!person||invitation&&!person.invitation_eligible)fail(403,'Employee not eligible.');target=person.id;
  if(person.appointed&&!['revoke','rename'].includes(op))fail(409,'Withdraw Administrator before changing the employee lifecycle or role.');
  if(!(await c.query('select from welmity_admin.users where id=$1 and xmin::text=$2 and not qa_account for update',[target,person.revision])).rowCount)fail(409,'Employee changed.');
  if(invitation){
   if(person.active||person.inactive_reason!=='invited')fail(409,'Account no longer invited.');
   return prepareInvitation(c,op,target,op==='issue'?null:uuid(b.id));
  }
  if(person.inactive_reason==='invited'&&op!=='revoke')fail(409,'Complete the invitation first.');
  if(op==='rename')await c.query('update welmity_admin.users set display_name=$2 where id=$1',[target,str(b.name,100)]);
  else if(op==='assign')await c.query('update welmity_admin.users set role_id=$2 where id=$1',[target,role.id]);
  else if(op==='rotate')await c.query('update welmity_admin.users set must_change_password=true where id=$1',[target]);
  else if(op!=='revoke'){
   if(op==='activate'?person.active||person.inactive_reason!=='suspended':!person.active)fail(409,'Not an eligible lifecycle transition.');
   await c.query('update welmity_admin.users set active=$2,inactive_reason=$3 where id=$1',[target,op==='activate',op==='activate'?null:op==='suspend'?'suspended':'deactivated']);
  }
  if(op!=='rename'&&op!=='assign')await c.query('delete from welmity_admin.sessions where user_id=$1',[target]);
 }
 await log(c,a.id,'business_'+op,m,target);return {ok:true};
}

async function prepareInvitation(c:PoolClient,op:string,id:string,prior:string|null){
 const secret=token(),expires=new Date(Date.now()+72*3600000).toISOString();
 const value=(await c.query('select welmity_admin.staff_invitation_manage($1,$2,$3,$4,$5) v',[op,id,prior,sha(secret),expires])).rows[0]?.v;
 if(!value)fail(409,'Invitation changed. Refresh the staff register.');
 if(op==='cancel')return {ok:true};
 if(typeof value.email!=='string')fail(503,'Invitation unavailable.');
 return {dispatch:{address:value.email as string,secret,expires,id}};
}

// G9C.3A: subfolder create/upload use a distinct authorization path. Registered, single-level folders only.
async function delegatedSubfolderWriteScope(c:PoolClient,a:Actor){
 if(!delegatedSubfolderWriteEnabled()||!organizationEnabled())return null;
 const scope=await delegatedDocumentWriteScope(c,a);if(!scope)return null;
 const folders=scope.folders.filter(f=>f.upload).map(f=>({id:f.id,name:f.name,categories:rootAccess(a,f.id)&&driveCan(a,'subfolder-create')?organizationCategories(f.id):[]}));
 if(!folders.length)return null;return {revision:scope.revision,folders};
}
async function authorizeSubfolderWrite(c:PoolClient,r:NextRequest,revision:number,department:string,subfolder?:string,expectedActor?:string){
 const a=await actor(c,r),scope=await delegatedSubfolderWriteScope(c,a);
 if(!scope||expectedActor!==undefined&&a.id!==expectedActor||!scope.folders.some(f=>f.id===department))fail(403,'Subfolder write access denied.');
 if(scope.revision!==revision)fail(409,'Policy changed. Refresh.');
 if(subfolder===undefined){if(!rootAccess(a,department))fail(403,'Department creation denied.');return {a,folder:null};}
 const row=(await c.query("select drive_id,department_id,folder_name from welmity_admin.drive_folder_registry where department_id=$1 and drive_id=$2 and welmity_admin.drive_resource_allowed(department_id,drive_id,null) and welmity_admin.drive_subfolder_operation_allowed(department_id,drive_id,folder_name,'upload')",[department,subfolder])).rows[0];
 if(!row)fail(403,'Destination unavailable or restricted.');
 return {a,folder:{id:String(row.drive_id),name:String(row.folder_name),department:String(row.department_id)}};
}
async function delegatedSubfolderWriteList(r:NextRequest){return out(await transaction(async c=>{
 const a=await actor(c,r),scope=await delegatedSubfolderWriteScope(c,a);if(!scope)fail(403,'Subfolder write unavailable.');
 const folders=(await c.query("select drive_id as id,department_id as department,folder_name as name from welmity_admin.drive_folder_registry where department_id=any($1::text[]) and welmity_admin.drive_resource_allowed(department_id,drive_id,null) and welmity_admin.drive_subfolder_operation_allowed(department_id,drive_id,folder_name,'upload') order by department_id,folder_name limit 1001",[scope.folders.map(f=>f.id)])).rows;
 if(folders.length>1000)fail(409,'Too many destinations. Ask the owner to review.');
 const again=await actor(c,r),fresh=await delegatedSubfolderWriteScope(c,again);if(again.id!==a.id||!fresh||fresh.revision!==scope.revision||JSON.stringify(fresh.folders)!==JSON.stringify(scope.folders))fail(403,'Access changed. Refresh.');
 return {...scope,subfolders:folders};
}));}
async function delegatedSubfolderCreate(r:NextRequest,b:Record<string,unknown>){
 const q=delegatedSubfolderCreateRequest(b);if(!q)fail(400,'Invalid or unconfirmed folder request.');
 const owner=await transaction(async c=>{const {a}=await authorizeSubfolderWrite(c,r,q.policyRevision,q.folderId);return a.id;});
 const name=validated(()=>organizationName(q.folderId,q.organization));
 let token:string,candidate:string;try{token=await pilotToken();candidate=await reserveDriveId(token,fetch,q.folderId);}catch{fail(502,'Folder reservation unavailable.');}
 // Commit an ID before provider creation. Existing names never grant access or create a second folder.
 const reserved=await transaction(async c=>{await c.query('select pg_advisory_xact_lock(61702842)');await authorizeSubfolderWrite(c,r,q.policyRevision,q.folderId,undefined,owner);
  const result=await c.query('insert into welmity_admin.drive_folder_registry(department_id,folder_name,drive_id,created_by) values($1,$2,$3,$4) on conflict(department_id,folder_name) do nothing returning drive_id',[q.folderId,name,candidate,owner]);
  if(!result.rowCount)fail(409,'Folder name unavailable. Select an authorized existing folder or ask the owner to review.');
  await authorizeSubfolderWrite(c,r,q.policyRevision,q.folderId,candidate,owner);await log(c,owner,'drive_delegated_subfolder_reserved','document-management',candidate);return candidate;
 });documentSnapshotCache.invalidate();
 const ready=await transaction(async c=>{await c.query('select pg_advisory_xact_lock(61702842)');const {folder}=await authorizeSubfolderWrite(c,r,q.policyRevision,q.folderId,reserved,owner);if(!folder||folder.name!==name)fail(409,'Folder reservation changed. Ask the owner to review.');
  let verified=false;try{verified=await ensureOrganizationFolder(token,q.folderId,name,reserved)===reserved;}catch{}
  await log(c,owner,verified?'drive_delegated_subfolder_verified':'drive_delegated_subfolder_uncertain','document-management',reserved);return verified;
 });documentSnapshotCache.invalidate();
 await transaction(async c=>{await authorizeSubfolderWrite(c,r,q.policyRevision,q.folderId,reserved,owner);});return out({status:ready?'ready':'uncertain'},ready?201:202);
}
async function delegatedSubfolderUpload(r:NextRequest){
 if(!r.headers.get('content-type')?.startsWith('application/json'))fail(415,'JSON required.');
 await transaction(async c=>{const a=await actor(c,r);if(!await delegatedSubfolderWriteScope(c,a))fail(403,'Subfolder upload unavailable.');});
 let raw:unknown;try{raw=JSON.parse((await readLimited(r,3*1024*1024)).toString('utf8'));}catch{fail(400,'Invalid or oversized upload.');}
 const q=delegatedSubfolderUploadRequest(raw);if(!q)fail(400,'Invalid or unconfirmed upload.');
 let file:ReturnType<typeof validatePilotFile>;try{file=validatePilotFile(q.file);}catch{fail(400,'Only approved non-confidential PDF, PNG or JPEG up to 2 MiB.');}
 const source=await transaction(async c=>{const {a,folder}=await authorizeSubfolderWrite(c,r,q.policyRevision,file.folderId,q.subfolderId);if(!folder)fail(403,'Destination unavailable.');return {owner:a.id,folder};});
 file.subfolderId=source.folder.id;file.subfolderName=source.folder.name;
 let token:string,driveId:string;try{token=await pilotToken();driveId=await reserveDriveId(token,fetch,file.folderId);}catch{fail(502,'Storage unavailable.');}
 const id=driveRegistryUUID();const authorize=async(c:PoolClient)=>{const {folder}=await authorizeSubfolderWrite(c,r,q.policyRevision,file.folderId,q.subfolderId,source.owner);if(!folder||folder.name!==file.subfolderName||folder.id!==file.subfolderId)fail(409,'Destination changed.');};
 await transaction(async c=>{await c.query('select pg_advisory_xact_lock(61702842)');await authorize(c);await c.query('select pg_advisory_xact_lock(61702831)');
  if((await c.query('select 1 from welmity_admin.drive_document_registry where sha256=$1 union all select 1 from welmity_admin.drive_document_versions where sha256=$1 limit 1',[file.sha])).rowCount)fail(409,'Upload could not be reserved. Ask the owner to review.');
  const inserted=await c.query('insert into welmity_admin.drive_document_registry(id,drive_id,name,mime,sha256,size_bytes,created_by,folder_id,subfolder_id,subfolder_name) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) on conflict(sha256) where copy_of is null do nothing returning id',[id,driveId,file.name,file.mime,file.sha,file.bytes.length,source.owner,file.folderId,file.subfolderId,file.subfolderName]);if(!inserted.rowCount)fail(409,'Upload could not be reserved. Ask the owner to review.');await log(c,source.owner,'drive_delegated_subfolder_upload_reserved','document-management',id);
 });documentSnapshotCache.invalidate();
 const ready=await transaction(async c=>{await c.query('select pg_advisory_xact_lock(61702842)');await authorize(c);
  const row=(await c.query("select id,drive_id,name,mime,sha256,size_bytes,folder_id,subfolder_id,subfolder_name from welmity_admin.drive_document_registry where id=$1 and status='pending' and created_by=$2 and folder_id=$3 and subfolder_id=$4 and welmity_admin.drive_subfolder_operation_allowed(folder_id,subfolder_id,subfolder_name,'upload') for update nowait",[id,source.owner,file.folderId,file.subfolderId])).rows[0];
  if(!row||row.drive_id!==driveId||row.name!==file.name||row.sha256!==file.sha||row.mime!==file.mime||Number(row.size_bytes)!==file.bytes.length||row.subfolder_id!==file.subfolderId||row.subfolder_name!==file.subfolderName)fail(409,'Reservation changed. Ask the owner to review.');
  await authorize(c);let verified=false;try{await writePilot(token,driveId,file);await verifyNamedRegistered(token,row);verified=true;}catch{}
  const changed=await c.query("update welmity_admin.drive_document_registry set status=$2,updated_at=now() where id=$1 and welmity_admin.drive_subfolder_operation_allowed(folder_id,subfolder_id,subfolder_name,'upload') returning id",[id,verified?'ready':'uncertain']);if(!changed.rowCount)fail(409,'Upload outcome requires owner review.');await log(c,source.owner,verified?'drive_delegated_subfolder_upload_verified':'drive_delegated_subfolder_upload_uncertain','document-management',id);return verified;
 });documentSnapshotCache.invalidate();await transaction(authorize);return out({id,status:ready?'ready':'uncertain'},ready?201:202);
}

// G9C.3B: registered subfolder transfers, separate from existing root-only transfer routes.
type SubfolderTransferRequest=NonNullable<ReturnType<typeof delegatedSubfolderTransferRequest>>;
type SubfolderTransferLocation={folder_id:string;subfolder_id:string|null;subfolder_name:string|null};
async function subfolderTransferScope(c:PoolClient,r:NextRequest,operation:'move'|'copy',revision?:number,expectedActor?:string){
 const a=await actor(c,r);if(!delegatedSubfolderTransferEnabled()||!organizationEnabled())fail(403,'Subfolder transfer unavailable.');
 if(!driveCan(a,'subfolder-'+operation))fail(403,'Transfer operation unavailable.');
 const scope=await delegatedDocumentTransferScope(c,a);if(!scope||expectedActor!==undefined&&a.id!==expectedActor)fail(403,'Subfolder transfer access denied.');if(revision!==undefined&&scope.revision!==revision)fail(409,'Policy changed. Refresh.');
 // Scope authenticates and sets the reader GUC; v2 permits explicit operation-specific SQL guards.
 await c.query("select set_config('welmity.drive_subfolder_context','v2',true)");
 return {a,revision:scope.revision,sources:scope.folders.filter(f=>f[operation]).map(f=>f.id),destinations:scope.folders.filter(f=>f[operation])};
}
const sameTransferLocation=(a:SubfolderTransferLocation,b:SubfolderTransferLocation)=>a.folder_id===b.folder_id&&a.subfolder_id===b.subfolder_id&&a.subfolder_name===b.subfolder_name;
async function subfolderTransferDestination(c:PoolClient,q:SubfolderTransferRequest,scope:Awaited<ReturnType<typeof subfolderTransferScope>>):Promise<SubfolderTransferLocation>{
 if(!scope.destinations.some(f=>f.id===q.targetFolder))fail(403,'Destination unavailable.');
 if(q.targetSubfolder===null){if(!rootAccess(scope.a,q.targetFolder))fail(403,'Department destination denied.');return {folder_id:q.targetFolder,subfolder_id:null,subfolder_name:null};}
 const row=(await c.query("select drive_id,folder_name from welmity_admin.drive_folder_registry where department_id=$1 and drive_id=$2 and welmity_admin.drive_resource_allowed(department_id,drive_id,null) and welmity_admin.drive_subfolder_operation_allowed(department_id,drive_id,folder_name,$3) and welmity_admin.drive_subfolder_operation_allowed(department_id,drive_id,folder_name,'upload')",[q.targetFolder,q.targetSubfolder,q.operation])).rows[0];
 if(!row)fail(403,'Destination unavailable.');return {folder_id:q.targetFolder,subfolder_id:String(row.drive_id),subfolder_name:String(row.folder_name)};
}
async function subfolderTransferLookup(c:PoolClient,r:NextRequest,q:SubfolderTransferRequest,expectedActor?:string,locked=false){
 const scope=await subfolderTransferScope(c,r,q.operation,q.policyRevision,expectedActor);const destination=await subfolderTransferDestination(c,q,scope);
 const row=(await c.query("select id,drive_id,name,mime,sha256,size_bytes,status,folder_id,subfolder_id,subfolder_name,version_no from welmity_admin.drive_document_registry where id=$1 and folder_id=any($2::text[]) and status='ready' and welmity_admin.drive_subfolder_operation_allowed(folder_id,subfolder_id,subfolder_name,$3)"+(locked?' for update nowait':''),[q.id,scope.sources,q.operation])).rows[0];
 if(!row||driveMailRevision(row)!==q.revision)fail(409,'Source unavailable or changed. Refresh.');
 if((row.subfolder_id===null&&destination.subfolder_id===null)||sameTransferLocation(row,destination))fail(400,'Choose a different location involving a registered subfolder.');
 if(q.operation==='move'&&(Number(row.version_no)!==1||(await c.query('select 1 from welmity_admin.drive_document_versions where document_id=$1 limit 1',[q.id])).rowCount))fail(409,'Files with version history must be managed by the owner.');
 return {a:scope.a,row,destination};
}
async function subfolderTransferList(r:NextRequest,b:Record<string,unknown>){
 if(Object.keys(b).sort().join(',')!=='action,operation'||b.operation!=='move'&&b.operation!=='copy')fail(400,'Invalid transfer scope.');const operation=b.operation;
 return out(await transaction(async c=>{const scope=await subfolderTransferScope(c,r,operation);
 const rows=(await c.query("select id,name,mime,size_bytes,sha256,folder_id,subfolder_id,subfolder_name,version_no,status,drive_id from welmity_admin.drive_document_registry where status='ready' and folder_id=any($1::text[]) and welmity_admin.drive_subfolder_operation_allowed(folder_id,subfolder_id,subfolder_name,$2) order by name,id limit 201",[scope.sources,operation])).rows;
 const folders=(await c.query("select department_id as department,drive_id as id,folder_name as name from welmity_admin.drive_folder_registry where department_id=any($1::text[]) and welmity_admin.drive_resource_allowed(department_id,drive_id,null) and welmity_admin.drive_subfolder_operation_allowed(department_id,drive_id,folder_name,$2) and welmity_admin.drive_subfolder_operation_allowed(department_id,drive_id,folder_name,'upload') order by department_id,folder_name limit 1001",[scope.destinations.map(f=>f.id),operation])).rows;
 if(folders.length>1000)fail(409,'Too many destinations. Ask the owner to review.');const fresh=await subfolderTransferScope(c,r,operation,scope.revision,scope.a.id);if(JSON.stringify(fresh.sources)!==JSON.stringify(scope.sources)||JSON.stringify(fresh.destinations)!==JSON.stringify(scope.destinations))fail(403,'Access changed. Refresh.');
 return {revision:scope.revision,departments:scope.destinations.filter(f=>rootAccess(scope.a,f.id)||folders.some(x=>x.department===f.id)).map(f=>({id:f.id,name:f.name,root:rootAccess(scope.a,f.id)})),subfolders:folders,truncated:rows.length>200,rows:rows.slice(0,200).map(row=>({id:String(row.id),name:String(row.name),folder_id:String(row.folder_id),subfolder_name:row.subfolder_name===null?null:String(row.subfolder_name),revision:driveMailRevision(row)}))};
 }));
}
async function delegatedSubfolderTransfer(r:NextRequest,b:Record<string,unknown>){
 const q=delegatedSubfolderTransferRequest(b);if(!q)fail(400,'Invalid or unconfirmed transfer.');
 const source=await transaction(async c=>{const x=await subfolderTransferLookup(c,r,q);return {owner:x.a.id,destination:x.destination};});
 const checked=async(c:PoolClient,locked=false)=>{const x=await subfolderTransferLookup(c,r,q,source.owner,locked);if(!sameTransferLocation(x.destination,source.destination))fail(409,'Destination changed.');return x;};
 const checkConflict=async(c:PoolClient,name:string,d:SubfolderTransferLocation,exclude:string)=>{if((await c.query('select 1 from welmity_admin.drive_document_registry where folder_id=$1 and subfolder_id is not distinct from $2::text and lower(name)=lower($3) and id<>$4 limit 1',[d.folder_id,d.subfolder_id,name,exclude])).rowCount)fail(409,'A matching destination name exists. Ask the owner to review.');};
 const checkResultAccess=async()=>transaction(async c=>{const scope=await subfolderTransferScope(c,r,q.operation,q.policyRevision,source.owner);const d=await subfolderTransferDestination(c,q,scope);if(!sameTransferLocation(d,source.destination))fail(409,'Destination changed.');});
 const provenance=(row:SubfolderTransferLocation,d:SubfolderTransferLocation)=>JSON.stringify({operationId:q.operationId,documentId:q.id,source:{department:row.folder_id,subfolder:row.subfolder_id},destination:{department:d.folder_id,subfolder:d.subfolder_id}});
 if(q.operation==='move'){
  // Durable audit reservation precedes all external mutation; a repeated operation never submits again.
  await transaction(async c=>{await c.query('select pg_advisory_xact_lock(61702842)');const {row,destination}=await checked(c,true);await checkConflict(c,row.name,destination,q.id);
   if((await c.query("select 1 from welmity_admin.audit where module='document-management' and action='drive_subfolder_move_reserved' and actor_id=$1 and target=$2 limit 1",[source.owner,q.operationId])).rowCount)fail(409,'Move already reserved. Ask the owner to review before retrying.');
   await log(c,source.owner,'drive_subfolder_move_reserved','document-management',q.operationId);await log(c,source.owner,'drive_subfolder_move_intent','document-management',provenance(row,destination));
  });
  const ready=await transaction(async c=>{await c.query('select pg_advisory_xact_lock(61702842)');const {row,destination}=await checked(c,true);await checkConflict(c,row.name,destination,q.id);let token:string;try{token=await pilotToken();}catch{fail(502,'Storage unavailable. Ask the owner to review the reservation.');}
   await checked(c);let verified=false;try{await moveRegistered(token,row,destination);verified=true;}catch{}
   const changed=verified?await c.query("update welmity_admin.drive_document_registry set folder_id=$2,subfolder_id=$3,subfolder_name=$4,updated_at=now() where id=$1 and welmity_admin.drive_subfolder_operation_allowed(folder_id,subfolder_id,subfolder_name,'move') and welmity_admin.drive_subfolder_operation_allowed($2,$3,$4,'move') and welmity_admin.drive_subfolder_operation_allowed($2,$3,$4,'upload') returning id",[q.id,destination.folder_id,destination.subfolder_id,destination.subfolder_name]):await c.query("update welmity_admin.drive_document_registry set status='uncertain',updated_at=now() where id=$1 and welmity_admin.drive_subfolder_operation_allowed(folder_id,subfolder_id,subfolder_name,'move') returning id",[q.id]);
   if(!changed.rowCount)fail(409,'Move outcome requires owner review.');await log(c,source.owner,verified?'drive_subfolder_move_verified':'drive_subfolder_move_uncertain','document-management',provenance(row,destination));return verified;
  });documentSnapshotCache.invalidate();await checkResultAccess();return out({id:q.id,status:ready?'ready':'uncertain'},ready?200:202);
 }
 const copyId=q.operationId;
 const replay=async(c:PoolClient,row:Awaited<ReturnType<typeof subfolderTransferLookup>>['row'],d:SubfolderTransferLocation)=>{const prior=(await c.query("select id,copy_of,created_by,name,sha256,mime,size_bytes,status,folder_id,subfolder_id,subfolder_name from welmity_admin.drive_document_registry where id=$1 and welmity_admin.drive_subfolder_operation_allowed(folder_id,subfolder_id,subfolder_name,'copy') and welmity_admin.drive_subfolder_operation_allowed(folder_id,subfolder_id,subfolder_name,'upload')",[copyId])).rows[0];if(!prior)return null;if(prior.copy_of!==q.id||prior.created_by!==source.owner||prior.name!==registeredCopyName(row)||prior.sha256!==row.sha256||prior.mime!==row.mime||Number(prior.size_bytes)!==Number(row.size_bytes)||!sameTransferLocation(prior,d)||isInactiveDocument(prior.status))fail(409,'Copy reference unavailable. Ask the owner to review.');return prior.status==='ready'?'ready' as const:'uncertain' as const;};
 const prior=await transaction(async c=>{const {row,destination}=await checked(c);return replay(c,row,destination);});if(prior)return out({id:copyId,status:prior},prior==='ready'?200:202);
 let token:string,driveId:string;try{token=await pilotToken();driveId=await reserveDriveId(token,fetch,q.targetFolder);}catch{fail(502,'Storage unavailable.');}
 const reservation=await transaction(async c=>{await c.query('select pg_advisory_xact_lock(61702842)');const {row,destination}=await checked(c,true);const previous=await replay(c,row,destination);if(previous)return previous;const name=registeredCopyName(row);await checkConflict(c,name,destination,copyId);
  const inserted=await c.query('insert into welmity_admin.drive_document_registry(id,drive_id,name,mime,sha256,size_bytes,created_by,folder_id,subfolder_id,subfolder_name,copy_of) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) on conflict(id) do nothing returning id',[copyId,driveId,name,row.mime,row.sha256,row.size_bytes,source.owner,destination.folder_id,destination.subfolder_id,destination.subfolder_name,q.id]);if(!inserted.rowCount)fail(409,'Copy reference unavailable. Ask the owner to review.');await log(c,source.owner,'drive_subfolder_copy_reserved','document-management',provenance(row,destination));return 'new' as const;
 });documentSnapshotCache.invalidate();if(reservation!=='new')return out({id:copyId,status:reservation},reservation==='ready'?200:202);
 const ready=await transaction(async c=>{await c.query('select pg_advisory_xact_lock(61702842)');const {row,destination}=await checked(c,true);const pending=(await c.query("select id,drive_id,copy_of,created_by,name,mime,sha256,size_bytes,folder_id,subfolder_id,subfolder_name from welmity_admin.drive_document_registry where id=$1 and status='pending' and welmity_admin.drive_subfolder_operation_allowed(folder_id,subfolder_id,subfolder_name,'copy') and welmity_admin.drive_subfolder_operation_allowed(folder_id,subfolder_id,subfolder_name,'upload') for update nowait",[copyId])).rows[0];
  if(!pending||pending.drive_id!==driveId||pending.copy_of!==q.id||pending.created_by!==source.owner||pending.name!==registeredCopyName(row)||pending.mime!==row.mime||pending.sha256!==row.sha256||Number(pending.size_bytes)!==Number(row.size_bytes)||!sameTransferLocation(pending,destination))fail(409,'Copy reservation changed. Ask the owner to review.');await checkConflict(c,pending.name,destination,copyId);
  let file:Awaited<ReturnType<typeof prepareRegisteredCopy>>;try{file=await prepareRegisteredCopy(token,row,destination);}catch{fail(502,'Source or destination could not be verified. Ask the owner to review the reservation.');}await checked(c);
  let verified=false;try{await writeRegisteredCopy(token,driveId,file);verified=true;}catch{}
  const changed=await c.query("update welmity_admin.drive_document_registry set status=$2,updated_at=now() where id=$1 and welmity_admin.drive_subfolder_operation_allowed(folder_id,subfolder_id,subfolder_name,'copy') and welmity_admin.drive_subfolder_operation_allowed(folder_id,subfolder_id,subfolder_name,'upload') returning id",[copyId,verified?'ready':'uncertain']);if(!changed.rowCount)fail(409,'Copy outcome requires owner review.');await log(c,source.owner,verified?'drive_subfolder_copy_verified':'drive_subfolder_copy_uncertain','document-management',provenance(row,destination));return verified;
 });documentSnapshotCache.invalidate();await checkResultAccess();return out({id:copyId,status:ready?'ready':'uncertain'},ready?201:202);
}
