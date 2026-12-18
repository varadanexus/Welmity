export type ReadinessEvidence={key:string;label:string;state:'observed'|'pending'|'unavailable';detail:string};
export type ReleaseRequirement={key:string;label:string;detail:string};
export type WhatsAppReleaseReview={
 checkedAt:string;liveReleaseAllowed:false;providerRequests:0;
 interlockConfirmed:boolean;preparation:'locked'|'open'|'unavailable';
 plannedDailyLimit:number|null;fixtureRecipients:number|null;webhookRuns:number|null;dispatchAttempts:number|null;
 mappedTemplates:number|null;freshUtilityMetadata:number|null;configurationPresent:boolean;
 webhookConfigItems:number|null;
 evidence:ReadinessEvidence[];requirements:ReleaseRequirement[];
};
export function releaseReviewText(r:WhatsAppReleaseReview){
 return ['WELMITY · WhatsApp release review','Observed at: '+r.checkedAt,'Live release: BLOCKED','Provider requests by this review: 0','Operational interlock: '+(r.interlockConfirmed?'Confirmed OFF':'Unavailable'),'Preparation: '+r.preparation+' · planned daily limit: '+(r.plannedDailyLimit??'unavailable'),'','Rehearsal evidence',...r.evidence.map(e=>e.label+' — '+e.state+': '+e.detail),'','Outstanding live-release requirements',...r.requirements.map(e=>e.label+': '+e.detail),'','This is a read-only local/database evidence snapshot. Not an authorization to collect real contact data, enable callbacks, send messages, or incur charges.'].join('\n');
}
