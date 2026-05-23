/* ═══════════════════════════════════════════════════════════════
   VaultGuard – Client Application
   ═══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  // ── State ──────────────────────────────────────────────────
  let sessionToken = null;
  let entries = [];
  let currentView = 'all';
  let editingId = null;
  let deletingId = null;

  // ── DOM refs ───────────────────────────────────────────────
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => document.querySelectorAll(sel);

  const loadingScreen  = $('#loading-screen');
  const authScreen     = $('#auth-screen');
  const appScreen      = $('#app-screen');
  const authForm       = $('#auth-form');
  const authBtn        = $('#auth-btn');
  const authSubtitle   = $('#auth-subtitle');
  const confirmGroup   = $('#confirm-group');
  const masterPwInput  = $('#master-password');
  const confirmPwInput = $('#confirm-password');
  const strengthFill   = $('#strength-fill');
  const strengthLabel  = $('#strength-label');

  const sidebar        = $('#sidebar');
  const hamburgerBtn   = $('#hamburger-btn');
  const searchInput    = $('#search-input');
  const cardsGrid      = $('#cards-grid');
  const emptyState     = $('#empty-state');
  const viewTitle      = $('#view-title');
  const viewCount      = $('#view-count');

  const entryModal     = $('#entry-modal');
  const entryForm      = $('#entry-form');
  const modalTitle     = $('#modal-title');
  const deleteModal    = $('#delete-modal');

  // ── API helper ─────────────────────────────────────────────
  async function api(method, path, body) {
    const opts = {
      method,
      headers: { 'Content-Type': 'application/json' }
    };
    if (sessionToken) opts.headers['X-Session-Token'] = sessionToken;
    if (body) opts.body = JSON.stringify(body);

    const res = await fetch('/api' + path, opts);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Request failed');
    return data;
  }

  // ── Toast ──────────────────────────────────────────────────
  function toast(message, type = 'info') {
    const container = $('#toast-container');
    const el = document.createElement('div');
    el.className = `toast ${type}`;

    const icons = {
      success: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>',
      error: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>',
      info: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>'
    };

    el.innerHTML = `${icons[type] || icons.info}<span>${message}</span>`;
    container.appendChild(el);
    setTimeout(() => { el.classList.add('toast-out'); setTimeout(() => el.remove(), 300); }, 3500);
  }

  // ── Screens ────────────────────────────────────────────────
  function showScreen(screen) {
    loadingScreen.classList.add('hidden');
    authScreen.classList.add('hidden');
    appScreen.classList.add('hidden');
    screen.classList.remove('hidden');
  }

  // ── Password Strength ─────────────────────────────────────
  function checkStrength(pw) {
    let score = 0;
    if (pw.length >= 8) score++;
    if (pw.length >= 12) score++;
    if (/[A-Z]/.test(pw)) score++;
    if (/[0-9]/.test(pw)) score++;
    if (/[^A-Za-z0-9]/.test(pw)) score++;

    const levels = [
      { label: '', color: 'transparent', width: '0%' },
      { label: 'Weak', color: '#ef4444', width: '20%' },
      { label: 'Fair', color: '#f59e0b', width: '40%' },
      { label: 'Good', color: '#eab308', width: '60%' },
      { label: 'Strong', color: '#22c55e', width: '80%' },
      { label: 'Very Strong', color: '#10b981', width: '100%' }
    ];
    const l = levels[score];
    strengthFill.style.width = l.width;
    strengthFill.style.background = l.color;
    strengthLabel.textContent = l.label;
    strengthLabel.style.color = l.color;
  }

  // ── Init ───────────────────────────────────────────────────
  async function init() {
    try {
      const { initialized } = await api('GET', '/status');
      if (initialized) {
        authSubtitle.textContent = 'Enter your master password to unlock';
        confirmGroup.classList.add('hidden');
        authBtn.querySelector('.btn-text').textContent = 'Unlock Vault';
        authForm.dataset.mode = 'login';
      } else {
        authSubtitle.textContent = 'Create your master password to get started';
        confirmGroup.classList.remove('hidden');
        authBtn.querySelector('.btn-text').textContent = 'Create Vault';
        authForm.dataset.mode = 'setup';
      }
      showScreen(authScreen);
      masterPwInput.focus();
    } catch (e) {
      toast('Failed to connect to server', 'error');
      showScreen(authScreen);
    }
  }

  // ── Auth ───────────────────────────────────────────────────
  authForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const pw = masterPwInput.value;
    const mode = authForm.dataset.mode;
    const btnText = authBtn.querySelector('.btn-text');
    const btnLoader = authBtn.querySelector('.btn-loader');

    if (mode === 'setup') {
      if (pw !== confirmPwInput.value) {
        toast('Passwords do not match', 'error');
        return;
      }
      if (pw.length < 8) {
        toast('Password must be at least 8 characters', 'error');
        return;
      }
    }

    btnText.classList.add('hidden');
    btnLoader.classList.remove('hidden');
    authBtn.disabled = true;

    try {
      const endpoint = mode === 'setup' ? '/setup' : '/login';
      const data = await api('POST', endpoint, { masterPassword: pw });
      sessionToken = data.token;
      masterPwInput.value = '';
      confirmPwInput.value = '';
      toast(mode === 'setup' ? 'Vault created successfully!' : 'Vault unlocked', 'success');
      await loadEntries();
      showScreen(appScreen);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      btnText.classList.remove('hidden');
      btnLoader.classList.add('hidden');
      authBtn.disabled = false;
    }
  });

  masterPwInput.addEventListener('input', () => checkStrength(masterPwInput.value));

  // ── Load entries ───────────────────────────────────────────
  async function loadEntries() {
    try {
      entries = await api('GET', '/entries');
      updateStats();
      renderCards();
    } catch (err) {
      if (err.message.includes('Unauthorized')) {
        sessionToken = null;
        showScreen(authScreen);
        toast('Session expired – please log in again', 'error');
      }
    }
  }

  // ── Stats ──────────────────────────────────────────────────
  function updateStats() {
    const total = entries.length;
    const mfa = entries.filter(e => e.mfaEnabled).length;
    $('#stat-total').textContent = total;
    $('#stat-mfa').textContent = mfa;
    $('#stat-nomfa').textContent = total - mfa;
    $('#badge-all').textContent = total;
  }

  // ── Render Cards ───────────────────────────────────────────
  function renderCards() {
    const query = searchInput.value.toLowerCase().trim();
    let filtered = entries;

    if (currentView !== 'all') {
      filtered = filtered.filter(e => (e.category || 'General').toLowerCase() === currentView);
    }
    if (query) {
      filtered = filtered.filter(e =>
        e.service.toLowerCase().includes(query) ||
        e.email.toLowerCase().includes(query) ||
        e.username.toLowerCase().includes(query) ||
        (e.url || '').toLowerCase().includes(query)
      );
    }

    viewCount.textContent = `${filtered.length} ${filtered.length === 1 ? 'entry' : 'entries'}`;

    if (filtered.length === 0) {
      cardsGrid.classList.add('hidden');
      emptyState.classList.remove('hidden');
      return;
    }

    emptyState.classList.add('hidden');
    cardsGrid.classList.remove('hidden');

    cardsGrid.innerHTML = filtered.map(entry => {
      const initial = entry.service.charAt(0).toUpperCase();
      const mfaBadge = entry.mfaEnabled
        ? '<span class="mfa-badge on">✓ MFA On</span>'
        : '<span class="mfa-badge off">✗ MFA Off</span>';
      const mfaMethodText = entry.mfaMethod && entry.mfaMethod !== 'none'
        ? ` (${entry.mfaMethod})` : '';
      const urlDisplay = entry.url ? entry.url.replace(/^https?:\/\//, '').replace(/\/$/, '') : '—';
      const dateStr = new Date(entry.updatedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

      return `
        <div class="card" data-id="${entry.id}">
          <div class="card-header">
            <div class="card-service">
              <div class="service-icon">${initial}</div>
              <div class="service-info">
                <h3>${esc(entry.service)}</h3>
                <span class="service-url" title="${esc(entry.url || '')}">${esc(urlDisplay)}</span>
              </div>
            </div>
            <div class="card-actions">
              <button class="card-action-btn edit-btn" data-id="${entry.id}" title="Edit">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
              </button>
              <button class="card-action-btn delete-btn" data-id="${entry.id}" title="Delete">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
              </button>
            </div>
          </div>
          <div class="card-body">
            ${entry.email ? `<div class="card-field"><span class="field-label">Email</span><span class="field-value">${esc(entry.email)}</span></div>` : ''}
            ${entry.username ? `<div class="card-field"><span class="field-label">User</span><span class="field-value">${esc(entry.username)}</span></div>` : ''}
            <div class="card-field">
              <span class="field-label">Password</span>
              <div class="card-pw-row">
                <span class="field-value password-field" id="pw-${entry.id}">••••••••</span>
                <button class="reveal-btn" data-id="${entry.id}" title="Show password">
                  <svg class="eye-open" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                  <svg class="eye-closed hidden" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
                </button>
                <button class="copy-btn" data-id="${entry.id}" title="Copy password">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                </button>
              </div>
            </div>
            ${entry.phone ? `<div class="card-field"><span class="field-label">Phone</span><span class="field-value">${esc(entry.phone)}</span></div>` : ''}
            <div class="card-field">
              <span class="field-label">MFA</span>
              <span class="field-value">${mfaBadge}${mfaMethodText}</span>
            </div>
          </div>
          <div class="card-footer">
            <span class="category-tag">${esc(entry.category || 'General')}</span>
            <span>Updated ${dateStr}</span>
          </div>
        </div>`;
    }).join('');
  }

  function esc(str) {
    const d = document.createElement('div');
    d.textContent = str;
    return d.innerHTML;
  }

  // ── Reveal / Copy password ─────────────────────────────────
  cardsGrid.addEventListener('click', async (e) => {
    const revealBtn = e.target.closest('.reveal-btn');
    if (revealBtn) {
      const id = revealBtn.dataset.id;
      const pwEl = document.getElementById('pw-' + id);
      const eyeOpen = revealBtn.querySelector('.eye-open');
      const eyeClosed = revealBtn.querySelector('.eye-closed');

      if (revealBtn.dataset.revealed === 'true') {
        pwEl.textContent = '••••••••';
        revealBtn.dataset.revealed = 'false';
        eyeOpen.classList.remove('hidden');
        eyeClosed.classList.add('hidden');
        return;
      }

      try {
        const data = await api('POST', `/entries/${id}/decrypt`);
        pwEl.textContent = data.password;
        revealBtn.dataset.revealed = 'true';
        eyeOpen.classList.add('hidden');
        eyeClosed.classList.remove('hidden');
        // Auto-hide after 10 seconds
        setTimeout(() => {
          pwEl.textContent = '••••••••';
          revealBtn.dataset.revealed = 'false';
          eyeOpen.classList.remove('hidden');
          eyeClosed.classList.add('hidden');
        }, 10000);
      } catch (err) {
        toast('Failed to decrypt password', 'error');
      }
      return;
    }

    const copyBtn = e.target.closest('.copy-btn');
    if (copyBtn) {
      const id = copyBtn.dataset.id;
      try {
        const data = await api('POST', `/entries/${id}/decrypt`);
        await navigator.clipboard.writeText(data.password);
        toast('Password copied to clipboard', 'success');
        // Clear clipboard after 30s
        setTimeout(() => navigator.clipboard.writeText(''), 30000);
      } catch (err) {
        toast('Failed to copy password', 'error');
      }
      return;
    }

    const editBtn = e.target.closest('.edit-btn');
    if (editBtn) {
      openEditModal(editBtn.dataset.id);
      return;
    }

    const deleteBtn = e.target.closest('.delete-btn');
    if (deleteBtn) {
      openDeleteModal(deleteBtn.dataset.id);
      return;
    }
  });

  // ── Navigation ─────────────────────────────────────────────
  $$('.nav-item').forEach(btn => {
    btn.addEventListener('click', () => {
      $$('.nav-item').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentView = btn.dataset.view;
      const titles = {
        all: 'All Passwords', social: 'Social', finance: 'Finance',
        work: 'Work', entertainment: 'Entertainment', shopping: 'Shopping',
        gaming: 'Gaming', general: 'General'
      };
      viewTitle.textContent = titles[currentView] || 'All Passwords';
      renderCards();
      // Close sidebar on mobile
      sidebar.classList.remove('open');
    });
  });

  hamburgerBtn.addEventListener('click', () => sidebar.classList.toggle('open'));

  // Close sidebar on overlay click (mobile)
  document.addEventListener('click', (e) => {
    if (window.innerWidth <= 768 && sidebar.classList.contains('open')) {
      if (!sidebar.contains(e.target) && !hamburgerBtn.contains(e.target)) {
        sidebar.classList.remove('open');
      }
    }
  });

  // ── Search ─────────────────────────────────────────────────
  searchInput.addEventListener('input', () => renderCards());

  // ── Add / Edit Modal ──────────────────────────────────────
  function openAddModal() {
    editingId = null;
    modalTitle.textContent = 'Add New Password';
    $('#modal-save').innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg> Save Entry';
    entryForm.reset();
    $('#entry-id').value = '';
    $('#entry-password').required = true;
    entryModal.classList.remove('hidden');
    $('#entry-service').focus();
  }

  async function openEditModal(id) {
    const entry = entries.find(e => e.id === id);
    if (!entry) return;

    editingId = id;
    modalTitle.textContent = 'Edit Password';
    $('#modal-save').innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg> Update Entry';
    $('#entry-id').value = id;
    $('#entry-service').value = entry.service;
    $('#entry-category').value = entry.category || 'General';
    $('#entry-url').value = entry.url || '';
    $('#entry-email').value = entry.email || '';
    $('#entry-username').value = entry.username || '';
    $('#entry-password').value = '';
    $('#entry-password').placeholder = 'Leave blank to keep current';
    $('#entry-password').required = false;
    $('#entry-phone').value = entry.phone || '';
    $('#entry-mfa').checked = entry.mfaEnabled;
    $('#entry-mfa-method').value = entry.mfaMethod || 'none';
    $('#entry-notes').value = entry.notes || '';

    entryModal.classList.remove('hidden');
    $('#entry-service').focus();
  }

  function closeEntryModal() {
    entryModal.classList.add('hidden');
    entryForm.reset();
    editingId = null;
    $('#entry-password').placeholder = 'Enter password';
    $('#entry-password').required = true;
  }

  $('#btn-add').addEventListener('click', openAddModal);
  $('#btn-add-empty').addEventListener('click', openAddModal);
  $('#modal-close').addEventListener('click', closeEntryModal);
  $('#modal-cancel').addEventListener('click', closeEntryModal);

  entryModal.addEventListener('click', (e) => {
    if (e.target === entryModal) closeEntryModal();
  });

  // ── Save entry ─────────────────────────────────────────────
  entryForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = {
      service: $('#entry-service').value.trim(),
      category: $('#entry-category').value,
      url: $('#entry-url').value.trim(),
      email: $('#entry-email').value.trim(),
      username: $('#entry-username').value.trim(),
      password: $('#entry-password').value,
      phone: $('#entry-phone').value.trim(),
      mfaEnabled: $('#entry-mfa').checked,
      mfaMethod: $('#entry-mfa-method').value,
      notes: $('#entry-notes').value.trim()
    };

    try {
      if (editingId) {
        await api('PUT', `/entries/${editingId}`, body);
        toast('Entry updated', 'success');
      } else {
        await api('POST', '/entries', body);
        toast('Password saved securely', 'success');
      }
      closeEntryModal();
      await loadEntries();
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  // ── Generate password ──────────────────────────────────────
  $('#btn-generate-pw').addEventListener('click', async () => {
    try {
      const data = await api('GET', '/generate-password?length=20&symbols=true');
      $('#entry-password').value = data.password;
      $('#entry-password').type = 'text';
      const btn = $('#btn-generate-pw').closest('.password-input-wrapper').querySelector('.toggle-pw-btn');
      if (btn) {
        btn.querySelector('.eye-open').classList.add('hidden');
        btn.querySelector('.eye-closed').classList.remove('hidden');
      }
      toast('Secure password generated', 'info');
    } catch (err) {
      toast('Failed to generate password', 'error');
    }
  });

  // ── Delete Modal ───────────────────────────────────────────
  function openDeleteModal(id) {
    deletingId = id;
    const entry = entries.find(e => e.id === id);
    $('#delete-service-name').textContent = entry ? entry.service : 'this entry';
    deleteModal.classList.remove('hidden');
  }

  function closeDeleteModal() {
    deleteModal.classList.add('hidden');
    deletingId = null;
  }

  $('#delete-modal-close').addEventListener('click', closeDeleteModal);
  $('#delete-cancel').addEventListener('click', closeDeleteModal);
  deleteModal.addEventListener('click', (e) => { if (e.target === deleteModal) closeDeleteModal(); });

  $('#delete-confirm').addEventListener('click', async () => {
    if (!deletingId) return;
    try {
      await api('DELETE', `/entries/${deletingId}`);
      toast('Entry deleted', 'success');
      closeDeleteModal();
      await loadEntries();
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  // ── Toggle password visibility ─────────────────────────────
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('.toggle-pw-btn');
    if (!btn) return;
    const targetId = btn.dataset.target;
    const input = document.getElementById(targetId);
    if (!input) return;
    const isPassword = input.type === 'password';
    input.type = isPassword ? 'text' : 'password';
    btn.querySelector('.eye-open').classList.toggle('hidden', isPassword);
    btn.querySelector('.eye-closed').classList.toggle('hidden', !isPassword);
  });

  // ── Logout ─────────────────────────────────────────────────
  $('#btn-logout').addEventListener('click', async () => {
    try { await api('POST', '/logout'); } catch {}
    sessionToken = null;
    entries = [];
    showScreen(authScreen);
    init();
    toast('Vault locked', 'info');
  });

  // ── Export ─────────────────────────────────────────────────
  $('#btn-export').addEventListener('click', async () => {
    try {
      const res = await fetch('/api/export', { headers: { 'X-Session-Token': sessionToken } });
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `vault-backup-${new Date().toISOString().slice(0,10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast('Vault exported', 'success');
    } catch (err) {
      toast('Export failed', 'error');
    }
  });

  // ── Keyboard shortcuts ─────────────────────────────────────
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!entryModal.classList.contains('hidden')) closeEntryModal();
      if (!deleteModal.classList.contains('hidden')) closeDeleteModal();
    }
    // Ctrl+K for search
    if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
      e.preventDefault();
      if (!appScreen.classList.contains('hidden')) searchInput.focus();
    }
  });

  // ── Boot ───────────────────────────────────────────────────
  init();
})();
