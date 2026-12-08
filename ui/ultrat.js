/* openzaz/ui/ultrat.js — Authentic 2D Ben 10 Ultra-T + GSAP Timelines & Emil Kowalski Motion Craft */
(() => {
  'use strict';

  const PALETTES = {
    green:  { main: '#00ff62', bright: '#ccffe0', glow: 'rgba(0,255,98,0.28)' },
    purple: { main: '#b967ff', bright: '#efd9ff', glow: 'rgba(185,103,255,0.28)' },
    cyan:   { main: '#00e5ff', bright: '#d4fbff', glow: 'rgba(0,229,255,0.28)' },
    red:    { main: '#ff2a4d', bright: '#ffd1da', glow: 'rgba(255,42,77,0.30)' },
    gold:   { main: '#ffc82e', bright: '#fff2c4', glow: 'rgba(255,200,46,0.28)' },
  };
  const PLAIN = { main: '#3c4a42', bright: '#6b7d72', glow: 'rgba(0,0,0,0)' };

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeOutCubic = t => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  const easeInOut = t => {
    const x = clamp(t, 0, 1);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  };
  const REDUCED_MOTION = () => {
    try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
  };
  const hasGsap = () => typeof window.gsap !== 'undefined';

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
        osc.frequency.exponentialRampToValueAtTime(760, now + 0.15);
        gain.gain.setValueAtTime(0.024, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
        osc.start(now);
        osc.stop(now + 0.21);
      } else if (kind === 'jump') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(290, now);
        osc.frequency.exponentialRampToValueAtTime(860, now + 0.11);
        gain.gain.setValueAtTime(0.02, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);
        osc.start(now);
        osc.stop(now + 0.14);
      } else if (kind === 'error') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.exponentialRampToValueAtTime(115, now + 0.15);
        gain.gain.setValueAtTime(0.022, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.17);
        osc.start(now);
        osc.stop(now + 0.18);
      } else {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.exponentialRampToValueAtTime(780, now + 0.08);
        gain.gain.setValueAtTime(0.018, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
        osc.start(now);
        osc.stop(now + 0.12);
      }
    } catch {}
  }

  /* ============================================================================
     1. AUTHENTIC 2D BEN 10 CLASSIC ULTRA-T (GALVANIC MECHAMORPH) ILLUSTRATION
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
        <stop offset="0%" stop-color="var(--ut-main, #00ff62)" stop-opacity="0.20"/>
        <stop offset="55%" stop-color="var(--ut-main, #00ff62)" stop-opacity="0.04"/>
        <stop offset="100%" stop-color="var(--ut-main, #00ff62)" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="ut-pad-glow" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="var(--ut-main, #00ff62)" stop-opacity="0.32"/>
        <stop offset="100%" stop-color="var(--ut-main, #00ff62)" stop-opacity="0"/>
      </radialGradient>
    </defs>

    <ellipse cx="130" cy="135" rx="112" ry="125" fill="url(#ut-aura)"/>

    <g class="ut-plinth">
      <ellipse cx="130" cy="285" rx="76" ry="14" fill="url(#ut-pad-glow)"/>
      <ellipse cx="130" cy="285" rx="64" ry="10" fill="none" stroke="var(--ut-main, #00ff62)" stroke-width="1.3" stroke-opacity="0.7"/>
      <ellipse cx="130" cy="285" rx="44" ry="6.2" fill="none" stroke="var(--ut-main, #00ff62)" stroke-width="1" stroke-dasharray="10 7" stroke-opacity="0.5"/>
      <path d="M68 285 L44 285 L34 297 L10 297 M192 285 L216 285 L226 297 L250 297 M130 295 L130 309" fill="none" stroke="var(--ut-main, #00ff62)" stroke-width="1.3" stroke-opacity="0.55"/>
      <circle cx="34" cy="297" r="2.2" fill="var(--ut-main, #00ff62)"/>
      <circle cx="226" cy="297" r="2.2" fill="var(--ut-main, #00ff62)"/>
    </g>

    <g class="ut-motes">
      <circle class="ut-mote m1" cx="44" cy="112" r="2.1"/>
      <circle class="ut-mote m2" cx="216" cy="96" r="1.8"/>
      <circle class="ut-mote m3" cx="54" cy="214" r="1.7"/>
      <circle class="ut-mote m4" cx="208" cy="204" r="2.2"/>
    </g>

    <g class="ut-rig">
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

      <g class="ut-arm ut-arm-l">
        <path d="M89 96 C66 101 56 122 52 152 C49 174 52 192 58 206 L51 221 L59 216 L60 226 L67 215 L73 219 L72 203 C68 184 71 160 77 140 C81 126 88 119 96 117 Z"
              fill="url(#ut-black-body)" stroke="#1b3024" stroke-width="1.1"/>
        <path class="ut-trace" d="M84 103 L69 116 L63 144 L67 166 L61 186 L63 204 M72 132 L57 144 L56 164"/>
        <path class="ut-pulse ut-pulse-d1" d="M84 103 L69 116 L63 144 L67 166 L61 186 L63 204"/>
        <circle class="ut-node" cx="63" cy="204" r="2.1"/>
        <circle class="ut-node" cx="56" cy="164" r="1.7"/>
      </g>

      <g class="ut-arm ut-arm-r">
        <path d="M171 96 C194 101 204 122 208 152 C211 174 208 192 202 206 L209 221 L201 216 L200 226 L193 215 L187 219 L188 203 C192 184 189 160 183 140 C179 126 172 119 164 117 Z"
              fill="url(#ut-black-body)" stroke="#1b3024" stroke-width="1.1"/>
        <path class="ut-trace ut-trace-alt" d="M176 103 L191 116 L197 144 L193 166 L199 186 L197 204 M188 132 L203 144 L204 164"/>
        <path class="ut-pulse ut-pulse-d3" d="M176 103 L191 116 L197 144 L193 166 L199 186 L197 204"/>
        <circle class="ut-node" cx="197" cy="204" r="2.1"/>
        <circle class="ut-node" cx="204" cy="164" r="1.7"/>
      </g>

      <g class="ut-torso-head">
        <path d="M130 22 C158 22 167 40 163 63 C160 76 155 83 176 94 C182 108 175 135 162 158 C157 169 158 180 153 190 C140 198 120 198 107 190 C102 180 103 169 98 158 C85 135 78 108 84 94 C105 83 100 76 97 63 C93 40 102 22 130 22 Z"
              fill="url(#ut-black-body)" stroke="#244030" stroke-width="1.25"/>
        <path d="M130 23 C156 23 165 40 161 62 C158 74 153 81 171 91 C146 86 114 86 89 91 C107 81 102 74 99 62 C95 40 104 23 130 23 Z"
              fill="url(#ut-head-sheen)"/>

        <path d="M130 82 C148 82 158 92 159 107 C160 126 151 143 148 161 C146 174 142 184 130 193 C118 184 114 174 112 161 C109 143 100 126 101 107 C102 92 112 82 130 82 Z"
              fill="url(#ut-white-chest)"/>
        <path class="ut-chest-trim" d="M130 82 C148 82 158 92 159 107 C160 126 151 143 148 161 C146 174 142 184 130 193 C118 184 114 174 112 161 C109 143 100 126 101 107 C102 92 112 82 130 82 Z"
              fill="none" stroke="var(--ut-main, #00ff62)" stroke-width="2.1"/>
        <path d="M111 126 Q130 133 149 126 M116 148 Q130 153 144 148" fill="none" stroke="rgba(6,38,18,0.16)" stroke-width="1.2" stroke-linecap="round"/>

        <g class="ut-emblem" transform="translate(130, 113)">
          <circle r="13.5" fill="#0b120e" stroke="#314439" stroke-width="1.8"/>
          <circle r="11" fill="none" stroke="var(--ut-main, #00ff62)" stroke-width="1.9"/>
          <polygon points="-7.2,-6.8 7.2,-6.8 0,0" fill="var(--ut-main, #00ff62)" class="ut-emblem-core"/>
          <polygon points="-7.2,6.8 7.2,6.8 0,0" fill="var(--ut-main, #00ff62)" class="ut-emblem-core"/>
          <circle r="2.1" fill="var(--ut-bright, #ccffe0)"/>
        </g>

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

        <g class="ut-eye-wrap" transform="translate(130, 56)">
          <ellipse cx="0" cy="0" rx="23" ry="18" fill="var(--ut-main, #00ff62)" fill-opacity="0.16"/>
          <g class="ut-eye-blink">
            <ellipse cx="0" cy="0" rx="16.5" ry="12.5" fill="#010302"/>
            <ellipse cx="0" cy="0" rx="14.5" ry="10.8" fill="none" stroke="var(--ut-main, #00ff62)" stroke-width="5.2"/>
            <ellipse cx="0" cy="0" rx="14.5" ry="10.8" fill="none" stroke="var(--ut-bright, #ccffe0)" stroke-width="1.6"/>
            <ellipse cx="0" cy="0" rx="8.8" ry="6.2" fill="#020603"/>
            <ellipse cx="0" cy="0" rx="5.2" ry="3.5" fill="none" stroke="var(--ut-main, #00ff62)" stroke-width="1" stroke-opacity="0.5"/>
          </g>
          <g class="ut-eye-reticle">
            <circle r="19.5" fill="none" stroke="var(--ut-bright, #ccffe0)" stroke-width="1.3" stroke-dasharray="10 14"/>
          </g>
          <line class="ut-optic-beam" x1="0" y1="0" x2="0" y2="-62" stroke="var(--ut-main, #00ff62)" stroke-width="4" stroke-linecap="round"/>
        </g>
      </g>
    </g>
  </svg>`;

  /* ============================================================================
     2. STATE CONTROLLER + GSAP ONE-SHOT REACTIONS
     ============================================================================ */
  const st = { mode: 'READY', color: 'green', evil: false, modeTimer: 0, blinkTimer: 0, bubbleTimer: 0 };
  let reactionTl = null;
  let pageInTween = null;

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
      rail.classList.toggle('active', st.mode === 'THINKING' || st.mode === 'EXECUTING');
      rail.classList.toggle('error', st.mode === 'ERROR');
    }
  }

  function playStateReaction(mode) {
    if (REDUCED_MOTION() || !hasGsap()) return;
    if (reactionTl) { reactionTl.kill(); reactionTl = null; }
    const rig = document.querySelector('#pet .ut-rig');
    const emblem = document.querySelector('#pet .ut-emblem');
    if (!rig) return;

    if (mode === 'SUCCESS' && emblem) {
      reactionTl = window.gsap.timeline({ defaults: { ease: 'power3.out' } });
      reactionTl
        .to(rig, { y: -4, duration: 0.14 })
        .to(emblem, { scale: 1.16, transformOrigin: '50% 50%', duration: 0.14 }, '<')
        .to(rig, { y: 0, duration: 0.24, clearProps: 'transform' })
        .to(emblem, { scale: 1, duration: 0.22, clearProps: 'transform' }, '<');
    } else if (mode === 'ERROR') {
      reactionTl = window.gsap.timeline();
      reactionTl
        .to(rig, { x: -4, duration: 0.055 })
        .to(rig, { x: 4, duration: 0.055 })
        .to(rig, { x: -2, duration: 0.055 })
        .to(rig, { x: 0, duration: 0.08, clearProps: 'transform' });
    }
  }

  function setState(modeName, opts = {}) {
    const up = String(modeName || 'READY').toUpperCase();
    const valid = ['READY', 'THINKING', 'EXECUTING', 'SUCCESS', 'ERROR'].includes(up) ? up : 'READY';
    clearTimeout(st.modeTimer);
    st.mode = valid;
    applyVisualVars();
    playStateReaction(valid);
    if (valid === 'SUCCESS') {
      if (opts.sound !== false) playTone('upgrade');
      st.modeTimer = setTimeout(() => { st.mode = 'READY'; applyVisualVars(); }, opts.duration || 1400);
    } else if (valid === 'ERROR') {
      if (opts.sound !== false) playTone('error');
      st.modeTimer = setTimeout(() => { st.mode = 'READY'; applyVisualVars(); }, opts.duration || 2600);
    }
  }

  function react(mood = 'happy') {
    const map = {
      idle: 'READY', ready: 'READY', thinking: 'THINKING', executing: 'EXECUTING',
      happy: 'SUCCESS', wink: 'SUCCESS', success: 'SUCCESS', alert: 'ERROR', error: 'ERROR',
    };
    setState(map[String(mood).toLowerCase()] || 'READY', { sound: false });
  }

  function say(text, opts = {}) {
    if (!text) return;
    try { if (!opts.force && localStorage.getItem('openzaz.ultrat.reduced') === '1') return; } catch {}
    if (opts.mood) react(opts.mood);
    if (opts.sound) playTone(opts.sound);
    const el = document.getElementById('ultrat-bubble');
    if (!el) return;
    el.hidden = false;
    el.textContent = String(text);
    if (!REDUCED_MOTION() && hasGsap()) {
      window.gsap.fromTo(el, { y: 6, opacity: 0, scale: 0.96 }, { y: 0, opacity: 1, scale: 1, duration: 0.22, ease: 'power3.out', overwrite: 'auto', clearProps: 'transform,opacity' });
    }
    clearTimeout(st.bubbleTimer);
    st.bubbleTimer = setTimeout(() => { el.hidden = true; }, 3600);
  }

  function setColor(color) {
    if (!PALETTES[color]) return;
    st.color = color;
    try { localStorage.setItem('openzaz.ultrat.color', color); } catch {}
    applyVisualVars();
    playTone('chirp');
  }

  function setEvil(on) { st.evil = Boolean(on); applyVisualVars(); }

  function setBusy(on, executing = false) {
    if (!on) setState('READY');
    else setState(executing ? 'EXECUTING' : 'THINKING');
  }

  function scheduleBlink() {
    clearTimeout(st.blinkTimer);
    if (REDUCED_MOTION()) return;
    st.blinkTimer = setTimeout(() => {
      if (!document.hidden) {
        const stage = document.getElementById('pet');
        if (stage) {
          stage.classList.add('is-blinking');
          setTimeout(() => stage.classList.remove('is-blinking'), 150);
        }
      }
      scheduleBlink();
    }, 3600 + Math.random() * 3600);
  }

  /* ============================================================================
     3. GSAP STAGGERED PAGE ENTRANCE (Emil Kowalski timing: 260ms, power3.out)
     ============================================================================ */
  function animatePageIn(pageEl) {
    if (!pageEl || REDUCED_MOTION() || !hasGsap()) return;
    if (pageInTween) { pageInTween.kill(); pageInTween = null; }
    const children = Array.from(pageEl.children).filter(el => !el.hidden).slice(0, 6);
    if (!children.length) return;
    pageInTween = window.gsap.fromTo(
      children,
      { y: 12, opacity: 0, scale: 0.985 },
      { y: 0, opacity: 1, scale: 1, duration: 0.28, stagger: 0.035, ease: 'power3.out', overwrite: 'auto', clearProps: 'transform,opacity' }
    );
  }

  /* ============================================================================
     4. GSAP-ORCHESTRATED ULTRA-T JUMP, PULL & TECH-MERGE TRANSITION
     Interruptible gsap.timeline(): crouch -> tether pull -> leap arc -> splat
     & circuit integration -> green ring eye opens inside upgraded object!
     ============================================================================ */
  function neonStroke(ctx, pal, width, alpha, trace) {
    if (alpha <= 0.01) return;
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

  function drawUpgradeEye(ctx, x, y, rx, ry, pal, alpha) {
    if (alpha <= 0.01 || rx < 1) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.fillStyle = '#010402';
    ctx.beginPath();
    ctx.ellipse(0, 0, rx * 1.12, ry * 1.12, 0, 0, Math.PI * 2);
    ctx.fill();
    neonStroke(ctx, pal, Math.max(2.2, rx * 0.34), alpha, c => {
      c.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    });
    ctx.strokeStyle = pal.bright;
    ctx.lineWidth = Math.max(1, rx * 0.11);
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#020603';
    ctx.beginPath();
    ctx.ellipse(0, 0, rx * 0.56, ry * 0.56, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawJumpingUltraT(ctx, x, y, size, sx, sy, rot, pal, alpha) {
    if (alpha <= 0.01) return;
    const sc = size / 120;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(sx * sc, sy * sc);
    ctx.globalAlpha = alpha;

    ctx.fillStyle = '#050a07';
    ctx.beginPath();
    ctx.moveTo(-14, -40); ctx.quadraticCurveTo(-22, -16, -18, 0); ctx.lineTo(-6, -2); ctx.lineTo(-4, -36); ctx.closePath();
    ctx.moveTo(14, -40); ctx.quadraticCurveTo(22, -16, 18, 0); ctx.lineTo(6, -2); ctx.lineTo(4, -36); ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(-22, -82); ctx.quadraticCurveTo(-40, -76, -42, -52); ctx.lineTo(-30, -48); ctx.quadraticCurveTo(-28, -66, -16, -68); ctx.closePath();
    ctx.moveTo(22, -82); ctx.quadraticCurveTo(40, -76, 42, -52); ctx.lineTo(30, -48); ctx.quadraticCurveTo(28, -66, 16, -68); ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(0, -118);
    ctx.bezierCurveTo(18, -118, 22, -104, 19, -92);
    ctx.bezierCurveTo(17, -84, 28, -80, 25, -66);
    ctx.bezierCurveTo(22, -52, 16, -44, 14, -36);
    ctx.quadraticCurveTo(0, -30, -14, -36);
    ctx.bezierCurveTo(-16, -44, -22, -52, -25, -66);
    ctx.bezierCurveTo(-28, -80, -17, -84, -19, -92);
    ctx.bezierCurveTo(-22, -104, -18, -118, 0, -118);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#edf6f0';
    ctx.beginPath();
    ctx.moveTo(0, -86);
    ctx.bezierCurveTo(14, -86, 17, -76, 14, -60);
    ctx.bezierCurveTo(12, -48, 8, -40, 0, -35);
    ctx.bezierCurveTo(-8, -40, -12, -48, -14, -60);
    ctx.bezierCurveTo(-17, -76, -14, -86, 0, -86);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#07100a';
    ctx.beginPath(); ctx.arc(0, -68, 6.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = pal.main;
    ctx.beginPath();
    ctx.moveTo(-3.5, -71); ctx.lineTo(3.5, -71); ctx.lineTo(0, -68);
    ctx.moveTo(-3.5, -65); ctx.lineTo(3.5, -65); ctx.lineTo(0, -68);
    ctx.fill();

    neonStroke(ctx, pal, 1.5, alpha, c => {
      c.moveTo(-14, -84); c.lineTo(-26, -74); c.lineTo(-34, -54);
      c.moveTo(14, -84); c.lineTo(26, -74); c.lineTo(34, -54);
      c.moveTo(-12, -38); c.lineTo(-14, -6);
      c.moveTo(12, -38); c.lineTo(14, -6);
      c.moveTo(-12, -114); c.lineTo(-12, -96);
      c.moveTo(12, -114); c.lineTo(12, -96);
    });

    drawUpgradeEye(ctx, 0, -101, 9.5, 7, pal, alpha);
    ctx.restore();
  }

  function drawGelSplash(ctx, cx, cy, r, pal, t, alpha) {
    if (r < 2 || alpha <= 0.01) return;
    const trace = c => {
      for (let i = 0; i <= 40; i++) {
        const a = (i / 40) * Math.PI * 2;
        const wob = 1 + 0.15 * Math.sin(a * 7 + t * 20) + 0.08 * Math.cos(a * 4 - t * 13);
        const px = cx + Math.cos(a) * r * wob;
        const py = cy + Math.sin(a) * r * wob * 0.72;
        if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
      }
      c.closePath();
    };
    ctx.save();
    ctx.globalAlpha = alpha * 0.92;
    ctx.fillStyle = '#040906';
    ctx.beginPath();
    trace(ctx);
    ctx.fill();
    ctx.restore();
    neonStroke(ctx, pal, 2.0, alpha, trace);
  }

  function drawTech(ctx, tab, cx, cy, up, pal, a) {
    const sc = lerp(0.92, 1.05, up);
    let eye = { x: 0, y: 0, rx: 16, ry: 11.5 };
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(sc, sc);
    ctx.globalAlpha = a;
    ctx.fillStyle = '#050b07';

    if (tab === 'chat') {
      ctx.beginPath(); ctx.roundRect(-44, -58, 88, 116, 13); ctx.fill();
      neonStroke(ctx, pal, 2.2, a, c => {
        c.roundRect(-44, -58, 88, 116, 13);
        c.moveTo(-24, 22); c.lineTo(24, 22);
        c.moveTo(-24, 34); c.lineTo(12, 34);
      });
      neonStroke(ctx, pal, 1.9, a * up, c => {
        c.moveTo(-44, -26); c.lineTo(-44 - 20 * up, -16); c.lineTo(-44 - 16 * up, 22); c.lineTo(-44, 30);
        c.moveTo(44, -26); c.lineTo(44 + 20 * up, -16); c.lineTo(44 + 16 * up, 22); c.lineTo(44, 30);
      });
      eye = { x: 0, y: -15, rx: 17, ry: 12 };
    } else if (tab === 'market') {
      const s = 46;
      const lift = 18 * up;
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.15); ctx.lineTo(s, -s * 0.52); ctx.lineTo(s, s * 0.45);
      ctx.lineTo(0, s * 0.85); ctx.lineTo(-s, s * 0.45); ctx.lineTo(-s, -s * 0.52);
      ctx.closePath(); ctx.fill();
      neonStroke(ctx, pal, 2.2, a, c => {
        c.moveTo(-s, -s * 0.52); c.lineTo(0, -s * 0.15); c.lineTo(s, -s * 0.52);
        c.lineTo(s, s * 0.45); c.lineTo(0, s * 0.85); c.lineTo(-s, s * 0.45); c.closePath();
        c.moveTo(0, -s * 0.15); c.lineTo(0, s * 0.85);
        c.moveTo(0, -s * 0.92 - lift); c.lineTo(s, -s * 0.52 - lift);
        c.lineTo(0, -s * 0.12 - lift); c.lineTo(-s, -s * 0.52 - lift); c.closePath();
      });
      eye = { x: 0, y: -s * 0.34 - lift * 0.25, rx: 16, ry: 11 };
    } else if (tab === 'tunnel') {
      neonStroke(ctx, pal, 2.3, a, c => {
        c.moveTo(0, -56); c.lineTo(32, 46); c.lineTo(-32, 46); c.closePath();
        c.moveTo(-14, 0); c.lineTo(14, 0);
        c.moveTo(-23, 24); c.lineTo(23, 24);
      });
      for (let i = 1; i <= 2; i++) {
        neonStroke(ctx, pal, 1.8, a * (1 - i * 0.25) * up, c => { c.arc(0, -56, 14 + i * 22 * up, 0, Math.PI * 2); });
      }
      eye = { x: 0, y: 12, rx: 13, ry: 9 };
    } else if (tab === 'agents') {
      ctx.beginPath(); ctx.roundRect(-36, -36, 72, 72, 10); ctx.fill();
      const pin = 6 + 16 * up;
      neonStroke(ctx, pal, 2.1, a, c => {
        c.roundRect(-36, -36, 72, 72, 10);
        for (const off of [-17, 0, 17]) {
          c.moveTo(off, -36); c.lineTo(off, -36 - pin);
          c.moveTo(off, 36); c.lineTo(off, 36 + pin);
          c.moveTo(-36, off); c.lineTo(-36 - pin, off);
          c.moveTo(36, off); c.lineTo(36 + pin, off);
        }
      });
      eye = { x: 0, y: 0, rx: 16, ry: 11.5 };
    } else {
      ctx.beginPath(); ctx.arc(0, 0, 44, 0, Math.PI * 2); ctx.fill();
      neonStroke(ctx, pal, 2.2, a, c => {
        c.arc(0, 0, 44, 0, Math.PI * 2);
        c.moveTo(-58, 0); c.lineTo(-44, 0);
        c.moveTo(44, 0); c.lineTo(58, 0);
        c.moveTo(0, -58); c.lineTo(0, -44);
        c.moveTo(0, 44); c.lineTo(0, 58);
      });
      eye = { x: 0, y: 0, rx: 17, ry: 12 };
    }
    ctx.restore();
    return { x: cx + eye.x * sc, y: cy + eye.y * sc, rx: eye.rx * sc, ry: eye.ry * sc };
  }

  let activeMorphTl = null;
  let morphCleanup = null;

  function originPoint(W, H) {
    const pet = document.getElementById('pet');
    if (pet) {
      const r = pet.getBoundingClientRect();
      if (r.width > 0 && r.bottom > 40 && r.top < H - 40) {
        return { x: r.left + r.width / 2, y: r.top + r.height * 0.88, size: clamp(r.height * 0.68, 86, 174), fromHero: true };
      }
    }
    const b = document.querySelector('.dock button[aria-current="page"]');
    if (b) {
      const r = b.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + 8, size: 52, fromHero: false };
    }
    return { x: W * 0.2, y: H * 0.86, size: 60, fromHero: false };
  }

  function morphTo(tab, onSwap) {
    if (REDUCED_MOTION() || !hasGsap()) {
      if (onSwap) onSwap();
      return;
    }
    const mc = document.getElementById('ultrat-morph');
    if (!mc) {
      if (onSwap) onSwap();
      return;
    }
    if (activeMorphTl) { activeMorphTl.kill(); activeMorphTl = null; }
    if (morphCleanup) morphCleanup();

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

    const o = originPoint(W, H);
    const pet = document.getElementById('pet');
    if (o.fromHero && pet) pet.classList.add('is-away');
    morphCleanup = () => {
      if (pet) pet.classList.remove('is-away');
      mc.hidden = true;
      ctx.clearRect(0, 0, W, H);
      morphCleanup = null;
    };

    const cx = W * 0.5;
    const cy = H * 0.45;
    const landX = cx;
    const landY = cy - 10;
    const landSize = 68;
    const arcH = Math.min(H * 0.23, 185) + Math.max(0, o.y - landY) * 0.13;

    const LABELS = {
      chat: 'ULTRA-T // INTEGRANDO CHAT',
      market: 'ULTRA-T // APRIMORANDO MARKET',
      tunnel: 'ULTRA-T // FUSÃO NO TÚNEL',
      agents: 'ULTRA-T // NÚCLEO AGENTS',
      more: 'ULTRA-T // MATRIZ SISTEMA',
      home: 'ULTRA-T // RETORNANDO',
    };
    const label = LABELS[tab] || 'ULTRA-T // INTEGRANDO';

    const T_CROUCH = 0.16;
    const T_LAND = 0.47;
    const T_MERGE = 0.68;
    const trail = [];
    let jumped = false;
    let merged = false;
    let swapped = false;
    const proxy = { p: 0 };

    function render() {
      const p = proxy.p;
      const t = p * 0.64;
      ctx.clearRect(0, 0, W, H);

      const veil = p < 0.14 ? p / 0.14 : (p > 0.82 ? (1 - p) / 0.18 : 1);
      ctx.fillStyle = `rgba(0, 0, 0, ${(0.82 * veil).toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);

      const up = easeOutCubic((p - T_LAND) / (1 - T_LAND - 0.12));
      const plainA = veil * clamp(p / 0.18, 0, 1) * (1 - up);
      drawTech(ctx, tab, cx, cy, 0, PLAIN, plainA * 0.92);
      const eyeAnchor = drawTech(ctx, tab, cx, cy, up, pal, veil * up);

      if (p < T_CROUCH) {
        const k = easeOutCubic(p / T_CROUCH);
        drawJumpingUltraT(ctx, o.x, o.y, o.size, 1 + 0.18 * k, 1 - 0.24 * k, 0, pal, veil);
        if (k > 0.32) {
          const pull = (k - 0.32) / 0.68;
          neonStroke(ctx, pal, 2.0, veil * pull * 0.82, c => {
            c.moveTo(o.x, o.y - o.size * 0.55);
            c.lineTo(lerp(o.x, cx, pull), lerp(o.y - o.size * 0.55, cy, pull));
          });
        }
      } else if (p < T_LAND) {
        if (!jumped) { jumped = true; playTone('jump'); }
        const k = (p - T_CROUCH) / (T_LAND - T_CROUCH);
        const e = easeInOut(k);
        const x = lerp(o.x, landX, e);
        const y = lerp(o.y, landY, e) - arcH * 4 * k * (1 - k);
        const size = lerp(o.size, landSize, e);
        const stretch = 1 + 0.34 * Math.sin(Math.PI * Math.min(1, k * 1.35));
        const dx = landX - o.x;
        const rot = clamp(dx / W, -0.5, 0.5) * 0.62 * (1 - k * 1.8);

        neonStroke(ctx, pal, 2.2 * (1 - k * 0.5), veil * (1 - k * 0.6), c => {
          c.moveTo(x, y - size * 0.52);
          c.lineTo(cx, cy);
        });

        trail.push([x, y - size * 0.52]);
        if (trail.length > 10) trail.shift();
        for (let i = 0; i < trail.length; i++) {
          ctx.globalAlpha = (i / trail.length) * 0.58 * veil;
          ctx.fillStyle = i % 2 ? pal.bright : pal.main;
          ctx.beginPath();
          ctx.arc(trail[i][0], trail[i][1], 1.2 + i * 0.24, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
        drawJumpingUltraT(ctx, x, y, size, 1 / Math.sqrt(stretch), stretch, rot, pal, veil);
      } else if (p < T_MERGE) {
        if (!merged) {
          merged = true;
          playTone('upgrade');
          if (!swapped && onSwap) { swapped = true; onSwap(); }
        }
        const k = (p - T_LAND) / (T_MERGE - T_LAND);
        drawGelSplash(ctx, cx, cy, lerp(22, 82, easeOutCubic(k)), pal, t, veil * (1 - k * 0.85));
        drawJumpingUltraT(ctx, landX, landY + 12 * k, landSize, lerp(1.3, 2.35, k), lerp(0.6, 0.08, k), 0, pal, veil * (1 - k));
        const reach = lerp(0, 128, easeOutCubic(k));
        neonStroke(ctx, pal, 1.8, veil * (1 - k * 0.35), c => {
          for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
            c.moveTo(cx, cy);
            c.lineTo(cx + dx * reach * 0.55, cy);
            c.lineTo(cx + dx * reach * 0.55, cy + dy * reach * 0.6);
          }
        });
      } else {
        const k = easeOutCubic((p - T_MERGE) / 0.22);
        const blink = p > 0.80 && p < 0.84 ? 0.14 : 1;
        drawUpgradeEye(ctx, eyeAnchor.x, eyeAnchor.y, eyeAnchor.rx * lerp(0.38, 1, k), eyeAnchor.ry * lerp(0.38, 1, k) * blink, pal, veil * k);
        const sp = (p - T_MERGE) / (1 - T_MERGE);
        neonStroke(ctx, pal, 2.2 * (1 - sp) + 0.5, veil * (1 - sp) * 0.85, c => {
          c.arc(cx, cy, lerp(42, Math.min(W, H) * 0.42, easeOutCubic(sp)), 0, Math.PI * 2);
        });
      }

      if (p > 0.50) {
        ctx.save();
        ctx.globalAlpha = veil * clamp((p - 0.50) / 0.15, 0, 1);
        ctx.font = '700 10.5px "JetBrains Mono", ui-monospace, Menlo, monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = pal.bright;
        ctx.fillText(label, cx, cy + 96);
        ctx.restore();
      }
    }

    activeMorphTl = window.gsap.timeline({
      onUpdate: render,
      onComplete: () => {
        if (!swapped && onSwap) { swapped = true; onSwap(); }
        if (morphCleanup) morphCleanup();
        activeMorphTl = null;
        const activePage = document.querySelector(`.page[data-page="${tab}"]`);
        if (activePage) animatePageIn(activePage);
      },
    });
    activeMorphTl.to(proxy, { p: 1, duration: 0.64, ease: 'none' });
  }

  /* ============================================================================
     5. BOOT ENTRANCE TIMELINE & TAP INTERACTION
     ============================================================================ */
  function playIntro() {
    if (REDUCED_MOTION() || !hasGsap()) return;
    const tl = window.gsap.timeline({ defaults: { ease: 'power3.out' } });
    tl.from('#pet .ut-rig', { y: 12, scale: 0.96, opacity: 0, transformOrigin: '50% 60%', duration: 0.38, clearProps: 'transform,opacity' })
      .from('#pet .ut-eye-wrap', { scale: 0.86, opacity: 0, transformOrigin: '50% 50%', duration: 0.24, clearProps: 'transform,opacity' }, '-=0.2')
      .from('.page.active > *:not(.hero-core)', { y: 12, opacity: 0, duration: 0.28, stagger: 0.04, clearProps: 'transform,opacity' }, '-=0.18');
  }

  function playTapBeam() {
    playTone('upgrade');
    const lines = [
      'Circuitos integrados.',
      'Pronto pra fundir no próximo módulo.',
      'Upgrade sincronizado.',
      'Energia verde em 100%.',
    ];
    say(lines[Math.floor(Math.random() * lines.length)], { force: true });
    if (REDUCED_MOTION() || !hasGsap()) return;
    const rig = document.querySelector('#pet .ut-rig');
    const beam = document.querySelector('#pet .ut-optic-beam');
    const emblem = document.querySelector('#pet .ut-emblem');
    if (!rig || !beam) return;
    const tl = window.gsap.timeline({ defaults: { ease: 'power3.out' } });
    tl.to(rig, { scaleY: 0.97, y: 2, transformOrigin: '50% 100%', duration: 0.09 })
      .to(rig, { scaleY: 1, y: 0, duration: 0.22, clearProps: 'transform' })
      .fromTo(beam, { opacity: 0.95, scaleY: 0.15, transformOrigin: '50% 100%' }, { opacity: 0, scaleY: 1.1, duration: 0.34, clearProps: 'transform,opacity' }, '<')
      .to(emblem, { scale: 1.14, transformOrigin: '50% 50%', duration: 0.12, yoyo: true, repeat: 1, clearProps: 'transform' }, '<');
  }

  window.ultrat = { setState, react, say, setColor, setEvil, setBusy, morphTo, animatePageIn, playTone };

  function init() {
    const pet = document.getElementById('pet');
    if (pet) {
      pet.innerHTML = ULTRA_T_SVG;
      pet.addEventListener('click', playTapBeam);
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
    playIntro();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
