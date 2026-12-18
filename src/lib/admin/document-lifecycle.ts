export function isInactiveDocument(status:unknown):boolean{return status==='archived'||status==='recycled';}
export function lifecycleTarget(status:unknown,operation:unknown):'ready'|'archived'|'recycled'|null{
 if(status==='ready'&&operation==='archive')return 'archived';
 if(status==='ready'&&operation==='recycle')return 'recycled';
 if(isInactiveDocument(status)&&operation==='restore')return 'ready';
 return null;
}
