/**
 * REMIX LAB – frontend (API)
 * Logowanie przez serwer, izolacja kont, zatwierdzanie przez admina.
 */
(function () {
  'use strict';

  const TOKEN_KEY = 'rl_token_v1';

  let state = {
    user: null,
    token: localStorage.getItem(TOKEN_KEY) || null,
    screen: 'auth-login',
    history: [],
    screenData: {},
    cache: {},
  };

  // ---------- API ----------
  async function api(method, path, body) {
    const opts = {
      method,
      headers: { 'Content-Type': 'application/json' },
    };
    if (state.token) opts.headers.Authorization = 'Bearer ' + state.token;
    if (body !== undefined) opts.body = JSON.stringify(body);
    const res = await fetch(path, opts);
    let data = null;
    try { data = await res.json(); } catch { data = {}; }
    if (res.status === 401) {
      clearSession();
      state.screen = 'auth-login';
      render();
      throw new Error(data.error || 'Sesja wygasła');
    }
    if (!res.ok) throw new Error(data.error || 'Błąd żądania');
    return data;
  }

  function clearSession() {
    state.token = null;
    state.user = null;
    localStorage.removeItem(TOKEN_KEY);
  }

  function setSession(token, user) {
    state.token = token;
    state.user = user;
    localStorage.setItem(TOKEN_KEY, token);
  }

  function isAdmin() {
    return state.user && state.user.role === 'admin';
  }

  // ---------- NAV ----------
  function go(screen, data = {}, { push = true } = {}) {
    if (push && state.screen !== screen) {
      state.history.push({ screen: state.screen, data: { ...state.screenData } });
    }
    state.screen = screen;
    state.screenData = data || {};
    render();
    window.scrollTo(0, 0);
  }

  function back() {
    if (!state.history.length) {
      go('dashboard', {}, { push: false });
      return;
    }
    const prev = state.history.pop();
    state.screen = prev.screen;
    state.screenData = prev.data || {};
    render();
    window.scrollTo(0, 0);
  }

  function formatDate(iso) {
    if (!iso) return '—';
    return new Date(iso).toLocaleDateString('pl-PL', {
      day: '2-digit', month: '2-digit', year: 'numeric',
    });
  }

  function escapeHtml(s) {
    if (s == null) return '';
    return String(s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // ---------- CONFIRM / CONTRACT MODALS ----------
  let confirmResolve = null;

  function confirm(title, msg) {
    return new Promise(resolve => {
      confirmResolve = resolve;
      document.getElementById('confirm-title').textContent = title;
      document.getElementById('confirm-msg').textContent = msg;
      document.getElementById('confirm-modal').classList.remove('hidden');
    });
  }

  document.getElementById('confirm-cancel').onclick = () => {
    document.getElementById('confirm-modal').classList.add('hidden');
    if (confirmResolve) confirmResolve(false);
  };
  document.getElementById('confirm-ok').onclick = () => {
    document.getElementById('confirm-modal').classList.add('hidden');
    if (confirmResolve) confirmResolve(true);
  };

  function contractHTML() {
    return `
      <p style="text-align:center;font-weight:600;color:var(--text);margin-bottom:12px">
        UMOWA WSPÓŁPRACY – REMIX LAB
      </p>
      <p>Reguluje zasady współpracy przy dystrybucji remiksów i bootlegów (TikTok, YouTube, SoundCloud i inne).</p>
      <h3>§1 Przedmiot</h3>
      <p>Twórca dostarcza treści do dystrybucji cyfrowej w ramach panelu REMIX LAB.</p>
      <h3>§2 Prawa</h3>
      <p>Twórca oświadcza, że posiada prawa lub licencje do materiałów. Label nie odpowiada za naruszenia po stronie Twórcy.</p>
      <h3>§3 Rozliczenia</h3>
      <p>Podział przychodów według zasad Labelu (domyślnie 70% Twórca / 30% Label).</p>
      <h3>§4 Czas trwania</h3>
      <p>Umowa na czas nieokreślony, wypowiedzenie 14 dni przez panel.</p>
      <p style="margin-top:12px;font-size:11px;color:var(--text-dim)">Wersja robocza – w razie potrzeby skonsultuj z prawnikiem.</p>
    `;
  }

  function openContractModal(onSigned) {
    const modal = document.getElementById('contract-modal');
    document.getElementById('contract-body').innerHTML = contractHTML();
    const agree = document.getElementById('contract-agree');
    const signBtn = document.getElementById('contract-sign');
    agree.checked = false;
    signBtn.disabled = true;
    agree.onchange = () => { signBtn.disabled = !agree.checked; };
    signBtn.onclick = async () => {
      try {
        await api('POST', '/api/contract/sign');
        modal.classList.add('hidden');
        if (onSigned) onSigned();
        render();
      } catch (e) {
        alert(e.message);
      }
    };
    document.getElementById('contract-close').onclick = () => modal.classList.add('hidden');
    modal.classList.remove('hidden');
  }

  // ---------- RENDER ----------
  const appEl = document.getElementById('app');

  async function render() {
    if (!state.token || !state.user) {
      if (state.screen === 'auth-register') renderRegister();
      else renderLogin();
      return;
    }

    // Sprawdź status umowy
    let contractStatus = 'none';
    try {
      const me = await api('GET', '/api/me');
      state.user = me.user;
      contractStatus = me.contractStatus || 'none';
      state.cache.contractStatus = contractStatus;
    } catch {
      return; // 401 już obsłużone
    }

    if (state.screen === 'admin' && !isAdmin()) state.screen = 'dashboard';
    if (contractStatus === 'none' && state.screen !== 'force-contract') {
      state.screen = 'force-contract';
    }

    renderShell(contractStatus);
  }

  function logoSVG(size = 40) {
    return `<svg viewBox="0 0 40 40" width="${size}" height="${size}" fill="none">
      <circle cx="20" cy="20" r="17" stroke="currentColor" stroke-width="1.6"/>
      <circle cx="20" cy="18" r="3.2" fill="currentColor"/>
      <path d="M23.2 15.5v-5.5l3.8-1.2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
      <path d="M13 26c0-3.5 3-6.2 7-6.2s7 2.7 7 6.2" stroke="currentColor" stroke-width="1.5" fill="none"/>
    </svg>`;
  }

  // ----- AUTH -----
  function renderLogin() {
    appEl.innerHTML = `
      <div class="auth-wrap">
        <div class="auth-card glass">
          <div class="auth-logo">${logoSVG()}<span>REMIX LAB</span></div>
          <h1 class="auth-title">Zaloguj się</h1>
          <p class="auth-sub">Każda osoba = własne konto. Bez logowania nie wejdziesz.</p>
          <div id="auth-error" class="auth-error hidden"></div>
          <div class="form-group">
            <label>Login</label>
            <input type="text" id="login-user" placeholder="np. 27.dollydamnnn" autocomplete="username" autofocus>
          </div>
          <div class="form-group">
            <label>Hasło</label>
            <input type="password" id="login-pass" placeholder="••••••••" autocomplete="current-password">
          </div>
          <button class="btn btn-primary" id="btn-login">Zaloguj</button>
          <div class="auth-switch">Nie masz konta? <a id="go-register">Zarejestruj się</a></div>
        </div>
      </div>
    `;
    const doLogin = async () => {
      const err = document.getElementById('auth-error');
      try {
        const data = await api('POST', '/api/login', {
          username: document.getElementById('login-user').value,
          password: document.getElementById('login-pass').value,
        });
        setSession(data.token, data.user);
        state.history = [];
        go('dashboard', {}, { push: false });
      } catch (e) {
        err.textContent = e.message;
        err.classList.remove('hidden');
      }
    };
    document.getElementById('btn-login').onclick = doLogin;
    document.getElementById('login-pass').onkeydown = e => { if (e.key === 'Enter') doLogin(); };
    document.getElementById('go-register').onclick = () => {
      state.screen = 'auth-register';
      render();
    };
  }

  function renderRegister() {
    appEl.innerHTML = `
      <div class="auth-wrap">
        <div class="auth-card glass">
          <div class="auth-logo">${logoSVG()}<span>REMIX LAB</span></div>
          <h1 class="auth-title">Utwórz konto</h1>
          <p class="auth-sub">Pierwsze konto = administrator. Potem podpiszesz umowę.</p>
          <div id="auth-error" class="auth-error hidden"></div>
          <div class="form-group">
            <label>Login *</label>
            <input type="text" id="reg-user" placeholder="np. 27.dollydamnnn" autocomplete="username" autofocus>
          </div>
          <div class="form-group">
            <label>Nazwa wyświetlana</label>
            <input type="text" id="reg-name" placeholder="np. 27.dollydamnnn" autocomplete="nickname">
          </div>
          <div class="form-group">
            <label>E-mail (opcjonalnie)</label>
            <input type="email" id="reg-email" placeholder="opcjonalnie">
          </div>
          <div class="form-group">
            <label>Hasło * (min. 6 znaków)</label>
            <input type="password" id="reg-pass" placeholder="••••••••" autocomplete="new-password">
          </div>
          <button class="btn btn-primary" id="btn-register">Zarejestruj</button>
          <div class="auth-switch">Masz już konto? <a id="go-login">Zaloguj się</a></div>
        </div>
      </div>
    `;
    const doReg = async () => {
      const err = document.getElementById('auth-error');
      try {
        const data = await api('POST', '/api/register', {
          username: document.getElementById('reg-user').value,
          displayName: document.getElementById('reg-name').value,
          email: document.getElementById('reg-email').value,
          password: document.getElementById('reg-pass').value,
        });
        setSession(data.token, data.user);
        state.history = [];
        go('force-contract', {}, { push: false });
      } catch (e) {
        err.textContent = e.message;
        err.classList.remove('hidden');
      }
    };
    document.getElementById('btn-register').onclick = doReg;
    document.getElementById('reg-pass').onkeydown = e => { if (e.key === 'Enter') doReg(); };
    document.getElementById('go-login').onclick = () => {
      state.screen = 'auth-login';
      render();
    };
  }

  // ----- SHELL -----
  function renderShell(contractStatus) {
    const showBack = state.history.length > 0 && !['dashboard', 'force-contract'].includes(state.screen);
    appEl.innerHTML = `
      <header class="topbar">
        <div class="topbar-left">
          ${showBack
            ? `<button class="back-btn" id="btn-back">← Cofnij</button>`
            : `<a class="topbar-logo" href="#" id="logo-home">${logoSVG(28)}<span>REMIX LAB</span></a>`}
        </div>
        <div class="topbar-right">
          <span class="topbar-user">${escapeHtml(state.user.displayName)}${isAdmin() ? ' · Admin' : ''}</span>
          <button class="icon-btn" id="btn-logout" title="Wyloguj">⏻</button>
        </div>
      </header>
      <div class="layout">
        <aside class="sidebar">${navHTML()}</aside>
        <main class="main" id="main-area"><p style="color:var(--text-muted)">Ładowanie…</p></main>
      </div>
      <nav class="mobile-nav">
        <button data-go="dashboard" class="${state.screen === 'dashboard' ? 'active' : ''}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z"/></svg>
          Start
        </button>
        <button data-go="releases" class="${state.screen.startsWith('release') ? 'active' : ''}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>
          Wydania
        </button>
        ${isAdmin() ? `
        <button data-go="admin" class="${state.screen === 'admin' ? 'active' : ''}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M9 11l3 3L22 4M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11"/></svg>
          Zatwierdź
        </button>` : `
        <button data-go="creators" class="${state.screen === 'creators' ? 'active' : ''}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.5-7 8-7s8 3 8 7"/></svg>
          Twórcy
        </button>`}
        <button data-go="publisher" class="${state.screen === 'publisher' || state.screen === 'contracts' ? 'active' : ''}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
          Profil
        </button>
      </nav>
    `;

    document.getElementById('btn-back')?.addEventListener('click', back);
    document.getElementById('logo-home')?.addEventListener('click', e => {
      e.preventDefault();
      state.history = [];
      go('dashboard', {}, { push: false });
    });
    document.getElementById('btn-logout').onclick = async () => {
      const ok = await confirm('Wylogować?', 'Zostaniesz wylogowany z panelu.');
      if (!ok) return;
      try { await api('POST', '/api/logout'); } catch {}
      clearSession();
      state.history = [];
      state.screen = 'auth-login';
      render();
    };
    document.querySelectorAll('[data-go]').forEach(el => {
      el.addEventListener('click', () => {
        state.history = [];
        go(el.dataset.go, {}, { push: false });
      });
    });

    const main = document.getElementById('main-area');
    const map = {
      'force-contract': renderForceContract,
      dashboard: renderDashboard,
      releases: renderReleases,
      'release-edit': renderReleaseEdit,
      'release-detail': renderReleaseDetail,
      creators: renderCreators,
      publisher: renderPublisher,
      contracts: renderContracts,
      messages: renderMessages,
      admin: renderAdmin,
    };
    (map[state.screen] || renderDashboard)(main, contractStatus);
  }

  function navHTML() {
    const items = [
      { id: 'dashboard', label: 'Start' },
      { id: 'releases', label: 'Wydania' },
      { id: 'creators', label: 'Twórcy' },
      { id: 'messages', label: 'Wiadomości' },
      { id: 'publisher', label: 'Wydawca' },
      { id: 'contracts', label: 'Kontrakty' },
    ];
    if (isAdmin()) items.splice(1, 0, { id: 'admin', label: 'Zatwierdzenia' });
    return items.map(i => `
      <button class="nav-item ${state.screen === i.id || (i.id === 'releases' && state.screen.startsWith('release')) ? 'active' : ''}" data-go="${i.id}">
        ${i.label}
      </button>
    `).join('');
  }

  // ----- SCREENS -----
  function renderForceContract(el) {
    el.innerHTML = `
      <div style="max-width:480px;margin:40px auto;text-align:center">
        <h1 class="page-title">Podpisz umowę</h1>
        <p class="page-sub">
          ${isAdmin()
            ? 'Jako admin podpisujesz umowę, aby móc publikować własne wydania.'
            : 'Podpisz umowę — administrator musi ją zatwierdzić przed publikacją.'}
        </p>
        <div class="card" style="text-align:left;margin-bottom:20px">
          <p style="font-size:13.5px;color:var(--text-muted);line-height:1.5">
            Po podpisaniu status będzie „Oczekuje” do akceptacji przez admina (admin aktywuje od razu).
          </p>
        </div>
        <button class="btn btn-primary" id="open-contract">Przeczytaj i podpisz umowę</button>
      </div>
    `;
    document.getElementById('open-contract').onclick = () => {
      openContractModal(() => go('dashboard', {}, { push: false }));
    };
  }

  async function renderDashboard(el) {
    try {
      const d = await api('GET', '/api/dashboard');
      el.innerHTML = `
        <h1 class="page-title">Start</h1>
        <p class="page-sub">Witaj, ${escapeHtml(d.user.displayName)}${d.user.role === 'admin' ? ' · Administrator' : ''}</p>
        <div class="stats-grid">
          <div class="stat-card"><div class="label">Wydania</div><div class="value">${d.releasesCount}</div></div>
          <div class="stat-card"><div class="label">Twórcy</div><div class="value">${d.creatorsCount}</div></div>
          <div class="stat-card"><div class="label">Umowa</div><div class="value" style="font-size:15px;padding-top:4px">
            ${d.contractStatus === 'active' ? '✓ Aktywna' : d.contractStatus === 'pending' ? '⏳ Oczekuje' : '—'}
          </div></div>
          ${d.user.role === 'admin' ? `
            <div class="stat-card" style="cursor:pointer" id="stat-pending">
              <div class="label">Do zatwierdzenia</div>
              <div class="value">${d.pendingContracts + d.pendingReleases}</div>
            </div>` : ''}
        </div>
        ${d.user.role === 'admin' && (d.pendingContracts + d.pendingReleases) > 0 ? `
          <div class="card" style="border-color:rgba(240,180,41,0.35);margin-bottom:16px">
            <div style="font-weight:600;margin-bottom:6px">Masz rzeczy do zatwierdzenia</div>
            <div style="font-size:13.5px;color:var(--text-muted);margin-bottom:12px">
              Kontrakty: ${d.pendingContracts} · Wydania: ${d.pendingReleases}
            </div>
            <button class="btn btn-primary btn-sm" style="width:auto" id="go-admin-queue">Przejdź do zatwierdzeń</button>
          </div>` : ''}
        ${d.messages?.[0] ? `
          <div class="card">
            <div style="font-size:12px;color:var(--text-muted);margin-bottom:4px">${formatDate(d.messages[0].date)}</div>
            <div style="font-weight:600;margin-bottom:4px">${escapeHtml(d.messages[0].title)}</div>
            <div style="font-size:13.5px;color:var(--text-muted)">${escapeHtml(d.messages[0].body)}</div>
          </div>` : ''}
        <div style="margin-top:20px">
          <button class="btn btn-primary" style="width:auto" id="go-new-release">+ Nowe wydanie</button>
        </div>
      `;
      document.getElementById('go-new-release').onclick = () => go('release-edit', { id: null });
      document.getElementById('go-admin-queue')?.addEventListener('click', () => go('admin'));
      document.getElementById('stat-pending')?.addEventListener('click', () => go('admin'));
    } catch (e) {
      el.innerHTML = `<p style="color:var(--danger)">${escapeHtml(e.message)}</p>`;
    }
  }

  async function renderReleases(el) {
    try {
      const { releases } = await api('GET', '/api/releases');
      el.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:20px;flex-wrap:wrap;gap:12px">
          <div>
            <h1 class="page-title" style="margin-bottom:2px">Wydania</h1>
            <p class="page-sub" style="margin:0">Katalog Twoich release’ów</p>
          </div>
          <button class="btn btn-primary" style="width:auto" id="btn-new">+ Nowe wydanie</button>
        </div>
        ${releases.length === 0 ? `
          <div class="empty-box">
            <h3>Brak wydań</h3>
            <p>Dodaj pierwsze wydanie.</p>
            <button class="btn btn-primary" style="width:auto" id="btn-new-empty">+ Dodaj wydanie</button>
          </div>
        ` : releases.map(r => `
          <div class="card card-row" style="cursor:pointer" data-id="${r.id}">
            <div>
              <div style="font-weight:600">${escapeHtml(r.title)}</div>
              <div style="font-size:12.5px;color:var(--text-muted);margin-top:3px">
                ${escapeHtml(r.version || 'Single')} · ${formatDate(r.releaseDate)} · ${escapeHtml(r.status)}
              </div>
            </div>
            <span class="badge ${
              r.status === 'Opublikowane' ? 'badge-success' :
              r.status === 'Oczekuje' ? 'badge-warning' : 'badge-muted'
            }">${escapeHtml(r.status)}</span>
          </div>
        `).join('')}
      `;
      document.getElementById('btn-new')?.addEventListener('click', () => go('release-edit', { id: null }));
      document.getElementById('btn-new-empty')?.addEventListener('click', () => go('release-edit', { id: null }));
      el.querySelectorAll('[data-id]').forEach(card => {
        card.addEventListener('click', () => go('release-detail', { id: card.dataset.id }));
      });
    } catch (e) {
      el.innerHTML = `<p style="color:var(--danger)">${escapeHtml(e.message)}</p>`;
    }
  }

  async function renderReleaseEdit(el) {
    const isNew = !state.screenData.id;
    let release = null;
    if (!isNew) {
      try {
        const data = await api('GET', '/api/releases/' + state.screenData.id);
        release = data.release;
      } catch (e) {
        el.innerHTML = `<p style="color:var(--danger)">${escapeHtml(e.message)}</p>`;
        return;
      }
    }

    el.innerHTML = `
      <h1 class="page-title">${isNew ? 'Nowe wydanie' : 'Edytuj wydanie'}</h1>
      <p class="page-sub">Wypełnij dane i potwierdź oświadczenie o prawach</p>
      <div class="form-section">
        <div class="cover-zone"><span style="font-size:24px">＋</span><span>Dodaj okładkę (opcjonalnie)</span></div>
      </div>
      <div class="form-section">
        <h3>Podstawowe informacje</h3>
        <div class="field"><label>Tytuł *</label>
          <input type="text" id="r-title" value="${escapeHtml(release?.title || '')}" placeholder="Tytuł wydania">
        </div>
        <div class="field-row">
          <div class="field"><label>Wersja</label>
            <input type="text" id="r-version" value="${escapeHtml(release?.version || '')}" placeholder="np. Bootleg">
          </div>
          <div class="field"><label>Data premiery</label>
            <input type="date" id="r-date" value="${release?.releaseDate ? release.releaseDate.slice(0, 10) : new Date().toISOString().slice(0, 10)}">
          </div>
        </div>
        <div class="field-row">
          <div class="field"><label>Gatunek</label>
            <input type="text" id="r-genre" value="${escapeHtml(release?.genre || '')}">
          </div>
          <div class="field"><label>Typ</label>
            <select id="r-type">
              ${['Single', 'EP', 'Album', 'Remix'].map(t =>
                `<option value="${t}" ${release?.type === t ? 'selected' : ''}>${t === 'Remix' ? 'Remix / Bootleg' : t}</option>`
              ).join('')}
            </select>
          </div>
        </div>
      </div>
      <div class="form-section">
        <h3>Prawa (P) / (C)</h3>
        <div class="field-row">
          <div class="field"><label>(P)</label>
            <input type="text" id="r-p" value="${escapeHtml(release?.pLine || '')}">
          </div>
          <div class="field"><label>(C)</label>
            <input type="text" id="r-c" value="${escapeHtml(release?.cLine || '')}">
          </div>
        </div>
      </div>
      <div class="form-section">
        <h3>Platformy</h3>
        <div style="display:flex;flex-wrap:wrap;gap:12px">
          <label class="check-label"><input type="checkbox" id="plat-tiktok" ${!release || release.platforms?.tiktok !== false ? 'checked' : ''}> TikTok</label>
          <label class="check-label"><input type="checkbox" id="plat-yt" ${!release || release.platforms?.youtube !== false ? 'checked' : ''}> YouTube</label>
          <label class="check-label"><input type="checkbox" id="plat-sc" ${!release || release.platforms?.soundcloud !== false ? 'checked' : ''}> SoundCloud</label>
        </div>
      </div>
      <div class="form-section">
        <label class="check-label" style="background:rgba(91,141,239,0.08);padding:14px;border-radius:10px;border:1px solid var(--glass-border)">
          <input type="checkbox" id="r-rights">
          <span><strong>Oświadczam</strong>, że posiadam prawa autorskie lub licencje do materiałów w tym wydaniu.</span>
        </label>
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap">
        <button class="btn btn-primary" style="width:auto" id="btn-draft">Zapisz jako draft</button>
        <button class="btn btn-primary" style="width:auto;background:var(--success)" id="btn-submit">Wyślij do zatwierdzenia</button>
        ${!isNew ? `<button class="btn btn-ghost" style="width:auto;color:var(--danger)" id="btn-del">Usuń</button>` : ''}
      </div>
    `;

    const payload = (submit) => ({
      title: document.getElementById('r-title').value.trim(),
      version: document.getElementById('r-version').value.trim(),
      releaseDate: document.getElementById('r-date').value || null,
      genre: document.getElementById('r-genre').value.trim(),
      type: document.getElementById('r-type').value,
      pLine: document.getElementById('r-p').value.trim(),
      cLine: document.getElementById('r-c').value.trim(),
      platforms: {
        tiktok: document.getElementById('plat-tiktok').checked,
        youtube: document.getElementById('plat-yt').checked,
        soundcloud: document.getElementById('plat-sc').checked,
      },
      rightsDeclared: document.getElementById('r-rights').checked,
      submit,
    });

    const save = async (submit) => {
      try {
        const body = payload(submit);
        if (!body.title) return alert('Podaj tytuł');
        let data;
        if (isNew) data = await api('POST', '/api/releases', body);
        else data = await api('PUT', '/api/releases/' + state.screenData.id, body);
        go('release-detail', { id: data.release.id }, { push: false });
      } catch (e) {
        alert(e.message);
      }
    };

    document.getElementById('btn-draft').onclick = () => save(false);
    document.getElementById('btn-submit').onclick = () => save(true);
    document.getElementById('btn-del')?.addEventListener('click', async () => {
      const ok = await confirm('Usunąć wydanie?', 'Tej operacji nie można cofnąć.');
      if (!ok) return;
      try {
        await api('DELETE', '/api/releases/' + state.screenData.id);
        go('releases', {}, { push: false });
      } catch (e) {
        alert(e.message);
      }
    });
  }

  async function renderReleaseDetail(el) {
    try {
      const { release: r } = await api('GET', '/api/releases/' + state.screenData.id);
      el.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:12px;margin-bottom:20px">
          <div>
            <h1 class="page-title" style="margin-bottom:4px">${escapeHtml(r.title)}</h1>
            <p class="page-sub" style="margin:0">${escapeHtml(r.version || r.type)} · ${formatDate(r.releaseDate)}</p>
          </div>
          <span class="badge ${
            r.status === 'Opublikowane' ? 'badge-success' :
            r.status === 'Oczekuje' ? 'badge-warning' : 'badge-muted'
          }">${escapeHtml(r.status)}</span>
        </div>
        <div class="card">
          <div class="data-list">
            <div class="data-item"><span class="label">Gatunek</span><span class="value">${escapeHtml(r.genre || '—')}</span></div>
            <div class="data-item"><span class="label">Typ</span><span class="value">${escapeHtml(r.type)}</span></div>
            <div class="data-item"><span class="label">(P)</span><span class="value">${escapeHtml(r.pLine || '—')}</span></div>
            <div class="data-item"><span class="label">(C)</span><span class="value">${escapeHtml(r.cLine || '—')}</span></div>
            <div class="data-item"><span class="label">Platformy</span><span class="value">
              ${[r.platforms?.tiktok && 'TikTok', r.platforms?.youtube && 'YouTube', r.platforms?.soundcloud && 'SoundCloud'].filter(Boolean).join(', ') || '—'}
            </span></div>
          </div>
        </div>
        <div class="form-section" style="margin-top:24px">
          <h3>Konfiguracja YouTube</h3>
          <div class="card">
            <div class="field"><label>Content ID</label>
              <select><option>Wyłączone</option><option>Monitoruj</option><option>Monetyzuj</option></select>
            </div>
            <p style="font-size:12.5px;color:var(--text-dim)">Ustawienia lokalne – pełna integracja Content ID w kolejnej wersji.</p>
          </div>
        </div>
        <div style="display:flex;gap:10px;margin-top:16px">
          <button class="btn btn-primary" style="width:auto" id="btn-edit">Edytuj</button>
          <button class="btn btn-ghost" style="width:auto" id="btn-list">Lista wydań</button>
        </div>
      `;
      document.getElementById('btn-edit').onclick = () => go('release-edit', { id: r.id });
      document.getElementById('btn-list').onclick = () => go('releases', {}, { push: false });
    } catch (e) {
      el.innerHTML = `<p style="color:var(--danger)">${escapeHtml(e.message)}</p>`;
    }
  }

  async function renderCreators(el) {
    try {
      const { creators } = await api('GET', '/api/creators');
      el.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:20px;flex-wrap:wrap;gap:12px">
          <div>
            <h1 class="page-title" style="margin-bottom:2px">Twórcy</h1>
            <p class="page-sub" style="margin:0">Wykonawcy, autorzy, producenci</p>
          </div>
          <button class="btn btn-primary" style="width:auto" id="btn-add">+ Dodaj twórcę</button>
        </div>
        ${creators.length === 0 ? `
          <div class="empty-box"><h3>Brak twórców</h3><p>Dodaj osoby do przypisywania do wydań.</p></div>
        ` : creators.map(c => `
          <div class="card card-row">
            <div>
              <div style="font-weight:600">${escapeHtml(c.name)}</div>
              <div style="font-size:12.5px;color:var(--text-muted)">${escapeHtml(c.role)}</div>
            </div>
            <button class="btn btn-ghost btn-sm" data-del="${c.id}" style="color:var(--danger)">Usuń</button>
          </div>
        `).join('')}
      `;
      document.getElementById('btn-add').onclick = async () => {
        const name = prompt('Imię / nick twórcy:');
        if (!name?.trim()) return;
        const role = prompt('Rola:', 'Remikser') || 'Twórca';
        try {
          await api('POST', '/api/creators', { name: name.trim(), role: role.trim() });
          render();
        } catch (e) { alert(e.message); }
      };
      el.querySelectorAll('[data-del]').forEach(btn => {
        btn.addEventListener('click', async () => {
          const ok = await confirm('Usunąć twórcę?', 'Zostanie usunięty z listy.');
          if (!ok) return;
          try {
            await api('DELETE', '/api/creators/' + btn.dataset.del);
            render();
          } catch (e) { alert(e.message); }
        });
      });
    } catch (e) {
      el.innerHTML = `<p style="color:var(--danger)">${escapeHtml(e.message)}</p>`;
    }
  }

  async function renderPublisher(el) {
    try {
      const d = await api('GET', '/api/publisher');
      el.innerHTML = `
        <h1 class="page-title">Wydawca</h1>
        <p class="page-sub">Dane Twojego labelu / konta</p>
        <div class="tabs">
          <button class="tab active">Dane</button>
          <button class="tab" id="tab-contracts">Teczka / Kontrakty</button>
        </div>
        <div class="card">
          <div class="data-list">
            <div class="data-item"><span class="label">Login</span><span class="value">${escapeHtml(d.user.username)}</span></div>
            <div class="data-item"><span class="label">Nazwa</span><span class="value">${escapeHtml(d.user.displayName)}</span></div>
            <div class="data-item"><span class="label">Rola</span><span class="value">${d.user.role === 'admin' ? 'Administrator' : 'Członek'}</span></div>
            <div class="data-item"><span class="label">Status umowy</span><span class="value">
              <span class="badge ${
                d.contractStatus === 'active' ? 'badge-success' :
                d.contractStatus === 'pending' ? 'badge-warning' : 'badge-muted'
              }">${d.contractStatus === 'active' ? 'Aktywna' : d.contractStatus === 'pending' ? 'Oczekuje' : 'Do podpisu'}</span>
            </span></div>
          </div>
        </div>
        <div class="form-section" style="margin-top:20px">
          <h3>Dane podstawowe</h3>
          <div class="field"><label>Nazwa wydawcy</label>
            <input type="text" id="pub-name" value="${escapeHtml(d.publisher.name || d.user.displayName)}">
          </div>
          <div class="field"><label>Strona www</label>
            <input type="text" id="pub-web" value="${escapeHtml(d.publisher.web || '')}" placeholder="https://">
          </div>
          <button class="btn btn-primary" style="width:auto;margin-top:8px" id="btn-save-pub">Zapisz</button>
        </div>
      `;
      document.getElementById('tab-contracts').onclick = () => go('contracts');
      document.getElementById('btn-save-pub').onclick = async () => {
        try {
          await api('PUT', '/api/publisher', {
            name: document.getElementById('pub-name').value,
            web: document.getElementById('pub-web').value,
          });
          alert('Zapisano');
        } catch (e) { alert(e.message); }
      };
    } catch (e) {
      el.innerHTML = `<p style="color:var(--danger)">${escapeHtml(e.message)}</p>`;
    }
  }

  async function renderContracts(el) {
    try {
      const c = await api('GET', '/api/contract');
      const statusLabel = { none: 'Do podpisu', pending: 'Oczekuje na admina', active: 'Aktywna' }[c.status] || 'Do podpisu';
      const badge = c.status === 'active' ? 'badge-success' : c.status === 'pending' ? 'badge-warning' : 'badge-muted';
      el.innerHTML = `
        <h1 class="page-title">Kontrakty</h1>
        <p class="page-sub">Umowy i dokumenty</p>
        <div class="card card-row">
          <div>
            <div style="font-weight:600">Umowa współpracy – REMIX LAB</div>
            <div style="font-size:12.5px;color:var(--text-muted);margin-top:3px">
              ${c.status === 'active' ? 'Możesz wysyłać wydania' :
                c.status === 'pending' ? 'Czeka na zatwierdzenie admina' : 'Wymagana do publikacji'}
            </div>
          </div>
          <span class="badge ${badge}">${statusLabel}</span>
        </div>
        <div style="display:flex;gap:10px;margin-top:16px;flex-wrap:wrap">
          <button class="btn btn-primary" style="width:auto" id="btn-contract">
            ${c.status === 'none' ? 'Podpisz umowę' : 'Podgląd umowy'}
          </button>
          ${c.status === 'active' ? `
            <button class="btn btn-ghost" style="width:auto;color:var(--danger)" id="btn-term">Wypowiedz</button>
          ` : ''}
          ${isAdmin() ? `<button class="btn btn-ghost" style="width:auto" id="btn-adm">Kolejka zatwierdzeń →</button>` : ''}
        </div>
      `;
      document.getElementById('btn-contract').onclick = () => openContractModal(() => render());
      document.getElementById('btn-adm')?.addEventListener('click', () => go('admin'));
      document.getElementById('btn-term')?.addEventListener('click', async () => {
        const ok = await confirm('Wypowiedzieć umowę?', 'Stracisz możliwość publikacji do ponownego zatwierdzenia.');
        if (!ok) return;
        try {
          await api('POST', '/api/contract/terminate');
          render();
        } catch (e) { alert(e.message); }
      });
    } catch (e) {
      el.innerHTML = `<p style="color:var(--danger)">${escapeHtml(e.message)}</p>`;
    }
  }

  async function renderMessages(el) {
    try {
      const { messages } = await api('GET', '/api/messages');
      el.innerHTML = `
        <h1 class="page-title">Wiadomości</h1>
        <p class="page-sub">Komunikaty systemowe</p>
        ${messages.length === 0 ? `<div class="empty-box"><h3>Brak wiadomości</h3></div>` :
          messages.map(m => `
            <div class="card">
              <div style="font-size:12px;color:var(--text-muted);margin-bottom:4px">${formatDate(m.date)}</div>
              <div style="font-weight:600;margin-bottom:4px">${escapeHtml(m.title)}</div>
              <div style="font-size:13.5px;color:var(--text-muted)">${escapeHtml(m.body)}</div>
            </div>
          `).join('')}
      `;
    } catch (e) {
      el.innerHTML = `<p style="color:var(--danger)">${escapeHtml(e.message)}</p>`;
    }
  }

  async function renderAdmin(el) {
    if (!isAdmin()) {
      el.innerHTML = `<p>Brak uprawnień.</p>`;
      return;
    }
    try {
      const q = await api('GET', '/api/admin/queue');
      el.innerHTML = `
        <h1 class="page-title">Zatwierdzenia</h1>
        <p class="page-sub">Akceptuj lub odrzuć kontrakty i wydania</p>
        <h3 style="font-size:15px;margin-bottom:12px;color:var(--text-muted)">Kontrakty (${q.contracts.length})</h3>
        ${q.contracts.length === 0
          ? `<div class="empty-box" style="padding:24px;margin-bottom:24px"><p style="margin:0">Brak kontraktów</p></div>`
          : q.contracts.map(c => `
            <div class="card card-row" style="margin-bottom:10px">
              <div>
                <div style="font-weight:600">${escapeHtml(c.displayName)}</div>
                <div style="font-size:12.5px;color:var(--text-muted)">@${escapeHtml(c.username)} · ${formatDate(c.submittedAt)}</div>
              </div>
              <div style="display:flex;gap:8px">
                <button class="btn btn-sm btn-primary" style="width:auto;background:var(--success)" data-ac="${c.userId}">Akceptuj</button>
                <button class="btn btn-sm btn-ghost" style="width:auto;color:var(--danger)" data-rc="${c.userId}">Odrzuć</button>
              </div>
            </div>
          `).join('')}
        <h3 style="font-size:15px;margin:28px 0 12px;color:var(--text-muted)">Wydania (${q.releases.length})</h3>
        ${q.releases.length === 0
          ? `<div class="empty-box" style="padding:24px"><p style="margin:0">Brak wydań</p></div>`
          : q.releases.map(r => `
            <div class="card" style="margin-bottom:10px">
              <div class="card-row">
                <div>
                  <div style="font-weight:600">${escapeHtml(r.title)}</div>
                  <div style="font-size:12.5px;color:var(--text-muted)">
                    ${escapeHtml(r.ownerName)} · ${escapeHtml(r.version || r.type)} · ${formatDate(r.submittedAt)}
                  </div>
                </div>
                <div style="display:flex;gap:8px">
                  <button class="btn btn-sm btn-primary" style="width:auto;background:var(--success)" data-ar="${r.ownerId}|${r.id}">Akceptuj</button>
                  <button class="btn btn-sm btn-ghost" style="width:auto;color:var(--danger)" data-rr="${r.ownerId}|${r.id}">Odrzuć</button>
                </div>
              </div>
            </div>
          `).join('')}
      `;

      el.querySelectorAll('[data-ac]').forEach(btn => {
        btn.onclick = async () => {
          if (!(await confirm('Zatwierdzić umowę?', 'User będzie mógł publikować.'))) return;
          await api('POST', '/api/admin/contract/' + btn.dataset.ac + '/approve');
          render();
        };
      });
      el.querySelectorAll('[data-rc]').forEach(btn => {
        btn.onclick = async () => {
          if (!(await confirm('Odrzucić umowę?', 'User musi podpisać ponownie.'))) return;
          await api('POST', '/api/admin/contract/' + btn.dataset.rc + '/reject');
          render();
        };
      });
      el.querySelectorAll('[data-ar]').forEach(btn => {
        btn.onclick = async () => {
          if (!(await confirm('Zatwierdzić wydanie?', 'Status → Opublikowane'))) return;
          const [o, id] = btn.dataset.ar.split('|');
          await api('POST', `/api/admin/release/${o}/${id}/approve`);
          render();
        };
      });
      el.querySelectorAll('[data-rr]').forEach(btn => {
        btn.onclick = async () => {
          if (!(await confirm('Odrzucić wydanie?', 'Status → Odrzucone'))) return;
          const [o, id] = btn.dataset.rr.split('|');
          await api('POST', `/api/admin/release/${o}/${id}/reject`);
          render();
        };
      });
    } catch (e) {
      el.innerHTML = `<p style="color:var(--danger)">${escapeHtml(e.message)}</p>`;
    }
  }

  // ---------- INIT ----------
  async function init() {
    if (state.token) {
      try {
        const me = await api('GET', '/api/me');
        state.user = me.user;
        state.screen = 'dashboard';
      } catch {
        clearSession();
        state.screen = 'auth-login';
      }
    } else {
      state.screen = 'auth-login';
    }
    render();
  }

  init();
})();
