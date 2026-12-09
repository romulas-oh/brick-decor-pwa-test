/* Brick & Decor v0.19.3 — quotation + Letter of Appointment in one document.
   Existing issued/signed revisions remain unchanged. No automatic data migration.
   New revision snapshots freeze the appointment text and identifying information.
   One quotation E-sign signature covers the two parts of the combined document.
*/
(function(){
  'use strict';
  const VERSION='bd-quotation-loa-20261209-v1';
  const safe=x=>typeof esc==='function'?esc(String(x??'')):String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;','\'':'&#39;'}[c]));
  const dollars=x=>typeof money==='function'?money(Number(x||0)):'S$'+Number(x||0).toFixed(2);
  const currentQuote=()=>typeof S==='object'&&S?.quotes?.find(q=>q.id===qDetail);
  const copy=o=>JSON.parse(JSON.stringify(o));
  function makeSnapshot(q,snap){
    const c=(snap?.companySnapshot)||co(q.co)||{};
    const m=snap?.clientMeta||q.clientMeta||{};
    const p=S.projects.find(x=>x.id===q.p)||{};
    const d=c.docs||co(q.co)?.docs||{};
    return {
      version:VERSION,
      quotationNo:String(q.id||''),
      revision:String(snap?.v||'Draft preview'),
      companyName:String(c.name||''),
      companyUen:String(c.uen||''),
      clientName:String(m.name||q.client||''),
      clientNric:String(m.nric||''),
      premise:String(m.address||p.site||''),
      postal:String(m.postal||p.postal||''),
      project:String(p.name||q.project||''),
      total:Number(snap?.total??qgrand(q)),
      terms:String(d.loa||''),
      capturedOn:String(snap?.dateSent||snap?.date||'')
    };
  }
  function present(data,signed){
    if(!data||data.version!==VERSION)return '';
    const customer=signed?.signed_by||data.clientName||'Customer';
    const signature=signed?.signature_data?`<img src="${safe(signed.signature_data)}" alt="Customer signature" style="max-width:190px;max-height:65px;object-fit:contain">`:'<div style="border-bottom:1px solid #333;height:65px;width:200px;max-width:100%"></div>';
    const when=signed?.signed_at?`<p>Signed on ${safe(new Date(signed.signed_at).toLocaleString())}</p>`:'';
    const template=String(data.terms||'').trim();
    return `<section class="v193Letter" style="page-break-before:always;break-before:page;margin:0;padding:8mm 0 2mm;font-family:Arial,sans-serif;color:#111;font-size:11pt;line-height:1.5;page-break-inside:auto">
      <h2 style="font-size:16pt;text-align:center;margin:0 0 5mm">LETTER OF APPOINTMENT</h2>
      <p style="text-align:center;margin:0 0 6mm"><b>Forms part of Quotation ${safe(data.quotationNo)} — ${safe(data.revision)}</b></p>
      <table style="width:100%;border-collapse:collapse;margin-bottom:6mm;font-size:11pt">
       <tr><td style="padding:2mm;border:1px solid #bbb;width:24%">Appointed Company</td><td style="padding:2mm;border:1px solid #bbb">${safe(data.companyName)} (UEN ${safe(data.companyUen)})</td></tr>
       <tr><td style="padding:2mm;border:1px solid #bbb">Client</td><td style="padding:2mm;border:1px solid #bbb">${safe(data.clientName)}${data.clientNric?' / '+safe(data.clientNric):''}</td></tr>
       <tr><td style="padding:2mm;border:1px solid #bbb">Premises</td><td style="padding:2mm;border:1px solid #bbb">${safe(data.premise)} ${safe(data.postal)}</td></tr>
       <tr><td style="padding:2mm;border:1px solid #bbb">Quotation Total</td><td style="padding:2mm;border:1px solid #bbb">${dollars(data.total)}</td></tr>
      </table>
      <p>By signing the combined quotation and this Letter of Appointment, the Client appoints <b>${safe(data.companyName)}</b> for the work specified in Quotation <b>${safe(data.quotationNo)}</b>, subject to the signed scope of works and applicable Terms &amp; Conditions.</p>
      ${template?`<h3 style="font-size:12pt;margin:5mm 0 2mm">Company Appointment Terms</h3><div style="white-space:pre-wrap;overflow-wrap:anywhere">${safe(template)}</div>`:'<p><b>Company appointment terms have not been configured.</b></p>'}
      <p style="margin-top:7mm"><b>One agreement:</b> this letter is attached to and forms part of the above quotation. The customer signature for that quotation applies to this letter as part of the same signed document.</p>
      <table style="width:100%;border-collapse:collapse;margin-top:9mm;font-size:11pt;break-inside:avoid;page-break-inside:avoid"><tr>
      <td style="width:50%;padding:0 5mm 0 0;vertical-align:bottom"><b>For ${safe(data.companyName)}</b><div>Refer to the authorised company signature on the accompanying quotation pages.</div></td>
      <td style="width:50%;padding:0 0 0 5mm;vertical-align:bottom">${signature}<b style="display:block">${safe(customer)}</b><div>Client / Appointment Acceptance</div>${when}</td>
      </tr></table>
    </section>`;
  }
  // Draft preview: append the letter only to this draft, never alter the stored quotation.
  if(typeof quotePreviewHtml==='function'){
    const base=quotePreviewHtml;
    quotePreviewHtml=function(q){const html=base.apply(this,arguments);return html+present(makeSnapshot(q,null),null);};
  }
  // Historical prints: append only if this exact issued revision captured a v0.19.3 letter.
  if(typeof revisionPreviewHtml==='function'){
    const base=revisionPreviewHtml;
    revisionPreviewHtml=function(q,snap){const html=base.apply(this,arguments);return html+present(snap?.bd193LoaSnapshot,null);};
  }
  // New sends capture the same version of company terms the customer will see.
  if(typeof sendQ==='function'){
    const base=sendQ;
    sendQ=function(){
      const q=currentQuote();
      const before=q?.versionSnapshots?.length||0;
      const result=base.apply(this,arguments);
      function record(){
        if(!q||(q.versionSnapshots?.length||0)<=before)return;
        const snap=q.versionSnapshots[q.versionSnapshots.length-1];
        if(snap&&!snap.bd193LoaSnapshot){snap.bd193LoaSnapshot=copy(makeSnapshot(q,snap));save();}
      }
      if(result&&typeof result.then==='function')return result.then(x=>{record();return x;});
      record();return result;
    };
  }
  // Quotation E-sign: the LOA is stored inside the same revision_snapshot JSON
  // that Supabase stores for the approved quotation. No second signature required.
  if(typeof v11LeanRevisionSnapshot==='function'){
    const base=v11LeanRevisionSnapshot;
    v11LeanRevisionSnapshot=function(q,p,snap){
      const out=base.apply(this,arguments);
      if(snap?.bd193LoaSnapshot?.version===VERSION)out.letter_of_appointment=copy(snap.bd193LoaSnapshot);
      return out;
    };
  }
  // UI: no separate Letter of Appointment button. The combined PDF preview is now
  // the customer-facing document, and the original LOA generator is left intact
  // for historical compatibility, not used by the new quotation flow.
  if(typeof quoteDetail==='function'){
    const base=quoteDetail;
    quoteDetail=function(){
      const html=base.apply(this,arguments);
      const d=document.createElement('div');d.innerHTML=html;
      d.querySelectorAll('button[onclick="generateLOA()"]')?.forEach(button=>button.remove());
      const preview=d.querySelector('button[onclick="previewQuote()"]');
      if(preview)preview.textContent='Preview Quotation + LOA';
      return d.innerHTML;
    };
  }
  // Invoked from the existing v0.17 E-sign / signed-copy document renderer.
  // If the revision has no LOA snapshot, old links and signed copies remain as issued.
  window.BD193={version:VERSION,publicLoa:(s,signed)=>present(s?.revision_snapshot?.letter_of_appointment,signed),hasLoa:s=>s?.revision_snapshot?.letter_of_appointment?.version===VERSION};
})();
