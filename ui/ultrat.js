/* openzaz/ui/ultrat.js — Authentic Ben 10 Ultra-T (Galvanic Mechamorph) Vector Mascot & Living Circuit Transitions */
(() => {
  'use strict';

  const PALETTES = {
    green:  { main: '#00ff62', mid: '#00c44b', dark: '#084a22', bright: '#c9ffe0', glow: 'rgba(0,255,98,0.28)' },
    purple: { main: '#b967ff', mid: '#8e3de0', dark: '#3d1566', bright: '#efd9ff', glow: 'rgba(185,103,255,0.28)' },
    cyan:   { main: '#00e5ff', mid: '#00a8c2', dark: '#064754', bright: '#d4fbff', glow: 'rgba(0,229,255,0.28)' },
    red:    { main: '#ff2a4d', mid: '#cc1635', dark: '#590a18', bright: '#ffd1da', glow: 'rgba(255,42,77,0.30)' },
    gold:   { main: '#ffc82e', mid: '#d19b11', dark: '#5c4205', bright: '#fff2c4', glow: 'rgba(255,200,46,0.28)' },
  };

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeOutCubic = t => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  const REDUCED_MOTION = () => {
    try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
  };

  let audioCtx = null;
  function playTone(kind = 'chirp') {
    try { if (localStorage.getItem('openzaz.ultrat.muted') === '1') return; } catch {}
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      if (kind === 'upgrade' || kind === 'morph') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(240, now);
        osc.frequency.exponentialRampToValueAtTime(740, now + 0.16);
        gain.gain.setValueAtTime(0.025, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.21);
        osc.start(now);
        osc.stop(now + 0.22);
      } else if (kind === 'error') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.exponentialRampToValueAtTime(115, now + 0.16);
        gain.gain.setValueAtTime(0.024, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
        osc.start(now);
        osc.stop(now + 0.19);
      } else {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.exponentialRampToValueAtTime(780, now + 0.08);
        gain.gain.setValueAtTime(0.02, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
        osc.start(now);
        osc.stop(now + 0.12);
      }
    } catch {}
  }

  /* ============================================================================
     1. AUTHENTIC BEN 10 CLASSIC ULTRA-T (GALVANIC MECHAMORPH) VECTOR ARTWORK
     Crisp layered SVG: volumetric black biomechanical body, signature stark
     white front chest/belly armor, centered Omnitrix chest dial, oversized
     glowing concentric green ring eye, and symmetrical Ben 10 PCB circuitry.
     ============================================================================ */
  const ULTRA_T_SVG = `
  <svg class="ut-svg" viewBox="0 0 260 310" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Ultra-T Galvanic Mechamorph">
    <defs>
      <linearGradient id="ut-black-body" x1="15%" y1="5%" x2="85%" y2="95%">
        <stop offset="0%" stop-color="#192820"/>
        <stop offset="28%" stop-color="#09100c"/>
        <stop offset="72%" stop-color="#040705"/>
        <stop offset="100%" stop-color="#0c1711"/>
      </linearGradient>
      <linearGradient id="ut-head-sheen" x1="20%" y1="0%" x2="80%" y2="100%">
        <stop offset="0%" stop-color="#2a4234" stop-opacity="0.72"/>
        <stop offset="45%" stop-color="#09100c" stop-opacity="0.1"/>
        <stop offset="100%" stop-color="#000000" stop-opacity="0"/>
      </linearGradient>
      <linearGradient id="ut-white-chest" x1="50%" y1="0%" x2="50%" y2="100%">
        <stop offset="0%" stop-color="#f7fcf9"/>
        <stop offset="52%" stop-color="#e5efe9"/>
        <stop offset="100%" stop-color="#c3d4ca"/>
      </linearGradient>
      <radialGradient id="ut-aura" cx="50%" cy="38%" r="48%">
        <stop offset="0%" stop-color="var(--ut-main, #00ff62)" stop-opacity="0.22"/>
        <stop offset="55%" stop-color="var(--ut-main, #00ff62)" stop-opacity="0.05"/>
        <stop offset="100%" stop-color="var(--ut-main, #00ff62)" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="ut-pad-glow" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="var(--ut-main, #00ff62)" stop-opacity="0.34"/>
        <stop offset="100%" stop-color="var(--ut-main, #00ff62)" stop-opacity="0"/>
      </radialGradient>
    </defs>

    <ellipse cx="130" cy="135" rx="112" ry="125" fill="url(#ut-aura)"/>

    <!-- Living biomechanical plinth & circuit conduits connecting into OpenZaz UI -->
    <g class="ut-plinth">
      <ellipse cx="130" cy="285" rx="76" ry="14" fill="url(#ut-pad-glow)"/>
      <ellipse cx="130" cy="285" rx="64" ry="10" fill="none" stroke="var(--ut-main, #00ff62)" stroke-width="1.3" stroke-opacity="0.7"/>
      <ellipse cx="130" cy="285" rx="44" ry="6.2" fill="none" stroke="var(--ut-main, #00ff62)" stroke-width="1" stroke-dasharray="10 7" stroke-opacity="0.55" class="ut-ring-spin"/>
      <path d="M68 285 L44 285 L34 297 L10 297 M192 285 L216 285 L226 297 L250 297 M130 295 L130 309" fill="none" stroke="var(--ut-main, #00ff62)" stroke-width="1.3" stroke-opacity="0.55"/>
      <circle cx="34" cy="297" r="2.2" fill="var(--ut-main, #00ff62)"/>
      <circle cx="226" cy="297" r="2.2" fill="var(--ut-main, #00ff62)"/>
    </g>

    <!-- Floating nanite motes (active on THINKING/EXECUTING) -->
    <g class="ut-motes">
      <circle class="ut-mote m1" cx="44" cy="112" r="2.1"/>
      <circle class="ut-mote m2" cx="216" cy="96" r="1.8"/>
      <circle class="ut-mote m3" cx="54" cy="214" r="1.7"/>
      <circle class="ut-mote m4" cx="208" cy="204" r="2.2"/>
      <circle class="ut-mote m5" cx="130" cy="16" r="1.6"/>
    </g>

    <!-- FULL-BODY ULTRA-T RIG -->
    <g class="ut-rig">
      <!-- LEGS -->
      <g class="ut-legs">
        <path d="M107 180 C97 210 95 244 97 268 C97 278 86 283 80 286 C86 291 107 290 112 282 C116 272 115 246 118 222 C121 206 124 196 127 190 Z"
              fill="url(#ut-black-body)" stroke="#1b3024" stroke-width="1.1"/>
        <path d="M153 180 C163 210 165 244 163 268 C163 278 174 283 180 286 C174 291 153 290 148 282 C144 272 145 246 142 222 C139 206 136 196 133 190 Z"
              fill="url(#ut-black-body)" stroke="#1b3024" stroke-width="1.1"/>
        <path class="ut-trace" d="M109 190 L103 214 L110 228 L106 254 L94 277 M117 204 L113 224"/>
        <path class="ut-trace ut-trace-alt" d="M151 190 L157 214 L150 228 L154 254 L166 277 M143 204 L147 224"/>
        <path class="ut-pulse" d="M109 190 L103 214 L110 228 L106 254 L94 277"/>
        <path class="ut-pulse ut-pulse-d2" d="M151 190 L157 214 L150 228 L154 254 L166 277"/>
      </g>

      <!-- LEFT ARM -->
      <g class="ut-arm ut-arm-l">
        <path d="M89 96 C66 101 56 122 52 152 C49 174 52 192 58 206 L51 221 L59 216 L60 226 L67 215 L73 219 L72 203 C68 184 71 160 77 140 C81 126 88 119 96 117 Z"
              fill="url(#ut-black-body)" stroke="#1b3024" stroke-width="1.1"/>
        <path class="ut-trace" d="M84 103 L69 116 L63 144 L67 166 L61 186 L63 204 M72 132 L57 144 L56 164"/>
        <path class="ut-pulse ut-pulse-d1" d="M84 103 L69 116 L63 144 L67 166 L61 186 L63 204"/>
        <circle class="ut-node" cx="63" cy="204" r="2.1"/>
        <circle class="ut-node" cx="56" cy="164" r="1.7"/>
      </g>

      <!-- RIGHT ARM -->
      <g class="ut-arm ut-arm-r">
        <path d="M171 96 C194 101 204 122 208 152 C211 174 208 192 202 206 L209 221 L201 216 L200 226 L193 215 L187 219 L188 203 C192 184 189 160 183 140 C179 126 172 119 164 117 Z"
              fill="url(#ut-black-body)" stroke="#1b3024" stroke-width="1.1"/>
        <path class="ut-trace ut-trace-alt" d="M176 103 L191 116 L197 144 L193 166 L199 186 L197 204 M188 132 L203 144 L204 164"/>
        <path class="ut-pulse ut-pulse-d3" d="M176 103 L191 116 L197 144 L193 166 L199 186 L197 204"/>
        <circle class="ut-node" cx="197" cy="204" r="2.1"/>
        <circle class="ut-node" cx="204" cy="164" r="1.7"/>
      </g>

      <!-- HEAD + FLUID NECK + ATHLETIC TORSO -->
      <g class="ut-torso-head">
        <path d="M130 22 C158 22 167 40 163 63 C160 76 155 83 176 94 C182 108 175 135 162 158 C157 169 158 180 153 190 C140 198 120 198 107 190 C102 180 103 169 98 158 C85 135 78 108 84 94 C105 83 100 76 97 63 C93 40 102 22 130 22 Z"
              fill="url(#ut-black-body)" stroke="#244030" stroke-width="1.25"/>
        <path d="M130 23 C156 23 165 40 161 62 C158 74 153 81 171 91 C146 86 114 86 89 91 C107 81 102 74 99 62 C95 40 104 23 130 23 Z"
              fill="url(#ut-head-sheen)"/>

        <!-- SIGNATURE CLASSIC BEN 10 STARK WHITE CHEST & BELLY PANEL -->
        <path d="M130 82 C148 82 158 92 159 107 C160 126 151 143 148 161 C146 174 142 184 130 193 C118 184 114 174 112 161 C109 143 100 126 101 107 C102 92 112 82 130 82 Z"
              fill="url(#ut-white-chest)"/>
        <path class="ut-chest-trim" d="M130 82 C148 82 158 92 159 107 C160 126 151 143 148 161 C146 174 142 184 130 193 C118 184 114 174 112 161 C109 143 100 126 101 107 C102 92 112 82 130 82 Z"
              fill="none" stroke="var(--ut-main, #00ff62)" stroke-width="2.1"/>
        <path d="M111 126 Q130 133 149 126 M116 148 Q130 153 144 148" fill="none" stroke="rgba(6,38,18,0.16)" stroke-width="1.2" stroke-linecap="round"/>

        <!-- CENTERED CLASSIC OMNITRIX CHEST EMBLEM -->
        <g class="ut-emblem" transform="translate(130, 113)">
          <circle r="13.5" fill="#0b120e" stroke="#314439" stroke-width="1.8"/>
          <circle r="11" fill="none" stroke="var(--ut-main, #00ff62)" stroke-width="1.9"/>
          <polygon points="-7.2,-6.8 7.2,-6.8 0,0" fill="var(--ut-main, #00ff62)" class="ut-emblem-core"/>
          <polygon points="-7.2,6.8 7.2,6.8 0,0" fill="var(--ut-main, #00ff62)" class="ut-emblem-core"/>
          <circle r="2.1" fill="var(--ut-bright, #c9ffe0)"/>
        </g>

        <!-- AUTHENTIC SYMMETRICAL HEAD, SHOULDER & FLANK PCB CIRCUITRY -->
        <g class="ut-circuits">
          <path class="ut-trace" d="M130 23 L130 35"/>
          <path class="ut-trace" d="M119 26 L119 36 L106 45 L106 62 L114 73 M100 54 L106 54"/>
          <path class="ut-trace ut-trace-alt" d="M141 26 L141 36 L154 45 L154 62 L146 73 M160 54 L154 54"/>
          <path class="ut-trace" d="M113 79 L98 87 L87 98 L90 116"/>
          <path class="ut-trace ut-trace-alt" d="M147 79 L162 87 L173 98 L170 116"/>
          <path class="ut-trace" d="M91 114 L98 128 L98 148 L106 162 M91 138 L98 138"/>
          <path class="ut-trace ut-trace-alt" d="M169 114 L162 128 L162 148 L154 162 M169 138 L162 138"/>
          <path class="ut-pulse" d="M119 26 L119 36 L106 45 L106 62 L114 73"/>
          <path class="ut-pulse ut-pulse-d2" d="M141 26 L141 36 L154 45 L154 62 L146 73"/>
          <path class="ut-pulse ut-pulse-d1" d="M91 114 L98 128 L98 148 L106 162"/>
          <path class="ut-pulse ut-pulse-d3" d="M169 114 L162 128 L162 148 L154 162"/>
          <circle class="ut-node" cx="130" cy="35" r="1.8"/>
          <circle class="ut-node" cx="114" cy="73" r="1.7"/>
          <circle class="ut-node" cx="146" cy="73" r="1.7"/>
          <circle class="ut-node" cx="106" cy="162" r="1.7"/>
          <circle class="ut-node" cx="154" cy="162" r="1.7"/>
        </g>

        <!-- ICONIC OVERSIZED GLOWING GREEN CONCENTRIC RING EYE -->
        <g class="ut-eye-wrap" transform="translate(130, 56)">
          <ellipse cx="0" cy="0" rx="23" ry="18" fill="var(--ut-main, #00ff62)" fill-opacity="0.16" class="ut-eye-halo"/>
          <g class="ut-eye-blink">
            <ellipse cx="0" cy="0" rx="16.5" ry="12.5" fill="#010302"/>
            <ellipse cx="0" cy="0" rx="14.5" ry="10.8" fill="none" stroke="var(--ut-main, #00ff62)" stroke-width="5.2" class="ut-eye-ring"/>
            <ellipse cx="0" cy="0" rx="14.5" ry="10.8" fill="none" stroke="var(--ut-bright, #c9ffe0)" stroke-width="1.6"/>
            <ellipse cx="0" cy="0" rx="8.8" ry="6.2" fill="#020603"/>
            <ellipse cx="0" cy="0" rx="5.2" ry="3.5" fill="none" stroke="var(--ut-main, #00ff62)" stroke-width="1" stroke-opacity="0.5"/>
          </g>
          <g class="ut-eye-reticle">
            <circle r="19.5" fill="none" stroke="var(--ut-bright, #c9ffe0)" stroke-width="1.3" stroke-dasharray="10 14"/>
          </g>
          <line class="ut-optic-beam" x1="0" y1="0" x2="0" y2="-62" stroke="var(--ut-main, #00ff62)" stroke-width="4" stroke-linecap="round"/>
        </g>
      </g>
    </g>
  </svg>`;

  const st = {
    mode: 'READY',
    color: 'green',
    evil: false,
    modeTimer: 0,
    blinkTimer: 0,
    bubbleTimer: 0,
  };

  function activePalette() {
    if (st.mode === 'ERROR' || st.evil) return PALETTES.red;
    return PALETTES[st.color] || PALETTES.green;
  }

  function applyVisualVars() {
    const pal = activePalette();
    const root = document.documentElement;
    root.style.setProperty('--ut-main', pal.main);
    root.style.setProperty('--ut-bright', pal.bright);

    const comp = document.querySelector('.companion');
    if (comp) {
      comp.dataset.state = st.mode.toLowerCase();
      comp.dataset.mood = st.mode.toLowerCase();
      comp.dataset.color = st.color;
      comp.dataset.evil = st.evil ? '1' : '0';
    }
    const moodEl = document.getElementById('mood');
    if (moodEl) moodEl.textContent = st.mode;

    const rail = document.getElementById('hud-energy-rail');
    if (rail) {
      const busy = st.mode === 'THINKING' || st.mode === 'EXECUTING';
      rail.classList.toggle('active', busy);
      rail.classList.toggle('error', st.mode === 'ERROR');
    }
  }

  function setState(modeName, opts = {}) {
    const up = String(modeName || 'READY').toUpperCase();
    const valid = ['READY', 'THINKING', 'EXECUTING', 'SUCCESS', 'ERROR'].includes(up) ? up : 'READY';
    clearTimeout(st.modeTimer);
    st.mode = valid;
    applyVisualVars();

    if (valid === 'SUCCESS') {
      if (opts.sound !== false) playTone('upgrade');
      st.modeTimer = setTimeout(() => { st.mode = 'READY'; applyVisualVars(); }, opts.duration || 1600);
    } else if (valid === 'ERROR') {
      if (opts.sound !== false) playTone('error');
      st.modeTimer = setTimeout(() => { st.mode = 'READY'; applyVisualVars(); }, opts.duration || 2800);
    }
  }

  function react(mood = 'happy') {
    const map = {
      idle: 'READY', ready: 'READY',
      thinking: 'THINKING', executing: 'EXECUTING',
      happy: 'SUCCESS', wink: 'SUCCESS', success: 'SUCCESS',
      alert: 'ERROR', error: 'ERROR',
    };
    setState(map[String(mood).toLowerCase()] || 'READY', { sound: false });
  }

  function say(text, opts = {}) {
    if (!text) return;
    try {
      if (!opts.force && localStorage.getItem('openzaz.ultrat.reduced') === '1') return;
    } catch {}
    if (opts.mood) react(opts.mood);
    if (opts.sound) playTone(opts.sound);
    const el = document.getElementById('ultrat-bubble');
    if (!el) return;
    el.hidden = false;
    el.textContent = String(text);
    clearTimeout(st.bubbleTimer);
    st.bubbleTimer = setTimeout(() => { el.hidden = true; }, 3800);
  }

  function setColor(color) {
    if (!PALETTES[color]) return;
    st.color = color;
    try { localStorage.setItem('openzaz.ultrat.color', color); } catch {}
    applyVisualVars();
    playTone('chirp');
  }

  function setEvil(on) {
    st.evil = Boolean(on);
    applyVisualVars();
  }

  function setBusy(on, executing = false) {
    if (!on) setState('READY');
    else setState(executing ? 'EXECUTING' : 'THINKING');
  }

  function scheduleBlink() {
    clearTimeout(st.blinkTimer);
    if (REDUCED_MOTION()) return;
    const delay = 2800 + Math.random() * 3400;
    st.blinkTimer = setTimeout(() => {
      if (!document.hidden) {
        const stage = document.getElementById('pet');
        if (stage) {
          stage.classList.add('is-blinking');
          setTimeout(() => stage.classList.remove('is-blinking'), 170);
        }
      }
      scheduleBlink();
    }, delay);
  }

  /* ============================================================================
     BIOMECHANICAL CIRCUIT-INTEGRATION TAB TRANSITION (morphTo(tab))
     ============================================================================ */
  let morphRaf = 0;

  function neonStroke(ctx, pal, width, alpha, trace) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    trace(ctx);
    ctx.strokeStyle = pal.glow;
    ctx.globalAlpha = 0.7 * alpha;
    ctx.lineWidth = width * 2.8;
    ctx.stroke();
    ctx.strokeStyle = pal.main;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = width;
    ctx.stroke();
    ctx.restore();
  }

  function drawTechSilhouette(ctx, tab, cx, cy, up, pal) {
    const sc = lerp(0.86, 1.06, up);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(sc, sc);

    if (tab === 'chat') {
      ctx.fillStyle = '#050b07';
      ctx.beginPath(); ctx.roundRect(-42, -56, 84, 112, 12); ctx.fill();
      neonStroke(ctx, pal, 2.2, 1, c => {
        c.roundRect(-42, -56, 84, 112, 12);
        c.moveTo(-42, -26); c.lineTo(-42 - 18 * up, -16); c.lineTo(-42 - 14 * up, 22); c.lineTo(-42, 30);
        c.moveTo(42, -26); c.lineTo(42 + 18 * up, -16); c.lineTo(42 + 14 * up, 22); c.lineTo(42, 30);
        c.moveTo(-24, 24); c.lineTo(24, 24);
        c.moveTo(-24, 36); c.lineTo(10, 36);
      });
      neonStroke(ctx, pal, 3.6, up, c => { c.ellipse(0, -14, 16, 11, 0, 0, Math.PI * 2); });
    } else if (tab === 'market') {
      const s = 44;
      const lift = 16 * up;
      ctx.fillStyle = '#050b07';
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.15); ctx.lineTo(s, -s * 0.52); ctx.lineTo(s, s * 0.45);
      ctx.lineTo(0, s * 0.85); ctx.lineTo(-s, s * 0.45); ctx.lineTo(-s, -s * 0.52);
      ctx.closePath(); ctx.fill();
      neonStroke(ctx, pal, 2.2, 1, c => {
        c.moveTo(-s, -s * 0.52); c.lineTo(0, -s * 0.15); c.lineTo(s, -s * 0.52);
        c.lineTo(s, s * 0.45); c.lineTo(0, s * 0.85); c.lineTo(-s, s * 0.45); c.closePath();
        c.moveTo(0, -s * 0.15); c.lineTo(0, s * 0.85);
        c.moveTo(0, -s * 0.92 - lift); c.lineTo(s, -s * 0.52 - lift);
        c.lineTo(0, -s * 0.12 - lift); c.lineTo(-s, -s * 0.52 - lift); c.closePath();
      });
      neonStroke(ctx, pal, 3.4, up, c => { c.ellipse(0, -s * 0.32 - lift * 0.2, 14, 9.5, 0, 0, Math.PI * 2); });
    } else if (tab === 'tunnel') {
      neonStroke(ctx, pal, 2.3, 1, c => {
        c.moveTo(0, -54); c.lineTo(30, 46); c.lineTo(-30, 46); c.closePath();
        c.moveTo(-14, 0); c.lineTo(14, 0);
        c.moveTo(-22, 24); c.lineTo(22, 24);
      });
      for (let i = 1; i <= 2; i++) {
        neonStroke(ctx, pal, 1.8, (1 - i * 0.25) * up, c => { c.arc(0, -54, 14 + i * 20 * up, 0, Math.PI * 2); });
      }
      neonStroke(ctx, pal, 3.2, up, c => { c.ellipse(0, 12, 11, 8, 0, 0, Math.PI * 2); });
    } else if (tab === 'agents') {
      ctx.fillStyle = '#050b07';
      ctx.beginPath(); ctx.roundRect(-34, -34, 68, 68, 10); ctx.fill();
      const pin = 18 * up;
      neonStroke(ctx, pal, 2.1, 1, c => {
        c.roundRect(-34, -34, 68, 68, 10);
        for (const off of [-16, 0, 16]) {
          c.moveTo(off, -34); c.lineTo(off, -34 - pin);
          c.moveTo(off, 34); c.lineTo(off, 34 + pin);
          c.moveTo(-34, off); c.lineTo(-34 - pin, off);
          c.moveTo(34, off); c.lineTo(34 + pin, off);
        }
      });
      neonStroke(ctx, pal, 3.4, up, c => { c.ellipse(0, 0, 15, 11, 0, 0, Math.PI * 2); });
    } else {
      neonStroke(ctx, pal, 2.2, 1, c => {
        c.arc(0, 0, 42, 0, Math.PI * 2);
        c.moveTo(-54, 0); c.lineTo(-42, 0);
        c.moveTo(42, 0); c.lineTo(54, 0);
        c.moveTo(0, -54); c.lineTo(0, -42);
        c.moveTo(0, 42); c.lineTo(0, 54);
      });
      neonStroke(ctx, pal, 3.6, up, c => { c.ellipse(0, 0, 16, 11, 0, 0, Math.PI * 2); });
    }
    ctx.restore();
  }

  function morphTo(tab) {
    if (REDUCED_MOTION()) return;
    const mc = document.getElementById('ultrat-morph');
    if (!mc) return;
    cancelAnimationFrame(morphRaf);

    const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    const W = window.innerWidth;
    const H = window.innerHeight;
    mc.width = Math.round(W * dpr);
    mc.height = Math.round(H * dpr);
    mc.style.width = W + 'px';
    mc.style.height = H + 'px';
    mc.hidden = false;

    const ctx = mc.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const pal = activePalette();
    playTone('morph');

    const LABELS = {
      chat: 'ULTRA-T // INTEGRAÇÃO CHAT',
      market: 'ULTRA-T // MÓDULO MARKET',
      tunnel: 'ULTRA-T // ROTA & TÚNEL',
      agents: 'ULTRA-T // NÚCLEO AGENTS',
      more: 'ULTRA-T // MATRIZ SISTEMA',
      home: 'ULTRA-T // NÚCLEO HOME',
    };
    const label = LABELS[tab] || 'ULTRA-T // SYNC';
    const startTs = performance.now();
    const DUR = 460;
    const cx = W * 0.5;
    const cy = H * 0.46;

    const conduits = [[-1, -0.7], [1, -0.7], [-1, 0.7], [1, 0.7], [0, -1], [0, 1]];

    function step(now) {
      const p = clamp((now - startTs) / DUR, 0, 1);
      ctx.clearRect(0, 0, W, H);

      const veil = p < 0.22 ? p / 0.22 : (p > 0.72 ? (1 - p) / 0.28 : 1);
      ctx.fillStyle = `rgba(0, 0, 0, ${(0.82 * veil).toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);

      const up = easeOutCubic(clamp((p - 0.14) / 0.58, 0, 1));

      if (p < 0.74) {
        const ca = veil * (1 - clamp((p - 0.45) / 0.29, 0, 1));
        for (const [dx, dy] of conduits) {
          const sx = cx + dx * W * 0.45;
          const sy = cy + dy * H * 0.36;
          const ex = lerp(sx, cx, easeOutCubic(clamp(p * 2.2, 0, 1)));
          const ey = lerp(sy, cy, easeOutCubic(clamp(p * 2.2, 0, 1)));
          neonStroke(ctx, pal, 2.0, ca, c => {
            c.moveTo(sx, sy);
            c.lineTo(cx + dx * 48, sy);
            c.lineTo(ex, ey);
          });
        }
      }

      ctx.save();
      ctx.globalAlpha = veil;
      drawTechSilhouette(ctx, tab, cx, cy, up, pal);

      if (p > 0.34) {
        const sp = (p - 0.34) / 0.66;
        neonStroke(ctx, pal, 2.2 * (1 - sp) + 0.6, (1 - sp) * 0.85, c => {
          c.arc(cx, cy, lerp(36, Math.min(W, H) * 0.42, easeOutCubic(sp)), 0, Math.PI * 2);
        });
      }

      ctx.font = '700 10.5px "JetBrains Mono", ui-monospace, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = pal.bright;
      ctx.fillText(label, cx, cy + 92);
      ctx.restore();

      if (p < 1) {
        morphRaf = requestAnimationFrame(step);
      } else {
        mc.hidden = true;
        ctx.clearRect(0, 0, W, H);
      }
    }
    morphRaf = requestAnimationFrame(step);
  }

  window.ultrat = { setState, react, say, setColor, setEvil, setBusy, morphTo, playTone };

  function init() {
    const pet = document.getElementById('pet');
    if (pet) {
      pet.innerHTML = ULTRA_T_SVG;
      pet.addEventListener('click', () => {
        pet.classList.remove('is-beaming');
        void pet.offsetWidth;
        pet.classList.add('is-beaming');
        setTimeout(() => pet.classList.remove('is-beaming'), 420);
        playTone('upgrade');
        const lines = [
          'Circuitos integrados.',
          'Upgrade sincronizado.',
          'Sistema pronto.',
          'Energia verde em 100%.',
        ];
        say(lines[Math.floor(Math.random() * lines.length)], { force: true });
      });
    }

    const pick = document.getElementById('pet-color');
    if (pick) {
      try {
        const saved = localStorage.getItem('openzaz.ultrat.color');
        if (saved && PALETTES[saved]) { st.color = saved; pick.value = saved; }
      } catch {}
      pick.addEventListener('change', () => setColor(pick.value));
    }

    applyVisualVars();
    scheduleBlink();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
