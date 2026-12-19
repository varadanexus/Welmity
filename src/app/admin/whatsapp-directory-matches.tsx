'use client';

import {useEffect,useRef,useState} from 'react';

type Match={
 source:string;
 reference:string;
 category:string;
 name:string;
};

const sourceLabels:Record<string,string>={
 amity:'AMITY Enquiry',
 standalone:'EMS Contact Directory',
 'hospital-business':'Hospital Business Contact'
};

export default function WhatsAppDirectoryMatches({
 recipientId
}:{
 recipientId:string;
}){
 const [matches,setMatches]=useState<Match[]>([]);
 const [loading,setLoading]=useState(false);
 const [searched,setSearched]=useState(false);
 const [hasMore,setHasMore]=useState(false);
 const [error,setError]=useState('');
 const request=useRef<AbortController|null>(null);

 useEffect(()=>{
  setMatches([]);
  setSearched(false);
  setHasMore(false);
  setLoading(false);
  setError('');

  return()=>request.current?.abort();
 },[recipientId]);

 async function search(){
  if(request.current)return;

  const ac=new AbortController();
  request.current=ac;

  setLoading(true);
  setError('');
  setMatches([]);
  setSearched(false);
  setHasMore(false);

  try{
   const r=await fetch(
    '/api/welmity-whatsapp-live?view=directory_matches&recipientId='+
    encodeURIComponent(recipientId),
    {
     credentials:'same-origin',
     cache:'no-store',
     signal:ac.signal
    }
   );

   const v=await r.json();

   if(!r.ok||
      v.ok!==true||
      v.recipientId!==recipientId||
      !Array.isArray(v.matches))
    throw Error('Directory matching unavailable.');

   if(ac.signal.aborted)return;

   setMatches(v.matches);
   setHasMore(v.hasMore===true);
   setSearched(true);

  }catch{
   if(!ac.signal.aborted)
    setError('Unable to search the EMS contact directory.');
  }finally{
   if(request.current===ac){
    request.current=null;

    if(!ac.signal.aborted)setLoading(false);
   }
  }
 }

 function clear(){
  request.current?.abort();
  request.current=null;
  setMatches([]);
  setSearched(false);
  setHasMore(false);
  setLoading(false);
  setError('');
 }

 return <section className="wcp-matching">
  <div className="wcp-heading">
   <h3>EMS directory matches</h3>

   <button type="button"
    className="wcp-secondary"
    disabled={loading}
    onClick={()=>void search()}>
    {loading?'Searching...':searched?'Search again':'Find matches'}
   </button>
  </div>

  <small className="wcp-privacy">
   Find existing EMS contacts using the exact international
   phone number. Matching does not merge records or grant
   messaging consent.
  </small>

  {error&&<p className="wcp-error" role="alert">{error}</p>}

  {loading&&<p role="status">Searching contact directory...</p>}

  {searched&&<>
   <div className="wcp-heading">
    <strong>
     {matches.length} matching {matches.length===1?'record':'records'}
    </strong>

    <button type="button"
     className="wcp-secondary"
     onClick={clear}>
     Clear
    </button>
   </div>

   {matches.length===0&&
    <p>No matching EMS contact found.</p>}

   {matches.length>1&&
    <p className="wcp-match-warning">
     Multiple records share this number.
     Verify the correct identity before taking action.
    </p>}

   {matches.map(m=>
    <article className="wcp-match-card"
     key={m.source+':'+m.reference}>

     <span className="wcp-match-source">
      {sourceLabels[m.source]??m.source}
     </span>

     <strong>{m.name||'Unnamed contact'}</strong>

     <small>Reference: {m.reference}</small>
     <small>Category: {m.category}</small>

     <span className="wcp-match-badge">
      Exact phone match
     </span>
    </article>
   )}

   {hasMore&&<p>
    Additional matches exist. Only the first 50 are displayed.
   </p>}
  </>}
 </section>;
}
