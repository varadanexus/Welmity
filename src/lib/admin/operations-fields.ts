export const operationsModules=['enquiries','cases','referrals'] as const;
export type OperationsModule=typeof operationsModules[number];
export const isOperationsModule=(m:string):m is OperationsModule=>operationsModules.some(x=>x===m);
export const operationsTables:Record<OperationsModule,string>={enquiries:'ops_enquiries',cases:'ops_cases',referrals:'ops_referrals'};
export const operationsLabels:Record<OperationsModule,string>={enquiries:'Enquiry',cases:'Case',referrals:'Referral'};
export const operationsStatuses:Record<OperationsModule,string[]>={enquiries:['new','screening','follow_up','converted','closed','archived'],cases:['draft','planning','coordination','follow_up','completed','cancelled','archived'],referrals:['received','under_review','accepted','declined','closed','archived']};
export const operationsSources=['website','referral','direct','partner','other'];
export const operationsPriorities=['routine','priority'];
