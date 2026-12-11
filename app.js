/**
 * REMIX LAB – Panel dystrybucji remiksów / bootlegów
 * Czysty start: rejestracja → wymuszony kontrakt → izolacja danych per user
 * Brak zahardkodowanych danych osobowych / kont demo
 */

(function () {
  'use strict';

  // ========== STORAGE KEYS ==========
  const KEYS = {
    users: 'rl_users_v2',
    session: 'rl_session_v2',
    // per-user data is stored under rl_data_{userId}
  };

  // ========== STATE ==========
  let state = {
    user: null,          // current logged-in user object
    screen: 'auth-login',
    history: [],         // for back navigation
    screenData: {},      // extra data for current screen (e.g. release id)
  };

  // ========== HELPERS ==========
  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function nowISO() {
    return new Date().toISOString();
  }

  function formatDate(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    return d.toLocaleDateString('pl-PL', { day: '2-digit', month: '2-digit', year: 'numeric' });
  }

  function escapeHtml(s) {
    if (s == null) return '';
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getUsers() {
    try {
      return JSON.parse(localStorage.getItem(KEYS.users) || '[]');
    } catch {
      return [];
    }
  }

  function saveUsers(users) {
    localStorage.setItem(KEYS.users, JSON.stringify(users));
  }

  function getUserData(userId) {
    try {
      return JSON.parse(localStorage.getItem('rl_data_' + userId) || '{}');
    } catch {
      return {};
    }
  }

  function saveUserData(userId, data) {
    localStorage.setItem('rl_data_' + userId, JSON.stringify(data));
  }

  function currentData() {
    if (!state.user) {
      return {
        releases: [], tracks: [], creators: [], messages: [],
        contractStatus: 'none', contractSigned: false, publisher: {},
      };
    }
    const d = getUserData(state.user.id);
    return {
      releases: d.releases || [],
      tracks: d.tracks || [],
      creators: d.creators || [],
      messages: d.messages || [],
      // none | pending | active | rejected
      contractStatus: d.contractStatus || (d.contractSigned ? 'active' : 'none'),
      contractSigned: d.contractStatus === 'active' || !!d.contractSigned,
      publisher: d.publisher || {},
    };
  }

  function updateData(partial) {
    if (!state.user) return;
    const d = getUserData(state.user.id);
    Object.assign(d, partial);
    saveUserData(state.user.id, d);
  }

  function updateUserDataById(userId, partial) {
    const d = getUserData(userId);
    Object.assign(d, partial);
    saveUserData(userId, d);
  }

  function isAdmin() {
    return state.user && state.user.role === 'admin';
  }

  /** Admin: zbiera wszystkie oczekujące kontrakty z wszystkich kont */
  function getPendingContracts() {
    const users = getUsers();
    const list = [];
    users.forEach(u => {
      if (u.role === 'admin') return;
      const d = getUserData(u.id);
      const status = d.contractStatus || (d.contractSigned ? 'active' : 'none');
      if (status === 'pending') {
        list.push({
          userId: u.id,
          username: u.username,
          displayName: u.displayName,
          submittedAt: d.contractSubmittedAt || u.createdAt,
        });
      }
    });
    return list;
  }

  /** Admin: zbiera wszystkie wydania oczekujące na zatwierdzenie */
  function getPendingReleases() {
    const users = getUsers();
    const list = [];
    users.forEach(u => {
      const d = getUserData(u.id);
      (d.releases || []).forEach(r => {
        if (r.status === 'Oczekuje') {
          list.push({
            ...r,
            ownerId: u.id,
            ownerName: u.displayName || u.username,
          });
        }
      });
    });
    return list;
  }

  // ========== NAVIGATION WITH HISTORY ==========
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
    if (state.history.length === 0) {
      go('dashboard', {}, { push: false });
      return;
    }
    const prev = state.history.pop();
    state.screen = prev.screen;
    state.screenData = prev.data || {};
    render();
    window.scrollTo(0, 0);
  }

  // ========== AUTH ==========
  // Login = username (np. 27.dollydamnnn). E-mail opcjonalny.
  // Hasła NIGDY nie są zahardkodowane w kodzie — użytkownik ustawia je przy rejestracji.
  function register(username, password, displayName, email) {
    username = (username || '').trim().toLowerCase();
    displayName = (displayName || '').trim() || username;
    email = (email || '').trim().toLowerCase();
    if (!username || !password) {
      return { ok: false, error: 'Podaj login i hasło.' };
    }
    if (username.length < 3) {
      return { ok: false, error: 'Login min. 3 znaki.' };
    }
    if (password.length < 6) {
      return { ok: false, error: 'Hasło musi mieć min. 6 znaków.' };
    }
    const users = getUsers();
    if (users.some(u => u.username === username)) {
      return { ok: false, error: 'Ten login jest już zajęty.' };
    }
    const isFirstUser = users.length === 0;
    const user = {
      id: uid(),
      username,
      email: email || '',
      // proste hashowanie tylko do localStorage (demo). W produkcji: bcrypt/argon2 po stronie serwera.
      pass: btoa(unescape(encodeURIComponent(password + '::rl_v2'))),
      displayName,
      role: isFirstUser ? 'admin' : 'member',
      createdAt: nowISO(),
    };
    users.push(user);
    saveUsers(users);
    saveUserData(user.id, {
      releases: [],
      tracks: [],
      creators: [],
      messages: [{
        id: uid(),
        date: nowISO(),
        title: isFirstUser ? 'Konto administratora utworzone' : 'Witaj w REMIX LAB',
        body: isFirstUser
          ? 'Jesteś administratorem. Jako admin możesz zatwierdzać kontrakty i wydania innych użytkowników. Podpisz własną umowę, aby móc też publikować.'
          : 'Konto utworzone. Podpisz umowę — administrator musi ją zatwierdzić, zanim będziesz mógł publikować wydania.',
      }],
      contractStatus: 'none',
      contractSigned: false,
      publisher: {},
    });
    return { ok: true, user };
  }

  function login(username, password) {
    username = (username || '').trim().toLowerCase();
    const users = getUsers();
    const hash = btoa(unescape(encodeURIComponent(password + '::rl_v2')));
    const user = users.find(u => u.username === username && u.pass === hash);
    if (!user) {
      return { ok: false, error: 'Nieprawidłowy login lub hasło.' };
    }
    return { ok: true, user };
  }

  function setSession(user) {
    state.user = {
      id: user.id,
      username: user.username,
      email: user.email || '',
      displayName: user.displayName,
      role: user.role || 'member',
    };
    localStorage.setItem(KEYS.session, JSON.stringify(state.user));
  }

  function clearSession() {
    state.user = null;
    localStorage.removeItem(KEYS.session);
  }

  function restoreSession() {
    try {
      const s = JSON.parse(localStorage.getItem(KEYS.session) || 'null');
      if (s && s.id) {
        const users = getUsers();
        const u = users.find(x => x.id === s.id);
        if (u) {
          state.user = {
            id: u.id,
            username: u.username,
            email: u.email || '',
            displayName: u.displayName,
            role: u.role || 'member',
          };
          return true;
        }
      }
    } catch {}
    return false;
  }

  // ========== CONTRACT ==========
  function getContractHTML() {
    return `
      <p style="text-align:center;font-weight:600;color:var(--text);margin-bottom:12px">
        UMOWA WSPÓŁPRACY – REMIX LAB<br>
        (Team / Label – Dystrybucja remiksów i bootlegów)
      </p>
      <p><strong>Data:</strong> ${formatDate(nowISO())}</p>
      <p>Niniejsza umowa reguluje zasady współpracy pomiędzy platformą REMIX LAB („Label”) a użytkownikiem („Twórca”) w zakresie tworzenia, zgłaszania i dystrybucji remiksów, bootlegów oraz edycji utworów muzycznych.</p>

      <h3>§1 Przedmiot</h3>
      <p>Twórca zobowiązuje się do dostarczania treści (remiksy, bootlegi, edycje) przeznaczonych do dystrybucji cyfrowej m.in. na TikTok, YouTube, SoundCloud oraz innych platformach wskazanych przez Label.</p>

      <h3>§2 Prawa i oświadczenia</h3>
      <p>1. Twórca oświadcza, że posiada wszelkie niezbędne prawa do zgłaszanych materiałów albo uzyskał stosowne licencje / zgody, albo działa w ramach dozwolonego użytku.</p>
      <p>2. Twórca udziela Labelowi niewyłącznej licencji na dystrybucję, promocję i monetyzację treści w ramach usług platformy.</p>
      <p>3. Label nie ponosi odpowiedzialności za roszczenia osób trzecich wynikające z naruszenia praw autorskich przez Twórcę.</p>

      <h3>§3 Rozliczenia</h3>
      <p>Podział przychodów ustalany jest według aktualnych zasad Labelu (domyślnie 70% Twórca / 30% Label – koszty dystrybucji, Content ID, administracja). Szczegóły widoczne w sekcji Rozliczenia po aktywacji.</p>

      <h3>§4 Czas trwania i wypowiedzenie</h3>
      <p>Umowa zawarta na czas nieokreślony. Każda ze stron może ją wypowiedzieć z 14-dniowym okresem wypowiedzenia poprzez panel (sekcja Teczka → Kontrakty).</p>

      <h3>§5 Postanowienia końcowe</h3>
      <p>W sprawach nieuregulowanych zastosowanie mają przepisy prawa polskiego. Dokument generowany automatycznie – w razie potrzeby skonsultuj z prawnikiem.</p>
    `;
  }

  function openContractModal(onSigned) {
    const modal = document.getElementById('contract-modal');
    document.getElementById('contract-body').innerHTML = getContractHTML();
    const agree = document.getElementById('contract-agree');
    const signBtn = document.getElementById('contract-sign');
    agree.checked = false;
    signBtn.disabled = true;

    const onAgree = () => { signBtn.disabled = !agree.checked; };
    const onSign = () => {
      // Użytkownik podpisuje → status "Oczekuje". Admin musi zatwierdzić.
      // Admin podpisując własną umowę dostaje od razu "active".
      const status = isAdmin() ? 'active' : 'pending';
      const data = currentData();
      data.messages.unshift({
        id: uid(),
        date: nowISO(),
        title: status === 'active' ? 'Umowa aktywna' : 'Umowa wysłana do zatwierdzenia',
        body: status === 'active'
          ? 'Twoja umowa jest aktywna. Możesz publikować wydania.'
          : 'Podpisałeś umowę. Czeka na zatwierdzenie przez administratora. Do tego czasu nie możesz publikować wydań.',
      });
      updateData({
        contractStatus: status,
        contractSigned: status === 'active',
        contractSubmittedAt: nowISO(),
        messages: data.messages,
      });
      closeContractModal();
      if (typeof onSigned === 'function') onSigned();
      render();
    };
    const onClose = () => closeContractModal();

    agree.onchange = onAgree;
    signBtn.onclick = onSign;
    document.getElementById('contract-close').onclick = onClose;
    modal.classList.remove('hidden');
  }

  function closeContractModal() {
    document.getElementById('contract-modal').classList.add('hidden');
  }

  // ========== CONFIRM MODAL ==========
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

  // ========== RENDER ==========
  const app = document.getElementById('app');

  function render() {
    if (!state.user) {
      if (state.screen === 'auth-register') renderRegister();
      else renderLogin();
      return;
    }
    // Wymuś podpis tylko gdy status = none (jeszcze nie podpisał)
    const data = currentData();
    if (data.contractStatus === 'none' && state.screen !== 'force-contract') {
      state.screen = 'force-contract';
    }
    renderAppShell();
  }

  // ----- AUTH -----
  function renderLogin() {
    app.innerHTML = `
      <div class="auth-wrap">
        <div class="auth-card glass">
          <div class="auth-logo">
            ${logoSVG()}
            <span>REMIX LAB</span>
          </div>
          <h1 class="auth-title">Zaloguj się</h1>
          <p class="auth-sub">Panel dystrybucji remiksów i bootlegów</p>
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
          <div class="auth-switch">
            Nie masz konta? <a id="go-register">Zarejestruj się</a>
          </div>
        </div>
      </div>
    `;
    const doLogin = () => {
      const user = document.getElementById('login-user').value;
      const pass = document.getElementById('login-pass').value;
      const res = login(user, pass);
      if (!res.ok) {
        const err = document.getElementById('auth-error');
        err.textContent = res.error;
        err.classList.remove('hidden');
        return;
      }
      setSession(res.user);
      state.history = [];
      go('dashboard', {}, { push: false });
    };
    document.getElementById('btn-login').onclick = doLogin;
    document.getElementById('login-pass').addEventListener('keydown', e => {
      if (e.key === 'Enter') doLogin();
    });
    document.getElementById('go-register').onclick = () => {
      state.screen = 'auth-register';
      render();
    };
  }

  function renderRegister() {
    app.innerHTML = `
      <div class="auth-wrap">
        <div class="auth-card glass">
          <div class="auth-logo">
            ${logoSVG()}
            <span>REMIX LAB</span>
          </div>
          <h1 class="auth-title">Utwórz konto</h1>
          <p class="auth-sub">Pierwsze konto = administrator. Potem podpiszesz umowę.</p>
          <div id="auth-error" class="auth-error hidden"></div>
          <div class="form-group">
            <label>Login *</label>
            <input type="text" id="reg-user" placeholder="np. 27.dollydamnnn" autocomplete="username" autofocus>
          </div>
          <div class="form-group">
            <label>Nazwa wyświetlana / Label</label>
            <input type="text" id="reg-name" placeholder="np. 27.dollydamnnn" autocomplete="nickname">
          </div>
          <div class="form-group">
            <label>E-mail (opcjonalnie)</label>
            <input type="email" id="reg-email" placeholder="opcjonalnie" autocomplete="email">
          </div>
          <div class="form-group">
            <label>Hasło * (min. 6 znaków)</label>
            <input type="password" id="reg-pass" placeholder="••••••••" autocomplete="new-password">
          </div>
          <button class="btn btn-primary" id="btn-register">Zarejestruj</button>
          <div class="auth-switch">
            Masz już konto? <a id="go-login">Zaloguj się</a>
          </div>
        </div>
      </div>
    `;
    const doRegister = () => {
      const username = document.getElementById('reg-user').value;
      const name = document.getElementById('reg-name').value;
      const email = document.getElementById('reg-email').value;
      const pass = document.getElementById('reg-pass').value;
      const res = register(username, pass, name, email);
      if (!res.ok) {
        const err = document.getElementById('auth-error');
        err.textContent = res.error;
        err.classList.remove('hidden');
        return;
      }
      setSession(res.user);
      state.history = [];
      go('force-contract', {}, { push: false });
    };
    document.getElementById('btn-register').onclick = doRegister;
    document.getElementById('reg-pass').addEventListener('keydown', e => {
      if (e.key === 'Enter') doRegister();
    });
    document.getElementById('go-login').onclick = () => {
      state.screen = 'auth-login';
      render();
    };
  }

  // ----- APP SHELL -----
  function renderAppShell() {
    const data = currentData();
    const showBack = state.history.length > 0 && !['dashboard', 'force-contract'].includes(state.screen);

    app.innerHTML = `
      <header class="topbar">
        <div class="topbar-left">
          ${showBack ? `<button class="back-btn" id="btn-back">← Cofnij</button>` : `
            <a class="topbar-logo" href="#" id="logo-home">
              ${logoSVG(28)}
              <span>REMIX LAB</span>
            </a>
          `}
        </div>
        <div class="topbar-right">
          <span class="topbar-user">${escapeHtml(state.user.displayName)}</span>
          <button class="icon-btn" id="btn-logout" title="Wyloguj">⏻</button>
        </div>
      </header>

      <div class="layout">
        <aside class="sidebar">
          ${navHTML()}
        </aside>
        <main class="main" id="main-area"></main>
      </div>

      <nav class="mobile-nav">
        <button data-go="dashboard" class="${state.screen === 'dashboard' ? 'active' : ''}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z"/></svg>
          Start
        </button>
        <button data-go="releases" class="${['releases','release-edit','release-detail'].includes(state.screen) ? 'active' : ''}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>
          Wydania
        </button>
        <button data-go="creators" class="${state.screen === 'creators' ? 'active' : ''}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.5-7 8-7s8 3 8 7"/></svg>
          Twórcy
        </button>
        <button data-go="publisher" class="${['publisher','contracts'].includes(state.screen) ? 'active' : ''}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
          Profil
        </button>
      </nav>
    `;

    document.getElementById('btn-back')?.addEventListener('click', back);
    document.getElementById('logo-home')?.addEventListener('click', (e) => {
      e.preventDefault();
      state.history = [];
      go('dashboard', {}, { push: false });
    });
    document.getElementById('btn-logout').onclick = async () => {
      const ok = await confirm('Wylogować?', 'Zostaniesz wylogowany z panelu.');
      if (ok) {
        clearSession();
        state.history = [];
        state.screen = 'auth-login';
        render();
      }
    };

    document.querySelectorAll('.nav-item, .mobile-nav button').forEach(el => {
      el.addEventListener('click', () => {
        const target = el.dataset.go;
        if (target) {
          state.history = [];
          go(target, {}, { push: false });
        }
      });
    });

    const main = document.getElementById('main-area');
    switch (state.screen) {
      case 'force-contract':
        renderForceContract(main);
        break;
      case 'dashboard':
        renderDashboard(main);
        break;
      case 'releases':
        renderReleases(main);
        break;
      case 'release-edit':
        renderReleaseEdit(main);
        break;
      case 'release-detail':
        renderReleaseDetail(main);
        break;
      case 'creators':
        renderCreators(main);
        break;
      case 'publisher':
        renderPublisher(main);
        break;
      case 'contracts':
        renderContracts(main);
        break;
      case 'messages':
        renderMessages(main);
        break;
      case 'admin':
        renderAdmin(main);
        break;
      default:
        renderDashboard(main);
    }
  }

  function navHTML() {
    const items = [
      { id: 'dashboard', label: 'Start', icon: 'M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z' },
      { id: 'releases', label: 'Wydania', icon: 'M4 6h16M4 12h16M4 18h10' },
      { id: 'creators', label: 'Twórcy', icon: 'M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2M9 7a4 4 0 100-8 4 4 0 000 8zM23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75' },
      { id: 'messages', label: 'Wiadomości', icon: 'M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z' },
      { id: 'publisher', label: 'Wydawca', icon: 'M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2M12 7a4 4 0 100-8 4 4 0 000 8z' },
      { id: 'contracts', label: 'Kontrakty', icon: 'M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8zM14 2v6h6M16 13H8M16 17H8M10 9H8' },
    ];
    if (isAdmin()) {
      items.splice(1, 0, {
        id: 'admin',
        label: 'Zatwierdzenia',
        icon: 'M9 11l3 3L22 4M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11',
      });
    }
    return items.map(i => `
      <button class="nav-item ${state.screen === i.id || (i.id === 'releases' && state.screen.startsWith('release')) ? 'active' : ''}" data-go="${i.id}">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="${i.icon}"/></svg>
        ${i.label}
      </button>
    `).join('');
  }

  // ----- FORCE CONTRACT -----
  function renderForceContract(el) {
    el.innerHTML = `
      <div style="max-width:480px;margin:40px auto;text-align:center">
        <h1 class="page-title">Podpisz umowę</h1>
        <p class="page-sub">
          ${isAdmin()
            ? 'Jako admin podpisujesz umowę, aby móc też publikować własne wydania.'
            : 'Podpisz umowę — administrator musi ją zatwierdzić, zanim będziesz mógł publikować.'}
        </p>
        <div class="card" style="text-align:left;margin-bottom:20px">
          <p style="font-size:13.5px;color:var(--text-muted);line-height:1.5">
            Umowa reguluje prawa, obowiązki oraz zasady dystrybucji remiksów i bootlegów.
            Po podpisaniu status będzie „Oczekuje” do momentu akceptacji przez administratora
            (admin aktywuje od razu).
          </p>
        </div>
        <button class="btn btn-primary" id="open-contract">Przeczytaj i podpisz umowę</button>
      </div>
    `;
    document.getElementById('open-contract').onclick = () => {
      openContractModal(() => {
        go('dashboard', {}, { push: false });
      });
    };
  }

  // ----- ADMIN: ZATWIERDZENIA -----
  function renderAdmin(el) {
    if (!isAdmin()) {
      el.innerHTML = `<p>Brak uprawnień.</p>`;
      return;
    }
    const pendingContracts = getPendingContracts();
    const pendingReleases = getPendingReleases();

    el.innerHTML = `
      <h1 class="page-title">Zatwierdzenia</h1>
      <p class="page-sub">Akceptuj lub odrzuć kontrakty i wydania</p>

      <h3 style="font-size:15px;margin-bottom:12px;color:var(--text-muted)">Kontrakty oczekujące (${pendingContracts.length})</h3>
      ${pendingContracts.length === 0 ? `
        <div class="empty-box" style="padding:24px;margin-bottom:24px"><p style="margin:0">Brak kontraktów do zatwierdzenia</p></div>
      ` : pendingContracts.map(c => `
        <div class="card card-row" style="margin-bottom:10px">
          <div>
            <div style="font-weight:600">${escapeHtml(c.displayName)}</div>
            <div style="font-size:12.5px;color:var(--text-muted)">@${escapeHtml(c.username)} · wysłano ${formatDate(c.submittedAt)}</div>
          </div>
          <div style="display:flex;gap:8px">
            <button class="btn btn-sm btn-primary" style="width:auto;background:var(--success)" data-approve-c="${c.userId}">Akceptuj</button>
            <button class="btn btn-sm btn-ghost" style="width:auto;color:var(--danger)" data-reject-c="${c.userId}">Odrzuć</button>
          </div>
        </div>
      `).join('')}

      <h3 style="font-size:15px;margin:28px 0 12px;color:var(--text-muted)">Wydania oczekujące (${pendingReleases.length})</h3>
      ${pendingReleases.length === 0 ? `
        <div class="empty-box" style="padding:24px"><p style="margin:0">Brak wydań do zatwierdzenia</p></div>
      ` : pendingReleases.map(r => `
        <div class="card" style="margin-bottom:10px">
          <div class="card-row">
            <div>
              <div style="font-weight:600">${escapeHtml(r.title)}</div>
              <div style="font-size:12.5px;color:var(--text-muted)">
                ${escapeHtml(r.ownerName)} · ${escapeHtml(r.version || r.type)} · ${formatDate(r.submittedAt || r.updatedAt)}
              </div>
            </div>
            <div style="display:flex;gap:8px">
              <button class="btn btn-sm btn-primary" style="width:auto;background:var(--success)" data-approve-r="${r.ownerId}|${r.id}">Akceptuj</button>
              <button class="btn btn-sm btn-ghost" style="width:auto;color:var(--danger)" data-reject-r="${r.ownerId}|${r.id}">Odrzuć</button>
            </div>
          </div>
        </div>
      `).join('')}
    `;

    el.querySelectorAll('[data-approve-c]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const ok = await confirm('Zatwierdzić umowę?', 'Użytkownik będzie mógł publikować wydania.');
        if (!ok) return;
        const userId = btn.dataset.approveC;
        const d = getUserData(userId);
        const msgs = d.messages || [];
        msgs.unshift({
          id: uid(),
          date: nowISO(),
          title: 'Umowa zatwierdzona',
          body: 'Administrator zaakceptował Twoją umowę. Możesz teraz wysyłać wydania do publikacji.',
        });
        updateUserDataById(userId, {
          contractStatus: 'active',
          contractSigned: true,
          messages: msgs,
        });
        render();
      });
    });

    el.querySelectorAll('[data-reject-c]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const ok = await confirm('Odrzucić umowę?', 'Użytkownik będzie musiał podpisać ponownie.');
        if (!ok) return;
        const userId = btn.dataset.rejectC;
        const d = getUserData(userId);
        const msgs = d.messages || [];
        msgs.unshift({
          id: uid(),
          date: nowISO(),
          title: 'Umowa odrzucona',
          body: 'Administrator odrzucił umowę. Podpisz ją ponownie lub skontaktuj się z adminem.',
        });
        updateUserDataById(userId, {
          contractStatus: 'none',
          contractSigned: false,
          messages: msgs,
        });
        render();
      });
    });

    el.querySelectorAll('[data-approve-r]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const ok = await confirm('Zatwierdzić wydanie?', 'Status zmieni się na Opublikowane.');
        if (!ok) return;
        const [ownerId, releaseId] = btn.dataset.approveR.split('|');
        const d = getUserData(ownerId);
        const releases = d.releases || [];
        const idx = releases.findIndex(r => r.id === releaseId);
        if (idx >= 0) {
          releases[idx].status = 'Opublikowane';
          releases[idx].approvedAt = nowISO();
          const msgs = d.messages || [];
          msgs.unshift({
            id: uid(),
            date: nowISO(),
            title: 'Wydanie opublikowane',
            body: `„${releases[idx].title}” zostało zatwierdzone przez administratora.`,
          });
          updateUserDataById(ownerId, { releases, messages: msgs });
        }
        render();
      });
    });

    el.querySelectorAll('[data-reject-r]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const ok = await confirm('Odrzucić wydanie?', 'Wróci do statusu Odrzucone.');
        if (!ok) return;
        const [ownerId, releaseId] = btn.dataset.rejectR.split('|');
        const d = getUserData(ownerId);
        const releases = d.releases || [];
        const idx = releases.findIndex(r => r.id === releaseId);
        if (idx >= 0) {
          releases[idx].status = 'Odrzucone';
          const msgs = d.messages || [];
          msgs.unshift({
            id: uid(),
            date: nowISO(),
            title: 'Wydanie odrzucone',
            body: `„${releases[idx].title}” zostało odrzucone. Możesz poprawić i wysłać ponownie.`,
          });
          updateUserDataById(ownerId, { releases, messages: msgs });
        }
        render();
      });
    });
  }

  // ----- DASHBOARD -----
  function renderDashboard(el) {
    const data = currentData();
    const pendingC = isAdmin() ? getPendingContracts().length : 0;
    const pendingR = isAdmin() ? getPendingReleases().length : 0;

    el.innerHTML = `
      <h1 class="page-title">Start</h1>
      <p class="page-sub">Witaj, ${escapeHtml(state.user.displayName)}${isAdmin() ? ' · Administrator' : ''}</p>

      <div class="stats-grid">
        <div class="stat-card">
          <div class="label">Wydania</div>
          <div class="value">${data.releases.length}</div>
        </div>
        <div class="stat-card">
          <div class="label">Twórcy</div>
          <div class="value">${data.creators.length}</div>
        </div>
        <div class="stat-card">
          <div class="label">Umowa</div>
          <div class="value" style="font-size:15px;padding-top:4px">
            ${data.contractStatus === 'active' ? '✓ Aktywna' :
              data.contractStatus === 'pending' ? '⏳ Oczekuje' : '—'}
          </div>
        </div>
        ${isAdmin() ? `
          <div class="stat-card" style="cursor:pointer" id="stat-pending">
            <div class="label">Do zatwierdzenia</div>
            <div class="value">${pendingC + pendingR}</div>
          </div>
        ` : ''}
      </div>

      ${isAdmin() && (pendingC + pendingR) > 0 ? `
        <div class="card" style="border-color:rgba(240,180,41,0.35);margin-bottom:16px">
          <div style="font-weight:600;margin-bottom:6px">Masz rzeczy do zatwierdzenia</div>
          <div style="font-size:13.5px;color:var(--text-muted);margin-bottom:12px">
            Kontrakty: ${pendingC} · Wydania: ${pendingR}
          </div>
          <button class="btn btn-primary btn-sm" style="width:auto" id="go-admin-queue">Przejdź do zatwierdzeń</button>
        </div>
      ` : ''}

      ${data.messages.length ? `
        <div class="card">
          <div style="font-size:12px;color:var(--text-muted);margin-bottom:4px">${formatDate(data.messages[0].date)}</div>
          <div style="font-weight:600;margin-bottom:4px">${escapeHtml(data.messages[0].title)}</div>
          <div style="font-size:13.5px;color:var(--text-muted)">${escapeHtml(data.messages[0].body)}</div>
        </div>
      ` : ''}

      <div style="margin-top:20px">
        <button class="btn btn-primary" style="width:auto" id="go-new-release">+ Nowe wydanie</button>
      </div>
    `;
    document.getElementById('go-new-release').onclick = () => go('release-edit', { id: null });
    document.getElementById('go-admin-queue')?.addEventListener('click', () => go('admin'));
    document.getElementById('stat-pending')?.addEventListener('click', () => go('admin'));
  }

  // ----- RELEASES LIST -----
  function renderReleases(el) {
    const data = currentData();
    el.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:20px;flex-wrap:wrap;gap:12px">
        <div>
          <h1 class="page-title" style="margin-bottom:2px">Wydania</h1>
          <p class="page-sub" style="margin:0">Katalog Twoich release’ów</p>
        </div>
        <button class="btn btn-primary" style="width:auto" id="btn-new">+ Nowe wydanie</button>
      </div>

      ${data.releases.length === 0 ? `
        <div class="empty-box">
          <h3>Brak wydań</h3>
          <p>Dodaj pierwsze wydanie, aby rozpocząć dystrybucję.</p>
          <button class="btn btn-primary" style="width:auto" id="btn-new-empty">+ Dodaj wydanie</button>
        </div>
      ` : data.releases.map(r => `
        <div class="card card-row" style="cursor:pointer" data-id="${r.id}">
          <div>
            <div style="font-weight:600">${escapeHtml(r.title)}</div>
            <div style="font-size:12.5px;color:var(--text-muted);margin-top:3px">
              ${escapeHtml(r.version || 'Single')} · ${formatDate(r.releaseDate)} · ${escapeHtml(r.status)}
            </div>
          </div>
          <span class="badge ${
            r.status === 'Opublikowane' ? 'badge-success' :
            r.status === 'Oczekuje' ? 'badge-warning' :
            r.status === 'Odrzucone' ? 'badge-muted' : 'badge-muted'
          }">${escapeHtml(r.status)}</span>
        </div>
      `).join('')}
    `;
    document.getElementById('btn-new')?.addEventListener('click', () => go('release-edit', { id: null }));
    document.getElementById('btn-new-empty')?.addEventListener('click', () => go('release-edit', { id: null }));
    el.querySelectorAll('[data-id]').forEach(card => {
      card.addEventListener('click', () => go('release-detail', { id: card.dataset.id }));
    });
  }

  // ----- RELEASE EDIT -----
  function renderReleaseEdit(el) {
    const data = currentData();
    const isNew = !state.screenData.id;
    const release = isNew ? null : data.releases.find(r => r.id === state.screenData.id);

    el.innerHTML = `
      <h1 class="page-title">${isNew ? 'Nowe wydanie' : 'Edytuj wydanie'}</h1>
      <p class="page-sub">Wypełnij dane i potwierdź oświadczenie o prawach</p>

      <div class="form-section">
        <div class="cover-zone" id="cover-zone">
          <span style="font-size:24px">＋</span>
          <span>Dodaj okładkę (opcjonalnie)</span>
        </div>
      </div>

      <div class="form-section">
        <h3>Podstawowe informacje</h3>
        <div class="field">
          <label>Tytuł *</label>
          <input type="text" id="r-title" value="${escapeHtml(release?.title || '')}" placeholder="Tytuł wydania">
        </div>
        <div class="field-row">
          <div class="field">
            <label>Wersja</label>
            <input type="text" id="r-version" value="${escapeHtml(release?.version || '')}" placeholder="np. Radio Edit, Bootleg">
          </div>
          <div class="field">
            <label>Data premiery</label>
            <input type="date" id="r-date" value="${release?.releaseDate ? release.releaseDate.slice(0,10) : new Date().toISOString().slice(0,10)}">
          </div>
        </div>
        <div class="field-row">
          <div class="field">
            <label>Gatunek</label>
            <input type="text" id="r-genre" value="${escapeHtml(release?.genre || '')}" placeholder="np. Electronic, Hip-Hop">
          </div>
          <div class="field">
            <label>Typ</label>
            <select id="r-type">
              <option value="Single" ${release?.type === 'Single' ? 'selected' : ''}>Single</option>
              <option value="EP" ${release?.type === 'EP' ? 'selected' : ''}>EP</option>
              <option value="Album" ${release?.type === 'Album' ? 'selected' : ''}>Album</option>
              <option value="Remix" ${release?.type === 'Remix' ? 'selected' : ''}>Remix / Bootleg</option>
            </select>
          </div>
        </div>
      </div>

      <div class="form-section">
        <h3>Prawa (P) / (C)</h3>
        <div class="field-row">
          <div class="field">
            <label>(P) Phonographic</label>
            <input type="text" id="r-p" value="${escapeHtml(release?.pLine || '')}" placeholder="2026 Twoja nazwa">
          </div>
          <div class="field">
            <label>(C) Copyright</label>
            <input type="text" id="r-c" value="${escapeHtml(release?.cLine || '')}" placeholder="2026 Twoja nazwa">
          </div>
        </div>
      </div>

      <div class="form-section">
        <h3>Platformy docelowe</h3>
        <div style="display:flex;flex-wrap:wrap;gap:12px">
          <label class="check-label"><input type="checkbox" id="plat-tiktok" ${!release || release.platforms?.tiktok !== false ? 'checked' : ''}> TikTok</label>
          <label class="check-label"><input type="checkbox" id="plat-yt" ${!release || release.platforms?.youtube !== false ? 'checked' : ''}> YouTube</label>
          <label class="check-label"><input type="checkbox" id="plat-sc" ${!release || release.platforms?.soundcloud !== false ? 'checked' : ''}> SoundCloud</label>
        </div>
      </div>

      <div class="form-section">
        <label class="check-label" style="background:rgba(91,141,239,0.08);padding:14px;border-radius:10px;border:1px solid var(--glass-border)">
          <input type="checkbox" id="r-rights">
          <span>
            <strong>Oświadczam</strong>, że posiadam wszelkie prawa autorskie lub stosowne licencje do materiałów zawartych w tym wydaniu
            i że dystrybucja nie narusza praw osób trzecich. Jestem świadomy odpowiedzialności wynikającej z fałszywego oświadczenia.
          </span>
        </label>
      </div>

      <div style="display:flex;gap:10px;flex-wrap:wrap">
        <button class="btn btn-primary" style="width:auto" id="btn-save-draft">Zapisz jako draft</button>
        <button class="btn btn-primary" style="width:auto;background:var(--success)" id="btn-publish">Wyślij do zatwierdzenia</button>
        ${!isNew ? `<button class="btn btn-ghost" style="width:auto;color:var(--danger)" id="btn-delete">Usuń</button>` : ''}
      </div>
    `;

    document.getElementById('btn-save-draft').onclick = () => saveRelease(false);
    document.getElementById('btn-publish').onclick = () => saveRelease(true);
    document.getElementById('btn-delete')?.addEventListener('click', async () => {
      const ok = await confirm('Usunąć wydanie?', 'Tej operacji nie można cofnąć.');
      if (!ok) return;
      const data = currentData();
      data.releases = data.releases.filter(r => r.id !== state.screenData.id);
      updateData({ releases: data.releases });
      go('releases', {}, { push: false });
    });

    function saveRelease(publish) {
      const title = document.getElementById('r-title').value.trim();
      if (!title) {
        alert('Podaj tytuł wydania.');
        return;
      }
      if (publish) {
        if (!document.getElementById('r-rights').checked) {
          alert('Aby wysłać do zatwierdzenia, musisz zaznaczyć oświadczenie o posiadaniu praw autorskich / licencji.');
          return;
        }
        const cd = currentData();
        if (cd.contractStatus !== 'active') {
          if (cd.contractStatus === 'pending') {
            alert('Twoja umowa czeka na zatwierdzenie przez administratora. Do tego czasu nie możesz wysyłać wydań.');
          } else {
            alert('Najpierw podpisz umowę współpracy.');
            openContractModal();
          }
          return;
        }
      }
      const payload = {
        id: isNew ? uid() : release.id,
        title,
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
        // Draft | Oczekuje | Opublikowane | Odrzucone
        status: publish ? 'Oczekuje' : 'Draft',
        updatedAt: nowISO(),
        createdAt: isNew ? nowISO() : release.createdAt,
        submittedAt: publish ? nowISO() : null,
      };
      const data = currentData();
      if (isNew) {
        data.releases.unshift(payload);
      } else {
        const idx = data.releases.findIndex(r => r.id === payload.id);
        if (idx >= 0) data.releases[idx] = payload;
      }
      updateData({ releases: data.releases });
      if (publish) {
        const msgs = data.messages || [];
        msgs.unshift({
          id: uid(),
          date: nowISO(),
          title: 'Wydanie wysłane do zatwierdzenia',
          body: `„${payload.title}” czeka na decyzję administratora.`,
        });
        updateData({ messages: msgs });
      }
      go('release-detail', { id: payload.id }, { push: false });
    }
  }

  // ----- RELEASE DETAIL -----
  function renderReleaseDetail(el) {
    const data = currentData();
    const r = data.releases.find(x => x.id === state.screenData.id);
    if (!r) {
      el.innerHTML = `<p>Nie znaleziono wydania.</p><button class="btn btn-ghost" onclick="history.back()">Wróć</button>`;
      return;
    }
    el.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:12px;margin-bottom:20px">
        <div>
          <h1 class="page-title" style="margin-bottom:4px">${escapeHtml(r.title)}</h1>
          <p class="page-sub" style="margin:0">${escapeHtml(r.version || r.type)} · ${formatDate(r.releaseDate)}</p>
        </div>
        <span class="badge ${
            r.status === 'Opublikowane' ? 'badge-success' :
            r.status === 'Oczekuje' ? 'badge-warning' :
            r.status === 'Odrzucone' ? 'badge-muted' : 'badge-muted'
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
          <div class="field">
            <label>Content ID</label>
            <select id="yt-cid">
              <option>Wyłączone</option>
              <option>Monitoruj</option>
              <option>Monetyzuj</option>
            </select>
          </div>
          <div class="field">
            <label>Kanał / Asset</label>
            <input type="text" placeholder="Opcjonalnie – ID lub nazwa">
          </div>
          <p style="font-size:12.5px;color:var(--text-dim)">Ustawienia zostaną zapisane lokalnie (w pełnej integracji trafią do Content ID).</p>
        </div>
      </div>

      <div style="display:flex;gap:10px;margin-top:16px">
        <button class="btn btn-primary" style="width:auto" id="btn-edit">Edytuj</button>
        <button class="btn btn-ghost" style="width:auto" id="btn-back-list">Lista wydań</button>
      </div>
    `;
    document.getElementById('btn-edit').onclick = () => go('release-edit', { id: r.id });
    document.getElementById('btn-back-list').onclick = () => go('releases', {}, { push: false });
  }

  // ----- CREATORS -----
  function renderCreators(el) {
    const data = currentData();
    el.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:20px;flex-wrap:wrap;gap:12px">
        <div>
          <h1 class="page-title" style="margin-bottom:2px">Twórcy</h1>
          <p class="page-sub" style="margin:0">Wykonawcy, autorzy, producenci</p>
        </div>
        <button class="btn btn-primary" style="width:auto" id="btn-add-creator">+ Dodaj twórcę</button>
      </div>

      ${data.creators.length === 0 ? `
        <div class="empty-box">
          <h3>Brak twórców</h3>
          <p>Dodaj osoby, które będą przypisywane do wydań.</p>
        </div>
      ` : data.creators.map(c => `
        <div class="card card-row">
          <div>
            <div style="font-weight:600">${escapeHtml(c.name)}</div>
            <div style="font-size:12.5px;color:var(--text-muted)">${escapeHtml(c.role || 'Twórca')}</div>
          </div>
          <button class="btn btn-ghost btn-sm" data-del="${c.id}" style="color:var(--danger)">Usuń</button>
        </div>
      `).join('')}
    `;
    document.getElementById('btn-add-creator').onclick = () => {
      const name = prompt('Imię / nick twórcy:');
      if (!name || !name.trim()) return;
      const role = prompt('Rola (np. Wykonawca, Autor muzyki, Remikser):', 'Remikser') || 'Twórca';
      const data = currentData();
      data.creators.push({ id: uid(), name: name.trim(), role: role.trim() });
      updateData({ creators: data.creators });
      render();
    };
    el.querySelectorAll('[data-del]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const ok = await confirm('Usunąć twórcę?', 'Zostanie usunięty z listy.');
        if (!ok) return;
        const data = currentData();
        data.creators = data.creators.filter(c => c.id !== btn.dataset.del);
        updateData({ creators: data.creators });
        render();
      });
    });
  }

  // ----- PUBLISHER -----
  function renderPublisher(el) {
    const data = currentData();
    const p = data.publisher || {};
    el.innerHTML = `
      <h1 class="page-title">Wydawca</h1>
      <p class="page-sub">Dane Twojego labelu / konta</p>

      <div class="tabs">
        <button class="tab active">Dane</button>
        <button class="tab" id="tab-teczka">Teczka</button>
        <button class="tab" id="tab-rozliczenia">Rozliczenia</button>
        <button class="tab" id="tab-zaliczki">Zaliczki</button>
      </div>

      <div class="card">
        <div class="data-list">
          <div class="data-item"><span class="label">Login</span><span class="value">${escapeHtml(state.user.username || '—')}</span></div>
          <div class="data-item"><span class="label">Nazwa wyświetlana</span><span class="value">${escapeHtml(state.user.displayName)}</span></div>
          <div class="data-item"><span class="label">Rola</span><span class="value">${state.user.role === 'admin' ? 'Administrator' : 'Członek'}</span></div>
          <div class="data-item"><span class="label">E-mail</span><span class="value">${escapeHtml(state.user.email || '—')}</span></div>
          <div class="data-item"><span class="label">Status umowy</span><span class="value">
            <span class="badge ${
              data.contractStatus === 'active' ? 'badge-success' :
              data.contractStatus === 'pending' ? 'badge-warning' : 'badge-muted'
            }">
              ${data.contractStatus === 'active' ? 'Aktywna' :
                data.contractStatus === 'pending' ? 'Oczekuje' : 'Do podpisu'}
            </span>
          </span></div>
        </div>
      </div>

      <div class="form-section" style="margin-top:20px">
        <h3>Dane podstawowe (opcjonalne)</h3>
        <div class="field">
          <label>Nazwa wydawcy / Label</label>
          <input type="text" id="pub-name" value="${escapeHtml(p.name || state.user.displayName)}" placeholder="Nazwa">
        </div>
        <div class="field">
          <label>Strona www</label>
          <input type="text" id="pub-web" value="${escapeHtml(p.web || '')}" placeholder="https://">
        </div>
        <button class="btn btn-primary" style="width:auto;margin-top:8px" id="btn-save-pub">Zapisz dane</button>
      </div>
    `;
    document.getElementById('tab-teczka').onclick = () => go('contracts');
    document.getElementById('tab-rozliczenia').onclick = () => {
      el.querySelector('.tabs').innerHTML += ''; // stay, show empty
      alert('Rozliczenia pojawią się po pierwszej dystrybucji i generowaniu raportów.');
    };
    document.getElementById('tab-zaliczki').onclick = () => {
      alert('Brak zaliczek. Sekcja aktywuje się po spełnieniu warunków labelu.');
    };
    document.getElementById('btn-save-pub').onclick = () => {
      updateData({
        publisher: {
          name: document.getElementById('pub-name').value.trim(),
          web: document.getElementById('pub-web').value.trim(),
        },
      });
      alert('Zapisano.');
    };
  }

  // ----- CONTRACTS -----
  function renderContracts(el) {
    const data = currentData();
    const statusLabel = {
      none: 'Do podpisu',
      pending: 'Oczekuje na admina',
      active: 'Aktywna',
      rejected: 'Odrzucona',
    }[data.contractStatus] || 'Do podpisu';
    const statusBadge = data.contractStatus === 'active' ? 'badge-success'
      : data.contractStatus === 'pending' ? 'badge-warning' : 'badge-muted';

    el.innerHTML = `
      <h1 class="page-title">Kontrakty</h1>
      <p class="page-sub">Umowy i dokumenty</p>

      <div class="card card-row">
        <div>
          <div style="font-weight:600">Umowa współpracy – REMIX LAB</div>
          <div style="font-size:12.5px;color:var(--text-muted);margin-top:3px">
            ${data.contractStatus === 'active' ? 'Możesz wysyłać wydania do publikacji' :
              data.contractStatus === 'pending' ? 'Czeka na zatwierdzenie przez administratora' :
              'Wymagana do publikacji wydań'}
          </div>
        </div>
        <span class="badge ${statusBadge}">${statusLabel}</span>
      </div>

      <div style="display:flex;gap:10px;margin-top:16px;flex-wrap:wrap">
        ${data.contractStatus === 'none' || data.contractStatus === 'rejected' ? `
          <button class="btn btn-primary" style="width:auto" id="btn-view-contract">Podpisz umowę</button>
        ` : `
          <button class="btn btn-primary" style="width:auto" id="btn-view-contract">Podgląd umowy</button>
        `}
        ${data.contractStatus === 'active' ? `
          <button class="btn btn-ghost" style="width:auto;color:var(--danger)" id="btn-terminate">Wypowiedz umowę</button>
        ` : ''}
        ${isAdmin() ? `
          <button class="btn btn-ghost" style="width:auto" id="btn-go-admin">Kolejka zatwierdzeń →</button>
        ` : ''}
      </div>
    `;
    document.getElementById('btn-view-contract').onclick = () => {
      openContractModal(() => render());
    };
    document.getElementById('btn-go-admin')?.addEventListener('click', () => go('admin'));
    document.getElementById('btn-terminate')?.addEventListener('click', async () => {
      const ok = await confirm(
        'Wypowiedzieć umowę?',
        'Po wypowiedzeniu nie będziesz mógł publikować, dopóki nie podpiszesz i admin nie zatwierdzi ponownie.'
      );
      if (!ok) return;
      const data = currentData();
      data.messages.unshift({
        id: uid(),
        date: nowISO(),
        title: 'Umowa wypowiedziana',
        body: 'Aby znowu publikować, podpisz umowę i poczekaj na zatwierdzenie admina.',
      });
      updateData({ contractStatus: 'none', contractSigned: false, messages: data.messages });
      render();
    });
  }

  // ----- MESSAGES -----
  function renderMessages(el) {
    const data = currentData();
    el.innerHTML = `
      <h1 class="page-title">Wiadomości</h1>
      <p class="page-sub">Komunikaty systemowe</p>
      ${data.messages.length === 0 ? `
        <div class="empty-box"><h3>Brak wiadomości</h3></div>
      ` : data.messages.map(m => `
        <div class="card">
          <div style="font-size:12px;color:var(--text-muted);margin-bottom:4px">${formatDate(m.date)}</div>
          <div style="font-weight:600;margin-bottom:4px">${escapeHtml(m.title)}</div>
          <div style="font-size:13.5px;color:var(--text-muted)">${escapeHtml(m.body)}</div>
        </div>
      `).join('')}
    `;
  }

  // ----- LOGO SVG -----
  function logoSVG(size = 40) {
    return `<svg viewBox="0 0 40 40" width="${size}" height="${size}" fill="none">
      <circle cx="20" cy="20" r="17" stroke="currentColor" stroke-width="1.6"/>
      <circle cx="20" cy="18" r="3.2" fill="currentColor"/>
      <path d="M23.2 15.5v-5.5l3.8-1.2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
      <path d="M13 26c0-3.5 3-6.2 7-6.2s7 2.7 7 6.2" stroke="currentColor" stroke-width="1.5" fill="none"/>
    </svg>`;
  }

  // ========== INIT ==========
  if (restoreSession()) {
    state.screen = 'dashboard';
  } else {
    state.screen = 'auth-login';
  }
  render();
})();
