/* Brick & Decor PWA v0.18.6 - Supabase invitation / password-recovery completion.
 * Frontend-only. Does not alter ordinary staff sign-in, quotation workflows,
 * user permissions, E-sign RPCs, database tables, or Edge Functions.
 */
(function () {
  'use strict';

  let recovery = null; // Only held in memory while the password form is open.
  const byId = (id) => document.getElementById(id);

  function clearAuthFragment() {
    // Supabase places a bearer token in the URL fragment. Remove it from the
    // address bar/history before rendering any form or performing network I/O.
    try { history.replaceState(history.state, '', location.pathname + location.search); }
    catch (_) { /* Browser can still navigate normally if history is restricted. */ }
  }

  function installStyles() {
    if (byId('v186_auth_styles')) return;
    const sheet = document.createElement('style');
    sheet.id = 'v186_auth_styles';
    sheet.textContent = `
      .v186AuthScreen{min-height:100vh;min-height:100dvh;padding:24px 12px;display:grid;place-items:center;background:linear-gradient(140deg,#111c2d,#172b47);font:14px/1.5 'Segoe UI',Arial,sans-serif;color:#17202a}
      .v186AuthCard{box-sizing:border-box;width:min(470px,100%);padding:26px;background:#fff;border-radius:20px;box-shadow:0 22px 70px rgba(0,0,0,.3)}
      .v186AuthBrand{font-size:13px;font-weight:850;letter-spacing:.12em;color:#5a462d}
      .v186AuthCard h1{font-size:24px;margin:14px 0 8px;line-height:1.25;color:#17202a}
      .v186AuthCard p{color:#576473;overflow-wrap:anywhere;margin:8px 0 18px}
      .v186AuthCard label{display:block;font-weight:750;font-size:13px;margin:12px 0 5px}
      .v186AuthCard input{box-sizing:border-box;display:block;width:100%;max-width:100%;font:inherit;font-size:16px;min-height:44px;padding:10px 12px;border:1px solid #cdd4dc;border-radius:9px}
      .v186AuthCard button{width:100%;box-sizing:border-box;min-height:44px;margin-top:16px;padding:10px 12px;border:0;border-radius:9px;background:#17202a;color:#fff;font:inherit;font-weight:800;cursor:pointer}
      .v186AuthCard button:disabled{opacity:.6;cursor:wait}
      .v186AuthHint{font-size:12px;color:#667085;margin-top:5px}
      .v186AuthError{background:#fff1f0;color:#a32323;border:1px solid #edbbb8;padding:11px;border-radius:9px;margin-top:12px}
      .v186AuthSuccess{background:#eaf6ee;color:#17603f;border:1px solid #a0d1b6;padding:11px;border-radius:9px;margin-top:12px}
      @media(max-width:520px){.v186AuthScreen{padding:14px 10px}.v186AuthCard{padding:20px;border-radius:14px}.v186AuthCard h1{font-size:21px}}
    `;
    document.head.appendChild(sheet);
  }

  function render(content) {
    installStyles();
    // Every string inserted here is static authored markup. User account names,
    // error text and credentials are NOT interpolated into HTML.
    document.body.innerHTML = `<main class="v186AuthScreen"><section class="v186AuthCard"><div class="v186AuthBrand">BRICK & DECOR · SECURE STAFF ACCESS</div>${content}</section></main>`;
  }

  function showReturnToLogin() {
    const btn = byId('v186_login');
    if (btn) btn.addEventListener('click', () => {
      recovery = null;
      if (typeof v11RenderLogin === 'function') v11RenderLogin('Sign in using your staff email and password.');
      else location.assign(location.pathname);
    });
  }

  function showExpired() {
    recovery = null;
    render(`<h1>Invitation / reset link unavailable</h1>
      <p>This link has expired or cannot be verified. Ask a Brick & Decor Superadmin for a fresh password-reset link under Users & Access.</p>
      <button id="v186_login" type="button">Return to Staff Sign In</button>`);
    showReturnToLogin();
  }

  function showCompleted() {
    recovery = null;
    render(`<h1>Password saved</h1>
      <div class="v186AuthSuccess">Your staff password was updated successfully.</div>
      <p>Return to the sign-in screen and log in using your staff email and new password.</p>
      <button id="v186_login" type="button">Go to Staff Sign In</button>`);
    showReturnToLogin();
  }

  function authConfig() {
    if (typeof V11_SUPABASE_URL !== 'string' || typeof V11_SUPABASE_KEY !== 'string') {
      throw new Error('Supabase configuration is unavailable.');
    }
    return {url: V11_SUPABASE_URL, key: V11_SUPABASE_KEY};
  }

  async function callAuthUser(method, password) {
    if (!recovery?.accessToken) throw new Error('Recovery session is no longer available.');
    const config = authConfig();
    const options = {
      method,
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      headers: { apikey: config.key, Authorization: 'Bearer ' + recovery.accessToken },
    };
    if (method === 'PUT') {
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify({password});
    }
    const response = await fetch(config.url + '/auth/v1/user', options);
    if (!response.ok) {
      // Do not show raw server errors (which might contain diagnostic secrets).
      throw new Error(response.status === 401 || response.status === 403
        ? 'The secure link is invalid or expired. Request a new reset link.'
        : 'Supabase could not update your password. Try again or request a fresh link.');
    }
    return response.json();
  }

  function showPasswordForm(email, kind) {
    const isInvite = kind === 'invite';
    render(`<h1>${isInvite ? 'Activate your staff account' : 'Reset your staff password'}</h1>
      <p>${isInvite ? 'Your invitation is verified. Create a password to activate your staff login.' : 'Your password-reset link is verified. Choose your new staff password below.'}</p>
      <div class="v186AuthHint" id="v186_account_email"></div>
      <form id="v186_password_form">
        <label for="v186_password">New password</label>
        <input id="v186_password" type="password" minlength="10" maxlength="128" autocomplete="new-password" required>
        <div class="v186AuthHint">At least 10 characters. Use a unique password.</div>
        <label for="v186_password_confirm">Confirm new password</label>
        <input id="v186_password_confirm" type="password" minlength="10" maxlength="128" autocomplete="new-password" required>
        <div role="alert" id="v186_password_status"></div>
        <button id="v186_password_save" type="submit">Set Password</button>
      </form>`);
    const emailEl = byId('v186_account_email');
    if (emailEl) emailEl.textContent = email ? 'Staff email: ' + email : '';
    byId('v186_password_form')?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const first = byId('v186_password');
      const second = byId('v186_password_confirm');
      const status = byId('v186_password_status');
      const button = byId('v186_password_save');
      const password = first?.value || '';
      if (password.length < 10 || password.length > 128) {
        status.textContent = 'Choose a password with 10 to 128 characters.';
        status.className = 'v186AuthError'; return;
      }
      if (password !== (second?.value || '')) {
        status.textContent = 'The passwords do not match.';
        status.className = 'v186AuthError'; return;
      }
      button.disabled = true;
      status.textContent = 'Saving new password…';
      status.className = 'v186AuthHint';
      try {
        await callAuthUser('PUT', password);
        first.value = ''; second.value = '';
        showCompleted();
      } catch (error) {
        status.textContent = error?.message || 'Password update failed. Request a fresh reset link.';
        status.className = 'v186AuthError';
        button.disabled = false;
      }
    });
  }

  async function validateLink() {
    try {
      const verified = await callAuthUser('GET');
      if (!verified?.id) throw new Error('The staff link could not be verified.');
      showPasswordForm(String(verified.email || ''), recovery.kind);
    } catch (_) {
      showExpired();
    }
  }

  window.v186AuthLinkBoot = function () {
    const params = new URLSearchParams((location.hash || '').replace(/^#/, ''));
    const kind = String(params.get('type') || '').toLowerCase();
    const error = params.get('error');
    if (!error && kind !== 'invite' && kind !== 'recovery') return false;
    const accessToken = params.get('access_token') || '';
    clearAuthFragment();
    if (error || !accessToken) { showExpired(); return true; }
    recovery = {accessToken, kind};
    render('<h1>Verifying your secure link</h1><p>Checking your staff invitation or password-reset session…</p>');
    validateLink();
    return true;
  };
})();
