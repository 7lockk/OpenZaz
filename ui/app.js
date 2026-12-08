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

  let appState = null;
  let currentTab = 'home';
  let currentLogTab = 'events';
  let lastEventsKey = '';
  let lastTunKvKey = '';
  let lastGwKvKey = '';
  let lastPxKey = '';
  let pxPollTimer = 0;
  let mkKind = 'all';
  let mkOffset = 0;
  let mkTotal = 0;
  const mkCart = new Set();
  let mkPollTimer = 0;
  let agentsCache = [];
  let agentTarget = 'opencode';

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

  let pendingAndroidReAfterAdb = false;

  function openSubView(sub) {
    const titles = { adb: 'ADB Pair', 'android-re': 'Android RE', appsec: 'AppSec Audit', backups: 'Backups', settings: 'Config' };
    if (!titles[sub]) return;

    // Gate Android RE behind active ADB Pair connection
    if (sub === 'android-re' && !(appState?.adb?.connected)) {
      pendingAndroidReAfterAdb = true;
      switchTab('more', false);
      $('more-hub-root').hidden = true;
      $('more-subview').hidden = false;
      $('subview-title').textContent = 'ADB Pair';
      document.querySelectorAll('.subpanel').forEach(p => { p.hidden = p.dataset.sub !== 'adb'; });
      if ($('adb-re-gate-banner')) $('adb-re-gate-banner').hidden = false;
      toast('Faça o ADB Pair primeiro para liberar o Android RE.');
      if (appState?.adb && !appState.adb.enabled) {
        apiPost('/api/adb/toggle', { enabled: true }).then(r => renderAdb(r)).catch(() => {});
      } else {
        refreshState();
      }
      return;
    }

    if (sub === 'adb' && $('adb-re-gate-banner')) {
      $('adb-re-gate-banner').hidden = !pendingAndroidReAfterAdb;
    }
    switchTab('more', false);
    $('more-hub-root').hidden = true;
    $('more-subview').hidden = false;
    $('subview-title').textContent = titles[sub] || sub;
    document.querySelectorAll('.subpanel').forEach(p => { p.hidden = p.dataset.sub !== sub; });
    if (sub === 'adb') refreshState();
    if (sub === 'android-re') loadAndroidReTools(false);
    if (sub === 'backups') loadBackups();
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
    const tor = data.tor || {};
    const gw = data.gateway || {};
    const cfg = data.settings || {};
    const ag = data.agents || {};
    const rawEgress = cfg.egress_mode || 'direct';
    const egress = ['direct', 'pool', 'tor', 'custom'].includes(rawEgress) ? rawEgress : 'direct';
    const chatLive = Boolean(data.chat?.connected || inf.opencode_web_running);

    $('home-ver').textContent = `v${data.app?.version || '1.0.0'}`;
    const pill = $('top-status-pill');
    if (egress === 'tor' && tor.running) {
      pill.dataset.state = 'ok';
      $('top-status-text').textContent = 'TOR ON';
    } else if (egress === 'pool' && px.active) {
      pill.dataset.state = 'ok';
      $('top-status-text').textContent = `PX ${px.count}`;
    } else if (chatLive) {
      pill.dataset.state = 'ok';
      $('top-status-text').textContent = 'ONLINE';
    } else if (inf.opencode_installed) {
      pill.dataset.state = 'warn';
      $('top-status-text').textContent = 'READY';
    } else {
      pill.dataset.state = 'bad';
      $('top-status-text').textContent = 'SETUP';
    }

    $('home-greeting').textContent = 'OpenZaz';
    const subParts = [];
    if (inf.opencode_installed) subParts.push(inf.opencode_version || 'OpenCode');
    if (egress === 'tor' && tor.running) subParts.push('Tor SOCKS5');
    else if (egress === 'pool' && px.active) subParts.push(`Proxy Grátis (${px.count || 0})`);
    else if (egress === 'custom' && cfg.custom_proxy_addr) subParts.push('Proxy Próprio');
    else subParts.push('Conexão direta');
    if (gw.running) subParts.push(`GW :${gw.port}`);
    $('home-health-sub').textContent = subParts.join(' · ') || 'Termux pronto';

    document.querySelectorAll('#mode-switch button').forEach(b => {
      b.setAttribute('aria-pressed', String(b.dataset.complexity === (cfg.complexity || 'simple')));
    });

    const qtOc = $('qt-opencode');
    const instJob = inf.opencode_install_job || {};
    qtOc.classList.toggle('is-on', chatLive);
    if (!inf.opencode_installed) {
      $('qt-oc-title').textContent = instJob.running ? 'Instalando OpenCode…' : 'Instalar OpenCode';
      $('qt-oc-badge').textContent = instJob.running ? '…' : 'SETUP';
      $('qt-oc-sub').textContent = instJob.message || 'Toque para baixar e configurar automático';
    } else {
      $('qt-oc-title').textContent = 'Abrir Chat';
      $('qt-oc-badge').textContent = chatLive ? 'ON' : 'ABRIR';
      const ocProxy = data.chat?.proxy || (egress === 'pool' && px.active ? px.active.addr : '') || '';
      $('qt-oc-sub').textContent = chatLive
        ? (ocProxy ? `OpenCode ativo · via ${ocProxy.replace(/^https?:\/\//, '')}` : 'OpenCode pronto')
        : 'Conecta automático no OpenCode';
    }

    const qtTun = $('qt-tunnel');
    qtTun.classList.toggle('is-on', Boolean(egress === 'pool' && px.active));
    $('qt-tun-badge').textContent = String(px.count || 0);
    $('qt-tun-sub').textContent = px.job?.running ? 'Buscando…' : (px.active ? `${px.active.ms}ms` : 'Buscar grátis');

    $('qt-hop-badge').textContent = px.index >= 0 ? `#${px.index}` : '0';
    $('qt-hop-sub').textContent = px.count > 0 ? 'Próximo proxy' : 'Sem pool';

    const qtGw = $('qt-gateway');
    qtGw.classList.toggle('is-on', Boolean(gw.running));
    $('qt-gw-badge').textContent = gw.running ? 'ON' : 'OFF';
    $('qt-gw-sub').textContent = gw.running ? `${gw.stats?.requests || 0} req` : ':4199';

    if (egress === 'tor' && tor.running) {
      $('home-lane-ip').textContent = `127.0.0.1:${tor.socks_port || 9055}`;
      $('home-prefix').textContent = 'Tor SOCKS5 local · circuito rotativo';
      const latEl = $('home-lane-lat');
      latEl.textContent = inf.latency_ms > 0 ? `${inf.latency_ms}ms` : 'Tor ON';
      latEl.className = 'tag ok';
      $('home-pool-text').textContent = `Circuitos Tor: ${tor.hops || 0} trocas`;
      $('home-lane-idx').textContent = 'TOR';
      $('home-pool-fill').style.width = '100%';
    } else if (egress === 'pool' && px.active) {
      $('home-lane-ip').textContent = px.active.addr;
      $('home-prefix').textContent = `${String(px.active.proto || 'http').toUpperCase()} · ${px.active.source || 'opencode.ai'}`;
      const latEl = $('home-lane-lat');
      latEl.textContent = `${px.active.ms}ms`;
      latEl.className = 'tag ok';
      $('home-pool-text').textContent = `Proxies válidos: ${px.count || 0}`;
      $('home-lane-idx').textContent = px.index >= 0 ? `#${px.index}` : '#—';
      $('home-pool-fill').style.width = `${Math.min(100, (px.count || 0) * 5)}%`;
    } else if (egress === 'custom' && cfg.custom_proxy_addr) {
      $('home-lane-ip').textContent = `${cfg.custom_proxy_type || 'http'}://${cfg.custom_proxy_addr}`;
      $('home-prefix').textContent = 'Proxy Próprio';
      const latEl = $('home-lane-lat');
      latEl.textContent = inf.latency_ms > 0 ? `${inf.latency_ms}ms` : 'Custom';
      latEl.className = 'tag ok';
      $('home-pool-text').textContent = `Proxies grátis: ${px.count || 0}`;
      $('home-lane-idx').textContent = 'Custom';
      $('home-pool-fill').style.width = '100%';
    } else {
      $('home-lane-ip').textContent = inf.exit_ip || 'Conexão direta';
      $('home-prefix').textContent = 'Saída padrão do aparelho';
      const latEl = $('home-lane-lat');
      latEl.textContent = inf.latency_ms > 0 ? `${inf.latency_ms}ms` : 'Direto';
      latEl.className = 'tag ok';
      $('home-pool-text').textContent = `Proxies grátis: ${px.count || 0}`;
      $('home-lane-idx').textContent = px.count > 0 ? `${px.count} prontos` : '—';
      $('home-pool-fill').style.width = `${Math.min(100, (px.count || 0) * 5)}%`;
    }

    const wl = Boolean(cfg.wakelock_enabled);
    $('btn-home-wakelock').textContent = `Wake-Lock: ${wl ? 'ON' : 'OFF'}`;
    $('btn-home-wakelock').classList.toggle('neon', wl);
    $('chk-wakelock').checked = wl;

    $('home-agent-title').textContent = ag.active_title || 'Nenhum';
    $('ag-active-name').textContent = ag.active_title || 'Nenhum';
    const syncTxt = ag.opencode?.exists ? 'ATIVO' : 'VAZIO';
    $('home-agent-sync').textContent = syncTxt;
    $('home-agent-sync').className = 'tag ' + (ag.opencode?.exists ? 'ok' : 'warn');
    $('ag-sync-pill').textContent = syncTxt;
    agentTarget = (ag.target === 'project') ? 'project' : 'opencode';
    document.querySelectorAll('#ag-target-tabs button').forEach(b => {
      b.setAttribute('aria-pressed', String(b.dataset.target === agentTarget));
    });

    $('tun-mode-badge').textContent = egress === 'tor' ? 'Tor' : egress === 'pool' ? 'Proxy Grátis' : egress === 'custom' ? 'Proxy Próprio' : 'Direto';
    document.querySelectorAll('#egress-mode-tabs button').forEach(b => {
      b.setAttribute('aria-pressed', String(b.dataset.egress === egress));
    });
    renderProxyPool(px);
    renderTor(tor, egress === 'tor');
    $('egress-custom-box').hidden = egress !== 'custom';
    $('sel-custom-type').value = cfg.custom_proxy_type || 'http';
    $('inp-custom-proxy').value = cfg.custom_proxy_addr || '';

    const activeProxyStr = egress === 'tor'
      ? (tor.running ? `socks5h://127.0.0.1:${tor.socks_port || 9055}` : 'Tor parado')
      : egress === 'pool' && px.active
        ? `${String(px.active.proto || 'http').toUpperCase()} ${px.active.addr}`
        : (egress === 'custom' && cfg.custom_proxy_addr ? cfg.custom_proxy_addr : 'Direto');
    const tunKvKey = `${egress}|${activeProxyStr}|${inf.exit_ip}|${inf.latency_ms}|${px.count}`;
    if (tunKvKey !== lastTunKvKey) {
      lastTunKvKey = tunKvKey;
      $('tun-info-kv').innerHTML = `
        <div class="kv"><small>Modo</small><b>${esc($('tun-mode-badge').textContent)}</b></div>
        <div class="kv"><small>Rota</small><b>${esc(activeProxyStr)}</b></div>
        <div class="kv"><small>IP de Saída</small><b>${esc(inf.exit_ip || '—')}</b></div>
        <div class="kv"><small>Latência</small><b>${inf.latency_ms > 0 ? `${inf.latency_ms}ms` : '—'}</b></div>
      `;
    }

    $('oc-web-tag').textContent = chatLive ? `v${data.chat?.version || '2'} ON` : 'OFF';
    $('oc-web-tag').className = 'tag ' + (chatLive ? 'ok' : '');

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
    renderAdb(data.adb);
    renderAndroidRe(data.android_re);
    renderAppSec(data.appsec);
    if ($('chk-auto-hop')) $('chk-auto-hop').checked = cfg.auto_hop_on_limit !== false;
    if ($('chk-auto-resume')) $('chk-auto-resume').checked = cfg.auto_resume_on_limit !== false;

    if (currentLogTab === 'events') {
      const evKey = JSON.stringify(data.events || []);
      if (evKey !== lastEventsKey) {
        lastEventsKey = evKey;
        renderEvents(data.events || []);
      }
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

    const key = JSON.stringify([px.index, (px.items || []).map(i => [i.proto, i.addr, i.ms])]);
    if (key === lastPxKey) return;
    lastPxKey = key;
    const activeUrl = px.active?.url || px.active?.addr || '';
    $('px-list').innerHTML = (px.items || []).map((it, idx) => {
      const isCur = (it.url || it.addr) === activeUrl;
      const proto = String(it.proto || 'http').toUpperCase();
      return `
        <button type="button" class="lane-item ${isCur ? 'cur' : ''}" data-px-addr="${esc(it.url || it.addr)}">
          <span class="mono">#${idx} [${proto}] ${esc(it.addr)}</span>
          <span class="tag ${isCur ? 'ok' : ''}">${isCur ? `ATIVO · ${it.ms}ms` : `${it.ms}ms`}</span>
        </button>
      `;
    }).join('') || '<small class="muted">Toque em Buscar Proxies (HTTP + SOCKS5) ou ative o modo Tor acima.</small>';

    $('px-list').querySelectorAll('[data-px-addr]').forEach(b => {
      b.onclick = async () => {
        const r = await apiPost('/api/proxies/select', { addr: b.dataset.pxAddr });
        toast(r.ok ? r.message : r.error, !r.ok);
        refreshState();
      };
    });
  }

  async function loadMarket(reset = false) {
    if (mkKind === 'local') {
      if ($('mk-local-panel')) $('mk-local-panel').hidden = false;
      $('mk-list').hidden = true;
      $('mk-load-more').hidden = true;
      await loadLocalSkills();
      return;
    }
    if ($('mk-local-panel')) $('mk-local-panel').hidden = true;
    $('mk-list').hidden = false;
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
    $('qt-tunnel').onclick = () => $('btn-px-harvest').click();
    $('qt-hop').onclick = () => $('btn-px-rotate').click();
    $('qt-gateway').onclick = async () => {
      const on = Boolean(appState?.gateway?.running);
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
      toast('Buscando proxies HTTP + SOCKS5 em opencode.ai…');
      const r = await apiPost('/api/proxies/harvest', { region: 'all', target: 15, max_ms: 4500 });
      if (r.ok) {
        await apiPost('/api/settings', { egress_mode: 'pool' });
        refreshState();
      } else toast(r.error, true);
    };
    $('btn-px-harvest-br').onclick = async () => {
      toast('Buscando proxies BR + fallback global…');
      const r = await apiPost('/api/proxies/harvest', { region: 'br', target: 12, max_ms: 4500 });
      if (r.ok) {
        await apiPost('/api/settings', { egress_mode: 'pool' });
        refreshState();
      } else toast(r.error, true);
    };
    if ($('btn-px-import')) {
      $('btn-px-import').onclick = async () => {
        const txt = $('px-import-text')?.value.trim() || '';
        if (!txt) return toast('Cole pelo menos um proxy (ip:porta).', true);
        toast('Validando lista manual em opencode.ai…');
        const r = await apiPost('/api/proxies/harvest', { region: 'all', target: 30, max_ms: 5000, custom_text: txt });
        if (r.ok) {
          await apiPost('/api/settings', { egress_mode: 'pool' });
          refreshState();
        } else toast(r.error, true);
      };
    }
    if ($('btn-tor-install')) {
      $('btn-tor-install').onclick = async () => {
        toast('Instalando Tor no Termux…');
        const r = await apiPost('/api/tor/install', {});
        toast(r.message || r.error, !r.ok);
        refreshState();
      };
    }
    if ($('btn-tor-toggle')) {
      $('btn-tor-toggle').onclick = async () => {
        const on = Boolean(appState?.tor?.running);
        toast(on ? 'Parando Tor…' : 'Conectando na rede Tor (pode levar ~15s)…');
        const r = await apiPost(on ? '/api/tor/stop' : '/api/tor/start', {});
        toast(r.message || r.error, !r.ok);
        refreshState();
      };
    }
    if ($('btn-tor-newnym')) {
      $('btn-tor-newnym').onclick = async () => {
        const r = await apiPost('/api/tor/newnym', {});
        toast(r.message || r.error, !r.ok);
        refreshState();
      };
    }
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
    $('btn-home-test5').onclick = () => $('btn-tun-probe').click();
    $('btn-home-wakelock').onclick = async () => {
      const r = await apiPost('/api/wakelock', { enabled: !Boolean(appState?.settings?.wakelock_enabled) });
      toast(r.ok ? r.message : r.error, !r.ok);
      refreshState();
    };
    $('btn-home-view-agent').onclick = () => viewLiveAgentsMd('opencode');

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
    $('btn-tun-hop').onclick = async () => {
      const r = await apiPost('/api/tunnel/hop', { mark_spent: false, verify: false });
      toast(r.ok ? r.message : r.error, !r.ok);
      refreshState();
    };
    $('btn-tun-probe').onclick = async () => {
      toast('Testando saída…');
      const r = await apiPost('/api/tunnel/probe');
      toast(r.ok ? `${r.ip} (${r.ms}ms)` : r.error, !r.ok);
      refreshState();
    };
    $('btn-run-doctor').onclick = async () => {
      const r = await apiGet('/api/doctor');
      $('doctor-results').innerHTML = (r.checks || []).map(c => `<div class="mini-row"><span>${c.ok ? '✓' : '✗'} ${esc(c.name)}</span><small class="mono muted">${esc(c.detail)}</small></div>`).join('');
    };

    $('btn-oc-start').onclick = () => $('qt-opencode').click();
    $('btn-oc-stop').onclick = async () => { const r = await apiPost('/api/opencode/stop'); toast(r.message); refreshState(); };
    $('btn-oc-copy-inf').onclick = () => copyText('opencode');
    $('btn-oc-models').onclick = async () => {
      const box = $('oc-models-box'); box.hidden = false; box.textContent = 'Carregando…';
      const r = await apiGet('/api/models');
      box.textContent = r.ok ? (r.models || []).join('\n') || '(vazio)' : r.error;
    };

    $('btn-gw-toggle').onclick = () => $('qt-gateway').click();
    $('btn-gw-test').onclick = async () => { const r = await apiPost('/api/gateway/test'); toast(r.ok ? r.message : r.error, !r.ok); };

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
    $('btn-ag-view-oc').onclick = () => viewLiveAgentsMd('opencode');
    document.querySelectorAll('#ag-target-tabs button').forEach(b => {
      b.onclick = () => {
        agentTarget = b.dataset.target;
        document.querySelectorAll('#ag-target-tabs button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
        $('ag-project-wrap').hidden = agentTarget !== 'project';
      };
    });
    $('dlg-ag-copy').onclick = () => copyText($('dlg-ag-body').value);

    $('btn-bk-prune').onclick = async () => { const r = await apiPost('/api/backups/prune', { keep: 15 }); toast(`${r.removed || 0} removidos.`); loadBackups(); };

    $('chk-auto-hop').onchange = e => apiPost('/api/settings', { auto_hop_on_limit: e.target.checked });
    if ($('chk-auto-resume')) $('chk-auto-resume').onchange = e => apiPost('/api/settings', { auto_resume_on_limit: e.target.checked });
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
        await refreshState();
        if (r.ok && pendingAndroidReAfterAdb && appState?.adb?.connected) {
          pendingAndroidReAfterAdb = false;
          if ($('adb-re-gate-banner')) $('adb-re-gate-banner').hidden = true;
          toast('ADB conectado! Abrindo Android RE…');
          openSubView('android-re');
        }
      };
    }
    if ($('btn-re-install')) {
      $('btn-re-install').onclick = async () => {
        toast('Integrando Skill + Agente no OpenCode…');
        const r = await apiPost('/api/re/install', {});
        if (r.requires_adb) {
          toast(r.error, true);
          openSubView('android-re');
          return;
        }
        toast(r.message || r.error, !r.ok);
        await refreshState();
        loadAndroidReTools(true);
      };
    }
    if ($('btn-re-uninstall')) {
      $('btn-re-uninstall').onclick = async () => {
        const r = await apiPost('/api/re/uninstall', {});
        toast(r.message || r.error, !r.ok);
        refreshState();
      };
    }
    if ($('btn-re-open-chat')) {
      $('btn-re-open-chat').onclick = () => {
        switchTab('chat', true);
        window.openzazChat?.open();
      };
    }
    if ($('btn-re-scan-tools')) {
      $('btn-re-scan-tools').onclick = () => {
        toast('Verificando ferramentas instaladas…');
        loadAndroidReTools(true);
      };
    }
    if ($('btn-appsec-install')) {
      $('btn-appsec-install').onclick = async () => {
        toast('Ativando AppSec Audit no OpenCode…');
        const r = await apiPost('/api/appsec/install', {});
        toast(r.message || r.error, !r.ok);
        refreshState();
      };
    }
    if ($('btn-appsec-uninstall')) {
      $('btn-appsec-uninstall').onclick = async () => {
        const r = await apiPost('/api/appsec/uninstall', {});
        toast(r.message || r.error, !r.ok);
        refreshState();
      };
    }
    if ($('btn-appsec-open-chat')) {
      $('btn-appsec-open-chat').onclick = () => {
        switchTab('chat', true);
        window.openzazChat?.open();
      };
    }
    if ($('btn-skill-import-open')) {
      $('btn-skill-import-open').onclick = () => {
        if ($('inp-sk-path')) $('inp-sk-path').value = '';
        if ($('inp-sk-name')) $('inp-sk-name').value = '';
        if ($('inp-sk-body')) $('inp-sk-body').value = '';
        $('dlg-import-skill')?.showModal();
      };
    }
    if ($('btn-sk-import-confirm')) {
      $('btn-sk-import-confirm').onclick = async () => {
        const r = await apiPost('/api/skills/import', {
          source_path: $('inp-sk-path')?.value.trim() || '',
          name: $('inp-sk-name')?.value.trim() || '',
          content: $('inp-sk-body')?.value || '',
        });
        toast(r.message || r.error, !r.ok);
        if (r.ok) {
          $('dlg-import-skill')?.close();
          loadLocalSkills();
        }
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

  let torPollTimer = 0;
  function renderTor(tor, visible) {
    const box = $('egress-tor-box');
    if (!box || !tor) return;
    box.hidden = !visible;
    if (!visible) return;
    const tag = $('tor-status-tag');
    const job = tor.install_job || {};
    if (job.running) {
      if (tag) { tag.textContent = 'INSTALANDO…'; tag.className = 'tag warn'; }
      if ($('tor-install-box')) $('tor-install-box').hidden = true;
      if ($('tor-controls')) $('tor-controls').hidden = true;
      clearTimeout(torPollTimer);
      torPollTimer = setTimeout(refreshState, 2200);
      return;
    }
    if (!tor.installed) {
      if (tag) { tag.textContent = 'NÃO INSTALADO'; tag.className = 'tag bad'; }
      if ($('tor-install-box')) $('tor-install-box').hidden = false;
      if ($('tor-controls')) $('tor-controls').hidden = true;
      return;
    }
    if ($('tor-install-box')) $('tor-install-box').hidden = true;
    if ($('tor-controls')) $('tor-controls').hidden = false;
    if (tag) {
      tag.textContent = tor.running ? `ON :${tor.socks_port || 9055}` : 'PARADO';
      tag.className = 'tag ' + (tor.running ? 'ok' : '');
    }
    if ($('btn-tor-toggle')) $('btn-tor-toggle').textContent = tor.running ? 'Parar Tor' : 'Iniciar Tor';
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
    if ($('hub-adb-tag')) {
      $('hub-adb-tag').textContent = adb.connected ? 'ON' : 'OPCIONAL';
    }
  }

  function renderAndroidRe(re) {
    if (!re) return;
    const hubTag = $('hub-re-tag');
    if (hubTag) {
      if (re.installed && re.adb_connected) hubTag.textContent = 'ATIVO';
      else if (re.adb_connected) hubTag.textContent = 'LIBERADO';
      else hubTag.textContent = 'REQUER ADB';
    }
    const stTag = $('re-status-tag');
    if (stTag) {
      stTag.textContent = re.installed ? 'ATIVO NO OPENCODE' : 'PRONTO P/ ATIVAR';
      stTag.className = 'tag ' + (re.installed ? 'ok' : 'warn');
    }
    if ($('btn-re-install')) {
      $('btn-re-install').textContent = re.installed ? 'Re-sincronizar no OpenCode' : 'Ativar no OpenCode';
    }
    if ($('btn-re-uninstall')) {
      $('btn-re-uninstall').hidden = !re.installed;
    }
  }

  function renderAppSec(sec) {
    if (!sec) return;
    if ($('hub-appsec-tag')) {
      $('hub-appsec-tag').textContent = sec.installed ? 'ATIVO' : 'OPENCODE';
    }
    const tag = $('appsec-status-tag');
    if (tag) {
      tag.textContent = sec.installed ? 'ATIVO NO OPENCODE' : 'PRONTO P/ ATIVAR';
      tag.className = 'tag ' + (sec.installed ? 'ok' : 'warn');
    }
    if ($('btn-appsec-install')) {
      $('btn-appsec-install').textContent = sec.installed ? 'Re-sincronizar no OpenCode' : 'Ativar no OpenCode';
    }
    if ($('btn-appsec-uninstall')) {
      $('btn-appsec-uninstall').hidden = !sec.installed;
    }
  }

  async function loadLocalSkills() {
    const box = $('mk-local-list');
    if (!box) return;
    const q = ($('mk-search')?.value || '').trim().toLowerCase();
    try {
      const r = await apiGet('/api/skills/local');
      if (!r.ok) {
        box.innerHTML = `<small class="muted">${esc(r.error || 'Erro ao carregar skills.')}</small>`;
        return;
      }
      const items = (r.items || []).filter(it => !q || `${it.name} ${it.slug} ${it.description}`.toLowerCase().includes(q));
      $('mk-summary').textContent = `${r.enabled_count || 0} ativa(s) · ${r.total || 0} skill(s) locais no OpenCode`;
      box.innerHTML = items.map(it => `
        <article class="item">
          <div class="row-between">
            <div class="min0">
              <span class="kicker">${it.has_scripts ? 'SKILL + SCRIPTS' : 'SKILL.MD'} · ${(it.bytes / 1024).toFixed(1)}KB</span>
              <div class="item-title">${esc(it.name)}</div>
            </div>
            <span class="tag ${it.enabled ? 'ok' : 'warn'}">${it.enabled ? 'ATIVA' : 'OFF'}</span>
          </div>
          ${it.description ? `<p class="muted">${esc(it.description)}</p>` : ''}
          <div class="row-between">
            <small class="mono muted truncate">${esc(it.slug)}</small>
            <div class="row-gap">
              <button type="button" class="chip ${it.enabled ? '' : 'neon'}" data-sk-toggle="${esc(it.slug)}" data-sk-next="${it.enabled ? '0' : '1'}">${it.enabled ? 'Desativar' : 'Ativar'}</button>
              <button type="button" class="chip bad" data-sk-del="${esc(it.slug)}">Remover</button>
            </div>
          </div>
        </article>
      `).join('') || '<small class="muted">Nenhuma skill local ainda. Toque em + Importar para adicionar.</small>';

      box.querySelectorAll('[data-sk-toggle]').forEach(b => {
        b.onclick = async () => {
          const res = await apiPost('/api/skills/toggle', { slug: b.dataset.skToggle, enabled: b.dataset.skNext === '1' });
          toast(res.message || res.error, !res.ok);
          loadLocalSkills();
        };
      });
      box.querySelectorAll('[data-sk-del]').forEach(b => {
        b.onclick = async () => {
          const res = await apiPost('/api/skills/delete', { slug: b.dataset.skDel });
          toast(res.message || res.error, !res.ok);
          loadLocalSkills();
        };
      });
    } catch {
      box.innerHTML = '<small class="muted">Falha ao listar skills locais.</small>';
    }
  }

  async function loadAndroidReTools(force = false) {
    const box = $('re-tools-list');
    if (!box) return;
    box.innerHTML = '<small class="muted">Consultando binários reais…</small>';
    try {
      const r = await apiGet(`/api/re/tools${force ? '?force=1' : ''}`);
      if (!r.ok) {
        box.innerHTML = `<small class="muted">${esc(r.error || 'Erro ao detectar ferramentas.')}</small>`;
        return;
      }
      const s = r.summary || {};
      if ($('re-tools-count')) {
        $('re-tools-count').textContent = `${s.installed || 0}/${s.total || 0} ok`;
        $('re-tools-count').className = 'tag ' + ((s.installed || 0) > 0 ? 'ok' : '');
      }
      const badgeMap = {
        installed: ['OK', 'ok'],
        missing_installable: ['INSTALÁVEL', 'warn'],
        desktop_only: ['PC/LINUX', ''],
        unsupported_on_termux: ['PC/LINUX', ''],
        requires_root: ['ROOT', ''],
      };
      box.innerHTML = (r.tools || []).map(t => {
        const [lbl, cls] = badgeMap[t.status] || ['?', ''];
        const detail = t.installed
          ? (t.version || Object.keys(t.binaries_found || {}).join(', '))
          : (t.termux_install || '');
        return `
          <div class="mini-row" style="align-items:flex-start;gap:8px">
            <div class="min0">
              <strong style="font-size:13px">${esc(t.name)}</strong>
              <small class="mono muted" style="display:block;word-break:break-word">${esc(detail)}</small>
            </div>
            <span class="tag ${cls}">${lbl}</span>
          </div>
        `;
      }).join('');
    } catch {
      box.innerHTML = '<small class="muted">Falha ao consultar ferramentas.</small>';
    }
  }

  async function boot() {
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
