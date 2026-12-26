export async function managementRequest(body:Record<string,unknown>){
 const res=await fetch('/api/welmity-admin',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 const data=await res.json().catch(()=>null);
 if(!res.ok||!data){const text=typeof data?.error==='string'?data.error:'';
  if(/migration required/i.test(text))throw Error(text);
  if(res.status===409)throw Error(text||'The reviewed state changed. Refresh before trying again.');
  throw Error(text||'This operation is unavailable.');
 }return data;
}