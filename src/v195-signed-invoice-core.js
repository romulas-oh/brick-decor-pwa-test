/* v0.19.5 phase 2 — pure signed-revision billing ledger. No storage/network. */
(function(root){
'use strict';
const fail=message=>({ok:false,message});
const cents=x=>{if(typeof x!=='number'||!Number.isFinite(x)||x<0||!Number.isSafeInteger(Math.round(x*100))||Math.abs(x*100-Math.round(x*100))>1e-5)return null;return Math.round(x*100);};
const validInvoice=i=>!['Cancelled','Void','Voided'].includes(String(i?.status||''));
const isDeposit=i=>i.paymentStageKey==='deposit';
function requiresSigned(q){return !!q&&(q.bd195Payment?.mode==='custom'||(q.versionSnapshots||[]).some(s=>s.bd195PaymentSnapshot));}
function basis(q){
 if(!q||q.status!=='Accepted')return fail('Client approval is required before signed-schedule invoicing.');
 const a=q.clientApproval||{},rev=a.approvedRevision;
 if(!rev||!(a.source==='Customer E-sign'&&(a.signedAt||a.esignRequestId)||a.source==='Manual Approval'&&a.evidenceName))return fail('Approved revision and approval evidence are required.');
 const matches=(q.versionSnapshots||[]).filter(s=>s.v===rev);
 if(matches.length!==1)return fail('Approved revision is missing or ambiguous. No new invoice may be issued.');
 const snap=matches[0],p=snap.bd195PaymentSnapshot;
 if(!p)return fail('Historical revision has no frozen payment plan. Do not reconstruct it from current quotation settings.');
 if(!['custom','hidden'].includes(p.mode)||!Array.isArray(p.schedule)||p.schedule.length<2||p.schedule.length>8)return fail('Frozen payment plan is invalid.');
 const total=typeof snap.total==='number'&&Number.isFinite(snap.total)?Math.round(snap.total*100):null; if(!Number.isSafeInteger(total)||total<=0)return fail('Frozen contract amount is invalid.');
 const keys=new Set();let sum=0,pcts=0;
 for(const st of p.schedule){
   const n=cents(st.amount),pct=st.pct;
   if(!st.key||keys.has(st.key)||typeof st.label!=='string'||!st.label.trim()||n===null||typeof pct!=='number'||!Number.isFinite(pct)||pct<0||pct>100)return fail('Frozen schedule contains invalid or duplicate stages.');
   if(p.mode==='custom'&&(st.key!==`bd195_stage_${keys.size+1}`||pct<=0||!Array.isArray(p.stages)||p.stages.length!==p.schedule.length||p.stages[keys.size].label!==st.label||p.stages[keys.size].pct!==pct))return fail('Frozen custom terms and payment rows do not match.');
   keys.add(st.key);sum+=n;pcts+=pct;
 }
 if(sum!==total||p.mode==='custom'&&Math.abs(pcts-100)>1e-7)return fail('Frozen payment plan does not reconcile to the approved contract.');
 return {ok:true,revision:rev,mode:p.mode,total,stages:p.schedule.map(st=>({...st,cents:cents(st.amount)}))};
}
function ledger(q,invoices,quotes){
 const b=basis(q);if(!b.ok)return b;
 if((quotes||[]).filter(x=>x.p===q.p&&x.status==='Accepted').length!==1)return fail('Multiple or missing approved quotations for this case. Reconciliation required.');
 const all=(invoices||[]).filter(i=>i.p===q.p);
 if(all.some(i=>!validInvoice(i)&&(i.payments||[]).some(p=>Number(p.amount)>0)))return fail('A voided invoice still has payments. Reconciliation required.');
 const rows=all.filter(validInvoice),stages=b.stages.map(s=>({...s,remaining:s.cents,credited:0,billed:0}));
 let deposits=0,billed=0,depositCount=0;
 for(const i of rows){const n=cents(i.amount);if(n===null||n<=0)return fail('Existing invoice amount is invalid. Reconciliation required.');billed+=n;
   if(isDeposit(i)&&!i.bd195Revision){deposits+=n;if(++depositCount>1)return fail('Multiple initial deposits require reconciliation.');continue;}
   // Never guess the allocation of old/other-quotation or unallocated invoices.
   if(i.quoteId!==q.id||i.bd195Revision!==b.revision)return fail('Existing invoices are not mapped to this approved revision. Reconciliation required.');
   if(i.bd198StageAllocations!==undefined){
     if(!['manual','full'].includes(i.bd195InvoiceMode)||i.paymentStageKey!=='bd198_multi'||i.bd195AllocationKey!=='bd198_multi'||!Array.isArray(i.bd198StageAllocations)||!i.bd198StageAllocations.length)return fail('Invalid multi-stage invoice.');
     let allocated=0;const seen=new Set();for(const a of i.bd198StageAllocations){const st=stages.find(s=>s.key===a.key);if(!st||seen.has(a.key)||!Number.isSafeInteger(a.cents)||a.cents<=0)return fail('Invalid multi-stage allocation.');seen.add(a.key);allocated+=a.cents;st.billed+=a.cents;}if(allocated!==n)return fail('Multi-stage invoice does not reconcile.');
   }else{const st=stages.find(s=>s.key===i.bd195AllocationKey);if(!st||i.paymentStageKey!==st.key)return fail('Existing invoice has an unknown allocation. Reconciliation required.');st.billed+=n;}
 }
 if(billed>b.total)return fail('Existing invoices exceed the approved contract.');
 // Apply the actual already-INVOICED deposit to earliest milestones, never add it on top.
 let offset=deposits;for(const st of stages){st.credited=Math.min(offset,st.cents);offset-=st.credited;st.remaining=st.cents-st.credited-st.billed;if(st.remaining<0)return fail('A stage is over-invoiced. Reconciliation required.');}
 if(offset!==0||stages.reduce((n,s)=>n+s.remaining,0)!==b.total-billed)return fail('Stage allocation does not reconcile.');
 return {...b,stages,deposits,depositBilled:deposits+(stages.find(s=>s.key==='deposit')?.billed||0),billed,remaining:b.total-billed};
}
function authorize(q,invoices,quotes,input){
 const l=ledger(q,invoices,quotes);if(!l.ok)return l;
 const n=cents(input.amount);
 if(n===null||n<=0||n>l.remaining)return fail('Amount exceeds the remaining approved contract balance or is invalid.');
 if(input.mode==='manual'||input.mode==='full'){
   if(input.mode==='manual'&&(String(input.label||'').trim().length<3||String(input.reason||'').trim().length<3))return fail('Manual invoices require a description and adjustment reason.');
   if(input.mode==='full'&&n!==l.remaining)return fail('Full balance invoice must equal the remaining contract balance.');
   let left=n;const allocations=[];for(const st of l.stages){const take=Math.min(left,st.remaining);if(take>0)allocations.push({key:st.key,cents:take});left-=take;}if(left)return fail('Unable to allocate invoice to approved stages.');
   return {...l,stage:{key:'bd198_multi',label:'Approved outstanding stages',cents:n,pct:n/l.total*100},amount:n,allocations};
 }
 if(input.mode!=='signed')return fail('Unknown invoice mode.');
 const st=l.stages.find(s=>s.key===input.key);if(!st||n!==st.remaining)return fail('Signed schedule invoice must equal the remaining stage balance.');
 return {...l,stage:st,amount:n};
}
const api={cents,requiresSigned,basis,ledger,authorize};root.BD195Billing=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
