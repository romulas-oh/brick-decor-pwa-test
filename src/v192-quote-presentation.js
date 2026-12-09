/* Brick & Decor v0.19.2 -- quotation presentation only.
   No data, pricing, company, session, Supabase, or stored-revision mutations. */
(function(){
  'use strict';
  const oldWarranty='12 Mths Warranty With Guaranteed After Sales Service on Water Proofing';
  const newWarranty='12 Months Warranty With Guaranteed After Sales Service on Water Proofing';
  const secondWarranty='24 Months Warranty With Guaranteed After Sales Service on Workmanship';
  const pink='#F5DEE5',pinkText='#583042',red='#B4232E';
  const canonical=text=>String(text||'').replace(oldWarranty,newWarranty);
  const isWarranty=text=>[oldWarranty,newWarranty,secondWarranty].includes(String(text||'').trim());
  const addStyle=(node,property,value)=>node?.style?.setProperty(property,value,'important');

  // The quotation prints in a separate window, where the main-page stylesheet is
  // not guaranteed to load. Inline styles survive the existing Print/Save PDF flow.
  function markSection(node){
    addStyle(node,'background-color',pink);
    addStyle(node,'color',pinkText);
    addStyle(node,'padding','6px 8px');
    addStyle(node,'-webkit-print-color-adjust','exact');
    addStyle(node,'print-color-adjust','exact');
  }
  function markWarranty(name,amount){
    if(!isWarranty(name?.textContent))return;
    name.textContent=canonical(name.textContent);
    addStyle(name,'color',red);
    if(amount){addStyle(amount,'color',red);addStyle(amount,'font-weight','700');}
  }
  function present(html,type){
    if(typeof html!=='string'||typeof document==='undefined')return html;
    const host=document.createElement('div');host.innerHTML=html;
    if(type==='preview'){
      host.querySelectorAll('.v14PrintSection,.v13PrintSection,.v17PrintSection').forEach(markSection);
      host.querySelectorAll('.v14ScopeTable tr,.v13ScopeTable tr,.v17ScopeTable tr').forEach(tr=>{
        const cells=tr.querySelectorAll('td');
        if(cells.length<2)return;
        const name=cells[0].querySelector('b');
        if(name)markWarranty(name,cells[cells.length-1]);
      });
    }
    if(type==='builder'){
      host.querySelectorAll('.v15StandardLine').forEach(row=>{
        const name=row.querySelector('b');
        if(name)markWarranty(name,row.querySelector('.v14BuilderAmount,.amountWord'));
      });
    }
    return host.innerHTML;
  }
  // Existing v0.18.8 wrappers and v0.19.1 saved-order logic remain unchanged.
  if(typeof quotePreviewHtml==='function'){
    const original=quotePreviewHtml;
    quotePreviewHtml=function(){return present(original.apply(this,arguments),'preview');};
  }
  if(typeof quoteDetail==='function'){
    const original=quoteDetail;
    quoteDetail=function(){return present(original.apply(this,arguments),'builder');};
  }
  // When staff opens a legacy Professional Services edit panel, suggest the
  // corrected text without silently changing the persisted quotation content.
  ['v15EditStandardServices','v16EditStandardServices'].forEach(key=>{
    const original=window[key];
    if(typeof original!=='function')return;
    window[key]=function(){
      const result=original.apply(this,arguments);
      document.querySelectorAll('.v15_std_name,.v16_std_name').forEach(input=>{
        if(input.value===oldWarranty)input.value=newWarranty;
      });
      return result;
    };
  });
  if(!document.getElementById('bd-v192-quote-styles')){
    const style=document.createElement('style');style.id='bd-v192-quote-styles';
    style.textContent=`
      .v14BuilderSectionHead{background:${pink}!important;color:${pinkText}!important}
      .v14BuilderSectionHead h3,.v14BuilderSectionHead .small{color:${pinkText}!important}
      .v14BuilderSectionHead .actions .btn{border-color:#CBAEB8}
      .v14PrintSection,.v13PrintSection,.v17PrintSection{background:${pink}!important;color:${pinkText}!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}
      @media print{.v14PrintSection,.v13PrintSection,.v17PrintSection{background:${pink}!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}}
    `;
    document.head.appendChild(style);
  }
  window.BD192Presentation={canonical,isWarranty,version:'0.19.2'};
})();
