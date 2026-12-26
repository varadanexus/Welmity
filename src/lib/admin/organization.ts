// Shared register vocabulary; the database independently allowlists fields and operations.
export const registers = {
 profiles:['Organization profile','legal_name division brand registered_address operational_address official_email official_phone website country timezone operational_status currency logo_path'],
 identifiers:['Organization identifiers','kind jurisdiction identifier'],
 branches:['Branches and offices','code name office_type address country region city official_email official_phone timezone'],
 departments:['Departments and subdepartments','code name parent_id branch_id responsibilities'],
 teams:['Teams','code name department_id branch_id responsibilities'],
 designations:['Designations','code title management_level description'],
 positions:['Positions','code designation_id department_id team_id branch_id'],
 memberships:['Staff memberships','user_id department_id team_id branch_id position_id is_primary predecessor_id'],
 leadership_terms:['Unit leadership','membership_id branch_id department_id team_id'],
 reporting_edges:['Position reporting hierarchy','position_id manager_id kind'],
 manager_terms:['Individual reporting overrides','membership_id manager_id kind'],
 change_events:['Organization history','recorded_at entity operation revision reason actor_id changed_fields correlation_id audit_id']
} as const;
export type Register=keyof typeof registers;
export const register=(v:unknown):v is Register=>typeof v==='string'&&Object.hasOwn(registers,v);
export type OrgRow=Record<string,string|number|boolean|null|string[]> & {id:string};
export type OrgChange={entity:string;id:string;expected_revision:number;fields:Record<string,unknown>};