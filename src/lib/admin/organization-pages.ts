export type OrganizationResource={id:string;label:string;sections:readonly string[]};
export const organizationPages:readonly OrganizationResource[]=[
 {id:'org-profile',label:'Organization Profile',sections:['org_profiles','org_identifiers']},
 {id:'org-branches',label:'Branches & Offices',sections:['org_branches']},
 {id:'org-departments',label:'Departments',sections:['org_departments']},
 {id:'org-teams',label:'Teams',sections:['org_teams']},
 {id:'org-designations',label:'Designations',sections:['org_designations']},
 {id:'org-positions',label:'Positions',sections:['org_positions','org_leadership_terms']},
 {id:'org-reporting',label:'Reporting Hierarchy',sections:['org_reporting_edges','org_manager_terms']},
 {id:'org-memberships',label:'Memberships',sections:['org_memberships']},
 {id:'org-chart',label:'Organization Chart',sections:['chart']},
 {id:'org-history',label:'Organization History',sections:['org_change_events']},
];