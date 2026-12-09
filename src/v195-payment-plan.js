/* Brick & Decor v0.19.5 phase 1: clean LOA preview + quotation payment terms.
   Invoice integration is deliberately gated for bespoke payment schedules until phase 2.
   NO automatic changes to stored quotes, invoices, revisions, or signatures. */
(function(){
  'use strict';
  const API_VERSION='bd-v195-payment-schedule-20261209-v1';
  const clone=x=>JSON.parse(JSON.stringify(x));
  const safe=x=>typeof esc==='function'?esc(String(x??'')):String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;','\'':'&#39;'}[c]));
  const asCents=n=>Math.round(Number(n||0)*100);
  const moneyFmt=n=>typeof money==='function'?money(n):'S$'+Number(n||0).toFixed(2);
  const current=()=>S?.quotes?.find(q=>q.id===qDetail);
  const signed=q=>!!(q?.clientApproval?.signedAt||q?.clientApproval?.source==='Customer E-sign'||q?.esign?.status==='SIGNED'||q?.status==='Accepted');
  function validStages(stages){
    if(!Array.isArray(stages)||stages.length<2||stages.length>8)return false;
    let sum=0;
    for(const st of stages){
      const label=String(st?.label||'').trim(),pct=Number(st?.pct);
      if(label.length<3||label.length>100||!Number.isFinite(pct)||pct<=0||pct>100||Math.abs(Math.round(pct*100)-pct*100)>1e-7)return false;
      sum+=Math.round(pct*100);
    }
    return sum===10000;
  }
  function stagedSchedule(q,stages){
    if(!validStages(stages))return null;
    const total=asCents(qgrand(q));if(total<0)return null;
    let assigned=0,cumulative=0;
    return stages.map((s,i)=>{
      cumulative+=Math.round(Number(s.pct)*100);
      const target=i===stages.length-1?total:Math.round(total*cumulative/10000);
      const amount=target-assigned;assigned=target;
      return {key:'bd195_stage_'+(i+1),label:String(s.label).trim(),pct:Number(s.pct),amount:amount/100};
    });
  }
  const basePaymentSchedule=paymentSchedule;
  paymentSchedule=function(q){
    const custom=q?.bd195Payment;
    if(custom?.mode==='custom'){
      const calculated=stagedSchedule(q,custom.stages);
      if(calculated)return calculated;
    }
    return basePaymentSchedule.apply(this,arguments);
  };
  function termsFor(q,snap){
    if(snap?.bd195PaymentSnapshot){const p=snap.bd195PaymentSnapshot;return p.mode==='custom'&&validStages(p.stages)?p:{mode:'hidden',schedule:Array.isArray(p.schedule)?p.schedule:[]};}
    if(snap)return null; // Historical issued revisions remain visually identical.
    const custom=q?.bd195Payment;
    if(custom?.mode==='custom'&&validStages(custom.stages))return {mode:'custom',stages:clone(custom.stages),schedule:stagedSchedule(q,custom.stages)};
    return {mode:'hidden',schedule:basePaymentSchedule(q)};
  }
  function adjustDocument(html,policy){
    if(!policy||typeof document==='undefined'||typeof html!=='string')return html;
    const d=document.createElement('div');d.innerHTML=html;
    const doc=d.querySelector('.v14DocumentRoot');if(!doc)return html;
    const heading=doc.querySelector('h3.v14PayTitle');
    const table=heading?.nextElementSibling?.matches('table.v14Payment')?heading.nextElementSibling:null;
    if(heading&&table){
      if(policy.mode!=='custom'){heading.remove();table.remove();}
      else{
        const rows=Array.isArray(policy.schedule)?policy.schedule:[];
        if(rows.length){table.innerHTML=rows.map(st=>`<tr><td>${safe(Number(st.pct))}%</td><td>${safe(st.label)}</td><td>${moneyFmt(st.amount)}</td></tr>`).join('');heading.textContent='Agreed Payment Schedule';}
      }
    }
    return d.innerHTML;
  }
  if(typeof quotePreviewHtml==='function'){
    const old=quotePreviewHtml;
    quotePreviewHtml=function(q){return adjustDocument(old.apply(this,arguments),termsFor(q,null));};
  }
  if(typeof revisionPreviewHtml==='function'){
    const old=revisionPreviewHtml;
    revisionPreviewHtml=function(q,snap){const sourceQuote=q?.bd195Payment?.mode==='custom'?{...q,bd195Payment:{mode:'hidden'}}:q;return adjustDocument(old.call(this,sourceQuote,snap),termsFor(q,snap));};
  }
  function editAllowed(q){return !!q && (q.status==='Draft'||q.status==='Sent')&&!signed(q)&&!['PENDING','SIGNED'].includes(q.esign?.status||'');}
  function rowsHtml(stages){return stages.map((s,i)=>`<div class="v195Stage" data-index="${i}"><label>Stage ${i+1}<input class="v195Label" maxlength="100" value="${safe(s.label)}" placeholder="e.g. Upon commencement"></label><label>Percentage<input class="v195Pct" type="number" min="0.01" max="100" step="0.01" value="${Number(s.pct)}"></label><button class="btn s" type="button" onclick="bd195RemoveStage(${i})" aria-label="Remove stage ${i+1}">Remove</button></div>`).join('');}
  const starter=[{label:'Upon confirmation',pct:10},{label:'Upon commencement of works',pct:20},{label:'Before handover',pct:70}];
  function card(q){
    const active=q.bd195Payment?.mode==='custom'&&validStages(q.bd195Payment.stages);
    const chosen=active?clone(q.bd195Payment.stages):starter;
    const writable=editAllowed(q);
    return `<section class="card v195ScheduleCard" id="bd195-schedule-card"><h3>Customer Payment Schedule</h3><p class="small">The full schedule remains available internally. Hide it from the customer quotation by default, or show an agreed custom schedule. Each sent revision locks its own terms.</p>
      <div class="field"><label>Customer-facing schedule</label><select id="bd195-mode" ${writable?'':'disabled'} onchange="bd195ToggleMode()"><option value="hidden" ${!active?'selected':''}>Internal only — hide from customer document</option><option value="custom" ${active?'selected':''}>Show agreed custom schedule on quotation</option></select></div>
      <div id="bd195-custom" style="display:${active?'block':'none'}"><div id="bd195-stage-rows">${rowsHtml(chosen)}</div><button type="button" class="btn s" onclick="bd195AddStage()" ${writable?'':'disabled'}>+ Add stage</button><p class="small">Stage percentages must total 100%. Example: 10% / 20% / 70%. No amounts are added to the contract total.</p></div>
      <div id="bd195-status" class="small"></div>${writable?'<div style="margin-top:10px"><button type="button" class="btn p" onclick="bd195SaveSchedule()">Save Customer Schedule</button></div>':'<div class="warnbox">This quotation is signed, pending E-sign, or no longer an editable working revision. Existing signed terms stay locked.</div>'}
    </section>`;
  }
  if(typeof quoteDetail==='function'){
    const old=quoteDetail;
    quoteDetail=function(){const html=old.apply(this,arguments),q=current();if(!q||typeof document==='undefined')return html;
      const d=document.createElement('div');d.innerHTML=html;
      const anchor=d.querySelector('.quoteMeta');if(anchor)anchor.insertAdjacentHTML('afterend',card(q));
      return d.innerHTML;
    };
  }
  function rowsRead(){return [...document.querySelectorAll('#bd195-stage-rows .v195Stage')].map(el=>({label:el.querySelector('.v195Label')?.value.trim()||'',pct:Number(el.querySelector('.v195Pct')?.value)}));}
  function repaint(stages){const box=document.getElementById('bd195-stage-rows');if(box)box.innerHTML=rowsHtml(stages);}
  window.bd195ToggleMode=function(){const area=document.getElementById('bd195-custom');if(area)area.style.display=document.getElementById('bd195-mode')?.value==='custom'?'block':'none';};
  window.bd195AddStage=function(){if(!editAllowed(current()))return;const stages=rowsRead();if(stages.length>=8)return alert('Maximum eight payment stages.');stages.push({label:'New milestone',pct:0});repaint(stages);};
  window.bd195RemoveStage=function(index){if(!editAllowed(current()))return;const stages=rowsRead();if(stages.length<=2)return alert('At least two payment stages are required.');stages.splice(index,1);repaint(stages);};
  window.bd195SaveSchedule=function(){const q=current();if(!editAllowed(q))return alert('This quotation is locked. No change made.');
    const mode=document.getElementById('bd195-mode')?.value;
    if(mode==='hidden'){q.bd195Payment={mode:'hidden'};save();show('quotation');toast('Payment schedule kept internal; customer document will not display it.');return;}
    if(mode!=='custom')return alert('Choose a valid payment schedule mode.');
    const stages=rowsRead();if(!validStages(stages))return alert('Enter 2–8 named stages with percentages to two decimals totalling exactly 100%. No data saved.');
    const calculated=stagedSchedule(q,stages);if(!calculated||calculated.some(s=>s.amount<0))return alert('Schedule amount reconciliation failed. No data saved.');
    q.bd195Payment={mode:'custom',stages:clone(stages)};save();show('quotation');toast('Custom customer schedule saved. Verify the preview before issuing a revision.');
  };
  if(typeof sendQ==='function'){
    const old=sendQ;
    sendQ=function(){
      const q=current(),before=q?.versionSnapshots?.length||0;
      if(q?.bd195Payment?.mode==='custom'&&!validStages(q.bd195Payment.stages))return alert('Invalid custom payment schedule. Please correct before sending.');
      const terms=q?termsFor(q,null):null;
      if(q&&(!terms||!Array.isArray(terms.schedule)||terms.schedule.some(st=>!st.key||!Number.isFinite(st.amount)||st.amount<0)||terms.schedule.reduce((n,st)=>n+asCents(st.amount),0)!==asCents(qgrand(q))))return alert('Payment schedule does not reconcile to the quotation total. Correct the payment template before issuing.');
      const res=old.apply(this,arguments);
      function freeze(){if(q&&(q.versionSnapshots?.length||0)>before){
        const snap=q.versionSnapshots[q.versionSnapshots.length-1];
        if(!snap.bd195PaymentSnapshot){snap.bd195PaymentSnapshot=clone(terms);save();}
      }}
      if(res&&typeof res.then==='function')return res.then(x=>{freeze();return x;});
      freeze();return res;
    };
  }
  if(typeof v11LeanRevisionSnapshot==='function'){
    const old=v11LeanRevisionSnapshot;
    v11LeanRevisionSnapshot=function(q,p,snap){
      const out=old.apply(this,arguments);
      if(snap?.bd195PaymentSnapshot){const terms=snap.bd195PaymentSnapshot;out.bd195_payment_visible=terms.mode==='custom';out.payment_schedule=terms.mode==='hidden'?[]:clone(terms.schedule||[]);out.bd195_payment_version=API_VERSION;}
      else if(q?.bd195Payment?.mode==='custom'){out.payment_schedule=basePaymentSchedule(q);}
      return out;
    };
  }
  // Custom schedules must not accidentally flow through the legacy five-stage invoice creator.
  // Phase 2 will offer invoice options for signed revision stages and authorized custom billing.
  if(typeof window.v187CreateInvoice==='function'){
    const old=window.v187CreateInvoice;
    window.v187CreateInvoice=function(){
      const mode=document.getElementById('v187_mode')?.value;
      const q=S.quotes.find(x=>x.id===document.getElementById('v187_quote')?.value);
      if(mode==='stage'&&q?.bd195Payment?.mode==='custom')return alert('Custom quotation payment stages are not enabled for invoice creation yet. Do not use legacy stage invoicing for this quotation. Signed-schedule invoice integration is the next phase.');
      return old.apply(this,arguments);
    };
  }
  // The modal preview displays the LOA as its own full-size sheet. The ORIGINAL
  // LOA remains inside the quotation HTML (hidden on screen only) so Print / PDF,
  // historical snapshots and signing evidence still use the unmodified source.
  if(typeof modal==='function'){
    const old=modal;
    modal=function(){
      const result=old.apply(this,arguments);
      const paper=document.querySelector('#mb .previewPaper:not(.v195LoaPaper)');
      const letter=paper?.querySelector(':scope > .v193Letter');
      if(letter&&!letter.classList.contains('v195OriginalLoa')){
        const dup=letter.cloneNode(true);
        letter.classList.add('v195OriginalLoa');dup.classList.add('v195LetterDisplay');
        const separate=document.createElement('div');separate.className='previewPaper v195LoaPaper';separate.appendChild(dup);
        paper.insertAdjacentElement('afterend',separate);
      }
      return result;
    };
  }
  const css=document.createElement('style');css.id='bd-v195-schedule-and-loa-style';css.textContent=`
    .v195ScheduleCard{margin:14px 0}.v195ScheduleCard .field{margin:10px 0}.v195Stage{display:grid;grid-template-columns:minmax(0,2fr) minmax(90px,1fr) auto;gap:10px;align-items:end;margin:9px 0}.v195Stage label{font-size:12px;font-weight:650}.v195Stage input{display:block;width:100%;padding:9px;border:1px solid #bbb;border-radius:7px;margin-top:4px}.v195Stage .btn{margin-bottom:1px}
    @media screen{.previewPaper .v193Letter.v195OriginalLoa{display:none!important}.v195LoaPaper{box-sizing:border-box!important;margin:24px auto 0!important;background:#fff!important;box-shadow:0 8px 24px rgba(0,0,0,.12)!important;border:1px solid #d7dbe1!important;padding:12mm 14mm!important;max-width:100%!important}.v195LoaPaper .v193Letter.v195LetterDisplay{box-sizing:border-box!important;display:block!important;position:static!important;width:100%!important;max-width:none!important;min-height:250mm!important;padding:0!important;margin:0!important;border:0!important;box-shadow:none!important;break-before:auto!important;page-break-before:auto!important}}
    @media screen and (max-width:700px){.v195Stage{grid-template-columns:1fr}.v195LoaPaper{padding:7mm 5mm!important}.v195LoaPaper .v193Letter.v195LetterDisplay{min-height:220mm!important}}
  `;document.head.appendChild(css);
  window.BD195={version:API_VERSION,validStages,stagedSchedule};
})();
