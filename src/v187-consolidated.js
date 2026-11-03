/* Brick & Decor v0.18.7 - quotation safety, newest-first screens and
   five-stage deposit/invoicing. Frontend-only until approved DB migration.
   Does not mutate or rewrite any existing invoice or payment. */
(function () {
  'use strict';
  const fin = window.BD187Finance;
  if (!fin) { console.error('v0.18.7 finance helpers missing; changes disabled'); return; }
  const el = id => document.getElementById(id);
  const escText = value => typeof esc === 'function' ? esc(String(value??'')) : String(value??'');
  const fmt = value => typeof money === 'function' ? money(Number(value)||0) : 'S$'+Number(value||0).toFixed(2);
  const values = host => JSON.stringify(Array.from(host.querySelectorAll('input,select,textarea')).map(x=>[x.id,x.value,x.type==='checkbox'?x.checked:null]));
  let editorHost = null;
  let originalInputs = null;
  let editorChanged = false;
  let editorInitQueued = false;

  // Never discard the quotation scope merely because the backdrop is clicked.
  // Capture runs before the original v185 bubble listener, leaving all other
  // popup and signing flows untouched.
  document.addEventListener('click',event => {
    if (event.target?.id === 'v182_scope_host') {
      event.stopImmediatePropagation();
      event.preventDefault();
    }
  }, true);
  function observeEditor() {
    const host = el('v182_scope_host');
    if (!host) {
      editorHost = null; originalInputs = null; editorChanged = false;
      editorInitQueued = false; return;
    }
    if (host !== editorHost) {
      editorHost = host; originalInputs = null; editorChanged = false;
      if (!editorInitQueued) {
        editorInitQueued = true;
        // Allow v185 to convert Item / Service inputs to textareas first.
        setTimeout(() => {
          editorInitQueued = false;
          if (editorHost === host && host.isConnected) originalInputs = values(host);
        }, 0);
      }
    }
  }
  new MutationObserver(observeEditor).observe(document.body,{childList:true,subtree:true});
  document.addEventListener('input',event=>{ if(editorHost?.contains(event.target)) editorChanged=true; },true);
  document.addEventListener('change',event=>{ if(editorHost?.contains(event.target)) editorChanged=true; },true);
  const originalCancel = window.v182CancelScope;
  if (typeof originalCancel === 'function') {
    window.v182CancelScope = function () {
      const host=el('v182_scope_host');
      const dirty=host && (editorChanged || (originalInputs!==null && values(host)!==originalInputs));
      if (dirty && !window.confirm('Discard the unsaved quotation changes?')) return;
      return originalCancel.apply(this,arguments);
    };
  }
  window.addEventListener('beforeunload',event=>{
    const host=el('v182_scope_host');
    if (host && (editorChanged || (originalInputs!==null && values(host)!==originalInputs))) {
      event.preventDefault();event.returnValue='';
    }
  });

  // The original base() applies access/filter rules. Sort the filtered results,
  // not the source arrays, to avoid changing persisted order or quotation scope.
  window.v187NewestCaseQuotes = fin.newestFirst;
  const originalBase = base;
  base = function (rows,projector) { return fin.newestFirst(originalBase(rows,projector)); };
  const originalInvTable = invTable;
  invTable = function(rows,context) { return originalInvTable(fin.newestFirst(rows),context); };

  // Turn the original first-10% stage into two collection events:
  // $1,000 at confirmation, then the unpaid remainder of the first 10%.
  // Deposit offsets subsequent percentages for small contracts.
  const originalPaymentSchedule = paymentSchedule;
  paymentSchedule = function (quote) {
    const legacy=originalPaymentSchedule(quote);
    const total=Number(qgrand(quote)||0);
    // Once a case deposit has been invoiced, use its ACTUAL invoiced amount
    // (not a fixed S$1,000) to calculate the remaining first 10%.
    const billedDeposit=(S.invoices||[]).filter(i=>i.p===quote.p && i.paymentStageKey==='deposit' && !fin.isVoided(i))
      .reduce((sum,i)=>sum+Number(i.amount||0),0);
    const depositBasis=billedDeposit>0?billedDeposit:(total<1000?total*Number(legacy[0]?.pct||10)/100:1000);
    let planned;
    try { planned=fin.plan(total,legacy.map(x=>Number(x.pct)),depositBasis); }
    catch(error){ console.warn('Payment setup requires correction in Company Master:',error.message);return legacy; }
    const labels=[
      'Initial deposit — quotation preparation',
      'Stage 1 — 10% down payment less initial deposit',
      'Stage 2 — '+(legacy[1]?.label||'45% progress payment'),
      'Stage 3 — '+(legacy[2]?.label||'40% progress payment'),
      'Stage 4 — '+(legacy[3]?.label||'5% final payment')
    ];
    return planned.map((stage,index)=>({...stage,label:labels[index],stageIndex:index}));
  };

  // Pre-quotation deposits belong to the CASE, not to a quotation that may
  // not exist yet. This makes one deposit follow the case across revisions.
  const caseInvoices = projectId => S.invoices.filter(i=>i.p===projectId);
  const quoteInvoices = quote => caseInvoices(quote.p);
  function summary(quote) { return fin.invoiceTotals(quoteInvoices(quote),Number(qgrand(quote)||0)); }
  function stat(label,number){return `<div class="v187BillingMetric"><span>${escText(label)}</span><strong>${fmt(number)}</strong></div>`;}
  function summaryHtml(quote) {
    const d=summary(quote);
    return `<section class="v187BillingSummary"><h3>Billing & Collection Summary</h3><div class="v187BillingGrid">
      ${stat('Contract Amount',d.contract)}${stat('Total Case Invoices',d.invoiced)}${stat('Customer Payments Received',d.received)}
      ${stat('Outstanding Invoices',d.outstanding)}${stat('Remaining to Invoice',d.remainingToInvoice)}${stat('Contract Balance to Collect',d.remainingToCollect)}
    </div>${d.overbilled?`<div class="dangerbox">Existing case invoices exceed this quotation by ${fmt(d.overbilled)}. Reconcile the deposit before issuing further invoices.</div>`:''}
    <div class="v187BillingHint">Case-level pre-quotation deposits are included. This browser-local finance preview is not yet shared Supabase accounting.</div></section>`;
  }
  function caseSummaryHtml(project){
    const quotes=fin.newestFirst(S.quotes.filter(q=>q.p===project.id && q.status!=='Draft'));
    const accepted=quotes.filter(q=>q.status==='Accepted');
    const chosen=accepted.length?[accepted[0]]:(quotes.length?[quotes[0]]:[]);
    const invoices=caseInvoices(project.id);
    if(!chosen.length){
      const totals=fin.invoiceTotals(invoices,0);
      return `<section class="v187BillingSummary"><h3>Case Deposit & Collection Summary</h3>
        <div class="v187BillingHint"><b>Quotation not yet sent.</b> An initial deposit invoice (S$1,000 default; amount editable) can be issued for any open case. The contract balance will be calculated after the quotation is confirmed.</div>
        <div class="v187BillingGrid">${stat('Deposit / Case Invoices',totals.invoiced)}${stat('Payments Received',totals.received)}${stat('Outstanding Invoices',totals.outstanding)}</div>
        <div class="v187BillingHint">The deposit is part of the eventual contract, not an extra charge. This preview is stored in the current browser.</div></section>`;
    }
    const basis=Number(qgrand(chosen[0])||0);
    const d=fin.invoiceTotals(invoices,basis);
    return `<section class="v187BillingSummary"><h3>Case Billing & Collection Summary</h3>
      <div class="v187BillingHint">Contract basis: ${escText(chosen[0].id)} (${accepted.length?'accepted quotation':'latest sent quotation'}). Pre-quotation deposits are included. Approved variation orders are not included in this provisional basis.</div>
      <div class="v187BillingGrid">${stat('Quotation Contract Basis',d.contract)}${stat('Total Case Invoices',d.invoiced)}${stat('Case Payments Received',d.received)}
        ${stat('Outstanding Case Invoices',d.outstanding)}${stat('Contract Balance to Invoice',d.remainingToInvoice)}${stat('Contract Balance to Collect',d.remainingToCollect)}
      </div>${d.overbilled?`<div class="dangerbox">Existing case invoices exceed the current quotation basis by ${fmt(d.overbilled)}. Reconcile before invoicing further.</div>`:''}
      <div class="v187BillingHint">Current-browser records only; shared Supabase finance storage is not yet enabled.</div>
    </section>`;
  }
  const oldCaseInvoiceTab=caseInvoiceTab;
  caseInvoiceTab=function(project){return caseSummaryHtml(project)+oldCaseInvoiceTab(project);};
  const oldCasePaymentTab=casePaymentTab;
  casePaymentTab=function(project){return caseSummaryHtml(project)+oldCasePaymentTab(project);};

  // The deposit is available as soon as a case is OPEN, even without a quote.
  // Later progress stages require a sent/accepted quotation and inherit the
  // case deposit as a credit to the first 10% (whether paid yet or not).
  let editorContext=null;
  const activeCase = project => !!project && project.status!=='Closed' && canP(project);
  function availableCases(caseId='') {
    return fin.newestFirst(S.projects.filter(p=>activeCase(p) && (!caseId||p.id===caseId)));
  }
  function availableQuotes(caseId='') {
    return fin.newestFirst(S.quotes.filter(q=>q.status!=='Draft' && Number(qgrand(q)||0)>0 &&
      (!caseId||q.p===caseId) && activeCase(S.projects.find(p=>p.id===q.p))));
  }
  function currentMode(){return el('v187_mode')?.value||'deposit';}
  function currentCase(){return S.projects.find(p=>p.id===el('v187_case')?.value);}
  function currentQuote(){return S.quotes.find(q=>q.id===el('v187_quote')?.value);}
  function currentStage(){return el('v187_stage')?.value||'';}
  function stageDisabled(quote,stage){
    const cfg=originalPaymentSchedule(quote);
    return fin.stageAlreadyBilled(quoteInvoices(quote),stage.key,Number(cfg[0]?.pct||10));
  }
  function depositDisabled(project){return fin.stageAlreadyBilled(caseInvoices(project.id),'deposit',10);}
  function selectableStages(quote) {
    const stages=paymentSchedule(quote).filter(x=>x.key!=='deposit');
    return stages.map(s=>`<option value="${escText(s.key)}" ${stageDisabled(quote,s)?'disabled':''}>${escText(s.label)} — ${fmt(s.amount)}${stageDisabled(quote,s)?' (already invoiced)':''}</option>`).join('')+
      '<option value="custom">Custom / Other Collection Milestone</option>';
  }
  function modeChanged(){
    const deposit=currentMode()==='deposit';
    if(el('v187_case_wrap'))el('v187_case_wrap').style.display=deposit?'block':'none';
    if(el('v187_quote_wrap'))el('v187_quote_wrap').style.display=deposit?'none':'block';
    if(el('v187_stage_wrap'))el('v187_stage_wrap').style.display=deposit?'none':'block';
    if(el('v187_custom_wrap'))el('v187_custom_wrap').style.display='none';
    if(el('v187_pct_wrap'))el('v187_pct_wrap').style.display=deposit?'none':'block';
    if(el('v187_reason_wrap'))el('v187_reason_wrap').style.display='block';
    if(deposit)showDepositDetails();else showQuoteDetails();
  }
  function showDepositDetails(){
    const project=currentCase();if(!project)return;
    const existing=caseInvoices(project.id).filter(i=>!fin.isVoided(i));
    const already=depositDisabled(project);
    const contracted=availableQuotes(project.id)[0];
    if(el('v187_stats'))el('v187_stats').innerHTML=
      `<b>Case:</b> ${escText(project.client)} &nbsp; <b>Existing Invoices:</b> ${fmt(existing.reduce((n,i)=>n+Number(i.amount||0),0))}`+
      (contracted?` &nbsp; <b>Latest Quotation:</b> ${fmt(qgrand(contracted))}`:' &nbsp; <b>Quotation:</b> not yet sent');
    if(el('v187_amount'))el('v187_amount').value='1000.00';
    if(el('v187_pct'))el('v187_pct').value='';
    if(el('v187_create'))el('v187_create').disabled=already;
    if(el('v187_note'))el('v187_note').textContent=already
      ?'A deposit/down-payment invoice already exists for this case. Do not issue a duplicate; use the existing invoice or move to quotation stages.'
      :'Issue the S$1,000 deposit invoice now, even before preparing/sending a quotation. Record the payment on the invoice. It will reduce the first 10% due later.';
  }
  function showQuoteDetails(){
    const q=currentQuote();if(!q)return;
    const contract=summary(q),schedule=paymentSchedule(q);
    if(schedule.length!==5){
      if(el('v187_stats'))el('v187_stats').textContent='Company Master percentages must total 100% before stage invoicing.';
      if(el('v187_stage'))el('v187_stage').innerHTML='<option value="">Correct the payment template first</option>';
      if(el('v187_create'))el('v187_create').disabled=true;
      return;
    }
    if(el('v187_stats'))el('v187_stats').innerHTML=
      `<b>Contract:</b> ${fmt(contract.contract)} &nbsp; <b>Case Invoiced:</b> ${fmt(contract.invoiced)} &nbsp; <b>Remaining to Invoice:</b> ${fmt(contract.remainingToInvoice)}`;
    const depositIssued=fin.stageAlreadyBilled(quoteInvoices(q),'deposit',Number(originalPaymentSchedule(q)[0]?.pct||10));
    const stageEl=el('v187_stage');
    if(stageEl){
      stageEl.innerHTML=selectableStages(q);
      stageEl.value=Array.from(stageEl.options).find(x=>!x.disabled)?.value||'custom';
    }
    if(el('v187_create'))el('v187_create').disabled=!depositIssued||contract.remainingToInvoice<=0;
    if(el('v187_note') && !depositIssued)el('v187_note').textContent='Create the initial case deposit invoice first, even if the quotation is already ready.';
    else updateStage();
  }
  function updateStage(){
    const q=currentQuote(),key=currentStage();if(!q)return;
    const custom=key==='custom';
    if(el('v187_custom_wrap'))el('v187_custom_wrap').style.display=custom?'block':'none';
    const stage=paymentSchedule(q).find(s=>s.key===key),remaining=summary(q).remainingToInvoice;
    const amount=custom?Math.min(1000,remaining):Math.min(Number(stage?.amount||0),remaining);
    if(el('v187_pct'))el('v187_pct').value=qgrand(q)?Number((amount/qgrand(q)*100).toFixed(4)):0;
    if(el('v187_amount'))el('v187_amount').value=Number(amount.toFixed(2)).toFixed(2);
    if(el('v187_note'))el('v187_note').textContent=custom
      ?'Enter a custom milestone and amount; the total cannot exceed the uninvoiced contract balance.'
      :'The percentage and amount are editable for this invoice. Historical invoices and payments will not change.';
  }
  function percentChanged(){
    if(currentMode()==='deposit')return;
    const q=currentQuote();if(!q)return;
    const pct=Number(el('v187_pct')?.value||0);
    if(el('v187_amount'))el('v187_amount').value=fin.money(Number(qgrand(q)||0)*pct/100).toFixed(2);
  }
  function amountChanged(){
    if(currentMode()==='deposit')return;
    const q=currentQuote();if(!q)return;
    const amount=Number(el('v187_amount')?.value||0),total=Number(qgrand(q)||0);
    if(el('v187_pct'))el('v187_pct').value=total?(amount/total*100).toFixed(4):0;
  }
  window.v187ModeChanged=modeChanged;
  window.v187CaseChanged=showDepositDetails;
  window.v187QuoteChanged=showQuoteDetails;
  window.v187StageChanged=updateStage;
  window.v187PercentChanged=percentChanged;
  window.v187AmountChanged=amountChanged;

  function openInvoice(caseId=''){
    const projects=availableCases(caseId),qs=availableQuotes(caseId);
    if(!projects.length){toast('No open case is available to invoice.');return;}
    editorContext={caseId};
    const depositOptions=projects.map(p=>`<option value="${escText(p.id)}">${escText(p.client)} — ${escText(p.site||p.name||p.id)} (${escText(co(p.co).name)})</option>`).join('');
    const quoteOptions=qs.map(q=>`<option value="${escText(q.id)}">${escText(q.id)} — ${escText(q.client)} — ${fmt(qgrand(q))}</option>`).join('');
    const initialCase=projects[0];
    const defaultMode=depositDisabled(initialCase) && qs.length?'stage':'deposit';
    const typeOptions=`<option value="deposit" ${defaultMode==='deposit'?'selected':''}>Deposit — S$1,000 from any open case</option>`+
      (qs.length?`<option value="stage" ${defaultMode==='stage'?'selected':''}>Stage 1–4 / Custom — from sent quotation</option>`:'');
    modal(`<h2>Create Customer Invoice</h2>
      <div class="v187InvoicePanel"><b>Collection order:</b> S$1,000 case deposit before quotation → Stage 1: balance of 10% → Stage 2: 45% → Stage 3: 40% → Stage 4: 5%. The deposit is included in the contract total, not an extra charge.</div>
      <div class="v187InvoiceForm">
        <div class="field v187Full"><label>Invoice Type</label><select id="v187_mode" onchange="v187ModeChanged()">${typeOptions}</select></div>
        <div class="field v187Full" id="v187_case_wrap"><label>Open Case / Client</label><select id="v187_case" onchange="v187CaseChanged()">${depositOptions}</select></div>
        <div class="field v187Full" id="v187_quote_wrap"><label>Sent Quotation / Case</label><select id="v187_quote" onchange="v187QuoteChanged()">${quoteOptions}</select></div>
        <div class="v187Full" id="v187_stats"></div>
        <div class="field v187Full" id="v187_stage_wrap"><label>Collection Stage</label><select id="v187_stage" onchange="v187StageChanged()"></select></div>
        <div class="field v187Full" id="v187_custom_wrap" style="display:none"><label>Custom Collection Description</label><input id="v187_custom_label" placeholder="Extra progress payment by agreement" maxlength="120"></div>
        <div class="field" id="v187_pct_wrap"><label>Invoice Amount (% of Contract)</label><input id="v187_pct" type="number" min="0" step="0.0001" oninput="v187PercentChanged()"></div>
        <div class="field"><label>Invoice Amount (S$)</label><input id="v187_amount" type="number" min="0.01" step="0.01" oninput="v187AmountChanged()"></div>
        <div class="field"><label>Due Date</label><input id="v187_due" type="date" value="${today()}"></div>
        <div class="field" id="v187_reason_wrap"><label>Reason for Adjustment (required if deposit ≠ S$1,000)</label><input id="v187_reason" maxlength="240" placeholder="e.g. Customer-agreed collection amount"></div>
        <div class="v187Full v187BillingHint" id="v187_note"></div>
      </div><div class="v187InvoiceFoot"><button class="btn" onclick="closeModal()">Cancel</button><button class="btn p" id="v187_create" onclick="v187CreateInvoice()">Create Invoice</button></div>`);
    modeChanged();
  }
  window.v187CreateInvoice=function(){
    const btn=el('v187_create');if(!btn||btn.disabled)return;
    if(!editorContext)return;
    const depositMode=currentMode()==='deposit';
    const q=depositMode?null:currentQuote();
    const project=depositMode?currentCase():S.projects.find(p=>p.id===q?.p);
    if(!activeCase(project))return toast('Open case access is required.');
    const amountText=el('v187_amount')?.value;
    const amount=Number(amountText);
    if(!Number.isFinite(amount)||amount<=0||fin.cents(amount)!==Math.round(amount*100))return toast('Enter a valid positive invoice amount.');
    const amt=fin.money(amount),due=el('v187_due')?.value,reason=String(el('v187_reason')?.value||'').trim();
    if(!due)return toast('Please select an invoice due date.');
    const caseExisting=caseInvoices(project.id).filter(i=>!fin.isVoided(i));
    let label,key,pct=0,planned=null,contract=null;
    if(depositMode){
      if(depositDisabled(project))return toast('This case already has an initial deposit/down-payment invoice.');
      if(fin.cents(amt)!==100000 && reason.length<3)return toast('Please record the reason for a deposit amount other than S$1,000.');
      const quote=availableQuotes(project.id)[0];
      if(quote){
        contract=Number(qgrand(quote)||0);
        const totals=fin.invoiceTotals(caseExisting,contract);
        if(fin.cents(amt)>fin.cents(totals.remainingToInvoice))return toast('Deposit would exceed the available quotation balance.');
        pct=contract?Number((amt/contract*100).toFixed(4)):0;
      }
      key='deposit';label='Initial Deposit — Quotation Preparation';planned=1000;
    }else{
      if(!q||q.status==='Draft')return toast('Send the quotation before creating progress invoices.');
      contract=Number(qgrand(q)||0);
      const previousDeposit=fin.stageAlreadyBilled(caseExisting,'deposit',Number(originalPaymentSchedule(q)[0]?.pct||10));
      if(!previousDeposit)return toast('Create the case deposit invoice first.');
      const stageKey=currentStage(),stages=paymentSchedule(q),stage=stages.find(x=>x.key===stageKey);
      if(stageKey!=='custom' && (!stage || stageDisabled(q,stage)))return toast('Stage already invoiced or unavailable.');
      if(!stageKey)return toast('Select a collection stage.');
      const customLabel=String(el('v187_custom_label')?.value||'').trim();
      if(stageKey==='custom'&&customLabel.length<3)return toast('Enter a description for this custom collection.');
      const totals=fin.invoiceTotals(caseExisting,contract);
      if(fin.cents(amt)>fin.cents(totals.remainingToInvoice))return toast('Cannot invoice more than the remaining case contract balance.');
      key=stageKey==='custom'?'custom:'+Date.now():stageKey;
      label=stageKey==='custom'?customLabel:stage.label;
      pct=contract?Number((amt/contract*100).toFixed(4)):0;
      planned=stage?.amount??null;
      if(!Number.isFinite(pct)||pct<0||pct>100)return toast('Enter a valid contract percentage.');
    }
    const invoice={id:docNo('I',project.co),p:project.id,co:project.co,
      client:project.client,project:project.name,idUser:project.idUser,amount:amt,due,created:today(),
      createdAt:new Date().toISOString(),status:'Unpaid',stage:label,stagePct:pct,
      quoteId:q?.id||'',payments:[],paymentStageKey:key,plannedAmount:planned,
      plannedPct:depositMode?null:paymentSchedule(q).find(x=>x.key===currentStage())?.pct??null,
      customAmount:depositMode?fin.cents(amt)!==100000:(key.startsWith('custom:')||fin.cents(amt)!==fin.cents(planned)),
      adjustmentReason:reason,contractAmountAtIssue:contract,billingVersion:'v0.18.7.1'};
    btn.disabled=true;
    try{
      S.invoices.push(invoice);
      activity(project,'Customer invoice created',`${invoice.id} · ${invoice.stage} · ${fmt(invoice.amount)}${reason?' · '+reason:''}`);
      save();closeModal();toast('Customer invoice created. Record payment from its invoice row.');
      if(editorContext.caseId){caseSub='invoice';show('cases');}else show('invoices');
      editorContext=null;
    }catch(error){btn.disabled=false;console.error('Invoice creation failed',error);toast('Invoice creation not completed. Please review.');}
  };
  newStageInvoice=function(){openInvoice('');};
  newStageInvoiceForCase=function(projectId){openInvoice(projectId);};
  saveStageInvoice=function(){window.v187CreateInvoice();};
  saveCaseStageInvoice=function(){window.v187CreateInvoice();};

})();
