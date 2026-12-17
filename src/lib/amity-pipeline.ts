export const stages=['new','attempted','contacted','qualified','options_shared','closed'] as const;
export type Stage=typeof stages[number];
export const stageLabels:Record<Stage,string>={new:'New',attempted:'Contact attempted',contacted:'Contact established',qualified:'Qualified',options_shared:'Options shared',closed:'Closed'};
export const nextStages:Record<Stage,readonly Stage[]>={new:['new','attempted','contacted','closed'],attempted:['attempted','contacted','closed'],contacted:['contacted','qualified','closed'],qualified:['qualified','options_shared','closed'],options_shared:['options_shared','closed'],closed:['closed','new']};
export type PipelineEdit={reference:string;stage:Stage;followupOn:string|null;revision:number};
export function validatePipelineEdit(value:unknown):PipelineEdit|null{
 if(!value||typeof value!=='object'||Array.isArray(value))return null;
 const v=value as Record<string,unknown>;if(Object.keys(v).sort().join(',')!=='followupOn,reference,revision,stage')return null;
 if(typeof v.reference!=='string'||!/^AMITY-TEST-[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/.test(v.reference)||typeof v.stage!=='string'||!stages.includes(v.stage as Stage)||typeof v.revision!=='number'||!Number.isSafeInteger(v.revision)||v.revision<0||v.revision>=2147483647)return null;
 if(v.followupOn!==null){if(typeof v.followupOn!=='string'||!/^20\d{2}-\d{2}-\d{2}$/.test(v.followupOn))return null;const d=new Date(v.followupOn+'T00:00:00Z');if(!Number.isFinite(d.valueOf())||d.toISOString().slice(0,10)!==v.followupOn)return null;}
 if(v.stage==='closed'&&v.followupOn!==null)return null;
 return {reference:v.reference,stage:v.stage as Stage,followupOn:v.followupOn as string|null,revision:v.revision};
}
export function summarize(rows:readonly {stage:Stage;followup_on:string|null}[],today:string){return {total:rows.length,new:rows.filter(r=>r.stage==='new').length,active:rows.filter(r=>r.stage!=='closed').length,qualified:rows.filter(r=>r.stage==='qualified'||r.stage==='options_shared').length,overdue:rows.filter(r=>r.stage!=='closed'&&r.followup_on!==null&&r.followup_on<today).length,dueToday:rows.filter(r=>r.stage!=='closed'&&r.followup_on===today).length,closed:rows.filter(r=>r.stage==='closed').length};}
