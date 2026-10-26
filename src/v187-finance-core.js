/* Brick & Decor v0.18.7 — pure, testable invoice and sorting helpers.
   All amounts are processed in integer cents to avoid floating-point drift. */
(function (root) {
  'use strict';
  const cents = value => Math.round((Number(value) || 0) * 100);
  const money = value => cents(value) / 100;
  const fromCents = value => value / 100;
  function plan(totalValue, percentages, depositValue = 1000) {
    const total = Math.max(0, cents(totalValue));
    const pct = percentages.map(v => Math.max(0, Number(v) || 0));
    if (pct.length !== 4) throw new Error('Four payment percentages required');
    const sum = pct.reduce((a,b) => a+b, 0);
    if (Math.abs(sum-100) > 0.0001) throw new Error('Company payment-stage percentages must total 100%. Review Company Master.');
    const stage = [0,1,2].map(i => Math.round(total * pct[i] / 100));
    stage.push(total - stage.reduce((a,b) => a+b,0));
    if (stage.some(v => v < 0)) throw new Error('Company payment-stage percentages produce an invalid amount.');
    const deposit = Math.min(total, Math.max(0, cents(depositValue)));
    let offset = deposit;
    for (let i=0;i<stage.length && offset>0;i++) {
      const applied = Math.min(stage[i],offset);
      stage[i] -= applied;
      offset -= applied;
    }
    const all = [deposit,...stage];
    if (all.some(v=>v<0) || all.reduce((a,b)=>a+b,0)!==total) throw new Error('Payment total failed reconciliation');
    return all.map((v,i)=>({ key:['deposit','first_ten_balance','progress_45','progress_40','final_5'][i], amount:fromCents(v), pct: total ? Number((v/total*100).toFixed(4)) : 0 }));
  }
  const isVoided = invoice => ['Cancelled','Void','Voided'].includes(String(invoice?.status||''));
  function invoiceTotals(invoices, contract) {
    const rows=Array.isArray(invoices)?invoices:[];
    const valid=rows.filter(i=>!isVoided(i));
    const invoiced=valid.reduce((n,i)=>n+cents(i.amount),0);
    const received=valid.reduce((n,i)=>n+(Array.isArray(i.payments)?i.payments:[]).reduce((m,p)=>m+cents(p.amount),0),0);
    const outstanding=Math.max(0,invoiced-received);
    const total=cents(contract);
    return {contract:fromCents(total),invoiced:fromCents(invoiced),received:fromCents(received),outstanding:fromCents(outstanding),remainingToInvoice:fromCents(Math.max(0,total-invoiced)),remainingToCollect:fromCents(Math.max(0,total-received)),overbilled:fromCents(Math.max(0,invoiced-total))};
  }
  function newestFirst(items) {
    return (items||[]).map((item,index)=>({item,index})).sort((a,b)=>{
      const date=x=>{
        const raw=x?.createdAt||x?.created_at||x?.created||x?.invoiceDate||x?.date||x?.start||'';
        const val=Date.parse(raw);return Number.isFinite(val)?val:0;
      };
      const ad=date(a.item),bd=date(b.item);if(ad!==bd)return bd-ad;
      // For records entered on the same day, sequence identifiers are reliable,
      // e.g. BDC-Q2610-011 should precede BDC-Q2610-010.
      const seq=x=>{const m=String(x?.id||'').match(/(\d+)(?!.*\d)/);return m?Number(m[1]):0;};
      const an=seq(a.item),bn=seq(b.item);if(an!==bn)return bn-an;
      return b.index-a.index;
    }).map(x=>x.item);
  }
  function stageAlreadyBilled(invoices,stageKey,firstPct=10) {
    return (invoices||[]).some(i=>{
      if(['Cancelled','Void','Voided'].includes(String(i.status||'')))return false;
      if(i.paymentStageKey===stageKey)return true;
      if(i.paymentStageKey)return false;
      const label=String(i.stage||'').toLowerCase();
      // Older invoices stored the entire first 10% as a single invoice.
      if(stageKey==='deposit'||stageKey==='first_ten_balance'){
        return /down.?payment|deposit|confirmation|first\s*10/.test(label)||
          (Math.abs(Number(i.stagePct||0)-firstPct)<0.001 && Number(i.stagePct||0)>0);
      }
      const looksLike = {
        progress_45:/commencement|renovation permit|ordering of material/,
        progress_40:/carpentry|measurement/,
        final_5:/completion|handover|final payment/
      };
      return (looksLike[stageKey]||/$^/).test(label);
    });
  }
  const api={cents,money,plan,invoiceTotals,newestFirst,stageAlreadyBilled,isVoided};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  root.BD187Finance=api;
})(typeof window!=='undefined'?window:globalThis);
