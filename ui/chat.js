/* openzaz/ui/chat.js — Native OpenZaz Chat UI powered by local OpenCode v2 API + Image Upload + SSE */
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

  const chatState = {
    connected: false,
    connecting: false,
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
    sseReconnectTimer: 0,
    liveText: '',
    liveReasoning: '',
    liveTools: new Map(),
    refreshDebounce: 0,
  };

  function notify(msg, bad = false) {
    if (window.openzazToast) window.openzazToast(msg, bad);
  }

  function copyCode(txt) {
    if (window.openzazCopy) window.openzazCopy(txt);
    else if (navigator.clipboard) navigator.clipboard.writeText(txt).catch(() => {});
  }

  function setBusy(on, executing = false) {
    chatState.busy = Boolean(on);
    const sendBtn = $('btn-chat-send');
    const stopBtn = $('btn-chat-stop');
    if (sendBtn) sendBtn.hidden = chatState.busy;
    if (stopBtn) stopBtn.hidden = !chatState.busy;
    try {
      if (typeof ultrat !== 'undefined' && ultrat.setState) {
        if (chatState.busy) ultrat.setState(executing ? 'EXECUTING' : 'THINKING');
      }
    } catch {}
  }

  function updateConnBadge(stateStr, label) {
    const el = $('chat-conn-tag');
    if (!el) return;
    el.textContent = label;
    el.className = 'tag ' + (stateStr === 'ok' ? 'ok' : stateStr === 'bad' ? 'bad' : 'warn');
  }

  /* Lightweight, safe Markdown renderer for mobile chat + 1-tap Copy code buttons */
  function renderMarkdown(raw) {
    const src = String(raw || '');
    if (!src) return '';
    const blocks = [];
    const fenced = src.replace(/```([a-zA-Z0-9_+-]*)\n?([\s\S]*?)```/g, (_m, lang, code) => {
      const idx = blocks.length;
      blocks.push({ lang: (lang || 'code').trim(), code: code.replace(/\n$/, '') });
      return `\u0000BLOCK_${idx}\u0000`;
    });

    let html = esc(fenced)
      .replace(/`([^`\n]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer" style="color:var(--accent)">$1</a>');

    const lines = html.split('\n');
    const out = [];
    let inList = false;
    for (const line of lines) {
      if (/^\u0000BLOCK_\d+\u0000$/.test(line.trim())) {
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

    return out.join('').replace(/\u0000BLOCK_(\d+)\u0000/g, (_m, idxStr) => {
      const b = blocks[Number(idxStr)];
      if (!b) return '';
      const b64 = btoa(unescape(encodeURIComponent(b.code)));
      return `<div class="chat-code-wrap"><div class="chat-code-head"><span>${esc(b.lang)}</span><button type="button" class="chat-code-copy" data-copy-b64="${b64}">Copiar</button></div><pre><code>${esc(b.code)}</code></pre></div>`;
    });
  }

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

  function currentModelMeta() {
    const sel = $('chat-model-sel');
    if (!sel || !sel.value) return null;
    const [providerID, id] = sel.value.split('::');
    return chatState.models.find(m => m.providerID === providerID && m.id === id) || null;
  }

  function renderThinkPicker(preferredVariant = null) {
    const tSel = $('chat-think-sel');
    if (!tSel) return;
    const meta = currentModelMeta();
    const variants = Array.isArray(meta?.variants) ? meta.variants : [];
    const opts = [''].concat(variants);
    const saved = (() => { try { return localStorage.getItem('openzaz.chat.variant') || ''; } catch { return ''; } })();
    const want = preferredVariant !== null ? String(preferredVariant || '') : (tSel.value || saved);

    tSel.innerHTML = opts.map(v => `<option value="${esc(v)}">${esc(VARIANT_LABELS[v] || v)}</option>`).join('');
    tSel.disabled = variants.length === 0;
    tSel.value = opts.includes(want) ? want : '';
    tSel.dataset.active = tSel.value ? '1' : '0';
  }

  function selectedModelObj() {
    const sel = $('chat-model-sel');
    if (!sel || !sel.value) return null;
    const parts = sel.value.split('::');
    if (parts.length !== 2) return null;
    const obj = { providerID: parts[0], id: parts[1] };
    const tSel = $('chat-think-sel');
    if (tSel && !tSel.disabled && tSel.value) obj.variant = tSel.value;
    return obj;
  }

  function selectedAgentId() {
    return ($('chat-agent-sel')?.value || 'build').trim();
  }

  function renderPickers(defaultModel) {
    const mSel = $('chat-model-sel');
    if (mSel && chatState.models.length) {
      const prev = mSel.value;
      mSel.innerHTML = chatState.models.map(m => {
        const val = `${m.providerID}::${m.id}`;
        const badges = [m.free ? 'FREE' : '', m.vision ? 'IMG' : ''].filter(Boolean).join('·');
        const label = badges ? `${m.name} [${badges}]` : m.name;
        return `<option value="${esc(val)}">${esc(label)}</option>`;
      }).join('');
      const saved = (() => { try { return localStorage.getItem('openzaz.chat.model') || ''; } catch { return ''; } })();
      const defVal = defaultModel && defaultModel.providerID && defaultModel.id ? `${defaultModel.providerID}::${defaultModel.id}` : '';
      const pick = [prev, saved, defVal].find(v => v && Array.from(mSel.options).some(o => o.value === v));
      if (pick) mSel.value = pick;
      renderThinkPicker(defaultModel?.variant ?? null);
    }

    const aSel = $('chat-agent-sel');
    if (aSel && chatState.agents.length) {
      const prev = aSel.value;
      aSel.innerHTML = chatState.agents.map(a => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join('');
      if (prev && Array.from(aSel.options).some(o => o.value === prev)) aSel.value = prev;
    }
  }

  function syncSessionHeader() {
    const cur = chatState.sessions.find(s => s.id === chatState.activeSessionId);
    const titleEl = $('chat-sess-title');
    if (titleEl) titleEl.textContent = cur ? cur.title : 'Nova conversa';
    if (cur && cur.model && cur.model.providerID && cur.model.id) {
      const val = `${cur.model.providerID}::${cur.model.id}`;
      const mSel = $('chat-model-sel');
      if (mSel && Array.from(mSel.options).some(o => o.value === val)) mSel.value = val;
      renderThinkPicker(cur.model.variant || '');
    } else {
      renderThinkPicker(null);
    }
    if (cur && cur.agent) {
      const aSel = $('chat-agent-sel');
      if (aSel && Array.from(aSel.options).some(o => o.value === cur.agent)) aSel.value = cur.agent;
    }
  }

  function renderSessionsDialog() {
    const box = $('chat-sessions-list');
    if (!box) return;
    if (!chatState.sessions.length) {
      box.innerHTML = '<p class="muted">Nenhuma conversa ainda.</p>';
      return;
    }
    box.innerHTML = chatState.sessions.map(s => `
      <div class="sess-row ${s.id === chatState.activeSessionId ? 'active' : ''}">
        <button type="button" class="sess-pick" data-open-sess="${esc(s.id)}">
          <strong>${esc(s.title)}</strong>
          <small>${esc(s.model?.id || s.agent || 'opencode')}</small>
        </button>
        <button type="button" class="chip bad" data-del-sess="${esc(s.id)}" aria-label="Excluir">✕</button>
      </div>
    `).join('');

    box.querySelectorAll('[data-open-sess]').forEach(btn => {
      btn.onclick = async () => {
        $('dlg-sessions')?.close();
        await selectSession(btn.dataset.openSess);
      };
    });
    box.querySelectorAll('[data-del-sess]').forEach(btn => {
      btn.onclick = async () => {
        const sid = btn.dataset.delSess;
        const r = await apiPost('/api/chat/sessions/delete', { session_id: sid });
        if (!r.ok) return notify(r.error || 'Erro ao excluir', true);
        chatState.sessions = chatState.sessions.filter(x => x.id !== sid);
        if (chatState.activeSessionId === sid) {
          chatState.activeSessionId = chatState.sessions[0]?.id || '';
          if (chatState.activeSessionId) await loadMessages(chatState.activeSessionId);
          else { chatState.messages = []; renderFeed(); }
        }
        syncSessionHeader();
        renderSessionsDialog();
      };
    });
  }

  function scrollToBottom(force = false) {
    const feed = $('chat-feed');
    if (!feed) return;
    const nearBottom = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 140;
    if (force || nearBottom) {
      feed.scrollTop = feed.scrollHeight;
    }
  }

  function renderToolBlock(t) {
    const st = String(t.status || 'running');
    const stClass = st === 'error' ? 'err' : (st === 'completed' || st === 'success') ? '' : 'run';
    const stLabel = st === 'error' ? 'ERRO' : (st === 'completed' || st === 'success') ? 'OK' : 'RODANDO…';
    const detail = [
      t.input ? `INPUT:\n${typeof t.input === 'string' ? t.input : JSON.stringify(t.input, null, 2)}` : '',
      t.output ? `OUTPUT:\n${t.output}` : '',
      t.error ? `ERROR:\n${t.error}` : '',
    ].filter(Boolean).join('\n\n');
    return `
      <details class="chat-details">
        <summary>
          <span>⚙ ${esc(t.name || 'tool')}</span>
          <span class="tool-pill-st ${stClass}">${stLabel}</span>
        </summary>
        ${detail ? `<pre>${esc(detail.slice(0, 1800))}</pre>` : ''}
      </details>
    `;
  }

  function renderFeed(forceScroll = false) {
    const feed = $('chat-feed');
    if (!feed) return;

    const hasLive = chatState.busy || chatState.liveText || chatState.liveReasoning || chatState.liveTools.size > 0;
    if (!chatState.messages.length && !hasLive && !chatState.permissions.length) {
      feed.innerHTML = `
        <div class="chat-empty">
          <svg class="chat-empty-eye" viewBox="0 0 64 48" aria-hidden="true">
            <ellipse cx="32" cy="24" rx="28" ry="20" fill="var(--ut-main, #00ff62)" fill-opacity="0.14"/>
            <ellipse cx="32" cy="24" rx="20" ry="14.5" fill="#020603" stroke="var(--ut-main, #00ff62)" stroke-width="5"/>
            <ellipse cx="32" cy="24" rx="20" ry="14.5" fill="none" stroke="var(--ut-bright, #c9ffe0)" stroke-width="1.5"/>
            <ellipse cx="32" cy="24" rx="7" ry="4.5" fill="none" stroke="var(--ut-main, #00ff62)" stroke-width="1" stroke-opacity="0.55"/>
          </svg>
          <h2>No que vamos mexer?</h2>
          <p>${chatState.connected ? `OPENCODE v${esc(chatState.version)} · INTEGRADO` : 'SINCRONIZANDO OPENCODE…'}</p>
          <div class="chat-starters">
            <button type="button" class="chat-starter-pill" data-starter="Analise os arquivos desta pasta e resuma o projeto.">Analisar projeto</button>
            <button type="button" class="chat-starter-pill" data-starter="Me ajude a corrigir um erro no meu código.">Corrigir erro</button>
            <button type="button" class="chat-starter-pill" data-starter="Crie um script em Python limpo e rápido.">Criar script</button>
          </div>
        </div>
      `;
      feed.querySelectorAll('[data-starter]').forEach(b => {
        b.onclick = () => {
          const ta = $('chat-input');
          if (ta) { ta.value = b.dataset.starter; ta.focus(); }
        };
      });
      return;
    }

    const partsHtml = [];

    for (const m of chatState.messages) {
      if (m.role === 'user') {
        const imgs = (m.files || []).filter(f => f.is_image && f.url).map(f =>
          `<img class="chat-img-thumb" src="${esc(f.url)}" alt="${esc(f.name)}" data-zoom-src="${esc(f.url)}">`
        ).join('');
        partsHtml.push(`
          <div class="chat-msg user">
            <div class="chat-bubble">
              ${imgs ? `<div class="chat-imgs">${imgs}</div>` : ''}
              <div class="chat-md">${renderMarkdown(m.text)}</div>
            </div>
          </div>
        `);
      } else if (m.role === 'assistant') {
        const inner = [];
        for (const p of (m.parts || [])) {
          if (p.type === 'reasoning' && p.text) {
            inner.push(`<details class="chat-details"><summary><span>Raciocínio</span></summary><pre>${esc(p.text)}</pre></details>`);
          } else if (p.type === 'tool') {
            inner.push(renderToolBlock(p));
          } else if (p.type === 'error' && p.text) {
            inner.push(`<div class="chat-md" style="color:var(--bad);border:1px solid rgba(255,95,95,.32);background:rgba(255,95,95,.08);padding:8px 10px;border-radius:10px;margin-top:6px"><strong>Erro:</strong> ${esc(p.text)}</div>`);
          } else if (p.type === 'text' && p.text) {
            inner.push(`<div class="chat-md">${renderMarkdown(p.text)}</div>`);
          }
        }
        if (!inner.length) continue;
        const meta = [m.model?.id || 'opencode', m.agent || ''].filter(Boolean).join(' · ');
        partsHtml.push(`
          <div class="chat-msg assistant">
            <div class="chat-asst-head"><span class="chat-asst-mark">◎</span><span>${esc(meta)}</span></div>
            <div class="chat-bubble">${inner.join('')}</div>
          </div>
        `);
      } else if (m.role === 'error') {
        partsHtml.push(`<div class="chat-msg error"><div class="chat-bubble">${esc(m.text)}</div></div>`);
      }
    }

    // Live streaming response (ChatGPT-clean full-width flow with Ultra-T marker)
    if (hasLive) {
      const liveInner = [];
      if (chatState.liveReasoning) {
        liveInner.push(`<details class="chat-details"><summary><span>Pensando…</span></summary><pre>${esc(chatState.liveReasoning)}</pre></details>`);
      }
      for (const tool of chatState.liveTools.values()) {
        liveInner.push(renderToolBlock(tool));
      }
      if (chatState.liveText) {
        liveInner.push(`<div class="chat-md">${renderMarkdown(chatState.liveText)}<span class="chat-cursor"></span></div>`);
      } else {
        liveInner.push(`<div class="chat-md"><span class="ut-loader" aria-hidden="true"><i></i><i></i><i></i></span><span class="muted mono">processando…</span></div>`);
      }
      partsHtml.push(`
        <div class="chat-msg assistant">
          <div class="chat-asst-head"><span class="chat-asst-mark">◎</span><span>${esc(selectedModelObj()?.id || 'opencode')} · AO VIVO</span></div>
          <div class="chat-bubble">${liveInner.join('')}</div>
        </div>
      `);
    }

    // Pending OpenCode tool permission cards
    for (const perm of chatState.permissions) {
      const pid = perm.id || perm.requestID || '';
      const sid = perm.sessionID || chatState.activeSessionId;
      const title = perm.title || perm.permission || perm.tool || 'Permissão solicitada';
      const detail = perm.metadata ? JSON.stringify(perm.metadata, null, 2) : (perm.pattern || '');
      partsHtml.push(`
        <div class="chat-perm-card" data-perm-id="${esc(pid)}">
          <strong>Permissão: ${esc(title)}</strong>
          ${detail ? `<pre>${esc(String(detail).slice(0, 600))}</pre>` : ''}
          <div class="chips" style="margin-top:0">
            <button type="button" class="chip neon" data-perm-act="once" data-perm-sid="${esc(sid)}" data-perm-rid="${esc(pid)}">Permitir</button>
            <button type="button" class="chip" data-perm-act="always" data-perm-sid="${esc(sid)}" data-perm-rid="${esc(pid)}">Sempre</button>
            <button type="button" class="chip bad" data-perm-act="reject" data-perm-sid="${esc(sid)}" data-perm-rid="${esc(pid)}">Recusar</button>
          </div>
        </div>
      `);
    }

    feed.innerHTML = partsHtml.join('');

    // Wire copy buttons, image lightbox zoom, and permission replies
    feed.querySelectorAll('[data-copy-b64]').forEach(btn => {
      btn.onclick = () => {
        try { copyCode(decodeURIComponent(escape(atob(btn.dataset.copyB64)))); } catch {}
      };
    });
    feed.querySelectorAll('[data-zoom-src]').forEach(img => {
      img.onclick = () => {
        const el = $('dlg-img-full');
        if (el) { el.src = img.dataset.zoomSrc; $('dlg-img-preview')?.showModal(); }
      };
    });
    feed.querySelectorAll('[data-perm-act]').forEach(btn => {
      btn.onclick = async () => {
        const sid = btn.dataset.permSid;
        const rid = btn.dataset.permRid;
        const decision = btn.dataset.permAct;
        const r = await apiPost('/api/chat/permission', { session_id: sid, request_id: rid, decision });
        if (!r.ok) notify(r.error || 'Erro ao responder permissão', true);
        chatState.permissions = chatState.permissions.filter(p => (p.id || p.requestID) !== rid);
        renderFeed();
      };
    });

    scrollToBottom(forceScroll);
  }

  function renderPendingImages() {
    const strip = $('chat-attach-strip');
    if (!strip) return;
    if (!chatState.pendingImages.length) {
      strip.hidden = true;
      strip.innerHTML = '';
      return;
    }
    strip.hidden = false;
    strip.innerHTML = chatState.pendingImages.map((img, i) => `
      <div class="chat-attach-chip">
        <img src="${esc(img.data_url)}" alt="${esc(img.name)}">
        <button type="button" class="chat-attach-rm" data-rm-img="${i}" aria-label="Remover">×</button>
      </div>
    `).join('');
    strip.querySelectorAll('[data-rm-img]').forEach(b => {
      b.onclick = () => {
        chatState.pendingImages.splice(Number(b.dataset.rmImg), 1);
        renderPendingImages();
      };
    });
  }

  /* Compress oversized mobile camera photos cleanly so uploads stay snappy */
  function readImageFile(file) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type.startsWith('image/')) return reject(new Error('Arquivo não é imagem.'));
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Falha ao ler imagem.'));
      reader.onload = () => {
        const rawUrl = String(reader.result || '');
        // Small images (< 1.8MB) or animated GIFs pass straight through untouched
        if (file.size <= 1.8 * 1024 * 1024 || file.type === 'image/gif') {
          return resolve({ name: file.name || 'imagem.png', mime: file.type, data_url: rawUrl });
        }
        const img = new Image();
        img.onload = () => {
          const maxDim = 1600;
          let w = img.width;
          let h = img.height;
          if (w > maxDim || h > maxDim) {
            const ratio = Math.min(maxDim / w, maxDim / h);
            w = Math.round(w * ratio);
            h = Math.round(h * ratio);
          }
          const c = document.createElement('canvas');
          c.width = w;
          c.height = h;
          const ctx = c.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          const outUrl = c.toDataURL('image/jpeg', 0.85);
          const baseName = (file.name || 'foto').replace(/\.[^.]+$/, '') + '.jpg';
          resolve({ name: baseName, mime: 'image/jpeg', data_url: outUrl });
        };
        img.onerror = () => resolve({ name: file.name || 'imagem.png', mime: file.type, data_url: rawUrl });
        img.src = rawUrl;
      };
      reader.readAsDataURL(file);
    });
  }

  async function addImageFiles(fileList) {
    const files = Array.from(fileList || []).filter(f => f && f.type && f.type.startsWith('image/'));
    if (!files.length) return;
    for (const f of files.slice(0, 4)) {
      if (chatState.pendingImages.length >= 4) {
        notify('Máximo de 4 imagens por mensagem.', true);
        break;
      }
      try {
        const item = await readImageFile(f);
        chatState.pendingImages.push(item);
      } catch (err) {
        notify(err.message || 'Erro ao carregar imagem.', true);
      }
    }
    renderPendingImages();
  }

  async function loadMessages(sessionId) {
    if (!sessionId) return;
    const r = await apiGet(`/api/chat/messages?session_id=${encodeURIComponent(sessionId)}`);
    if (!r.ok) return notify(r.error || 'Falha ao carregar mensagens', true);
    if (sessionId !== chatState.activeSessionId) return;
    chatState.messages = r.messages || [];
    renderFeed(true);
  }

  async function selectSession(sessionId) {
    chatState.activeSessionId = sessionId;
    chatState.liveText = '';
    chatState.liveReasoning = '';
    chatState.liveTools.clear();
    syncSessionHeader();
    try { localStorage.setItem('openzaz.chat.session', sessionId); } catch {}
    await loadMessages(sessionId);
  }

  async function newSession() {
    const r = await apiPost('/api/chat/sessions/new', {
      model: selectedModelObj(),
      agent: selectedAgentId(),
    });
    if (!r.ok) return notify(r.error || 'Erro ao criar conversa', true);
    const s = r.session || {};
    if (s.id) {
      chatState.sessions.unshift({
        id: s.id,
        title: s.title || 'Nova conversa',
        agent: s.agent || selectedAgentId(),
        model: s.model || selectedModelObj(),
        updated: Date.now(),
      });
      await selectSession(s.id);
      renderSessionsDialog();
      notify('Nova conversa pronta.');
    }
  }

  function scheduleMessagesReload() {
    clearTimeout(chatState.refreshDebounce);
    chatState.refreshDebounce = setTimeout(async () => {
      if (chatState.activeSessionId) {
        await loadMessages(chatState.activeSessionId);
      }
      const sr = await apiGet('/api/chat/sessions').catch(() => null);
      if (sr && sr.ok) {
        chatState.sessions = sr.sessions || [];
        syncSessionHeader();
      }
    }, 180);
  }

  function handleSseEvent(raw) {
    let ev = null;
    try { ev = JSON.parse(raw); } catch { return; }
    if (!ev || typeof ev !== 'object') return;
    const type = String(ev.type || '');
    const p = ev.properties || ev.data || ev;
    const sid = String(p.sessionID || p.sessionId || ev.sessionID || '');

    if (type === 'permission.asked') {
      const pid = p.id || p.requestID || '';
      if (pid && !chatState.permissions.some(x => (x.id || x.requestID) === pid)) {
        chatState.permissions.push(p);
        renderFeed(true);
      }
      return;
    }
    if (type === 'permission.replied') {
      const pid = p.requestID || p.id || '';
      chatState.permissions = chatState.permissions.filter(x => (x.id || x.requestID) !== pid);
      renderFeed();
      return;
    }

    if (sid && chatState.activeSessionId && sid !== chatState.activeSessionId) return;

    if (type === 'session.execution.started' || type === 'session.step.started') {
      setBusy(true, false);
      renderFeed();
    } else if (type === 'session.text.delta') {
      setBusy(true, false);
      const d = p.delta ?? p.text ?? '';
      if (d) {
        chatState.liveText += String(d);
        renderFeed();
      }
    } else if (type === 'session.reasoning.delta') {
      setBusy(true, false);
      const d = p.delta ?? p.text ?? '';
      if (d) {
        chatState.liveReasoning += String(d);
        renderFeed();
      }
    } else if (type === 'session.tool.called' || type === 'session.tool.input.started') {
      setBusy(true, true);
      const tid = String(p.callID || p.toolID || p.id || `t_${chatState.liveTools.size}`);
      chatState.liveTools.set(tid, {
        id: tid,
        name: String(p.name || p.tool || 'tool'),
        status: 'running',
        input: p.input || '',
        output: '',
      });
      renderFeed();
    } else if (type === 'session.tool.success' || type === 'session.tool.failed') {
      const tid = String(p.callID || p.toolID || p.id || '');
      const cur = chatState.liveTools.get(tid) || { id: tid, name: String(p.name || p.tool || 'tool') };
      cur.status = type === 'session.tool.success' ? 'completed' : 'error';
      if (p.output !== undefined) cur.output = typeof p.output === 'string' ? p.output : JSON.stringify(p.output);
      if (p.error) cur.error = String(p.error);
      chatState.liveTools.set(tid, cur);
      renderFeed();
    } else if (
      type === 'session.idle' ||
      type === 'session.execution.succeeded' ||
      type === 'session.execution.failed' ||
      type === 'session.execution.interrupted'
    ) {
      setBusy(false);
      chatState.liveText = '';
      chatState.liveReasoning = '';
      chatState.liveTools.clear();
      scheduleMessagesReload();
      try {
        if (typeof ultrat !== 'undefined' && ultrat.setState) {
          if (type === 'session.execution.failed') ultrat.setState('ERROR');
          else if (type === 'session.execution.succeeded' || type === 'session.idle') ultrat.setState('SUCCESS');
          else ultrat.setState('READY');
        }
      } catch {}
      if (type === 'session.execution.failed') {
        const errTxt = typeof p.error === 'string'
          ? p.error
          : (p.error?.message || p.error?.data?.message || p.error?.type || p.message || 'Execução encerrada com erro.');
        notify(errTxt, true);
      }
    } else if (type === 'session.renamed') {
      const found = chatState.sessions.find(s => s.id === sid);
      if (found && p.title) {
        found.title = String(p.title);
        syncSessionHeader();
      }
    }
  }

  function startSse() {
    if (chatState.sse) {
      try { chatState.sse.close(); } catch {}
      chatState.sse = null;
    }
    clearTimeout(chatState.sseReconnectTimer);
    try {
      const es = new EventSource('/api/chat/events');
      chatState.sse = es;
      es.onmessage = e => handleSseEvent(e.data);
      es.onerror = () => {
        try { es.close(); } catch {}
        chatState.sse = null;
        if (chatState.connected) {
          chatState.sseReconnectTimer = setTimeout(startSse, 3500);
        }
      };
    } catch {}
  }

  async function connect(force = false) {
    if (chatState.connecting) return;
    if (chatState.connected && !force) return;
    chatState.connecting = true;
    updateConnBadge('warn', 'SYNC');
    try {
      const r = await apiPost('/api/chat/connect', {});
      if (!r.ok) {
        chatState.connected = false;
        updateConnBadge('bad', r.needs_install ? 'SETUP' : 'OFF');
        if (r.needs_install) {
          notify('OpenCode não instalado — toque em Instalar na Home.', true);
        } else {
          notify(r.error || 'Falha ao conectar OpenCode', true);
        }
        renderFeed();
        return;
      }
      chatState.connected = true;
      chatState.version = r.version || '';
      chatState.sessions = r.sessions || [];
      chatState.models = r.models || [];
      chatState.agents = r.agents || [];
      chatState.permissions = r.permissions || [];
      updateConnBadge('ok', `v${chatState.version || '2'}`);
      renderPickers(r.default_model);

      const savedSess = (() => { try { return localStorage.getItem('openzaz.chat.session') || ''; } catch { return ''; } })();
      const pick = chatState.sessions.find(s => s.id === savedSess)?.id || chatState.sessions[0]?.id || '';
      if (pick) {
        chatState.activeSessionId = pick;
        syncSessionHeader();
        await loadMessages(pick);
      } else {
        chatState.activeSessionId = '';
        chatState.messages = [];
        syncSessionHeader();
        renderFeed();
      }
      startSse();
    } catch {
      chatState.connected = false;
      updateConnBadge('bad', 'OFF');
      renderFeed();
    } finally {
      chatState.connecting = false;
    }
  }

  async function sendMessage() {
    if (chatState.busy) return;
    const ta = $('chat-input');
    const text = (ta?.value || '').trim();
    const images = chatState.pendingImages.slice();
    if (!text && !images.length) return;

    if (!chatState.connected) {
      await connect(true);
      if (!chatState.connected) return;
    }

    // Optimistic local bubble
    const tempText = text || 'Analise a imagem enviada.';
    chatState.messages.push({
      id: `local_${Date.now()}`,
      role: 'user',
      text: tempText,
      files: images.map(i => ({ name: i.name, url: i.data_url, is_image: true })),
      created: Date.now(),
    });
    if (ta) { ta.value = ''; autoResize(ta); }
    chatState.pendingImages = [];
    renderPendingImages();
    chatState.liveText = '';
    chatState.liveReasoning = '';
    chatState.liveTools.clear();
    setBusy(true);
    renderFeed(true);

    try {
      const r = await apiPost('/api/chat/send', {
        session_id: chatState.activeSessionId,
        text: tempText,
        images,
        model: selectedModelObj(),
        agent: selectedAgentId(),
      });
      if (!r.ok) {
        setBusy(false);
        notify(r.error || 'Erro ao enviar mensagem', true);
        chatState.messages.push({ id: `err_${Date.now()}`, role: 'error', text: r.error || 'Falha no envio.', created: Date.now() });
        renderFeed(true);
        return;
      }
      if (r.session_id && r.session_id !== chatState.activeSessionId) {
        chatState.activeSessionId = r.session_id;
        try { localStorage.setItem('openzaz.chat.session', r.session_id); } catch {}
        const sr = await apiGet('/api/chat/sessions').catch(() => null);
        if (sr && sr.ok) {
          chatState.sessions = sr.sessions || [];
          syncSessionHeader();
        }
      }
    } catch (err) {
      setBusy(false);
      notify(err.message || 'Erro de rede', true);
    }
  }

  async function abortRun() {
    if (!chatState.activeSessionId) return;
    await apiPost('/api/chat/abort', { session_id: chatState.activeSessionId }).catch(() => {});
    setBusy(false);
    chatState.liveText = '';
    chatState.liveReasoning = '';
    chatState.liveTools.clear();
    scheduleMessagesReload();
    notify('Geração interrompida.');
  }

  function autoResize(ta) {
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = Math.min(ta.scrollHeight, 132) + 'px';
  }

  function bindChat() {
    const ta = $('chat-input');
    if (ta) {
      ta.addEventListener('input', () => autoResize(ta));
      ta.addEventListener('keydown', e => {
        if (e.key === 'Enter' && !e.shiftKey && window.innerWidth > 720) {
          e.preventDefault();
          sendMessage();
        }
      });
      ta.addEventListener('paste', e => {
        const items = e.clipboardData?.files;
        if (items && items.length) {
          const imgs = Array.from(items).filter(f => f.type.startsWith('image/'));
          if (imgs.length) {
            e.preventDefault();
            addImageFiles(imgs);
          }
        }
      });
    }

    const imgInput = $('chat-img-input');
    if ($('btn-chat-img') && imgInput) {
      $('btn-chat-img').onclick = () => imgInput.click();
      imgInput.onchange = () => {
        if (imgInput.files && imgInput.files.length) {
          addImageFiles(imgInput.files);
          imgInput.value = '';
        }
      };
    }

    if ($('btn-chat-send')) $('btn-chat-send').onclick = sendMessage;
    if ($('btn-chat-stop')) $('btn-chat-stop').onclick = abortRun;
    if ($('btn-chat-new')) $('btn-chat-new').onclick = newSession;
    if ($('btn-chat-sessions')) {
      $('btn-chat-sessions').onclick = async () => {
        const sr = await apiGet('/api/chat/sessions').catch(() => null);
        if (sr && sr.ok) chatState.sessions = sr.sessions || [];
        renderSessionsDialog();
        $('dlg-sessions')?.showModal();
      };
    }
    if ($('btn-dlg-new-sess')) {
      $('btn-dlg-new-sess').onclick = async () => {
        $('dlg-sessions')?.close();
        await newSession();
      };
    }

    const mSel = $('chat-model-sel');
    if (mSel) {
      mSel.onchange = async () => {
        try { localStorage.setItem('openzaz.chat.model', mSel.value); } catch {}
        renderThinkPicker(null);
        if (chatState.activeSessionId) {
          const r = await apiPost('/api/chat/model', { session_id: chatState.activeSessionId, model: selectedModelObj() });
          if (r.ok) notify('Modelo atualizado.');
        }
      };
    }
    const tSel = $('chat-think-sel');
    if (tSel) {
      tSel.onchange = async () => {
        tSel.dataset.active = tSel.value ? '1' : '0';
        try { localStorage.setItem('openzaz.chat.variant', tSel.value); } catch {}
        if (chatState.activeSessionId) {
          const r = await apiPost('/api/chat/model', { session_id: chatState.activeSessionId, model: selectedModelObj() });
          if (r.ok) notify(`Pensamento: ${VARIANT_LABELS[tSel.value] || tSel.value}`);
        }
      };
    }
    const aSel = $('chat-agent-sel');
    if (aSel) {
      aSel.onchange = async () => {
        if (chatState.activeSessionId) {
          const r = await apiPost('/api/chat/agent', { session_id: chatState.activeSessionId, agent: selectedAgentId() });
          if (r.ok) notify(`Agent: ${selectedAgentId()}`);
        }
      };
    }
  }

  window.openzazChat = {
    open: () => connect(false),
    reconnect: () => connect(true),
    openSession: async sid => {
      await connect(false);
      if (sid) await selectSession(sid);
    },
    newChat: async () => {
      await connect(false);
      await newSession();
    },
    isConnected: () => chatState.connected,
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindChat);
  else bindChat();
})();
