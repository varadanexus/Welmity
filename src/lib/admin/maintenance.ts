// Shared by server routes and the standalone scheduler. Never gate receipt processing here.
export function adminMaintenanceEnabled(){
 return process.env.WELMITY_ADMIN_MAINTENANCE_ENABLED==='true';
}

export function adminMaintenanceResponse(){
 return Response.json({error:'Administration is temporarily unavailable for maintenance.'},{
  status:503,headers:{'Cache-Control':'private, no-store','Retry-After':'60'}
 });
}