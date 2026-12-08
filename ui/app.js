/* openzaz/ui/app.js — OpenZaz [by Zaz] */
(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtNum = n => {
    const v = Math.max(0, Math.round(Number(n) || 0));
    for (const [u, d] of [['B', 1e9], ['M', 1e6], ['k', 1e3]]) {
      if (v >= d) return (v / d).toFixed(v >= d * 100 ? 0 : 1).replace(/\.0$/, '') + u;
    }
    return v.toLocaleString('pt-BR');
  };

  const apiGet = url => fetch(url, { cache: 'no-store' }).then(r => r.json());
  const apiPost = (url, body = {}) => fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).then(r => r.json());

  let toastTimer = 0;
  function toast(msg, bad = false) {
    if (!msg) return;
    try { if (typeof ultrat !== 'undefined' && ultrat.setState) ultrat.setState(bad ? 'ERROR' : 'SUCCESS', { sound: false }); } catch {}
    const el = $('toast');
    el.hidden = false;
    el.textContent = msg;
    el.style.borderColor = bad ? 'var(--bad)' : 'var(--accent)';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, bad ? 5000 : 3200);
  }

  function sayUt(text, mood = 'wink', sound = 'chirp') {
    try { if (typeof ultrat !== 'undefined') ultrat.say(text, { mood, sound, force: true }); } catch {}
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(String(text || ''));
      toast('Copiado!');
    } catch {
      const ta = document.createElement('textarea');
      ta.value = String(text || '');
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); toast('Copiado!'); } catch {}
      ta.remove();
    }
  }

  window.openzazToast = toast;
  window.openzazCopy = copyText;

  function openExternal(url) {
    if (!url) return;
    apiPost('/api/open-url', { url }).catch(() => {});
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  const SOURCES = [
    { name: 'Free Fire', tag: 'FF', url: 'https://pixeldrain.com/u/Kjjqq6NK' },
    { name: 'Drivers', tag: 'DR', url: 'https://pixeldrain.com/u/Js1Egb9g' },
    { name: 'DMA', tag: 'DM', url: 'https://pixeldrain.com/u/NLNBLCEK' },
    { name: 'Spoofer', tag: 'SP', url: 'https://pixeldrain.com/u/3PAn8Szs' },
    { name: 'Driver EAC & BE', tag: 'EB', url: 'https://pixeldrain.com/u/pSBRtGvd' },
    { name: 'CS2', tag: 'CS', url: 'https://pixeldrain.com/u/b2Y8kEHy' },
    { name: 'Roblox', tag: 'RX', url: 'https://pixeldrain.com/u/kwsQtVdM' },
    { name: 'Fortnite', tag: 'FN', url: 'https://pixeldrain.com/u/ocy37cjL' },
    { name: 'FiveM', tag: '5M', url: 'https://pixeldrain.com/u/Z4Q9Y8Kf' },
    { name: 'Rust', tag: 'RS', url: 'https://pixeldrain.com/u/7C1ibsz2' },
    { name: 'Warzone', tag: 'WZ', url: 'https://pixeldrain.com/u/UUEFLEFw' },
    { name: 'Blood Strike', tag: 'BS', url: 'https://pixeldrain.com/u/7i2V87Nn' },
    { name: 'Standoff 2', tag: 'S2', url: 'https://pixeldrain.com/u/nhiVMusS' },
    { name: 'Minecraft Bedrock 26.63', tag: 'MC', url: 'https://pixeldrain.com/u/VM1qyZTX' },
    { name: 'DayZ', tag: 'DZ', url: 'https://pixeldrain.com/u/mTkWaj4R' },
    { name: 'Marvel Rivals', tag: 'MR', url: 'https://pixeldrain.com/u/CGVM3h3R' },
    { name: 'Robrun', tag: 'RB', url: 'https://pixeldrain.com/u/4ZcLPsUA' },
    { name: 'R.E.P.O.', tag: 'RP', url: 'https://github.com/Angelwingsov/REPO-Internal' },
    { name: 'Combat Master', tag: 'CM', url: 'https://gofile.io/d/VBQ8bbG0' },
  ];

  const FF_DUMP = [
    'uintptr_t Il2Cpp = 0x0;',
    'uintptr_t UnityCpp = 0x0;',
    'uintptr_t InitBase = 0xA342EFC;',
    'uintptr_t StaticClass = 0x5C;',
    'uintptr_t CurrentMatch = 0x50;',
    'uintptr_t CurrentMatchGame = 0x4;',
    'uintptr_t MatchStatus = 0x8C;',
    'uintptr_t LocalPlayer = 0x94;',
    'uintptr_t DictionaryEntities = 0x68;',
    'uintptr_t Player_IsDead = 0x50;',
    'uintptr_t Player_Name = 0x31C;',
    'uintptr_t Player_Data = 0x48;',
    'uintptr_t IsClientBot = 0x324;',
    'uintptr_t TeamModeID = 0x294;',
    'uintptr_t Player_ShadowBase = 0x1A60;',
    'uintptr_t XPose = 0x78;',
    'uintptr_t PlayerID = 0x268;',
    'uintptr_t MainCameraTransform = 0x28C;',
    'uintptr_t FollowCamera = 0x494;',
    'uintptr_t Collider = 0x4E8;',
    'uintptr_t AimRotation = 0x440;',
    'uintptr_t ViewMatrix = 0xE8;',
    'uintptr_t HeadCollider = 0x360;',
    'uintptr_t Weapon = 0x434;',
    'uintptr_t WeaponData = 0x58;',
    'uintptr_t NoReload = 0xC1;',
    'uintptr_t UnlimitedAmmo = 0xE0;',
    'uintptr_t RapidfirePtr = 0x1C8;',
    'uintptr_t SilentFiring = 0x6C0;',
    'uintptr_t SilentHit = 0x7D0;',
  ].join('\n');

  const OFFSETS = [
    { name: 'Free Fire (Dump C++)', engine: 'Unity IL2CPP', build: '0xA342EFC', dump: FF_DUMP },
    { name: 'Rust', engine: 'Unity IL2CPP', build: '27170448', url: 'https://www.cheatoffsets.com/g/rust' },
    { name: 'Fortnite', engine: 'Unreal Engine 5', build: '43.11', url: 'https://www.cheatoffsets.com/g/fortnite' },
    { name: 'Apex Legends', engine: 'Source Engine', build: '26772072', url: 'https://www.cheatoffsets.com/g/apex' },
    { name: 'Counter-Strike 2', engine: 'Source 2', build: '26879581', url: 'https://www.cheatoffsets.com/g/cs2' },
    { name: 'Roblox', engine: 'Hyperion + Luau', build: 'a6be0dc9d0dd480e', url: 'https://www.cheatoffsets.com/g/roblox' },
    { name: 'FiveM', engine: 'GTA V / Cfx.re', build: '3258', url: 'https://www.cheatoffsets.com/g/fivem' },
    { name: 'Escape from Tarkov', engine: 'Unity IL2CPP', build: '26970662', url: 'https://www.cheatoffsets.com/g/eft' },
    { name: 'Warzone', engine: 'IW9 / BO7', build: '26745658', url: 'https://www.cheatoffsets.com/g/warzone' },
    { name: 'PUBG', engine: 'Unreal Engine', build: 'AllOffsets', url: 'https://alloffsets.lovable.app/g/pubg' },
    { name: 'Rainbow Six Siege', engine: 'AnvilNext', build: 'AllOffsets', url: 'https://alloffsets.lovable.app/g/r6' },
    { name: 'Valorant', engine: 'Unreal Engine', build: '16.03', url: 'https://alloffsets.lovable.app/g/valorant' },
  ];

  const SITES = [
    { name: 'Paste-Code', sub: 'Snippets', url: 'https://paste-co.de/' },
    { name: 'OriginKit', sub: 'UI kit', url: 'https://www.originkit.dev/' },
    { name: 'UnknownCheats', sub: 'Engenharia reversa', url: 'https://www.unknowncheats.me/forum/index.php' },
    { name: 'Xerozify Offsets', sub: 'Offsets', url: 'https://xerozify.xyz/offsets' },
    { name: 'Spicetify', sub: 'Spotify custom', url: 'https://spicetify.app/' },
    { name: 'Pack +10 mil Sites', sub: 'Google Drive', url: 'https://drive.google.com/drive/folders/1ZhRKIzPr_hkMjO8f7msLHi0JECCb-lrU' },
    { name: 'Extreme Injector', sub: 'DLL Injector', url: 'https://sourceforge.net/projects/extreme-injector.mirror/' },
    { name: 'Process Hacker', sub: 'Process monitor', url: 'https://sourceforge.net/projects/processhacker/' },
    { name: 'WeAreDevs', sub: 'Executores', url: 'https://wearedevs.net/exploits' },
  ];

  const IMGUI_REPO = 'https://github.com/Ch1nChun/ImGuiMenu-s';
  const IMGUI_ITEMS = [
    { name: 'Gamesense Menu', credit: 'ImGui', img: 'assets/imgui/23.jpg', url: 'https://pixeldrain.com/u/nTz9xffb' },
    { name: 'NR Loader', credit: 'NewReality', img: 'assets/imgui/24.jpg', url: 'https://pixeldrain.com/u/RcSg9ddk' },
    { name: 'Felonious Funnery', credit: 'ImGui', img: 'assets/imgui/25.jpg', url: 'https://pixeldrain.com/u/Qjs87hc3' },
    { name: 'Syntax Menu', credit: 'Syntax', img: 'assets/imgui/26.jpg', url: 'https://pixeldrain.com/u/zBWeUxcx' },
    { name: 'Liquid Glass DX11', credit: 'ImGui', img: 'assets/imgui/27.jpg', url: 'https://pixeldrain.com/u/64h3SM24' },
    ...Array.from({ length: 21 }, (_, i) => ({
      name: `Menu #${String(i + 1).padStart(2, '0')}`,
      credit: 'ImGuiMenu-s',
      img: `assets/imgui/${i + 1}.png`,
      url: `${IMGUI_REPO}/blob/main/${i + 1}.rar`,
    })),
  ];

  let appState = null;
  let currentTab = 'home';
  let currentLogTab = 'events';
  let lastQuickKey = '';
  let lastEventsKey = '';
  let lastTunKvKey = '';
  let lastGwKvKey = '';
  let lastPxKey = '';
  let pxPollTimer = 0;
  let lanesData = [];
  let lanesFilter = 'all';
  let mkKind = 'all';
  let mkOffset = 0;
  let mkTotal = 0;
  const mkCart = new Set();
  let mkPollTimer = 0;
  let laneTestPollTimer = 0;
  let agentsCache = [];
  let agentTarget = 'both';
  let asciiThemes = [];
  let asciiPreviewTheme = null;
  let asciiBgTheme = null;
  let asciiRaf = 0;
  let prJobId = '';
  let prPollTimer = 0;

  function switchTab(tab, animate = true) {
    const changed = tab !== currentTab;
    currentTab = tab;
    const apply = () => {
      document.querySelectorAll('.page').forEach(s => s.classList.toggle('active', s.dataset.page === tab));
      document.querySelectorAll('.dock button').forEach(b => {
        if (b.dataset.nav === tab) b.setAttribute('aria-current', 'page');
        else b.removeAttribute('aria-current');
      });
      if (tab === 'chat') window.openzazChat?.open();
      if (tab === 'tunnel') loadLanes();
      if (tab === 'market' && !$('mk-list').children.length) loadMarket(true);
      if (tab === 'agents' && !agentsCache.length) loadAgents();
      if (tab === 'more') closeSubView();
      window.scrollTo({ top: 0, behavior: 'instant' });
    };
    if (animate && changed && typeof ultrat !== 'undefined' && ultrat.morphTo) {
      ultrat.morphTo(tab, apply);
    } else {
      apply();
      if (changed && typeof ultrat !== 'undefined' && ultrat.animatePageIn) {
        const activePage = document.querySelector(`.page[data-page="${tab}"]`);
        if (activePage) ultrat.animatePageIn(activePage);
      }
    }
  }

  function openSubView(sub) {
    const titles = {
      adb: 'ADB Pair', scanner: 'Scanner', prompts: 'Prompts', sources: 'Sources',
      offsets: 'Offsets', imgui: 'ImGui', sites: 'Sites',
      ascii: 'ASCII', backups: 'Backups', settings: 'Config',
    };
    const isEvilItem = ['scanner', 'prompts', 'sources', 'offsets', 'imgui', 'sites'].includes(sub);
    if (isEvilItem && !(appState?.settings?.evil_mode)) {
      $('inp-evil-pass').value = '';
      $('dlg-evil').showModal();
      return;
    }
    switchTab('more', false);
    $('more-hub-root').hidden = true;
    $('more-subview').hidden = false;
    $('subview-title').textContent = titles[sub] || sub;
    document.querySelectorAll('.subpanel').forEach(p => { p.hidden = p.dataset.sub !== sub; });
    const subPanel = document.querySelector(`.subpanel[data-sub="${sub}"]`);
    if (subPanel && typeof ultrat !== 'undefined' && ultrat.animatePageIn) ultrat.animatePageIn(subPanel);
    if (sub === 'adb') refreshState();
    if (sub === 'backups') loadBackups();
    if (sub === 'prompts') checkPromptsHealth();
    if (sub === 'ascii') initAsciiStudio();
  }

  function closeSubView() {
    $('more-subview').hidden = true;
    $('more-hub-root').hidden = false;
    if (typeof ultrat !== 'undefined' && ultrat.animatePageIn) ultrat.animatePageIn($('more-hub-root'));
  }

  function applyTheme(theme, persist = false) {
    const valid = ['amoled', 'stealth', 'light'].includes(theme) ? theme : 'amoled';
    document.documentElement.dataset.theme = valid;
    try { localStorage.setItem('openzaz-theme', valid); } catch {}
    document.querySelectorAll('[data-theme-pick]').forEach(b => {
      b.setAttribute('aria-pressed', String(b.dataset.themePick === valid));
    });
    if (persist) apiPost('/api/settings', { ui_theme: valid }).catch(() => {});
  }

  function applyEvilUi(on) {
    document.documentElement.dataset.evil = on ? '1' : '0';
    $('chk-evil-toggle').checked = Boolean(on);
    $('evil-banner-title').textContent = on ? 'Overclock ativo' : 'Desbloquear extras';
    document.querySelectorAll('[data-evil-item="1"]').forEach(el => el.classList.toggle('locked', !on));
    try { if (typeof ultrat !== 'undefined') ultrat.setEvil(Boolean(on)); } catch {}
  }

  let lastQuickSessKey = '';
  async function loadHomeSessions() {
    const box = $('home-sessions-list');
    if (!box) return;
    try {
      const r = await apiGet('/api/chat/sessions');
      if (!r.ok) {
        box.innerHTML = '<small class="muted mono">Toque em Abrir Chat para parear o OpenCode.</small>';
        return;
      }
      const list = (r.sessions || []).slice(0, 3);
      const key = JSON.stringify(list.map(s => [s.id, s.title, s.model?.id, s.busy]));
      if (key === lastQuickSessKey) return;
      lastQuickSessKey = key;
      if (!list.length) {
        box.innerHTML = '<small class="muted mono">Nenhuma conversa ainda — toque em + Nova.</small>';
        return;
      }
      box.innerHTML = list.map(s => `
        <button type="button" class="home-sess-item" data-home-sess="${esc(s.id)}">
          <strong>${esc(s.title)}</strong>
          <small>${esc(s.busy ? 'ATIVO' : (s.model?.id || s.agent || 'opencode'))}</small>
        </button>
      `).join('');
      box.querySelectorAll('[data-home-sess]').forEach(btn => {
        btn.onclick = () => {
          const sid = btn.dataset.homeSess;
          switchTab('chat', true);
          window.openzazChat?.openSession(sid);
        };
      });
    } catch {
      box.innerHTML = '<small class="muted mono">OpenCode offline.</small>';
    }
  }

  async function refreshState() {
    try {
      const data = await apiGet('/api/state');
      if (!data.ok) return;
      appState = data;
      renderState(data);
      // Reflect real active background jobs on Ultra-T
      const busyJob = Boolean(data.infinite?.opencode_install_job?.running || data.proxies?.job?.running);
      if (busyJob && typeof ultrat !== 'undefined' && ultrat.setState) {
        ultrat.setState('EXECUTING');
      }
    } catch {
      $('top-status-pill').dataset.state = 'bad';
      $('top-status-text').textContent = 'OFF';
      try { if (typeof ultrat !== 'undefined' && ultrat.setState) ultrat.setState('ERROR', { sound: false }); } catch {}
    }
  }

  function renderState(data) {
    const inf = data.infinite || {};
    const px = data.proxies || {};
    const gw = data.gateway || {};
    const cfg = data.settings || {};
    const ag = data.agents || {};
    const egress = cfg.egress_mode || 'infinite';

    $('home-ver').textContent = `v${data.app?.version || '1.0.0'}`;
    const pill = $('top-status-pill');
    if (egress === 'pool' && px.active) {
      pill.dataset.state = 'ok';
      $('top-status-text').textContent = `PX ${px.count}`;
    } else if (inf.tunnel_running) {
      pill.dataset.state = 'ok';
      $('top-status-text').textContent = `:${inf.tunnel_port}`;
    } else if (inf.configured || px.count > 0) {
      pill.dataset.state = 'warn';
      $('top-status-text').textContent = 'READY';
    } else {
      pill.dataset.state = 'bad';
      $('top-status-text').textContent = 'SETUP';
    }

    $('home-greeting').textContent = (inf.tunnel_running || (egress === 'pool' && px.active)) ? 'Rota Ativa' : 'OpenZaz';
    const subParts = [];
    if (inf.opencode_installed) subParts.push(inf.opencode_version || 'OpenCode');
    if (egress === 'pool') subParts.push(`Proxy Grátis (${px.count || 0})`);
    else if (inf.configured) subParts.push(`${inf.lanes_free}/${inf.lanes_total} lanes`);
    if (gw.running) subParts.push(`GW :${gw.port}`);
    $('home-health-sub').textContent = subParts.join(' · ') || 'Termux pronto';

    document.querySelectorAll('#mode-switch button').forEach(b => {
      b.setAttribute('aria-pressed', String(b.dataset.complexity === (cfg.complexity || 'simple')));
    });

    const qtOc = $('qt-opencode');
    const instJob = inf.opencode_install_job || {};
    const chatLive = Boolean(data.chat?.connected || inf.opencode_web_running);
    qtOc.classList.toggle('is-on', chatLive);
    if (!inf.opencode_installed) {
      $('qt-oc-title').textContent = instJob.running ? 'Instalando OpenCode…' : 'Instalar OpenCode';
      $('qt-oc-badge').textContent = instJob.running ? '…' : 'SETUP';
      $('qt-oc-sub').textContent = instJob.message || 'Toque para baixar e configurar automático';
    } else {
      $('qt-oc-title').textContent = 'Abrir Chat';
      $('qt-oc-badge').textContent = chatLive ? 'ON' : 'ABRIR';
      const ocProxy = data.chat?.proxy || inf.proxy_url || '';
      $('qt-oc-sub').textContent = chatLive
        ? (ocProxy ? `OpenCode ativo · via ${ocProxy.replace(/^https?:\/\//, '')}` : 'OpenCode pronto')
        : 'Conecta automático no OpenCode';
    }

    const qtTun = $('qt-tunnel');
    qtTun.classList.toggle('is-on', Boolean(inf.tunnel_running));
    $('qt-tun-badge').textContent = inf.tunnel_running ? `:${inf.tunnel_port}` : 'OFF';
    $('qt-tun-sub').textContent = inf.tunnel_running ? 'Ativo' : 'Route64';

    $('qt-hop-badge').textContent = String(inf.hops || 0);
    $('qt-hop-sub').textContent = inf.current_index >= 0 ? `#${inf.current_index}` : 'Nova lane';

    const qtGw = $('qt-gateway');
    qtGw.classList.toggle('is-on', Boolean(gw.running));
    $('qt-gw-badge').textContent = gw.running ? 'ON' : 'OFF';
    $('qt-gw-sub').textContent = gw.running ? `${gw.stats?.requests || 0} req` : ':4199';

    if (egress === 'pool' || (!inf.configured && px.active)) {
      $('home-lane-ip').textContent = px.active ? px.active.addr : 'Pool vazio (busque em Túnel)';
      $('home-prefix').textContent = px.active ? `Proxy Grátis · ${px.active.source || ''}` : 'Proxy Pool Grátis (sem conta)';
      const latEl = $('home-lane-lat');
      latEl.textContent = px.active ? `${px.active.ms}ms` : 'OFF';
      latEl.className = 'tag ' + (px.active ? 'ok' : '');
      $('home-pool-text').textContent = `Proxies válidos: ${px.count || 0}`;
      $('home-lane-idx').textContent = px.index >= 0 ? `#${px.index}` : '#—';
      $('home-pool-fill').style.width = `${Math.min(100, (px.count || 0) * 5)}%`;
    } else {
      $('home-lane-ip').textContent = inf.current_lane || 'Não configurado';
      $('home-prefix').textContent = inf.prefix || 'Rode: infinite-termux setup (ou use Proxy Grátis)';
      const latEl = $('home-lane-lat');
      latEl.textContent = inf.latency_ms > 0 ? `${inf.latency_ms}ms` : (inf.tunnel_running ? 'ON' : 'Standby');
      latEl.className = 'tag ' + (inf.latency_ms > 0 || inf.tunnel_running ? 'ok' : '');
      const pct = inf.lanes_total ? Math.round((inf.lanes_free / inf.lanes_total) * 100) : 0;
      $('home-pool-text').textContent = `Livres: ${inf.lanes_free || 0} / ${inf.lanes_total || 0}`;
      $('home-lane-idx').textContent = inf.current_index >= 0 ? `#${inf.current_index}` : '#—';
      $('home-pool-fill').style.width = `${pct}%`;
    }

    const wl = Boolean(cfg.wakelock_enabled);
    $('btn-home-wakelock').textContent = `Wake-Lock: ${wl ? 'ON' : 'OFF'}`;
    $('btn-home-wakelock').classList.toggle('neon', wl);
    $('chk-wakelock').checked = wl;

    $('home-agent-title').textContent = ag.active_title || 'Nenhum';
    $('ag-active-name').textContent = ag.active_title || 'Nenhum';
    const syncTxt = ag.synced ? 'SYNC' : (ag.infinite?.exists ? 'INFINITE' : 'VAZIO');
    $('home-agent-sync').textContent = syncTxt;
    $('home-agent-sync').className = 'tag ' + (ag.synced ? 'ok' : 'warn');
    $('ag-sync-pill').textContent = syncTxt;
    agentTarget = ag.target || 'both';
    document.querySelectorAll('#ag-target-tabs button').forEach(b => {
      b.setAttribute('aria-pressed', String(b.dataset.target === agentTarget));
    });

    $('tun-mode-badge').textContent = egress === 'infinite' ? 'Infinite IPv6' : egress === 'pool' ? 'Proxy Grátis' : egress === 'custom' ? 'Proxy' : 'Direto';
    document.querySelectorAll('#egress-mode-tabs button').forEach(b => {
      b.setAttribute('aria-pressed', String(b.dataset.egress === egress));
    });
    renderProxyPool(px);
    $('egress-custom-box').hidden = egress !== 'custom';
    $('sel-custom-type').value = cfg.custom_proxy_type || 'http';
    $('inp-custom-proxy').value = cfg.custom_proxy_addr || '';
    $('btn-tun-toggle').textContent = inf.tunnel_running ? 'Parar Túnel' : 'Iniciar Túnel';
    $('btn-tun-toggle').classList.toggle('bad', Boolean(inf.tunnel_running));
    $('btn-tun-toggle').classList.toggle('neon', !inf.tunnel_running);

    const tunKvKey = `${inf.proxy_url}|${inf.endpoint}|${inf.exit_ip}|${inf.current_lane}|${inf.lanes_spent}|${inf.lanes_total}`;
    if (tunKvKey !== lastTunKvKey) {
      lastTunKvKey = tunKvKey;
      $('tun-info-kv').innerHTML = `
        <div class="kv"><small>Proxy</small><b>${esc(inf.proxy_url || 'OFF')}</b></div>
        <div class="kv"><small>Endpoint</small><b>${esc(inf.endpoint || '—')}</b></div>
        <div class="kv"><small>IPv6 Saída</small><b>${esc(inf.exit_ip || inf.current_lane || '—')}</b></div>
        <div class="kv"><small>Usadas</small><b>${inf.lanes_spent || 0} / ${inf.lanes_total || 0}</b></div>
      `;
    }

    $('oc-web-tag').textContent = inf.opencode_web_running ? `:${cfg.opencode_web_port || 4096}` : 'OFF';
    $('oc-web-tag').className = 'tag ' + (inf.opencode_web_running ? 'ok' : '');
    $('sel-oc-profile').value = cfg.opencode_profile || 'infinite';

    $('gw-card-tag').textContent = gw.running ? `ON :${gw.port}` : 'OFF';
    $('gw-card-tag').className = 'tag ' + (gw.running ? 'ok' : '');
    $('btn-gw-toggle').textContent = gw.running ? 'Parar Gateway' : 'Iniciar Gateway';
    const gwKvKey = `${gw.url}|${gw.proxy_url}|${gw.stats?.requests}|${gw.stats?.failovers}|${gw.stats?.last_model}`;
    if (gwKvKey !== lastGwKvKey) {
      lastGwKvKey = gwKvKey;
      $('gw-info-kv').innerHTML = `
        <div class="kv"><small>Endpoint</small><b>${esc(gw.url || '127.0.0.1:4199')}</b></div>
        <div class="kv"><small>Saída</small><b>${esc(gw.proxy_url || 'direct')}</b></div>
        <div class="kv"><small>Reqs / Failovers</small><b>${gw.stats?.requests || 0} / ${gw.stats?.failovers || 0}</b></div>
        <div class="kv"><small>Modelo</small><b>${esc(gw.stats?.last_model || '—')}</b></div>
      `;
    }

    applyTheme(cfg.ui_theme || 'amoled', false);
    applyEvilUi(Boolean(cfg.evil_mode));
    renderAdb(data.adb);
    $('chk-ut-reduced').checked = Boolean(cfg.ultrat_reduced);
    $('chk-ut-muted').checked = Boolean(cfg.ultrat_muted);
    $('chk-auto-hop').checked = cfg.auto_hop_on_limit !== false;
    try {
      localStorage.setItem('openzaz.ultrat.reduced', cfg.ultrat_reduced ? '1' : '0');
      localStorage.setItem('openzaz.ultrat.muted', cfg.ultrat_muted ? '1' : '0');
    } catch {}

    const qp = data.quick_paths || [];
    const qpKey = JSON.stringify(qp);
    if (qpKey !== lastQuickKey) {
      lastQuickKey = qpKey;
      $('scan-quick-chips').innerHTML = qp.map(p => `<button type="button" class="chip" data-sq="${esc(p.path)}">${esc(p.label)}</button>`).join('');
      $('scan-quick-chips').querySelectorAll('[data-sq]').forEach(b => { b.onclick = () => { $('scan-path-input').value = b.dataset.sq; }; });
    }

    if (currentLogTab === 'events') {
      const evKey = JSON.stringify(data.events || []);
      if (evKey !== lastEventsKey) {
        lastEventsKey = evKey;
        renderEvents(data.events || []);
      }
    }

    if (cfg.home_ascii_bg && cfg.home_ascii_bg !== 'none' && !asciiBgTheme) {
      loadAsciiThemes().then(() => {
        const f = asciiThemes.find(t => t.id === cfg.home_ascii_bg);
        if (f) setHomeAsciiBg(f, false);
      });
    }
  }

  function renderEvents(events) {
    $('home-console-box').textContent = events.length
      ? events.map(e => `[${e.clock || '--:--'}] (${e.kind || 'sys'}) ${e.message || ''}`).join('\n')
      : 'Sem eventos ainda.';
  }

  async function loadConsoleTab(kind) {
    currentLogTab = kind;
    document.querySelectorAll('#home-log-tabs button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.log === kind)));
    if (kind === 'events') return renderEvents(appState?.events || []);
    $('home-console-box').textContent = 'Carregando…';
    const res = await apiGet(`/api/logs?kind=${encodeURIComponent(kind)}`);
    $('home-console-box').textContent = res.text || '(vazio)';
  }

  async function loadUsage(force = false) {
    try {
      const data = await apiGet(`/api/usage${force ? '?force=1' : ''}`);
      if (!data.ok) return;
      const t = data.totals || {};
      const st = data.streak || {};
      $('usg-total-hero').innerHTML = `${fmtNum(t.total)} <small>tokens</small>`;
      $('usg-streak-pill').textContent = `${st.current || 0}d · best ${st.best || 0}d`;
      $('usg-today').textContent = fmtNum(t.today_tokens);
      $('usg-tps').textContent = t.avg_tps ? `${t.avg_tps}` : '—';
      $('usg-cache').textContent = `${t.cache_hit_pct || 0}%`;
      $('usg-sessions').textContent = fmtNum(t.sessions);
      $('usg-books').textContent = `${t.books || 0} livros · ${st.active_days || 0}d ativos`;
      $('usg-heatmap').innerHTML = (data.heatmap || []).map(d =>
        `<div class="heat-cell" data-l="${d.level || 0}" title="${esc(d.date)}: ${fmtNum(d.tokens)}"></div>`
      ).join('');
      $('usg-models').innerHTML = (data.models || []).slice(0, 4).map(m => `
        <div>
          <div class="m-top"><span class="mono">${esc(m.id)}</span><strong>${fmtNum(m.total)} (${m.pct}%)</strong></div>
          <div class="m-bar"><i style="width:${Math.max(4, m.pct)}%"></i></div>
        </div>
      `).join('');
    } catch {}
  }

  function renderProxyPool(px) {
    if (!px) return;
    $('px-count-tag').textContent = `${px.count || 0} ok`;
    $('px-count-tag').className = 'tag ' + ((px.count || 0) > 0 ? 'ok' : '');
    const job = px.job || {};
    $('px-progress').hidden = !job.running && !job.message;
    if (job.running) {
      const pct = job.target ? Math.min(100, Math.round((job.approved / job.target) * 100)) : 20;
      $('px-fill').style.width = `${Math.max(8, pct)}%`;
      $('px-job-msg').textContent = `Testados ${job.tested}/${job.candidates || '…'} · Aprovados ${job.approved}/${job.target}`;
      clearTimeout(pxPollTimer);
      pxPollTimer = setTimeout(() => apiGet('/api/proxies').then(r => { renderProxyPool(r); if (!r.job?.running) refreshState(); }).catch(() => {}), 1000);
    } else if (job.message) {
      $('px-fill').style.width = '100%';
      $('px-job-msg').textContent = job.message;
    }

    const key = JSON.stringify([px.index, (px.items || []).map(i => [i.addr, i.ms])]);
    if (key === lastPxKey) return;
    lastPxKey = key;
    const activeAddr = px.active?.addr || '';
    $('px-list').innerHTML = (px.items || []).map((it, idx) => `
      <button type="button" class="lane-item ${it.addr === activeAddr ? 'cur' : ''}" data-px-addr="${esc(it.addr)}">
        <span class="mono">#${idx} · ${esc(it.addr)}</span>
        <span class="tag ${it.addr === activeAddr ? 'ok' : ''}">${it.addr === activeAddr ? `ATIVO · ${it.ms}ms` : `${it.ms}ms`}</span>
      </button>
    `).join('') || '<small class="muted">Toque em Buscar Proxies para testar e preencher o pool grátis.</small>';

    $('px-list').querySelectorAll('[data-px-addr]').forEach(b => {
      b.onclick = async () => {
        const r = await apiPost('/api/proxies/select', { addr: b.dataset.pxAddr });
        toast(r.ok ? r.message : r.error, !r.ok);
        refreshState();
      };
    });
  }

  async function loadLanes() {
    const res = await apiGet('/api/lanes');
    if (!res.ok) return;
    lanesData = res.lanes || [];
    $('lanes-count-tag').textContent = `${lanesData.length - (res.spent || 0)}/${lanesData.length}`;
    renderLanes();
  }

  function renderLanes() {
    const q = ($('lanes-search').value || '').trim().toLowerCase();
    const list = lanesData.filter(l => {
      if (lanesFilter === 'free' && l.spent) return false;
      if (lanesFilter === 'spent' && !l.spent) return false;
      return !q || `${l.address} #${l.index}`.toLowerCase().includes(q);
    }).slice(0, 80);
    $('lanes-list').innerHTML = list.map(l => `
      <button type="button" class="lane-item ${l.current ? 'cur' : ''} ${l.spent ? 'spent' : ''}" data-li="${l.index}">
        <span class="mono">#${String(l.index).padStart(3, '0')} · ${esc(l.address)}</span>
        <span class="tag ${l.current ? 'ok' : l.spent ? 'warn' : ''}">${l.current ? 'ATIVA' : l.ms ? `${l.ms}ms` : l.spent ? 'usada' : 'usar'}</span>
      </button>
    `).join('') || '<small class="muted">Nenhuma lane.</small>';
    $('lanes-list').querySelectorAll('[data-li]').forEach(b => {
      b.onclick = async () => {
        const idx = Number(b.dataset.li);
        toast(`Trocando lane #${idx}…`);
        const r = await apiPost('/api/tunnel/hop', { index: idx, mark_spent: false, verify: true });
        toast(r.ok ? r.message : r.error, !r.ok);
        await refreshState();
        await loadLanes();
      };
    });
  }

  async function startLaneTest(limit = 5) {
    toast(`Testando ${limit} lanes…`);
    const r = await apiPost('/api/lanes/test', { limit });
    if (!r.ok) return toast(r.error, true);
    $('lane-test-progress').hidden = false;
    pollLaneTest();
  }

  function pollLaneTest() {
    clearTimeout(laneTestPollTimer);
    apiGet('/api/lanes/test').then(res => {
      const j = res.job || {};
      const pct = j.total ? Math.round((j.done / j.total) * 100) : 0;
      $('lane-test-fill').style.width = `${pct}%`;
      $('lane-test-label').textContent = j.running ? `Testando ${j.done}/${j.total}…` : (j.error || `${j.done}/${j.total} concluído.`);
      $('lane-test-results').innerHTML = (j.results || []).map(r => `
        <div class="mini-row"><span class="mono">#${r.index} · ${esc(r.address)}</span><span class="tag ${r.ok ? 'ok' : 'bad'}">${r.ok ? `${r.ms}ms` : 'falha'}</span></div>
      `).join('');
      if (j.running) laneTestPollTimer = setTimeout(pollLaneTest, 900);
      else { refreshState(); loadLanes(); }
    }).catch(() => {});
  }

  async function loadMarket(reset = false) {
    if (reset) mkOffset = 0;
    const q = encodeURIComponent($('mk-search').value || '');
    const inst = mkKind === 'installed' ? '1' : '0';
    const kp = mkKind === 'installed' ? 'all' : mkKind;
    const res = await apiGet(`/api/market/catalog?kind=${kp}&installed=${inst}&q=${q}&offset=${mkOffset}&limit=50`);
    if (!res.ok) return;
    mkTotal = res.total || 0;
    const c = res.counts || {};
    $('mk-summary').textContent = `${c.skill || 0} skills · ${c.mcp || 0} MCPs · ${c.repo || 0} repos · ${c.installed || 0} instalados`;

    const html = (res.items || []).map(it => {
      const sel = mkCart.has(it.id);
      return `
        <article class="item">
          <div class="row-between">
            <div class="min0">
              <span class="kicker">${esc(it.kind)} · ${esc(it.category)}</span>
              <div class="item-title">${esc(it.name)}</div>
            </div>
            <span class="tag ${it.installed ? 'ok' : ''}">${it.installed ? 'OK' : it.kind.toUpperCase()}</span>
          </div>
          <p class="muted">${esc(it.description || it.repo || '')}</p>
          <div class="row-between">
            <small class="mono muted truncate">${esc(it.repo || '')}</small>
            <div class="row-gap">
              <button type="button" class="chip ${sel ? 'neon' : ''}" data-mkc="${esc(it.id)}">${sel ? '✓ Lote' : '+ Lote'}</button>
              <button type="button" class="chip neon" data-mko="${esc(it.id)}">Abrir</button>
            </div>
          </div>
        </article>
      `;
    }).join('');
    if (reset) $('mk-list').innerHTML = html || '<p class="muted">Nada encontrado.</p>';
    else $('mk-list').insertAdjacentHTML('beforeend', html);
    mkOffset += (res.items || []).length;
    $('mk-load-more').hidden = mkOffset >= mkTotal;

    $('mk-list').querySelectorAll('[data-mkc]').forEach(b => {
      b.onclick = () => {
        const id = b.dataset.mkc;
        mkCart.has(id) ? mkCart.delete(id) : mkCart.add(id);
        b.classList.toggle('neon', mkCart.has(id));
        b.textContent = mkCart.has(id) ? '✓ Lote' : '+ Lote';
        updateCart();
      };
    });
    $('mk-list').querySelectorAll('[data-mko]').forEach(b => { b.onclick = () => openMarketDetail(b.dataset.mko); });
    updateCart();
  }

  function updateCart() {
    $('mk-cart-bar').hidden = mkCart.size === 0;
    $('mk-cart-count').textContent = `${mkCart.size} selecionado(s)`;
  }

  async function openMarketDetail(id) {
    const res = await apiGet(`/api/market/detail?id=${encodeURIComponent(id)}`);
    if (!res.ok) return toast(res.error, true);
    const it = res.item;
    $('dlg-mk-title').textContent = it.name;
    $('dlg-mk-kind').textContent = `${(it.kind || '').toUpperCase()} · ${it.repo || ''}`;
    $('dlg-mk-desc').textContent = it.description || it.notes || '';
    const isMcp = it.kind === 'mcp';
    $('dlg-mk-mcp').hidden = !isMcp;
    $('dlg-mk-test').hidden = !isMcp;
    $('dlg-mk-uninstall').hidden = !(it.kind === 'skill' && it.installed);

    if (isMcp) {
      $('dlg-mk-cmd').value = JSON.stringify(it.command || [], null, 2);
      $('dlg-mk-env').value = JSON.stringify(it.environment || {}, null, 2);
      $('dlg-mk-action').textContent = 'Salvar MCP';
      $('dlg-mk-action').onclick = async () => {
        try {
          const r = await apiPost('/api/market/mcp/save', { id: it.id, command: JSON.parse($('dlg-mk-cmd').value || '[]'), environment: JSON.parse($('dlg-mk-env').value || '{}'), enabled: true });
          toast(r.ok ? r.message : r.error, !r.ok);
          if (r.ok) { $('dlg-market').close(); loadMarket(true); }
        } catch (err) { toast('JSON inválido: ' + err.message, true); }
      };
      $('dlg-mk-test').onclick = async () => {
        toast('Testando MCP…');
        const r = await apiPost('/api/market/mcp/test', { id: it.id });
        toast(r.ok ? r.message : r.error, !r.ok);
      };
    } else {
      $('dlg-mk-action').textContent = it.installed ? 'Reinstalar' : 'Instalar';
      $('dlg-mk-action').onclick = async () => { $('dlg-market').close(); await startMarketInstall([it.id]); };
      $('dlg-mk-uninstall').onclick = async () => {
        const r = await apiPost('/api/market/uninstall', { id: it.id });
        toast(r.ok ? r.message : r.error, !r.ok);
        $('dlg-market').close();
        loadMarket(true);
      };
    }
    $('dlg-market').showModal();
  }

  async function startMarketInstall(ids) {
    const r = await apiPost('/api/market/install', { ids });
    if (!r.ok) return toast(r.error, true);
    mkCart.clear();
    updateCart();
    $('mk-job-card').hidden = false;
    pollMarketJob();
  }

  function pollMarketJob() {
    clearTimeout(mkPollTimer);
    apiGet('/api/market/job').then(res => {
      const j = res.job || {};
      const pct = j.total ? Math.round((j.done / j.total) * 100) : 0;
      $('mk-job-fill').style.width = `${pct}%`;
      $('mk-job-title').textContent = j.running ? `Instalando ${j.done}/${j.total}` : 'Concluído';
      $('mk-job-sub').textContent = j.running ? (j.current || '…') : `${j.done}/${j.total} itens`;
      if (j.running) mkPollTimer = setTimeout(pollMarketJob, 700);
      else { toast(`Instalados: ${j.done}/${j.total}`); loadMarket(true); setTimeout(() => { $('mk-job-card').hidden = true; }, 4000); }
    }).catch(() => {});
  }

  async function loadAgents() {
    const res = await apiGet('/api/agents/list');
    if (!res.ok) return;
    agentsCache = res.items || [];
    renderAgents();
  }

  function renderAgents() {
    const q = ($('ag-search').value || '').trim().toLowerCase();
    const activeSlug = appState?.agents?.active_slug || '';
    const list = agentsCache.filter(a => !q || `${a.title} ${a.author} ${(a.models || []).join(' ')}`.toLowerCase().includes(q));
    $('ag-list').innerHTML = list.map(a => `
      <article class="item">
        <div class="row-between">
          <div class="min0">
            <span class="kicker">${esc(a.author || 'OpenZaz')} · ${(a.bytes / 1024).toFixed(1)}KB</span>
            <div class="item-title">${esc(a.title)}</div>
          </div>
          ${a.slug === activeSlug ? '<span class="tag ok">ATIVO</span>' : a.custom ? '<span class="tag">CUSTOM</span>' : ''}
        </div>
        <div class="row-between">
          <small class="muted truncate">${esc((a.models || []).slice(0, 3).join(', '))}</small>
          <div class="row-gap">
            <button type="button" class="chip" data-agv="${esc(a.slug)}">Ver</button>
            <button type="button" class="chip neon" data-aga="${esc(a.slug)}">Aplicar</button>
          </div>
        </div>
      </article>
    `).join('') || '<p class="muted">Nenhum preset.</p>';
    $('ag-list').querySelectorAll('[data-agv]').forEach(b => { b.onclick = () => openAgentModal(b.dataset.agv); });
    $('ag-list').querySelectorAll('[data-aga]').forEach(b => { b.onclick = () => applyAgentSlug(b.dataset.aga); });
  }

  async function applyAgentSlug(slug) {
    const r = await apiPost('/api/agents/apply', { slug, target: agentTarget, project_path: $('ag-project-path').value.trim() });
    toast(r.ok ? r.message : r.error, !r.ok);
    if (r.ok) { sayUt('AGENTS.md atualizado.', 'happy', 'upgrade'); await refreshState(); renderAgents(); }
  }

  async function openAgentModal(slug) {
    const res = await apiGet(`/api/agents/detail?slug=${encodeURIComponent(slug)}`);
    if (!res.ok) return toast(res.error, true);
    const it = res.item;
    $('dlg-ag-title').textContent = it.title;
    $('dlg-ag-fields').hidden = true;
    $('dlg-ag-body').value = it.body || '';
    $('dlg-ag-delete').hidden = !it.custom;
    $('dlg-ag-save').hidden = true;
    $('dlg-ag-apply').hidden = false;
    $('dlg-ag-apply').textContent = 'Aplicar';
    $('dlg-ag-apply').onclick = async () => {
      const r = await apiPost('/api/agents/apply', { slug: it.slug, title: it.title, body: $('dlg-ag-body').value, target: agentTarget, project_path: $('ag-project-path').value.trim() });
      toast(r.ok ? r.message : r.error, !r.ok);
      if (r.ok) { $('dlg-agent').close(); await refreshState(); renderAgents(); }
    };
    $('dlg-ag-delete').onclick = async () => {
      const r = await apiPost('/api/agents/custom/delete', { slug: it.slug });
      toast(r.ok ? r.message : r.error, !r.ok);
      if (r.ok) { $('dlg-agent').close(); await loadAgents(); }
    };
    $('dlg-agent').showModal();
  }

  function openNewPresetModal(prefill = '') {
    $('dlg-ag-title').textContent = 'Novo Preset';
    $('dlg-ag-fields').hidden = false;
    $('dlg-ag-name').value = '';
    $('dlg-ag-models').value = 'todos os modelos';
    $('dlg-ag-body').value = prefill;
    $('dlg-ag-delete').hidden = true;
    $('dlg-ag-apply').hidden = true;
    $('dlg-ag-save').hidden = false;
    $('dlg-ag-save').onclick = async () => {
      const r = await apiPost('/api/agents/custom/save', { title: $('dlg-ag-name').value, models: $('dlg-ag-models').value, body: $('dlg-ag-body').value });
      toast(r.ok ? r.message : r.error, !r.ok);
      if (r.ok) { $('dlg-agent').close(); await loadAgents(); }
    };
    $('dlg-agent').showModal();
  }

  async function viewLiveAgentsMd(which) {
    const res = await apiGet(`/api/agents/current?which=${which}`);
    if (!res.ok) return toast(res.error, true);
    $('dlg-ag-title').textContent = which === 'infinite' ? 'Infinite · AGENTS.md' : 'OpenCode · AGENTS.md';
    $('dlg-ag-fields').hidden = true;
    $('dlg-ag-body').value = res.text || '';
    $('dlg-ag-delete').hidden = true;
    $('dlg-ag-save').hidden = true;
    $('dlg-ag-apply').hidden = false;
    $('dlg-ag-apply').textContent = 'Salvar';
    $('dlg-ag-apply').onclick = async () => {
      const r = await apiPost('/api/agents/apply', { title: 'Manual', body: $('dlg-ag-body').value, target: which });
      toast(r.ok ? r.message : r.error, !r.ok);
      if (r.ok) { $('dlg-agent').close(); refreshState(); }
    };
    $('dlg-agent').showModal();
  }

  function renderCollections() {
    $('sources-list').innerHTML = SOURCES.map(s => `
      <article class="item"><div class="row-between"><div class="item-title">[${esc(s.tag)}] ${esc(s.name)}</div><button type="button" class="chip neon" data-ext="${esc(s.url)}">Abrir ↗</button></div></article>
    `).join('');

    const renderOff = (q = '') => {
      const nq = q.trim().toLowerCase();
      const rows = OFFSETS.filter(o => !nq || `${o.name} ${o.engine} ${o.build}`.toLowerCase().includes(nq));
      $('offsets-list').innerHTML = rows.map((o, i) => `
        <article class="item"><div class="row-between"><div><span class="kicker">${esc(o.engine)} · ${esc(o.build)}</span><div class="item-title">${esc(o.name)}</div></div><button type="button" class="chip neon" data-oi="${i}">${o.dump ? 'Dump' : 'Abrir ↗'}</button></div></article>
      `).join('');
      $('offsets-list').querySelectorAll('[data-oi]').forEach(b => {
        b.onclick = () => {
          const item = rows[Number(b.dataset.oi)];
          if (item.dump) { $('dlg-dp-title').textContent = item.name; $('dlg-dp-body').value = item.dump; $('dlg-dump').showModal(); }
          else openExternal(item.url);
        };
      });
    };
    $('off-search').oninput = e => renderOff(e.target.value);
    renderOff();

    $('imgui-list').innerHTML = IMGUI_ITEMS.map((m, i) => `
      <article class="im-card"><img src="${esc(m.img)}" alt="${esc(m.name)}" loading="lazy" data-iz="${i}"><div class="im-body"><strong>${esc(m.name)}</strong><small>${esc(m.credit)}</small><button type="button" class="chip neon" data-ext="${esc(m.url)}" style="margin-top:4px">Baixar ↗</button></div></article>
    `).join('');
    $('imgui-list').querySelectorAll('[data-iz]').forEach(img => {
      img.onclick = () => {
        const m = IMGUI_ITEMS[Number(img.dataset.iz)];
        $('dlg-im-title').textContent = m.name;
        $('dlg-im-credit').textContent = m.credit;
        $('dlg-im-img').src = m.img;
        $('dlg-im-dl').onclick = () => openExternal(m.url);
        $('dlg-imgui').showModal();
      };
    });

    $('sites-list').innerHTML = SITES.map(s => `
      <article class="item"><div class="row-between"><div><div class="item-title">${esc(s.name)}</div><p class="muted">${esc(s.sub)}</p></div><button type="button" class="chip neon" data-ext="${esc(s.url)}">Abrir ↗</button></div></article>
    `).join('');
  }

  async function runScanner() {
    const p = $('scan-path-input').value.trim();
    if (!p) return toast('Informe um caminho.', true);
    toast('Analisando…');
    const r = await apiPost('/api/scanner/scan', { path: p });
    if (!r.ok) return toast(r.error, true);
    $('scan-result-card').hidden = false;
    $('scan-res-kind').textContent = `${(r.kind || '').toUpperCase()} · ${r.files_scanned} arq · ${r.elapsed_ms}ms`;
    $('scan-res-title').textContent = r.verdict_label;
    const sc = $('scan-res-score');
    sc.textContent = `${r.score}/100`;
    sc.className = 'score-pill ' + (r.verdict === 'danger' ? 'bad' : r.verdict === 'clean' ? '' : 'warn');
    const c = r.counts || {};
    $('scan-res-meta').textContent = `Crítico ${c.critical || 0} · Alto ${c.high || 0} · Médio ${c.medium || 0} · Info ${c.info || 0}`;
    if (r.sha256) {
      $('scan-hash-row').hidden = false;
      $('scan-sha256').textContent = r.sha256;
      $('btn-scan-copy-hash').onclick = () => copyText(r.sha256);
      $('btn-scan-vt').onclick = () => openExternal(`https://www.virustotal.com/gui/file/${r.sha256}`);
    } else $('scan-hash-row').hidden = true;
    $('scan-findings').innerHTML = (r.findings || []).map(f => `
      <article class="item"><div class="row-between"><div class="item-title">${esc(f.title)}</div><span class="tag ${f.severity === 'critical' ? 'bad' : f.severity === 'high' ? 'warn' : ''}">${esc(f.severity)}</span></div><small class="mono muted">${esc(f.file)}${f.line ? ':' + f.line : ''}</small><code class="hash-line mono">${esc(f.snippet || '')}</code></article>
    `).join('') || '<p class="muted">Nenhum indicador suspeito.</p>';
  }

  async function checkPromptsHealth() {
    const r = await apiGet('/api/prompts/health');
    $('pr-status-tag').textContent = r.online ? `ON (${r.model || 'ok'})` : 'OFF';
    $('pr-status-tag').className = 'tag ' + (r.online ? 'ok' : 'bad');
  }

  async function startPromptLab() {
    const prompt = $('pr-input').value.trim();
    if (!prompt) return toast('Digite um prompt.', true);
    const r = await apiPost('/api/prompts/start', { prompt, target: $('pr-target').value, lang: $('pr-lang').value });
    if (!r.ok) return toast(r.error, true);
    prJobId = r.job_id;
    $('pr-out-card').hidden = false;
    $('btn-pr-abort').hidden = false;
    $('pr-output').textContent = 'Gerando…';
    pollPrompt();
  }

  function pollPrompt() {
    clearTimeout(prPollTimer);
    if (!prJobId) return;
    apiGet(`/api/prompts/poll?job_id=${encodeURIComponent(prJobId)}`).then(r => {
      if (!r.ok) return;
      $('pr-phase-label').textContent = r.phase || '…';
      if (r.text) $('pr-output').textContent = r.text;
      if (r.error) $('pr-output').textContent = 'Erro: ' + r.error;
      if (!r.done) prPollTimer = setTimeout(pollPrompt, 700);
      else $('btn-pr-abort').hidden = true;
    }).catch(() => {});
  }

  async function loadBackups() {
    const r = await apiGet('/api/backups');
    if (!r.ok) return;
    $('backups-list').innerHTML = (r.items || []).map(b => `
      <article class="item"><div class="row-between"><div class="min0"><span class="kicker">${esc(b.created_label)} · ${(b.bytes / 1024).toFixed(1)}KB</span><div class="item-title">${esc(b.name)}</div></div><button type="button" class="chip neon" data-bkr="${esc(b.id)}">Reverter</button></div><small class="mono muted truncate">${esc(b.target)}</small></article>
    `).join('') || '<p class="muted">Sem backups.</p>';
    $('backups-list').querySelectorAll('[data-bkr]').forEach(b => {
      b.onclick = async () => {
        const res = await apiPost('/api/backups/restore', { id: b.dataset.bkr });
        toast(res.ok ? res.message : res.error, !res.ok);
        if (res.ok) { await refreshState(); await loadBackups(); }
      };
    });
  }

  async function loadAsciiThemes() {
    if (asciiThemes.length) return asciiThemes;
    const r = await apiGet('/api/ascii/themes');
    asciiThemes = r.themes || [];
    return asciiThemes;
  }

  async function initAsciiStudio() {
    await loadAsciiThemes();
    if (!asciiPreviewTheme && asciiThemes.length) asciiPreviewTheme = asciiThemes.find(t => t.id === 'aurora') || asciiThemes[0];
    const drawList = (q = '') => {
      const nq = q.trim().toLowerCase();
      const rows = asciiThemes.filter(t => !nq || `${t.name} ${t.id}`.toLowerCase().includes(nq));
      $('ascii-grid').innerHTML = rows.map(t => `<button type="button" class="ascii-chip ${asciiPreviewTheme?.id === t.id ? 'active' : ''}" data-asc="${esc(t.id)}">${esc(t.name)}</button>`).join('');
      $('ascii-grid').querySelectorAll('[data-asc]').forEach(b => {
        b.onclick = () => {
          asciiPreviewTheme = asciiThemes.find(x => x.id === b.dataset.asc) || asciiPreviewTheme;
          $('ascii-active-label').textContent = asciiPreviewTheme.name;
          drawList($('ascii-search').value);
        };
      });
    };
    $('ascii-search').oninput = e => drawList(e.target.value);
    if (asciiPreviewTheme) $('ascii-active-label').textContent = asciiPreviewTheme.name;
    drawList();
    ensureAsciiLoop();
  }

  function setHomeAsciiBg(themeObj, persist = true) {
    asciiBgTheme = themeObj;
    $('bg-ascii-canvas').classList.toggle('on', Boolean(themeObj));
    if (persist) apiPost('/api/settings', { home_ascii_bg: themeObj ? themeObj.id : 'none', home_ascii_glyphs: $('ascii-glyphs').value, home_ascii_scale: $('ascii-scale').value }).catch(() => {});
    if (themeObj) ensureAsciiLoop();
  }

  function ensureAsciiLoop() {
    if (asciiRaf) return;
    let last = 0;
    const step = now => {
      asciiRaf = requestAnimationFrame(step);
      if (document.hidden || now - last < 75 || typeof window.drawAsciiScene !== 'function') return;
      last = now;
      const secs = now / 1000;
      const fx = { glyphs: $('ascii-glyphs')?.value || 'ascii', scale: $('ascii-scale')?.value || 'normal' };
      const p = document.querySelector('[data-sub="ascii"]');
      if (p && !p.hidden && asciiPreviewTheme) {
        const c = $('ascii-preview-canvas');
        window.drawAsciiScene(c.getContext('2d'), c.width, c.height, asciiPreviewTheme, secs, 0.92, null, fx);
      }
      if (asciiBgTheme) {
        const bg = $('bg-ascii-canvas');
        const w = Math.min(window.innerWidth, 680), h = window.innerHeight;
        if (bg.width !== w || bg.height !== h) { bg.width = w; bg.height = h; }
        window.drawAsciiScene(bg.getContext('2d'), bg.width, bg.height, asciiBgTheme, secs, 0.25, null, fx);
      }
    };
    asciiRaf = requestAnimationFrame(step);
  }

  function bind() {
    document.querySelectorAll('.dock button').forEach(b => { b.onclick = () => switchTab(b.dataset.nav); });
    document.querySelectorAll('[data-jump]').forEach(b => { b.onclick = () => switchTab(b.dataset.jump); });
    document.querySelectorAll('[data-subview]').forEach(b => { b.onclick = () => openSubView(b.dataset.subview); });
    document.querySelectorAll('[data-open-sub]').forEach(b => { b.onclick = () => openSubView(b.dataset.openSub); });
    $('btn-sub-back').onclick = closeSubView;
    document.querySelectorAll('[data-close-dlg]').forEach(b => { b.onclick = () => $(b.dataset.closeDlg)?.close(); });
    document.addEventListener('click', e => {
      const t = e.target.closest('[data-ext]');
      if (t) { e.preventDefault(); openExternal(t.dataset.ext); }
    });

    $('btn-global-refresh').onclick = async () => { toast('Atualizando…'); await Promise.all([refreshState(), loadUsage(true)]); };
    $('btn-theme-cycle').onclick = () => {
      const order = ['amoled', 'stealth', 'light'];
      const cur = document.documentElement.dataset.theme || 'amoled';
      applyTheme(order[(order.indexOf(cur) + 1) % order.length], true);
    };
    document.querySelectorAll('[data-theme-pick]').forEach(b => { b.onclick = () => applyTheme(b.dataset.themePick, true); });

    document.querySelectorAll('#mode-switch button').forEach(b => {
      b.onclick = async () => {
        const m = b.dataset.complexity;
        await apiPost('/api/settings', { complexity: m });
        if (m === 'complex' && !appState?.gateway?.running) await apiPost('/api/gateway/start');
        toast(`Modo ${m} ativo.`);
        refreshState();
      };
    });

    $('qt-opencode').onclick = async () => {
      if (appState && appState.infinite && !appState.infinite.opencode_installed) {
        toast('Baixando e instalando OpenCode v2.4.5…');
        const ir = await apiPost('/api/opencode/install');
        toast(ir.message || ir.error, !ir.ok);
        refreshState();
        return;
      }
      switchTab('chat', true);
      window.openzazChat?.open();
    };
    $('qt-tunnel').onclick = async () => {
      const on = Boolean(appState?.infinite?.tunnel_running);
      try { if (typeof ultrat !== 'undefined' && ultrat.setState) ultrat.setState('EXECUTING'); } catch {}
      const r = await apiPost(on ? '/api/tunnel/stop' : '/api/tunnel/start');
      toast(r.ok ? r.message : r.error, !r.ok);
      if (r.ok && !on) sayUt('Túnel Route64 ativo.', 'success', 'upgrade');
      refreshState();
    };
    $('qt-hop').onclick = async () => {
      toast('Rotacionando IPv6…');
      try { if (typeof ultrat !== 'undefined' && ultrat.setState) ultrat.setState('EXECUTING'); } catch {}
      const r = await apiPost('/api/tunnel/hop', { mark_spent: true, verify: true });
      toast(r.ok ? r.message : r.error, !r.ok);
      if (r.ok) sayUt('Nova lane IPv6 pronta.', 'success', 'upgrade');
      refreshState();
    };
    $('qt-gateway').onclick = async () => {
      const on = Boolean(appState?.gateway?.running);
      try { if (typeof ultrat !== 'undefined' && ultrat.setState) ultrat.setState('EXECUTING'); } catch {}
      const r = await apiPost(on ? '/api/gateway/stop' : '/api/gateway/start');
      toast(r.ok ? r.message : r.error, !r.ok);
      refreshState();
    };
    if ($('btn-home-new-chat')) {
      $('btn-home-new-chat').onclick = () => {
        switchTab('chat', true);
        window.openzazChat?.newChat();
      };
    }

    $('btn-px-harvest').onclick = async () => {
      toast('Buscando e testando proxies em opencode.ai…');
      const r = await apiPost('/api/proxies/harvest', { region: 'all', target: 15, max_ms: 4000 });
      if (r.ok) {
        await apiPost('/api/settings', { egress_mode: 'pool' });
        refreshState();
      } else toast(r.error, true);
    };
    $('btn-px-harvest-br').onclick = async () => {
      toast('Buscando proxies BR…');
      const r = await apiPost('/api/proxies/harvest', { region: 'br', target: 12, max_ms: 4000 });
      if (r.ok) {
        await apiPost('/api/settings', { egress_mode: 'pool' });
        refreshState();
      } else toast(r.error, true);
    };
    $('btn-px-rotate').onclick = async () => {
      const r = await apiPost('/api/proxies/rotate', { mark_fail: false });
      toast(r.ok ? r.message : r.error, !r.ok);
      refreshState();
    };
    $('btn-px-stop').onclick = async () => {
      if (appState?.proxies?.job?.running) {
        const r = await apiPost('/api/proxies/stop');
        toast(r.message);
      } else {
        const r = await apiPost('/api/proxies/clear');
        toast(r.message);
      }
      refreshState();
    };

    $('btn-copy-lane').onclick = () => copyText($('home-lane-ip').textContent || '');
    $('btn-home-test5').onclick = () => { switchTab('tunnel'); startLaneTest(5); };
    $('btn-home-wakelock').onclick = async () => {
      const r = await apiPost('/api/wakelock', { enabled: !Boolean(appState?.settings?.wakelock_enabled) });
      toast(r.ok ? r.message : r.error, !r.ok);
      refreshState();
    };
    $('btn-home-view-agent').onclick = () => viewLiveAgentsMd('infinite');

    document.querySelectorAll('#home-log-tabs button').forEach(b => { b.onclick = () => loadConsoleTab(b.dataset.log); });
    $('btn-copy-console').onclick = () => copyText($('home-console-box').textContent);

    document.querySelectorAll('#egress-mode-tabs button').forEach(b => {
      b.onclick = async () => { await apiPost('/api/settings', { egress_mode: b.dataset.egress }); refreshState(); };
    });
    $('btn-save-custom-proxy').onclick = async () => {
      await apiPost('/api/settings', { egress_mode: 'custom', custom_proxy_type: $('sel-custom-type').value, custom_proxy_addr: $('inp-custom-proxy').value.trim() });
      toast('Proxy salvo.');
      refreshState();
    };
    $('btn-tun-toggle').onclick = () => $('qt-tunnel').click();
    $('btn-tun-hop').onclick = () => $('qt-hop').click();
    $('btn-tun-probe').onclick = async () => {
      toast('Testando saída…');
      const r = await apiPost('/api/tunnel/probe');
      toast(r.ok ? `${r.ip} (${r.ms}ms)` : r.error, !r.ok);
      refreshState();
    };
    $('btn-tun-reset').onclick = async () => {
      const r = await apiPost('/api/tunnel/reset-spent');
      toast(r.ok ? r.message : r.error, !r.ok);
      await refreshState();
      await loadLanes();
    };
    $('btn-test-lanes-5').onclick = () => startLaneTest(5);
    $('btn-run-doctor').onclick = async () => {
      const r = await apiGet('/api/doctor');
      $('doctor-results').innerHTML = (r.checks || []).map(c => `<div class="mini-row"><span>${c.ok ? '✓' : '✗'} ${esc(c.name)}</span><small class="mono muted">${esc(c.detail)}</small></div>`).join('');
    };

    $('sel-oc-profile').onchange = () => apiPost('/api/settings', { opencode_profile: $('sel-oc-profile').value });
    $('btn-oc-start').onclick = () => $('qt-opencode').click();
    $('btn-oc-stop').onclick = async () => { const r = await apiPost('/api/opencode/stop'); toast(r.message); refreshState(); };
    $('btn-oc-copy-inf').onclick = () => copyText('infinite-termux');
    $('btn-oc-models').onclick = async () => {
      const box = $('oc-models-box'); box.hidden = false; box.textContent = 'Carregando…';
      const r = await apiGet('/api/models');
      box.textContent = r.ok ? (r.models || []).join('\n') || '(vazio)' : r.error;
    };

    $('btn-gw-toggle').onclick = () => $('qt-gateway').click();
    $('btn-gw-test').onclick = async () => { const r = await apiPost('/api/gateway/test'); toast(r.ok ? r.message : r.error, !r.ok); };

    $('lanes-search').oninput = renderLanes;
    document.querySelectorAll('#lanes-filter-tabs button').forEach(b => {
      b.onclick = () => {
        lanesFilter = b.dataset.lf;
        document.querySelectorAll('#lanes-filter-tabs button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
        renderLanes();
      };
    });

    let mkDeb = 0;
    $('mk-search').oninput = () => { clearTimeout(mkDeb); mkDeb = setTimeout(() => loadMarket(true), 220); };
    document.querySelectorAll('#mk-kind-tabs button').forEach(b => {
      b.onclick = () => {
        mkKind = b.dataset.mk;
        document.querySelectorAll('#mk-kind-tabs button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
        loadMarket(true);
      };
    });
    $('mk-load-more').onclick = () => loadMarket(false);
    $('mk-cart-clear').onclick = () => { mkCart.clear(); updateCart(); loadMarket(true); };
    $('mk-cart-install').onclick = () => startMarketInstall(Array.from(mkCart));
    $('mk-job-cancel').onclick = () => apiPost('/api/market/cancel');

    $('ag-search').oninput = renderAgents;
    $('btn-new-preset').onclick = () => openNewPresetModal();
    $('btn-ag-view-inf').onclick = () => viewLiveAgentsMd('infinite');
    $('btn-ag-view-oc').onclick = () => viewLiveAgentsMd('opencode');
    document.querySelectorAll('#ag-target-tabs button').forEach(b => {
      b.onclick = () => {
        agentTarget = b.dataset.target;
        document.querySelectorAll('#ag-target-tabs button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
        $('ag-project-wrap').hidden = agentTarget !== 'project';
      };
    });
    $('dlg-ag-copy').onclick = () => copyText($('dlg-ag-body').value);
    $('dlg-dp-copy').onclick = () => copyText($('dlg-dp-body').value);

    $('chk-evil-toggle').onchange = async e => {
      if (e.target.checked) { e.target.checked = false; $('inp-evil-pass').value = ''; $('dlg-evil').showModal(); }
      else { await apiPost('/api/settings', { evil_mode: false }); applyEvilUi(false); toast('Overclock desativado.'); }
    };
    $('btn-evil-confirm').onclick = async () => {
      if ($('inp-evil-pass').value.trim() !== '1234') return toast('Código inválido.', true);
      $('dlg-evil').close();
      await apiPost('/api/settings', { evil_mode: true });
      applyEvilUi(true);
      sayUt('Overclock Ultra-T ativado.', 'happy', 'upgrade');
      refreshState();
    };

    $('btn-scan-run').onclick = runScanner;
    $('btn-pr-send').onclick = startPromptLab;
    $('btn-pr-abort').onclick = () => apiPost('/api/prompts/abort', { job_id: prJobId });
    $('btn-pr-copy').onclick = () => copyText($('pr-output').textContent);
    $('btn-pr-save').onclick = () => openNewPresetModal($('pr-output').textContent);
    $('btn-bk-prune').onclick = async () => { const r = await apiPost('/api/backups/prune', { keep: 15 }); toast(`${r.removed || 0} removidos.`); loadBackups(); };
    $('btn-ascii-apply-bg').onclick = () => { if (asciiPreviewTheme) { setHomeAsciiBg(asciiPreviewTheme, true); toast(`Fundo: ${asciiPreviewTheme.name}`); } };
    $('btn-ascii-off').onclick = () => { setHomeAsciiBg(null, true); toast('Fundo desligado.'); };

    $('chk-ut-reduced').onchange = e => apiPost('/api/settings', { ultrat_reduced: e.target.checked }).then(refreshState);
    $('chk-ut-muted').onchange = e => apiPost('/api/settings', { ultrat_muted: e.target.checked }).then(refreshState);
    $('chk-auto-hop').onchange = e => apiPost('/api/settings', { auto_hop_on_limit: e.target.checked });
    $('chk-wakelock').onchange = e => apiPost('/api/wakelock', { enabled: e.target.checked }).then(r => { toast(r.ok ? r.message : r.error, !r.ok); refreshState(); });

    if ($('btn-open-guide')) $('btn-open-guide').onclick = () => $('dlg-guide')?.showModal();
    if ($('btn-reopen-guide')) $('btn-reopen-guide').onclick = () => $('dlg-guide')?.showModal();
    if ($('btn-guide-ok')) $('btn-guide-ok').onclick = () => { try { localStorage.setItem('openzaz.onboarded', '1'); } catch {} $('dlg-guide')?.close(); };

    if ($('chk-adb-enable')) {
      $('chk-adb-enable').onchange = async e => {
        const r = await apiPost('/api/adb/toggle', { enabled: e.target.checked });
        renderAdb(r);
      };
    }
    if ($('btn-adb-install')) {
      $('btn-adb-install').onclick = async () => {
        toast('Instalando android-tools (ADB)…');
        const r = await apiPost('/api/adb/install');
        toast(r.message || r.error, !r.ok);
        refreshState();
      };
    }
    if ($('btn-adb-pair')) {
      $('btn-adb-pair').onclick = async () => {
        toast('Pareando ADB…');
        const r = await apiPost('/api/adb/pair', {
          addr: $('inp-adb-pair-addr').value.trim(),
          code: $('inp-adb-pair-code').value.trim(),
        });
        toast(r.message || r.error, !r.ok);
        if (r.ok) $('inp-adb-pair-code').value = '';
      };
    }
    if ($('btn-adb-connect')) {
      $('btn-adb-connect').onclick = async () => {
        toast('Conectando ADB…');
        const r = await apiPost('/api/adb/connect', { addr: $('inp-adb-conn-addr').value.trim() });
        toast(r.message || r.error, !r.ok);
        refreshState();
      };
    }
    if ($('btn-adb-disconnect')) {
      $('btn-adb-disconnect').onclick = async () => {
        const r = await apiPost('/api/adb/disconnect', {});
        toast(r.message || 'Desconectado.');
        if ($('adb-action-out')) $('adb-action-out').hidden = true;
        refreshState();
      };
    }
    if ($('btn-adb-info')) {
      $('btn-adb-info').onclick = async () => {
        const r = await apiPost('/api/adb/action', { action: 'device_info' });
        const out = $('adb-action-out');
        out.hidden = false;
        out.textContent = r.output || r.error || r.message || '';
      };
    }
    if ($('btn-adb-phantom')) {
      $('btn-adb-phantom').onclick = async () => {
        const r = await apiPost('/api/adb/action', { action: 'fix_phantom' });
        const out = $('adb-action-out');
        out.hidden = false;
        out.textContent = r.output || r.error || r.message || '';
        toast(r.ok ? 'Proteção aplicada!' : (r.error || 'Erro'), !r.ok);
      };
    }
  }

  let adbPollTimer = 0;
  function renderAdb(adb) {
    if (!adb || !$('chk-adb-enable')) return;
    const enabled = Boolean(adb.enabled);
    $('chk-adb-enable').checked = enabled;
    $('adb-panel').hidden = !enabled;
    if (!enabled) return;
    const badge = $('adb-badge');
    const job = adb.install_job || {};
    if (job.running) {
      badge.textContent = 'Instalando…';
      badge.className = 'tag warn';
      $('adb-install-box').hidden = true;
      $('adb-controls').hidden = true;
      clearTimeout(adbPollTimer);
      adbPollTimer = setTimeout(refreshState, 2200);
      return;
    }
    if (!adb.installed) {
      badge.textContent = 'Não instalado';
      badge.className = 'tag bad';
      $('adb-install-box').hidden = false;
      $('adb-controls').hidden = true;
      return;
    }
    $('adb-install-box').hidden = true;
    $('adb-controls').hidden = false;
    badge.textContent = adb.connected ? 'Conectado' : 'Pronto';
    badge.className = 'tag ' + (adb.connected ? 'ok' : '');
    const devs = adb.devices || [];
    if (devs.length) {
      $('adb-devices-box').hidden = false;
      $('adb-devices-out').textContent = devs.map(d => `${d.serial}  [${d.state}]${d.model ? ' · ' + d.model : ''}`).join('\n');
    } else {
      $('adb-devices-box').hidden = true;
    }
  }

  async function boot() {
    renderCollections();
    bind();
    await Promise.all([refreshState(), loadUsage(false), loadHomeSessions()]);
    try {
      if (!localStorage.getItem('openzaz.onboarded')) {
        $('dlg-guide')?.showModal();
      }
    } catch {}
    setInterval(() => {
      if (!document.hidden) {
        refreshState();
        if (currentTab === 'home') loadHomeSessions();
      }
    }, 12000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
