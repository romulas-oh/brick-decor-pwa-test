/* Brick & Decor v0.18.9 — independent Create Invoice permission.
 * This is a UI/runtime guard around browser-local invoices. It is NOT a server-side
 * invoice authorization system; secure accounting awaits backend migration.
 * Load after v187-consolidated and v188-quotation-defaults. */
(function () {
  'use strict';

  const PERMISSION = 'Create Invoice';
  const deniedMessage = 'You do not have Create Invoice permission. Ask Superadmin to enable it in Users & Access.';
  const allowed = () => typeof has === 'function' && has(PERMISSION);
  const deny = () => { if (typeof toast === 'function') toast(deniedMessage); return false; };
  const guard = original => function () {
    if (!allowed()) return deny();
    return original.apply(this, arguments);
  };

  // Only hide the CREATE controls. Everyone retains their pre-existing ability
  // to view invoices/receipts or record payments (separate permissions later).
  const removeCreateButtons = html => String(html).replace(
    /<button\b[^>]*\bonclick="newStageInvoice\(\)"[^>]*>[^<]*<\/button>/g, ''
  ).replace(
    /<button\b[^>]*\bonclick="newStageInvoiceForCase\('[^']*'\)"[^>]*>[^<]*<\/button>/g, ''
  );

  if (typeof P !== 'undefined' && typeof P.invoices === 'function') {
    const originalInvoices = P.invoices;
    P.invoices = function () {
      const html = originalInvoices.apply(this, arguments);
      return allowed() ? html : removeCreateButtons(html);
    };
  }
  if (typeof caseInvoiceTab === 'function') {
    const originalCaseInvoices = caseInvoiceTab;
    caseInvoiceTab = function () {
      const html = originalCaseInvoices.apply(this, arguments);
      return allowed() ? html : removeCreateButtons(html);
    };
  }

  // Guard every externally callable entry point, including submission after a
  // modal is already open or its permission was changed during the session.
  if (typeof newStageInvoice === 'function') newStageInvoice = guard(newStageInvoice);
  if (typeof newStageInvoiceForCase === 'function') newStageInvoiceForCase = guard(newStageInvoiceForCase);
  if (typeof saveStageInvoice === 'function') saveStageInvoice = guard(saveStageInvoice);
  if (typeof saveCaseStageInvoice === 'function') saveCaseStageInvoice = guard(saveCaseStageInvoice);
  if (typeof window.v187CreateInvoice === 'function') {
    window.v187CreateInvoice = guard(window.v187CreateInvoice);
  }
})();
