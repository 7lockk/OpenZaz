/* openzaz/ui/app.js — Simple OpenZaz Mobile App (OpenCode Chat + Images + Thinking + Optional ADB Pair) */
(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const apiGet = url => fetch(url, { cache: 'no-store' }).then(r => r.json());
  const apiPost = (url, body = {}) => fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).then(r => r.json());

  const VARIANT_LABELS = {
    '': 'Default',
    none: 'Off',
    minimal: 'Mínimo',
    low: 'Baixo',
    medium: 'Médio',
    high: 'Alto',
    xhigh: 'Ultra',
    max: 'Máximo',
  };

  const st = {
    view: 'chat',
    connected: false,
    version: '',
    sessions: [],
    models: [],
    agents: [],
    permissions: [],
    activeSessionId: '',
    messages: [],
    pendingImages: [],
    busy: false,
    sse: null,
    sseTimer: 0,
    liveText: '',
    liveReasoning: '',
    liveTools: new Map(),
    reloadTimer: 0,
    adbPollTimer: 0,
  };

  let toastTimer = 0;
  function toast(msg, bad = false) {
    if (!msg) return;
    const el = $('toast');
    el.hidden = false;
    el.textContent = msg;
    el.style.borderColor = bad ? 'var(--bad)' : 'var(--accent)';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, bad ? 4800 : 3000);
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

  function setView(name) {
    st.view = name === 'tools' ? 'tools' : 'chat';
    $('view-chat').classList.toggle('active', st.view === 'chat');
    $('view-tools').classList.toggle('active', st.view === 'tools');
    $('btn-tools').classList.toggle('active', st.view === 'tools');
    if (st.view === 'tools') refreshSystemState();
  }

  function setBusy(on) {
    st.busy = Boolean(on);
    $('btn-send').hidden = st.busy;
    $('btn-stop').hidden = !st.busy;
  }

  function setConnDot(state) {
    const d = $('conn-dot');
    if (d) d.dataset.state = state;
  }

  /* ---- Markdown Renderer ---- */
  function renderMd(raw) {
    const src = String(raw || '');
    if (!src) return '';
    const blocks = [];
    const fenced = src.replace(/```([a-zA-Z0-9_+-]*)\n?([\s\S]*?)```/g, (_m, lang, code) => {
      const i = blocks.length;
      blocks.push({ lang: (lang || 'code').trim(), code: code.replace(/\n$/, '') });
      return `\u0000B_${i}\u0000`;
    });
    let html = esc(fenced)
      .replace(/`([^`\n]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer" style="color:var(--accent)">$1</a>');
    const out = [];
    let inList = false;
    for (const line of html.split('\n')) {
      if (/^\u0000B_\d+\u0000$/.test(line.trim())) {
        if (inList) { out.push('</ul>'); inList = false; }
        out.push(line.trim());
      } else if (/^\s*[-*]\s+/.test(line)) {
        if (!inList) { out.push('<ul>'); inList = true; }
        out.push(`<li>${line.replace(/^\s*[-*]\s+/, '')}</li>`);
      } else if (!line.trim()) {
        if (inList) { out.push('</ul>'); inList = false; }
      } else {
        if (inList) { out.push('</ul>'); inList = false; }
        out.push(`<p>${line}</p>`);
      }
    }
    if (inList) out.push('</ul>');
    return out.join('').replace(/\u0000B_(\d+)\u0000/g, (_m, iStr) => {
      const b = blocks[Number(iStr)];
      if (!b) return '';
      const b64 = btoa(unescape(encodeURIComponent(b.code)));
      return `<div class="code-box"><div class="code-head"><span>${esc(b.lang)}</span><button type="button" class="code-copy" data-copy-b64="${b64}">Copiar</button></div><pre><code>${esc(b.code)}</code></pre></div>`;
    });
  }

  /* ---- Model, Thinking Level & Agent Pickers ---- */
  function currentModelMeta() {
    const v = $('sel-model').value;
    if (!v) return null;
    const [providerID, id] = v.split('::');
    return st.models.find(m => m.providerID === providerID && m.id === id) || null;
  }

  function renderThinkPicker(preferred = null) {
    const sel = $('sel-think');
    const meta = currentModelMeta();
    const variants = Array.isArray(meta?.variants) ? meta.variants : [];
    const opts = [''].concat(variants);
    const saved = (() => { try { return localStorage.getItem('openzaz.variant') || ''; } catch { return ''; } })();
    const want = preferred !== null ? String(preferred || '') : (sel.value || saved);
    sel.innerHTML = opts.map(v => `<option value="${esc(v)}">${esc(VARIANT_LABELS[v] || v)}</option>`).join('');
    sel.disabled = variants.length === 0;
    sel.value = opts.includes(want) ? want : '';
    sel.dataset.active = sel.value ? '1' : '0';
  }

  function selectedModelObj() {
    const v = $('sel-model').value;
    if (!v) return null;
    const parts = v.split('::');
    if (parts.length !== 2) return null;
    const obj = { providerID: parts[0], id: parts[1] };
    const t = $('sel-think');
    if (t && !t.disabled && t.value) obj.variant = t.value;
    return obj;
  }

  function renderPickers(defaultModel) {
    const mSel = $('sel-model');
    if (st.models.length) {
      const prev = mSel.value;
      mSel.innerHTML = st.models.map(m => {
        const val = `${m.providerID}::${m.id}`;
        const tag = [m.free ? 'FREE' : '', m.vision ? 'IMG' : ''].filter(Boolean).join('·');
        return `<option value="${esc(val)}">${esc(tag ? `${m.name} [${tag}]` : m.name)}</option>`;
      }).join('');
      const saved = (() => { try { return localStorage.getItem('openzaz.model') || ''; } catch { return ''; } })();
      const def = defaultModel?.providerID && defaultModel?.id ? `${defaultModel.providerID}::${defaultModel.id}` : '';
      const pick = [prev, saved, def].find(v => v && Array.from(mSel.options).some(o => o.value === v));
      if (pick) mSel.value = pick;
      renderThinkPicker(defaultModel?.variant ?? null);
    }
    const aSel = $('sel-agent');
    if (st.agents.length) {
      const prev = aSel.value;
      aSel.innerHTML = st.agents.map(a => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join('');
      if (prev && Array.from(aSel.options).some(o => o.value === prev)) aSel.value = prev;
    }
  }

  function syncActiveSessionPickers() {
    const cur = st.sessions.find(s => s.id === st.activeSessionId);
    if (cur?.model?.providerID && cur?.model?.id) {
      const val = `${cur.model.providerID}::${cur.model.id}`;
      const mSel = $('sel-model');
      if (Array.from(mSel.options).some(o => o.value === val)) mSel.value = val;
      renderThinkPicker(cur.model.variant || '');
    } else {
      renderThinkPicker(null);
    }
    if (cur?.agent && Array.from($('sel-agent').options).some(o => o.value === cur.agent)) {
      $('sel-agent').value = cur.agent;
    }
  }

  /* ---- Chat Feed Rendering ---- */
  function renderTool(t) {
    const s = String(t.status || 'running');
    const cls = s === 'error' ? 'st-err' : (s === 'completed' || s === 'success') ? 'st-ok' : 'st-run';
    const lbl = s === 'error' ? 'ERRO' : (s === 'completed' || s === 'success') ? 'OK' : 'RODANDO…';
    const body = [
      t.input ? `INPUT:\n${typeof t.input === 'string' ? t.input : JSON.stringify(t.input, null, 2)}` : '',
      t.output ? `OUTPUT:\n${t.output}` : '',
      t.error ? `ERROR:\n${t.error}` : '',
    ].filter(Boolean).join('\n\n');
    return `<details class="fold"><summary><span>⚙ ${esc(t.name || 'tool')}</span><span class="${cls}">${lbl}</span></summary>${body ? `<pre>${esc(body.slice(0, 1800))}</pre>` : ''}</details>`;
  }

  function renderFeed(forceScroll = false) {
    const feed = $('feed');
    const hasLive = st.busy || st.liveText || st.liveReasoning || st.liveTools.size > 0;

    if (!st.messages.length && !hasLive && !st.permissions.length) {
      feed.innerHTML = `
        <div class="empty">
          <img src="assets/openzaz.svg" alt="OpenZaz">
          <h1>No que posso te ajudar?</h1>
          <p>${st.connected ? `OpenCode v${esc(st.version)} pronto no seu celular.` : 'Conectando ao OpenCode local…'}</p>
          <div class="starters">
            <button type="button" class="starter" data-q="Analise os arquivos desta pasta e resuma o projeto.">Analisar pasta</button>
            <button type="button" class="starter" data-q="Me ajude a corrigir um erro no meu código.">Corrigir erro</button>
            <button type="button" class="starter" data-q="Crie um script em Python simples e limpo.">Criar script</button>
          </div>
        </div>
      `;
      feed.querySelectorAll('[data-q]').forEach(b => {
        b.onclick = () => { $('chat-input').value = b.dataset.q; $('chat-input').focus(); };
      });
      return;
    }

    const html = [];
    for (const m of st.messages) {
      if (m.role === 'user') {
        const imgs = (m.files || []).filter(f => f.is_image && f.url).map(f =>
          `<img class="img-thumb" src="${esc(f.url)}" alt="${esc(f.name)}" data-zoom="${esc(f.url)}">`
        ).join('');
        html.push(`<div class="msg user"><div class="bubble">${imgs ? `<div class="imgs">${imgs}</div>` : ''}<div class="md">${renderMd(m.text)}</div></div></div>`);
      } else if (m.role === 'assistant') {
        const parts = [];
        for (const p of (m.parts || [])) {
          if (p.type === 'reasoning' && p.text) parts.push(`<details class="fold"><summary><span>Pensamento</span></summary><pre>${esc(p.text)}</pre></details>`);
          else if (p.type === 'tool') parts.push(renderTool(p));
          else if (p.type === 'text' && p.text) parts.push(`<div class="md">${renderMd(p.text)}</div>`);
        }
        if (!parts.length) continue;
        const meta = [m.model?.id || 'opencode', m.agent || ''].filter(Boolean).join(' · ');
        html.push(`<div class="msg assistant"><div class="msg-meta">${esc(meta)}</div><div class="bubble">${parts.join('')}</div></div>`);
      } else if (m.role === 'error') {
        html.push(`<div class="msg error"><div class="bubble">${esc(m.text)}</div></div>`);
      }
    }

    if (hasLive) {
      const live = [];
      if (st.liveReasoning) live.push(`<details class="fold"><summary><span>Pensando…</span></summary><pre>${esc(st.liveReasoning)}</pre></details>`);
      for (const t of st.liveTools.values()) live.push(renderTool(t));
      if (st.liveText) live.push(`<div class="md">${renderMd(st.liveText)}<span class="cursor"></span></div>`);
      else live.push(`<div class="md"><span class="muted mono">gerando resposta…</span><span class="cursor"></span></div>`);
      html.push(`<div class="msg assistant"><div class="msg-meta">${esc(selectedModelObj()?.id || 'opencode')} · ao vivo</div><div class="bubble">${live.join('')}</div></div>`);
    }

    for (const perm of st.permissions) {
      const pid = perm.id || perm.requestID || '';
      const sid = perm.sessionID || st.activeSessionId;
      const title = perm.title || perm.permission || perm.tool || 'Permissão solicitada';
      const detail = perm.metadata ? JSON.stringify(perm.metadata, null, 2) : (perm.pattern || '');
      html.push(`
        <div class="perm">
          <strong>Permissão: ${esc(title)}</strong>
          ${detail ? `<pre>${esc(String(detail).slice(0, 600))}</pre>` : ''}
          <div class="row-wrap">
            <button type="button" class="btn sm primary" data-perm="once" data-sid="${esc(sid)}" data-rid="${esc(pid)}">Permitir</button>
            <button type="button" class="btn sm" data-perm="always" data-sid="${esc(sid)}" data-rid="${esc(pid)}">Sempre</button>
            <button type="button" class="btn sm danger" data-perm="reject" data-sid="${esc(sid)}" data-rid="${esc(pid)}">Recusar</button>
          </div>
        </div>
      `);
    }

    feed.innerHTML = html.join('');
    feed.querySelectorAll('[data-copy-b64]').forEach(b => {
      b.onclick = () => { try { copyText(decodeURIComponent(escape(atob(b.dataset.copyB64)))); } catch {} };
    });
    feed.querySelectorAll('[data-zoom]').forEach(img => {
      img.onclick = () => { $('dlg-img-el').src = img.dataset.zoom; $('dlg-img').showModal(); };
    });
    feed.querySelectorAll('[data-perm]').forEach(b => {
      b.onclick = async () => {
        const r = await apiPost('/api/chat/permission', { session_id: b.dataset.sid, request_id: b.dataset.rid, decision: b.dataset.perm });
        if (!r.ok) toast(r.error || 'Erro ao responder permissão', true);
        st.permissions = st.permissions.filter(p => (p.id || p.requestID) !== b.dataset.rid);
        renderFeed();
      };
    });

    const nearBottom = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 140;
    if (forceScroll || nearBottom) feed.scrollTop = feed.scrollHeight;
  }

  /* ---- Image Upload + Smart Resize ---- */
  function renderAttachments() {
    const row = $('attach-row');
    if (!st.pendingImages.length) { row.hidden = true; row.innerHTML = ''; return; }
    row.hidden = false;
    row.innerHTML = st.pendingImages.map((img, i) => `
      <div class="attach-chip">
        <img src="${esc(img.data_url)}" alt="${esc(img.name)}">
        <button type="button" class="attach-rm" data-rm="${i}" aria-label="Remover">×</button>
      </div>
    `).join('');
    row.querySelectorAll('[data-rm]').forEach(b => {
      b.onclick = () => { st.pendingImages.splice(Number(b.dataset.rm), 1); renderAttachments(); };
    });
  }

  function readImage(file) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type.startsWith('image/')) return reject(new Error('Selecione uma imagem.'));
      const fr = new FileReader();
      fr.onerror = () => reject(new Error('Erro ao ler imagem.'));
      fr.onload = () => {
        const raw = String(fr.result || '');
        if (file.size <= 1.8 * 1024 * 1024 || file.type === 'image/gif') {
          return resolve({ name: file.name || 'imagem.png', mime: file.type, data_url: raw });
        }
        const img = new Image();
        img.onload = () => {
          const maxD = 1600;
          let w = img.width, h = img.height;
          if (w > maxD || h > maxD) {
            const r = Math.min(maxD / w, maxD / h);
            w = Math.round(w * r); h = Math.round(h * r);
          }
          const c = document.createElement('canvas');
          c.width = w; c.height = h;
          c.getContext('2d').drawImage(img, 0, 0, w, h);
          resolve({ name: (file.name || 'foto').replace(/\.[^.]+$/, '') + '.jpg', mime: 'image/jpeg', data_url: c.toDataURL('image/jpeg', 0.85) });
        };
        img.onerror = () => resolve({ name: file.name || 'imagem.png', mime: file.type, data_url: raw });
        img.src = raw;
      };
      fr.readAsDataURL(file);
    });
  }

  async function addImages(files) {
    for (const f of Array.from(files || []).filter(x => x.type?.startsWith('image/')).slice(0, 4)) {
      if (st.pendingImages.length >= 4) { toast('Máximo de 4 imagens por mensagem.', true); break; }
      try { st.pendingImages.push(await readImage(f)); } catch (e) { toast(e.message, true); }
    }
    renderAttachments();
  }

  /* ---- OpenCode Sessions & SSE ---- */
  async function loadMessages(sid) {
    if (!sid) return;
    const r = await apiGet(`/api/chat/messages?session_id=${encodeURIComponent(sid)}`);
    if (!r.ok || sid !== st.activeSessionId) return;
    st.messages = r.messages || [];
    renderFeed(true);
  }

  async function selectSession(sid) {
    st.activeSessionId = sid;
    st.liveText = ''; st.liveReasoning = ''; st.liveTools.clear();
    syncActiveSessionPickers();
    try { localStorage.setItem('openzaz.session', sid); } catch {}
    await loadMessages(sid);
  }

  async function newSession() {
    const r = await apiPost('/api/chat/sessions/new', { model: selectedModelObj(), agent: $('sel-agent').value });
    if (!r.ok) return toast(r.error || 'Erro ao criar conversa', true);
    const s = r.session || {};
    if (s.id) {
      st.sessions.unshift({ id: s.id, title: s.title || 'Nova conversa', agent: s.agent || $('sel-agent').value, model: s.model || selectedModelObj() });
      await selectSession(s.id);
      renderSessionsDialog();
      toast('Nova conversa.');
    }
  }

  function renderSessionsDialog() {
    const box = $('sessions-list');
    if (!st.sessions.length) { box.innerHTML = '<p class="muted">Nenhuma conversa ainda.</p>'; return; }
    box.innerHTML = st.sessions.map(s => `
      <div class="sess-row ${s.id === st.activeSessionId ? 'active' : ''}">
        <button type="button" class="sess-pick" data-open="${esc(s.id)}">
          <strong>${esc(s.title)}</strong>
          <small>${esc(s.model?.id || s.agent || 'opencode')}</small>
        </button>
        <button type="button" class="btn sm danger" data-del="${esc(s.id)}" aria-label="Excluir">✕</button>
      </div>
    `).join('');
    box.querySelectorAll('[data-open]').forEach(b => {
      b.onclick = async () => { $('dlg-sessions').close(); setView('chat'); await selectSession(b.dataset.open); };
    });
    box.querySelectorAll('[data-del]').forEach(b => {
      b.onclick = async () => {
        const sid = b.dataset.del;
        const r = await apiPost('/api/chat/sessions/delete', { session_id: sid });
        if (!r.ok) return toast(r.error || 'Erro ao excluir', true);
        st.sessions = st.sessions.filter(x => x.id !== sid);
        if (st.activeSessionId === sid) {
          st.activeSessionId = st.sessions[0]?.id || '';
          if (st.activeSessionId) await loadMessages(st.activeSessionId);
          else { st.messages = []; renderFeed(); }
        }
        renderSessionsDialog();
      };
    });
  }

  function scheduleReload() {
    clearTimeout(st.reloadTimer);
    st.reloadTimer = setTimeout(async () => {
      if (st.activeSessionId) await loadMessages(st.activeSessionId);
      const sr = await apiGet('/api/chat/sessions').catch(() => null);
      if (sr?.ok) st.sessions = sr.sessions || [];
    }, 180);
  }

  function onSse(raw) {
    let ev = null;
    try { ev = JSON.parse(raw); } catch { return; }
    if (!ev || typeof ev !== 'object') return;
    const type = String(ev.type || '');
    const p = ev.properties || ev.data || ev;
    const sid = String(p.sessionID || p.sessionId || ev.sessionID || '');

    if (type === 'permission.asked') {
      const pid = p.id || p.requestID || '';
      if (pid && !st.permissions.some(x => (x.id || x.requestID) === pid)) { st.permissions.push(p); renderFeed(true); }
      return;
    }
    if (type === 'permission.replied') {
      const pid = p.requestID || p.id || '';
      st.permissions = st.permissions.filter(x => (x.id || x.requestID) !== pid);
      renderFeed();
      return;
    }
    if (sid && st.activeSessionId && sid !== st.activeSessionId) return;

    if (type === 'session.execution.started' || type === 'session.step.started') {
      setBusy(true); renderFeed();
    } else if (type === 'session.text.delta') {
      setBusy(true);
      const d = p.delta ?? p.text ?? '';
      if (d) { st.liveText += String(d); renderFeed(); }
    } else if (type === 'session.reasoning.delta') {
      setBusy(true);
      const d = p.delta ?? p.text ?? '';
      if (d) { st.liveReasoning += String(d); renderFeed(); }
    } else if (type === 'session.tool.called' || type === 'session.tool.input.started') {
      setBusy(true);
      const tid = String(p.callID || p.toolID || p.id || `t_${st.liveTools.size}`);
      st.liveTools.set(tid, { id: tid, name: String(p.name || p.tool || 'tool'), status: 'running', input: p.input || '', output: '' });
      renderFeed();
    } else if (type === 'session.tool.success' || type === 'session.tool.failed') {
      const tid = String(p.callID || p.toolID || p.id || '');
      const cur = st.liveTools.get(tid) || { id: tid, name: String(p.name || p.tool || 'tool') };
      cur.status = type === 'session.tool.success' ? 'completed' : 'error';
      if (p.output !== undefined) cur.output = typeof p.output === 'string' ? p.output : JSON.stringify(p.output);
      if (p.error) cur.error = String(p.error);
      st.liveTools.set(tid, cur);
      renderFeed();
    } else if (['session.idle', 'session.execution.succeeded', 'session.execution.failed', 'session.execution.interrupted'].includes(type)) {
      setBusy(false);
      st.liveText = ''; st.liveReasoning = ''; st.liveTools.clear();
      scheduleReload();
      if (type === 'session.execution.failed') toast(p.error || 'Erro na execução.', true);
    }
  }

  function startSse() {
    if (st.sse) { try { st.sse.close(); } catch {} st.sse = null; }
    clearTimeout(st.sseTimer);
    try {
      const es = new EventSource('/api/chat/events');
      st.sse = es;
      es.onmessage = e => onSse(e.data);
      es.onerror = () => {
        try { es.close(); } catch {}
        st.sse = null;
        if (st.connected) st.sseTimer = setTimeout(startSse, 3500);
      };
    } catch {}
  }

  async function connectOpenCode() {
    setConnDot('warn');
    try {
      const r = await apiPost('/api/chat/connect', {});
      if (!r.ok) {
        st.connected = false;
        setConnDot('bad');
        toast(r.error || 'OpenCode offline.', true);
        renderFeed();
        return;
      }
      st.connected = true;
      st.version = r.version || '';
      st.sessions = r.sessions || [];
      st.models = r.models || [];
      st.agents = r.agents || [];
      st.permissions = r.permissions || [];
      setConnDot('ok');
      renderPickers(r.default_model);

      const saved = (() => { try { return localStorage.getItem('openzaz.session') || ''; } catch { return ''; } })();
      const pick = st.sessions.find(s => s.id === saved)?.id || st.sessions[0]?.id || '';
      if (pick) {
        st.activeSessionId = pick;
        syncActiveSessionPickers();
        await loadMessages(pick);
      } else {
        st.activeSessionId = '';
        st.messages = [];
        renderFeed();
      }
      startSse();
    } catch {
      st.connected = false;
      setConnDot('bad');
      renderFeed();
    }
  }

  async function sendMessage() {
    if (st.busy) return;
    const ta = $('chat-input');
    const text = (ta.value || '').trim();
    const images = st.pendingImages.slice();
    if (!text && !images.length) return;
    if (!st.connected) { await connectOpenCode(); if (!st.connected) return; }

    const promptText = text || 'Analise a imagem enviada.';
    st.messages.push({
      id: `local_${Date.now()}`,
      role: 'user',
      text: promptText,
      files: images.map(i => ({ name: i.name, url: i.data_url, is_image: true })),
      created: Date.now(),
    });
    ta.value = ''; autoResize(ta);
    st.pendingImages = []; renderAttachments();
    st.liveText = ''; st.liveReasoning = ''; st.liveTools.clear();
    setBusy(true); renderFeed(true);

    try {
      const r = await apiPost('/api/chat/send', {
        session_id: st.activeSessionId,
        text: promptText,
        images,
        model: selectedModelObj(),
        agent: $('sel-agent').value,
      });
      if (!r.ok) {
        setBusy(false);
        toast(r.error || 'Erro ao enviar.', true);
        st.messages.push({ id: `err_${Date.now()}`, role: 'error', text: r.error || 'Falha no envio.', created: Date.now() });
        renderFeed(true);
        return;
      }
      if (r.session_id && r.session_id !== st.activeSessionId) {
        st.activeSessionId = r.session_id;
        try { localStorage.setItem('openzaz.session', r.session_id); } catch {}
        const sr = await apiGet('/api/chat/sessions').catch(() => null);
        if (sr?.ok) st.sessions = sr.sessions || [];
      }
    } catch (e) {
      setBusy(false);
      toast(e.message || 'Erro de rede.', true);
    }
  }

  async function stopRun() {
    if (!st.activeSessionId) return;
    await apiPost('/api/chat/abort', { session_id: st.activeSessionId }).catch(() => {});
    setBusy(false);
    st.liveText = ''; st.liveReasoning = ''; st.liveTools.clear();
    scheduleReload();
    toast('Interrompido.');
  }

  /* ---- Controle & Optional ADB State ---- */
  function renderAdb(adb) {
    if (!adb) return;
    const enabled = Boolean(adb.enabled);
    $('chk-adb-enable').checked = enabled;
    $('adb-panel').hidden = !enabled;
    if (!enabled) return;

    const badge = $('adb-badge');
    const job = adb.install_job || {};
    if (job.running) {
      badge.textContent = 'Instalando…';
      badge.className = 'badge';
      $('adb-install-box').hidden = true;
      $('adb-controls').hidden = true;
      clearTimeout(st.adbPollTimer);
      st.adbPollTimer = setTimeout(refreshSystemState, 2200);
      return;
    }

    if (!adb.installed) {
      badge.textContent = 'Não instalado';
      badge.className = 'badge bad';
      $('adb-install-box').hidden = false;
      $('adb-controls').hidden = true;
      return;
    }

    $('adb-install-box').hidden = true;
    $('adb-controls').hidden = false;
    const devs = adb.devices || [];
    if (adb.connected) {
      badge.textContent = 'Conectado';
      badge.className = 'badge ok';
    } else {
      badge.textContent = 'Pronto (desconectado)';
      badge.className = 'badge';
    }
    const devBox = $('adb-devices-box');
    if (devs.length) {
      devBox.hidden = false;
      $('adb-devices-out').textContent = devs.map(d => `${d.serial}  [${d.state}]${d.model ? ' · ' + d.model : ''}`).join('\n');
    } else {
      devBox.hidden = true;
    }
  }

  async function refreshSystemState() {
    try {
      const data = await apiGet('/api/state');
      if (!data.ok) return;
      renderAdb(data.adb);

      const inf = data.infinite || {};
      const chat = data.chat || {};
      const ocBadge = $('oc-badge');
      if (!inf.opencode_installed) {
        ocBadge.textContent = 'Não instalado';
        ocBadge.className = 'badge bad';
        $('oc-status-sub').textContent = 'Toque abaixo para instalar o OpenCode ARM64.';
        $('btn-oc-install').hidden = false;
      } else {
        $('btn-oc-install').hidden = true;
        ocBadge.textContent = chat.connected ? `v${chat.version || '2'} ON` : 'OFF';
        ocBadge.className = 'badge ' + (chat.connected ? 'ok' : 'bad');
        $('oc-status-sub').textContent = chat.connected ? `Conectado em ${chat.url}` : 'Toque em Reconectar para parear.';
      }

      const px = data.proxies || {};
      $('px-badge').textContent = String(px.count || 0);
      $('px-badge').className = 'badge ' + (px.count > 0 ? 'ok' : '');
      $('px-sub').textContent = px.job?.running
        ? (px.job.message || 'Buscando proxies…')
        : (px.active ? `Ativo: ${px.active.addr} (${px.active.ms}ms)` : 'Opcional — proxies testados no opencode.ai');

      const cfg = data.settings || {};
      $('chk-wakelock').checked = Boolean(cfg.wakelock_enabled);
      $('chk-light').checked = (document.documentElement.dataset.theme === 'light');
    } catch {}
  }

  function autoResize(ta) {
    ta.style.height = 'auto';
    ta.style.height = Math.min(ta.scrollHeight, 128) + 'px';
  }

  function bind() {
    document.querySelectorAll('[data-close]').forEach(b => {
      b.onclick = () => $(b.dataset.close)?.close();
    });

    $('btn-tools').onclick = () => setView(st.view === 'tools' ? 'chat' : 'tools');
    $('btn-back-chat').onclick = () => setView('chat');
    $('btn-guide').onclick = () => $('dlg-guide').showModal();
    $('btn-reopen-guide').onclick = () => $('dlg-guide').showModal();
    $('btn-guide-ok').onclick = () => {
      try { localStorage.setItem('openzaz.onboarded', '1'); } catch {}
      $('dlg-guide').close();
    };

    $('btn-sessions').onclick = async () => {
      const sr = await apiGet('/api/chat/sessions').catch(() => null);
      if (sr?.ok) st.sessions = sr.sessions || [];
      renderSessionsDialog();
      $('dlg-sessions').showModal();
    };
    $('btn-new-chat').onclick = () => { setView('chat'); newSession(); };
    $('btn-dlg-new').onclick = () => { $('dlg-sessions').close(); setView('chat'); newSession(); };

    const ta = $('chat-input');
    ta.addEventListener('input', () => autoResize(ta));
    ta.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.shiftKey && window.innerWidth > 720) { e.preventDefault(); sendMessage(); }
    });
    ta.addEventListener('paste', e => {
      const files = Array.from(e.clipboardData?.files || []).filter(f => f.type.startsWith('image/'));
      if (files.length) { e.preventDefault(); addImages(files); }
    });

    $('btn-img').onclick = () => $('img-input').click();
    $('img-input').onchange = () => {
      if ($('img-input').files?.length) { addImages($('img-input').files); $('img-input').value = ''; }
    };
    $('btn-send').onclick = sendMessage;
    $('btn-stop').onclick = stopRun;

    $('sel-model').onchange = async () => {
      try { localStorage.setItem('openzaz.model', $('sel-model').value); } catch {}
      renderThinkPicker(null);
      if (st.activeSessionId) {
        const r = await apiPost('/api/chat/model', { session_id: st.activeSessionId, model: selectedModelObj() });
        if (r.ok) toast('Modelo atualizado.');
      }
    };
    $('sel-think').onchange = async () => {
      const v = $('sel-think').value;
      $('sel-think').dataset.active = v ? '1' : '0';
      try { localStorage.setItem('openzaz.variant', v); } catch {}
      if (st.activeSessionId) {
        const r = await apiPost('/api/chat/model', { session_id: st.activeSessionId, model: selectedModelObj() });
        if (r.ok) toast(`Pensamento: ${VARIANT_LABELS[v] || v}`);
      }
    };
    $('sel-agent').onchange = async () => {
      if (st.activeSessionId) {
        const r = await apiPost('/api/chat/agent', { session_id: st.activeSessionId, agent: $('sel-agent').value });
        if (r.ok) toast(`Modo: ${$('sel-agent').value}`);
      }
    };

    /* Optional ADB Handlers */
    $('chk-adb-enable').onchange = async e => {
      const r = await apiPost('/api/adb/toggle', { enabled: e.target.checked });
      renderAdb(r);
    };
    $('btn-adb-install').onclick = async () => {
      toast('Instalando android-tools (ADB)…');
      const r = await apiPost('/api/adb/install');
      toast(r.message || r.error, !r.ok);
      refreshSystemState();
    };
    $('btn-adb-pair').onclick = async () => {
      toast('Pareando ADB…');
      const r = await apiPost('/api/adb/pair', {
        addr: $('inp-adb-pair-addr').value.trim(),
        code: $('inp-adb-pair-code').value.trim(),
      });
      toast(r.message || r.error, !r.ok);
      if (r.ok) $('inp-adb-pair-code').value = '';
    };
    $('btn-adb-connect').onclick = async () => {
      toast('Conectando ADB…');
      const r = await apiPost('/api/adb/connect', { addr: $('inp-adb-conn-addr').value.trim() });
      toast(r.message || r.error, !r.ok);
      refreshSystemState();
    };
    $('btn-adb-disconnect').onclick = async () => {
      const r = await apiPost('/api/adb/disconnect', {});
      toast(r.message || 'Desconectado.');
      $('adb-action-out').hidden = true;
      refreshSystemState();
    };
    $('btn-adb-info').onclick = async () => {
      const r = await apiPost('/api/adb/action', { action: 'device_info' });
      const out = $('adb-action-out');
      out.hidden = false;
      out.textContent = r.output || r.error || r.message || '';
    };
    $('btn-adb-phantom').onclick = async () => {
      const r = await apiPost('/api/adb/action', { action: 'fix_phantom' });
      const out = $('adb-action-out');
      out.hidden = false;
      out.textContent = r.output || r.error || r.message || '';
      toast(r.ok ? 'Proteção contra encerramento aplicada!' : (r.error || 'Erro'), !r.ok);
    };

    /* OpenCode, Proxy & Simple Prefs */
    $('btn-oc-reconnect').onclick = async () => { toast('Reconectando OpenCode…'); await connectOpenCode(); refreshSystemState(); };
    $('btn-oc-install').onclick = async () => {
      toast('Instalando OpenCode ARM64…');
      const r = await apiPost('/api/opencode/install');
      toast(r.message || r.error, !r.ok);
      refreshSystemState();
    };
    $('btn-px-find').onclick = async () => {
      toast('Buscando proxies grátis…');
      const r = await apiPost('/api/proxies/harvest', { region: 'all', target: 10, max_ms: 4000 });
      if (r.ok) { await apiPost('/api/settings', { egress_mode: 'pool' }); refreshSystemState(); }
      else toast(r.error, true);
    };
    $('btn-px-rot').onclick = async () => {
      const r = await apiPost('/api/proxies/rotate', { mark_fail: false });
      toast(r.message || r.error, !r.ok);
      refreshSystemState();
    };
    $('chk-wakelock').onchange = async e => {
      const r = await apiPost('/api/wakelock', { enabled: e.target.checked });
      toast(r.message || r.error, !r.ok);
    };
    $('chk-light').onchange = e => {
      const t = e.target.checked ? 'light' : 'dark';
      document.documentElement.dataset.theme = t;
      try { localStorage.setItem('openzaz.theme', t); } catch {}
    };
  }

  async function boot() {
    bind();
    await connectOpenCode();
    try {
      if (!localStorage.getItem('openzaz.onboarded')) {
        $('dlg-guide').showModal();
      }
    } catch {}
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
