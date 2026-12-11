/* v0.19.6A: local draft company transfer and safe quotation description styling.
   No network calls, SQL, or automatic record migration. */
(function(root){
'use strict';
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const clone=x=>JSON.parse(JSON.stringify(x));
const safe=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const lines=(s,br)=>br?safe(s).replace(/\r?\n/g,'<br>'):safe(s);
function ranges(text,input){
  if(!Array.isArray(input))return [];
  const sorted=input.filter(a=>Array.isArray(a)&&a.length===2&&Number.isInteger(a[0])&&Number.isInteger(a[1])&&a[0]>=0&&a[1]>a[0]&&a[1]<=text.length).map(a=>a.slice()).sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  const out=[];for(const a of sorted){const last=out[out.length-1];if(last&&a[0]<=last[1])last[1]=Math.max(last[1],a[1]);else out.push(a);}return out;
}
function matching(text,style){return style?.text===text?ranges(text,style.ranges):[];}
function html(text,style,br=true){
  text=String(text??'');let end=0,out='';for(const [a,b] of matching(text,style)){out+=lines(text.slice(end,a),br)+`<span style="color:#B4232E!important">${lines(text.slice(a,b),br)}</span>`;end=b;}return out+lines(text.slice(end),br);
}
function styleFor(text,rs){return {text,ranges:ranges(text,rs)};}
function trimmedStyle(raw,style){const text=raw.trim(),lead=raw.length-raw.trimStart().length;return styleFor(text,matching(raw,style).map(([a,b])=>[Math.max(0,a-lead),Math.min(text.length,b-lead)]));}
function publicStyles(snap){return (snap?.items||[]).flatMap((it,n)=>{const text=String(it.desc||''),rs=matching(text,it.bd196Red);return rs.length?[{lineNo:n+1,name:String(it.name||''),text,ranges:rs}]:[];});}
function publicItems(s){const items=Array.isArray(s?.items)?s.items:[],styles=s?.revision_snapshot?.bd196_description_styles;if(!Array.isArray(styles))return items;return items.map((it,n)=>{const lineNo=Number(it.line_no??n+1),matches=styles.filter(x=>x.lineNo===lineNo&&x.name===String(it.item_name||'')&&x.text===String(it.description||''));return matches.length===1?{...it,bd196Red:styleFor(matches[0].text,matches[0].ranges)}:it;});}
const collections=['invoices','sup','vos','dos','pos','costs','comm'];
function eligible(state,p,actor,canCompany,targetId){
  if(!p||!actor||!canCompany(p.co))return 'No access to this case.';
  const assigned=Array.isArray(p.idUsers)&&p.idUsers.length?p.idUsers:[p.idUser];
  if(actor.role!=='Superadmin'&&!assigned.includes(actor.id))return 'Only an assigned ID or Superadmin can transfer this case.';
  if(!['New Lead','Quotation Draft','Planning'].includes(p.status)||p.closeRequest||p.closingSnapshot||Number(p.progress||0)>0)return 'Only uncommitted, pre-contract cases can be transferred here.';
  const qs=(state.quotes||[]).filter(q=>q.p===p.id),ids=qs.map(q=>q.id);
  if(new Set(ids).size!==ids.length)return 'Duplicate quotation identifiers require reconciliation.';
  if(qs.some(q=>q.co!==p.co||q.status!=='Draft'||q.lastSent||q.clientApproval||q.esign?.backend||q.esign?.requestId||q.esign?.token||q.esign?.status||q.esign?.backendStatus||q.esignHistory?.length||q.versions?.length||q.versionSnapshots?.length))return 'Issued, approved or E-sign quotations require a separate reissue/reconciliation workflow.';
  const related=r=>r.p===p.id||r.caseId===p.id||r.caseNo===p.id||r.caseNo==='LOCAL-'+p.id||ids.includes(r.quoteId)||ids.includes(r.originalQuoteId);
  for(const k of collections)if((state[k]||[]).some(related))return 'Existing '+k+' records require reconciliation first.';
  if((p.adjustments||[]).length)return 'Existing case adjustments require reconciliation first.';
  if((state.documentEsign||[]).some(r=>related(r)||ids.some(id=>r.no===id||String(r.no||'').startsWith(id+'-'))))return 'Existing document E-sign records require reconciliation first.';
  if(targetId!==undefined){const c=(state.companies||[]).find(x=>x.id===targetId);if(!c||targetId===p.co||!canCompany(targetId))return 'Choose a different company you are authorized to access.';if(!Number.isFinite(Number(c.gstRate))||Number(c.gstRate)<0||Number(c.gstRate)>100||!String(c.prefix||c.short||'').trim())return 'Destination company GST or numbering configuration is invalid.';}
  return '';
}
function availableNo(state,base,reserved=[]){
  const used=new Set([...reserved,...(state.quotes||[]).flatMap(q=>[q.id,...(Array.isArray(q.bd196FormerIds)?q.bd196FormerIds:[])])]);
  const m=/^(.*-)(\d+)$/.exec(base);if(!m)throw Error('Unexpected quotation numbering format');let n=Number(m[2]),id=base;
  while(used.has(id)){if(++n>999999)throw Error('Quotation number range exhausted');id=m[1]+String(n).padStart(Math.max(3,m[2].length),'0');}return id;
}
function prepare(state,p,actor,canCompany,target,reason,confirmed,number,net){
  const fail=eligible(state,p,actor,canCompany,target);if(fail)throw Error(fail);
  reason=String(reason||'').trim();if(!reason||reason.length>500||confirmed!==true)throw Error('Record the genuine transfer reason and confirm the actual supplier/contracting entity.');
  const old=(state.companies||[]).find(x=>x.id===p.co),dest=state.companies.find(x=>x.id===target);if(!old||!Number.isFinite(Number(old.gstRate)))throw Error('Source GST configuration is invalid.');
  const qs=(state.quotes||[]).filter(q=>q.p===p.id),used=[],quotes=qs.map(q=>{const subtotal=Math.round(Number(net(q))*100);if(!Number.isSafeInteger(subtotal)||subtotal<0)throw Error('Invalid quotation net amount');const id=availableNo(state,number(target),used);used.push(id);const raw=Number(net(q)),oldTax=raw*Number(old.gstRate)/100,newTax=raw*Number(dest.gstRate)/100;return {from:q.id,to:id,net:subtotal/100,beforeGst:Math.round(oldTax*100)/100,afterGst:Math.round(newTax*100)/100,before:Math.round((raw+oldTax)*100)/100,after:Math.round((raw+newTax)*100)/100};});
  return {caseId:p.id,from:p.co,to:target,reason,by:actor.id,quotes};
}
function apply(state,plan,date,actorName){
  const p=state.projects.find(x=>x.id===plan.caseId);if(!p||p.co!==plan.from)throw Error('Case changed; reopen transfer.');
  const qs=plan.quotes.map(r=>{const q=state.quotes.find(x=>x.id===r.from&&x.p===p.id);if(!q||q.co!==plan.from)throw Error('Quotation changed; reopen transfer.');return q;});
  p.co=plan.to;
  qs.forEach((q,i)=>{q.bd196FormerIds=[...new Set([...(q.bd196FormerIds||[]),q.id])];q.id=plan.quotes[i].to;q.co=plan.to;});
  const log={...clone(plan),date};p.bd196CompanyTransfers=[...(p.bd196CompanyTransfers||[]),log];p.activity=[...(p.activity||[]),{date,by:actorName,action:'Issuing company transferred',detail:`${plan.from} → ${plan.to} • ${plan.reason}${plan.quotes.length?' • '+plan.quotes.map(q=>q.from+' → '+q.to).join(', '):''}`}];return log;
}
const api={ranges,matching,html,styleFor,trimmedStyle,publicStyles,publicItems,eligible,availableNo,prepare,apply};
if(typeof module==='object'&&module.exports)module.exports=api;
root.BD196=api;
if(typeof document==='undefined')return;
// The formatting metadata is separate from plain text and never interpreted as user HTML.
// A native textarea remains the only editable control; a noninteractive paint layer
// inside the same field displays styled text without accepting HTML or changing save wiring.
function editor(it,attrs){const text=String(it?.desc||''),style=styleFor(text,matching(text,it?.bd196Red));return `<div class="bd196-red-tools" data-style="${safe(JSON.stringify(style))}"><div class="bd196-red-actions" role="group" aria-label="Description text colour"><button type="button" class="btn s" onmousedown="event.preventDefault()" onclick="BD196.mark(this,'selection')" title="Select wording, then make it red. Select all to colour the entire description." style="color:#B4232E"><b>A</b> Red text</button><button type="button" class="btn s" onmousedown="event.preventDefault()" onclick="BD196.mark(this,'clear')" title="Remove red formatting">Clear red</button></div><div class="bd196-editor-wrap"><div class="bd196-editor-ink" aria-hidden="true"></div><textarea ${attrs} aria-label="Description" onscroll="BD196.sync(this)" onselect="BD196.remember(this)">${safe(text)}</textarea></div></div>`;}
function getStyle(tool){try{return JSON.parse(tool?.dataset.style||'{}')}catch(_){return {};}}
function toolFor(ta){return ta?.closest('.bd196-red-tools');}
function sync(ta){const tool=toolFor(ta),ink=tool?.querySelector('.bd196-editor-ink');if(!ink)return;const cs=getComputedStyle(ta);for(const k of ['fontFamily','fontSize','fontWeight','fontStyle','fontVariant','fontStretch','lineHeight','letterSpacing','wordSpacing','textAlign','textIndent','textTransform','direction','tabSize','paddingTop','paddingRight','paddingBottom','paddingLeft','overflowWrap','wordBreak'])ink.style[k]=cs[k];ink.style.top=(ta.offsetTop+ta.clientTop)+'px';ink.style.left=(ta.offsetLeft+ta.clientLeft)+'px';ink.style.width=ta.clientWidth+'px';ink.style.height=ta.clientHeight+'px';ink.style.color=cs.getPropertyValue('--bd196-ink-color').trim()||'#111827';ink.scrollTop=ta.scrollTop;ink.scrollLeft=ta.scrollLeft;}
function refresh(tool,style){if(!tool)return;tool.dataset.style=JSON.stringify(style);const ink=tool.querySelector('.bd196-editor-ink'),ta=tool.querySelector('textarea');if(!ink||!ta)return;ink.innerHTML=html(style.text,style,false)+(style.text.endsWith('\n')?'\u200b':'');tool.classList.toggle('bd196-painted',style.ranges.length>0);sync(ta);}
const remembered=new WeakMap();
function remember(ta){if(ta&&ta.selectionStart!==ta.selectionEnd)remembered.set(ta,{text:ta.value,a:ta.selectionStart,b:ta.selectionEnd});else if(ta&&document.activeElement===ta)remembered.delete(ta);}
function mark(btn,mode){const tool=btn.closest('.bd196-red-tools'),ta=tool?.querySelector('textarea');if(!ta)return;const text=ta.value,rs=matching(text,getStyle(tool));let a=ta.selectionStart,b=ta.selectionEnd;const prev=remembered.get(ta);if(a===b&&prev?.text===text){a=prev.a;b=prev.b;}if(mode==='selection'){if(a===b)return toast('Select the wording in the description first.');rs.push([a,b]);}refresh(tool,styleFor(text,mode==='clear'?[]:mode==='all'?[[0,text.length]]:rs));ta.focus({preventScroll:true});if(mode==='selection')ta.setSelectionRange(b,b);remembered.delete(ta);}
function read(ta,trim=true){if(!ta)return styleFor('',[]);const style=styleFor(ta.value,matching(ta.value,getStyle(toolFor(ta))));return trim?trimmedStyle(ta.value,style):style;}
// Preserve only demonstrably unchanged prefix/suffix marks; newly typed text is plain.
function editedStyle(text,previous){const old=String(previous?.text??''),rs=matching(old,previous);if(old===text)return styleFor(text,rs);let a=0,b=0;while(a<old.length&&a<text.length&&old[a]===text[a])a++;while(b<old.length-a&&b<text.length-a&&old[old.length-1-b]===text[text.length-1-b])b++;const tail=old.length-b,delta=text.length-old.length,out=[];for(const [l,r] of rs){if(l<a)out.push([l,Math.min(r,a)]);if(r>tail)out.push([Math.max(l,tail)+delta,r+delta]);}return styleFor(text,out);}
function changed(ta){const tool=toolFor(ta);if(tool){remembered.delete(ta);refresh(tool,editedStyle(ta.value,getStyle(tool)));}}
Object.assign(api,{editor,mark,read,changed,sync,remember,editedStyle});
document.addEventListener('input',e=>{if(e.target?.tagName==='TEXTAREA')changed(e.target);});
const mounted=new WeakSet();
const resize=typeof ResizeObserver==='function'?new ResizeObserver(es=>es.forEach(e=>sync(e.target))):null;
function mountEditors(){document.querySelectorAll('.bd196-editor-wrap textarea').forEach(ta=>{if(mounted.has(ta))return;mounted.add(ta);const tool=toolFor(ta);refresh(tool,styleFor(ta.value,matching(ta.value,getStyle(tool))));resize?.observe(ta);});}
if(typeof MutationObserver==='function'){new MutationObserver(ms=>{if(ms.some(m=>Array.from(m.addedNodes).some(n=>n.nodeType===1&&(n.matches?.('.bd196-red-tools')||n.querySelector?.('.bd196-red-tools')))))mountEditors();}).observe(document.body,{childList:true,subtree:true});mountEditors();}
const oldDocNo=docNo;docNo=function(type,company){const no=oldDocNo.apply(this,arguments);return type==='Q'?availableNo(S,no):no;};
let pending=null;
const allowed=c=>canCo(c);
const actor=()=>user();
function options(p){return S.companies.filter(c=>c.id!==p.co&&allowed(c.id));}
function openTransfer(pid){const p=S.projects.find(x=>x.id===pid),err=eligible(S,p,actor(),allowed);if(err)return toast(err);if(!options(p).length)return toast('No other authorized issuing companies.');pending={pid,baseline:JSON.stringify(S)};
  modal(`<h2>Change Issuing Company</h2><p class="small">Draft case only. Customer and scope stay the same. A new quotation number is allocated for the new issuing company; draft GST, totals, LOA and payment stages follow its Company Master.</p><div class="warnbox">Only use this for a genuine change in the actual contracting/supplying entity. Do not change company merely to remove GST from a supply made by the existing company.</div><div class="field"><label>Current company</label><b>${safe(co(p.co).name)}</b></div><div class="field"><label>New issuing company</label><select id="bd196_target" onchange="BD196.transferPreview()"><option value="">Select company</option>${options(p).map(c=>`<option value="${safe(c.id)}">${safe(c.name)} — GST ${safe(c.gstRate)}%</option>`).join('')}</select></div><div id="bd196_transfer_preview"></div><div class="field"><label>Reason for actual entity change</label><textarea id="bd196_reason" rows="3" maxlength="500"></textarea></div><label style="display:flex;align-items:start;gap:8px;margin:12px 0"><input id="bd196_confirm" type="checkbox" style="width:auto;margin-top:3px">I confirm the selected company will genuinely contract with the customer and supply the work.</label><div class="actions"><button class="btn" onclick="closeModal()">Cancel</button><button class="btn p" onclick="BD196.commitTransfer()">Confirm Transfer</button></div>`);
}
function plan(p,target,reason,confirm){return prepare(S,p,actor(),allowed,target,reason,confirm,c=>docNo('Q',c),qnet);}
function transferPreview(){const box=$('bd196_transfer_preview'),p=S.projects.find(x=>x.id===pending?.pid),target=$('bd196_target')?.value;if(!box)return;box.innerHTML='';if(!target)return;try{const x=plan(p,target,'preview only',true);box.innerHTML=x.quotes.length?`<div class="wrap"><table><tr><th>Draft quotation</th><th>Net</th><th>GST before → after</th><th>Total before → after</th></tr>${x.quotes.map(q=>`<tr><td>${safe(q.from)}<br><b>${safe(q.to)}</b></td><td>${money(q.net)}</td><td>${money(q.beforeGst)} → ${money(q.afterGst)}</td><td>${money(q.before)} → ${money(q.after)}</td></tr>`).join('')}</table></div>`:'<p class="small">No draft quotations yet. Future quotations will use the new company.</p>';}catch(e){box.textContent=e.message;}}
function commitTransfer(){if(!pending)return;let x;try{if(JSON.stringify(S)!==pending.baseline)throw Error('Case data changed while the dialog was open. Reopen transfer.');const p=S.projects.find(x=>x.id===pending.pid);x=plan(p,$('bd196_target')?.value,$('bd196_reason')?.value,$('bd196_confirm')?.checked);const before=clone(S);try{apply(S,x,new Date().toISOString(),actor().name);save();}catch(e){S=before;throw e;}}catch(e){return toast(e.message);}pending=null;qDetail='';caseDetail=x.caseId;caseSub='overview';closeModal();toast('Issuing company transferred. Draft quotation totals recalculated.');show('cases');}
Object.assign(api,{openTransfer,transferPreview,commitTransfer});
const oldCase=caseOverviewTab;caseOverviewTab=function(p){const h=oldCase.apply(this,arguments),err=eligible(S,p,actor(),allowed);const assigned=Array.isArray(p.idUsers)&&p.idUsers.length?p.idUsers:[p.idUser];if(actor().role!=='Superadmin'&&!assigned.includes(actor().id))return h;return `<div class="soft" style="margin-bottom:12px"><h3>Issuing Company</h3><p><b>${safe(co(p.co).name)}</b> • GST ${safe(co(p.co).gstRate)}%</p>${err?`<p class="small">${safe(err)}</p>`:`<button class="btn" onclick="BD196.openTransfer(${safe(JSON.stringify(p.id))})">Change Issuing Company</button>${!options(p).length?'<p class="small">No other authorized company is available.</p>':''}`}</div>`+h;};
if(typeof v11LeanRevisionSnapshot==='function'){const base=v11LeanRevisionSnapshot;v11LeanRevisionSnapshot=function(q,p,snap){const out=base.apply(this,arguments),styles=publicStyles(snap);if(styles.length)out.bd196_description_styles=styles;return out;};}
const css=document.createElement('style');css.textContent=`.bd196-red-tools{min-width:0}.bd196-red-actions{display:flex;flex-wrap:wrap;gap:5px;margin:0 0 5px}.bd196-red-actions .btn{min-height:30px;padding:4px 9px;font-size:12px}.bd196-editor-wrap{position:relative;min-width:0}.bd196-editor-wrap textarea{display:block;position:relative;z-index:1;--bd196-ink-color:#111827;white-space:pre-wrap;overflow-wrap:break-word;word-break:normal;tab-size:4;line-height:1.45;resize:vertical}.bd196-editor-ink{display:none;position:absolute;box-sizing:border-box;white-space:pre-wrap;overflow:hidden;pointer-events:none;z-index:0}.bd196-painted .bd196-editor-wrap textarea{color:transparent!important;-webkit-text-fill-color:transparent;caret-color:#111827;background:transparent!important}.bd196-painted .bd196-editor-ink{display:block}.bd196-painted textarea::selection{background:rgba(37,99,235,.25);color:transparent}.bd196-painted .bd196-editor-wrap{background:white;border-radius:10px}@media(forced-colors:active){.bd196-painted .bd196-editor-ink{display:none}.bd196-painted .bd196-editor-wrap textarea{color:CanvasText!important;-webkit-text-fill-color:CanvasText;background:Canvas!important;caret-color:CanvasText}}`;document.head.appendChild(css);
const oldLayout=layout;layout=function(){oldLayout.apply(this,arguments);const n=document.querySelector('.side .note');if(n)n.innerHTML='<b>v0.19.6B — Company Transfer &amp; Quotation Formatting</b><br>Local testing candidate. Draft transfer and inline red text.';};document.title='Brick & Decor PWA v0.19.6B';
})(typeof window!=='undefined'?window:globalThis);
