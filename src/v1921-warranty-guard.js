/* Brick & Decor v0.19.2a — exact-standard warranty duplicate guard.
   No automatic modification of quotation records or previously sent revisions. */
(function(){
  'use strict';
  const oldText='12 Mths Warranty With Guaranteed After Sales Service on Water Proofing';
  const correctText='12 Months Warranty With Guaranteed After Sales Service on Water Proofing';
  const canonical=s=>String(s||'').trim()===oldText?correctText:String(s||'').trim();
  const records=q=>(q?.items||[]).map((item,index)=>({item,index})).filter(({item})=>item.standardFixed===true&&canonical(item.name)===correctText&&item.section==='Professional Services');
  const hasDup=q=>records(q).length>1;
  const safeDraft=q=>q&&q.status==='Draft'&&!q.lastSent&&!(q.versions||[]).length&&!(q.versionSnapshots||[]).length&&!(q.esign?.requestId);
  const defaultRow=it=>it&&it.standardFixed===true&&it.section==='Professional Services'&&it.area==='Professional Services'&&canonical(it.name)===correctText&&(!it.desc||!String(it.desc).trim())&&it.pricingType==='Complimentary'&&Number(it.price||0)===0&&Number(it.cost||0)===0&&Number(it.qty??1)===1&&!it.isLumpCharge&&!it.lumpGroupId;
  const safeRows=q=>{const r=records(q);return r.length===2&&r.every(({item})=>defaultRow(item));};
  const qNow=()=>typeof S==='object'&&S?.quotes?.find(q=>q.id===qDetail);
  window.bd192aRepairWarranty=function(){
    const q=qNow();
    if(!hasDup(q))return toast('No duplicate default warranty found.');
    if(!safeDraft(q))return alert('This quotation has been sent or is not an untouched draft. No change made. Preserve the issued revision and use a controlled correction workflow.');
    if(!safeRows(q))return alert('The duplicate rows are not two matching complimentary defaults. No change made; please review the items first.');
    if(!confirm('Repair the duplicate 12 Months Warranty on THIS draft quotation only? A local recovery copy will be kept. All other items and prices stay unchanged.'))return;
    const key='bd-v192a-warranty-recovery-'+String(q.id||'unknown');
    try {
      if(localStorage.getItem(key)===null)localStorage.setItem(key,JSON.stringify(q));
    } catch(e) { alert('Unable to save a local recovery copy; no quotation changes made.'); return; }
    const matches=records(q),keep=matches.find(({item})=>Number(item.standardKey)===6)||matches[0];
    const remove=new Set(matches.filter(x=>x.index!==keep.index).map(x=>x.index));
    const original=q.items;
    try {
      const updated=original.filter((_,i)=>!remove.has(i)).map(it=>it===keep.item?{...it,name:correctText}:it);
      if(!updated.some(it=>it.standardFixed===true&&it.name===correctText))throw new Error('Retained warranty row missing');
      q.items=updated;
      save();
      toast('Duplicate default warranty repaired; recovery copy preserved.');
      if(typeof show==='function')show('quotation');
    } catch(e) {
      q.items=original;
      alert('STOP: Warranty repair could not complete. Original quotation retained. '+String(e.message||e));
    }
  };
  // Warn and offer repair only on the editable working quotation; no automatic deletion.
  if(typeof quoteDetail==='function'){
    const original=quoteDetail;
    quoteDetail=function(){
      const html=original.apply(this,arguments),q=qNow();
      if(!hasDup(q))return html;
      const d=document.createElement('div');d.innerHTML=html;
      const target=d.querySelector('.quoteMeta');
      if(!target)return html;
      const banner=document.createElement('div');banner.className='warnbox';banner.style.margin='12px 0';
      banner.innerHTML='<b>Duplicate 12 Months Warranty detected</b><p class="small">An earlier default-label change produced an extra complimentary warranty. Existing signed revisions have not been changed.</p>'+(safeDraft(q)&&safeRows(q)?'<button class="btn p" type="button" onclick="bd192aRepairWarranty()">Repair duplicate on this draft (keeps backup)</button>':'<span class="small">No automatic repair: this quotation is issued or has non-default terms. Please review separately before sending a revision.</span>');
      target.parentNode.insertBefore(banner,target);
      return d.innerHTML;
    };
  }
  if(typeof sendQ==='function'){
    const original=sendQ;
    sendQ=function(){if(hasDup(qNow()))return alert('Duplicate 12 Months Warranty detected. Please correct the working quotation before sending a new revision.');return original.apply(this,arguments);};
  }
  window.BD192aDiagnostic=()=>({duplicate:hasDup(qNow()),canSafelyRepair:safeDraft(qNow())&&safeRows(qNow())});
})();
