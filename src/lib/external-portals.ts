export const portals=[
 {id:'hospital',name:'Hospital',title:'WELMITY Partner Connect',path:'/portals/hospital',enabled:true,free:true},
 {id:'doctor',name:'Doctor',title:'WELMITY Doctor Connect',path:'/portals/doctor',enabled:false,free:true},
 {id:'patient',name:'Patient',title:'Patient Portal',path:'/portals/patient',enabled:false},
 {id:'referral',name:'Referral partner',title:'Referral Partner Portal',path:'/portals/referral',enabled:false},
 {id:'travel',name:'Travel partner',title:'Travel Partner Portal',path:'/portals/travel',enabled:false},
 {id:'service',name:'Service partner',title:'Service Partner Portal',path:'/portals/service',enabled:false},
] as const;
export const hospital=portals[0];
export type Workspace={name:string;href:string};
export const gateway=(id:string)=>portals.some(p=>p.id===id)?`/login?portal=${id}`:'/login';
export const registration='/login?register=hospital';