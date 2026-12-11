/* Trial-only cash allocation ledger. Actual payment events are immutable;
 * allocations are separately recorded in cents. No real accounting authority. */
(function(root){'use strict';
const cents=n=>{if(typeof n!=='number'||!Number.isFinite(n)||n<0||!Number.isSafeInteger(Math.round(n*100))||Math.abs(n*100-Math.round(n*100))>1e-6)throw Error('Invalid money amount');return Math.round(n*100);};
const check=(ok,m)=>{if(!ok)throw Error(m);};
const valid=i=>!['Cancelled','Void','Voided'].includes(i.status);
const same=(a,b)=>a.p===b.p&&a.co===b.co;
function ledger(rows){
 const invoices=new Map(),events=[];for(const i of rows){check(i.id&&!invoices.has(i.id),'Duplicate invoice ID');if(!valid(i)){check(!(i.payments||[]).some(p=>Number(p.amount)>0),'Voided invoice with payments: reconcile first');continue;}invoices.set(i.id,{i,total:cents(i.amount),allocated:0});}
 for(const {i} of invoices.values())for(const p of i.payments||[]){const cash=cents(p.amount);check(cash>0,'Invalid payment');const r=p.bdR3;const a=r?r.allocations:[{invoiceId:i.id,cents:cash}];check(Array.isArray(a),'Invalid payment allocations');let allocated=0;
 for(const x of a){const t=invoices.get(x.invoiceId);check(t&&same(i,t.i)&&Number.isSafeInteger(x.cents)&&x.cents>0,'Invalid allocation target');t.allocated+=x.cents;allocated+=x.cents;}
 check(allocated<=cash,'Payment over-allocated');events.push({i,p,cash,credit:cash-allocated});}
 for(const t of invoices.values()){check(t.allocated<=t.total,'Invoice over-allocated');t.outstanding=t.total-t.allocated;}
 return {invoices,events,received:events.reduce((n,e)=>n+e.cash,0),credit:events.reduce((n,e)=>n+e.credit,0),outstanding:[...invoices.values()].reduce((n,t)=>n+t.outstanding,0)};
}
const keys=i=>i.bd198StageAllocations?.map(a=>a.key)||[i.bd195AllocationKey||i.paymentStageKey];
const matches=(i,k)=>!!k&&keys(i).includes(k);
function choices(rows,source,stages){
 const l=ledger(rows),sourceKeys=keys(source),idx=Math.max(-1,...stages.map((s,j)=>sourceKeys.includes(s.key)?j:-1));
 // A future collection may already have been invoiced; the frozen stage order remains authoritative.
 const eligible=stages.filter((s,j)=>(j>idx||j===idx&&s.remaining>0)&&(s.remaining>0||[...l.invoices.values()].some(t=>t.i.id!==source.id&&matches(t.i,s.key)&&t.outstanding>0)));
 return {next:eligible[0]?.key||null,final:eligible[eligible.length-1]?.key||null};
}
function allocate(rows,sourcePayment,targetId,amount,reason){
 const l=ledger(rows),ev=l.events.find(e=>e.p===sourcePayment),target=l.invoices.get(targetId);
 check(ev&&ev.p.bdR3&&target&&same(ev.i,target.i)&&targetId!==ev.i.id,'Invalid credit allocation');
 check(Number.isSafeInteger(amount)&&amount>0&&amount<=ev.credit&&amount<=target.outstanding,'Allocation exceeds available credit or outstanding amount');
 ev.p.bdR3.allocations.push({invoiceId:targetId,cents:amount,reason,at:new Date().toISOString()});return amount;
}
function applyTargetCredits(rows,target){
 let applied=0;const l=ledger(rows);for(const ev of l.events){const r=ev.p.bdR3;if(!ev.credit||ev.i.id===target.id||!matches(target,r?.targetKey))continue;const out=ledger(rows).invoices.get(target.id)?.outstanding||0;const n=Math.min(ev.credit,out);if(n)applied+=allocate(rows,ev.p,target.id,n,'Scheduled '+r.choice+' allocation');}return applied;
}
function carried(rows,target){
 const l=ledger(rows),all=[...l.invoices.values()];return all.filter(t=>{if(t.i.id===target.id||!t.outstanding||!matches(target,t.i.bdR3CarryKey))return false;const candidates=all.filter(x=>x.i.id!==t.i.id&&matches(x.i,t.i.bdR3CarryKey));return (candidates.find(x=>x.outstanding>0)||candidates.at(-1))?.i.id===target.id;});
}
function record(rows,source,payment,choice,targetKey){
 const l=ledger(rows),t=l.invoices.get(source.id),cash=cents(payment.amount),previous=carried(rows,source);check(t&&(t.outstanding>0||previous.length>0)&&cash>0,'Positive payment against an outstanding invoice required');check(['next','final','later'].includes(choice),'Invalid difference treatment');
 // First settle this invoice, then any previous shortfalls explicitly assigned to this collection.
 let left=cash;const allocations=[];for(const row of [t,...previous]){const n=Math.min(left,row.outstanding);if(n)allocations.push({invoiceId:row.i.id,cents:n,reason:row===t?'Direct payment':'Previously carried shortfall'});left-=n;}
 payment.bdR3={choice,targetKey:choice==='later'?null:targetKey||null,allocations};source.payments.push(payment);
 const outstanding=ledger(rows).invoices.get(source.id).outstanding;
 source.bdR3CarryKey=outstanding>0&&choice!=='later'?targetKey||null:null;for(const row of previous){const remaining=ledger(rows).invoices.get(row.i.id).outstanding;row.i.bdR3CarryKey=remaining>0&&choice!=='later'?targetKey||null:null;}
 // A chosen future collection can already have an invoice. Allocate immediately if so.
 if(left&&targetKey&&choice!=='later'){for(const row of ledger(rows).invoices.values()){if(row.i.id===source.id||!matches(row.i,targetKey))continue;const ev=ledger(rows).events.find(e=>e.p===payment);const n=Math.min(ev.credit,row.outstanding);if(n)allocate(rows,payment,row.i.id,n,'Scheduled '+choice+' allocation');}}
 return ledger(rows);
}
function totals(rows,contract){const l=ledger(rows);const invoiced=[...l.invoices.values()].reduce((n,x)=>n+x.total,0),total=cents(contract);return {contract:total/100,invoiced:invoiced/100,received:l.received/100,outstanding:l.outstanding/100,remainingToInvoice:Math.max(0,total-invoiced)/100,remainingToCollect:Math.max(0,total-l.received)/100,overbilled:Math.max(0,invoiced-total)/100,credit:l.credit/100};}
const api={cents,ledger,choices,allocate,applyTargetCredits,carried,record,totals,matches};if(typeof module!=='undefined'&&module.exports)module.exports=api;if(root)root.BD198Cash=api;
})(typeof window==='undefined'?null:window);
