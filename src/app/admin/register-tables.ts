// Legacy register tables retain their own header controls and row components.
export function observeRegisterTables(root:HTMLElement){
 function annotate(table:HTMLTableElement){
  const head=table.tHead;
  if(!head||head.rows.length!==1||table.closest('.wr-scroll')||table.querySelector('thead [rowspan],thead [colspan]'))return;
  const labels=Array.from(head.rows[0].cells,c=>c.textContent?.trim()||'');
  table.dataset.register='legacy';
  for(const body of Array.from(table.tBodies))for(const row of Array.from(body.rows)){
   let index=0;
   for(const cell of Array.from(row.cells)){
    const label=cell.colSpan===1?labels[index]:'';
    if(label)cell.dataset.registerLabel=label;else delete cell.dataset.registerLabel;
    index+=cell.colSpan;
   }
  }
 }
 root.querySelectorAll('table').forEach(annotate);
 const observer=new MutationObserver(changes=>{
  const pending=new Set<HTMLTableElement>();
  for(const change of changes){
   const target=change.target instanceof Element?change.target:change.target.parentElement;
   const table=target?.closest('table');
   if(table&&!target?.closest('td'))pending.add(table);
   change.addedNodes.forEach(node=>{
    if(node instanceof HTMLTableElement)pending.add(node);
    if(node instanceof Element)node.querySelectorAll('table').forEach(t=>pending.add(t));
   });
  }
  pending.forEach(annotate);
 });
 observer.observe(root,{childList:true,subtree:true,characterData:true});
 return ()=>observer.disconnect();
}