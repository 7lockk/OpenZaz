/* openzaz/ui/ultrat.js — Full-body Ultra-T + Upgrade Morph Engine [by Zaz] */
const ultrat = (() => {
  'use strict';

  const PALETTES = {
    green:  { main: '#00ff66', glow: 'rgba(0,255,102,0.24)', soft: '#c8ffde' },
    purple: { main: '#b84dff', glow: 'rgba(184,77,255,0.24)', soft: '#ebd1ff' },
    cyan:   { main: '#00e5ff', glow: 'rgba(0,229,255,0.24)', soft: '#ccf8ff' },
    red:    { main: '#ff1e42', glow: 'rgba(255,30,66,0.28)', soft: '#ffc2cc' },
    gold:   { main: '#ffd000', glow: 'rgba(255,208,0,0.24)', soft: '#fff3b8' },
  };

  const MOODS = {
    idle:     ['Online', 0],
    wink:     ['Pronto', 1000],
    happy:    ['Upgraded', 1500],
    thinking: ['Sync…', 1700],
    alert:    ['Erro', 1800],
    dizzy:    ['Glitch', 2100],
  };

  const PET_LINES = ['Ultra-T pronto.', 'Upgrade ativo.', 'Circuitos ok.', 'Manda, Zaz.'];

  const canvas = document.getElementById('ultrat-canvas');
  const morphCanvas = document.getElementById('ultrat-morph');
  const petBtn = document.getElementById('pet');
  const moodEl = document.getElementById('mood');
  const bubbleEl = document.getElementById('ultrat-bubble');
  const colorSel = document.getElementById('pet-color');
  const host = document.querySelector('.companion');

  const ctx = canvas ? canvas.getContext('2d', { alpha: true }) : null;
  const mctx = morphCanvas ? morphCanvas.getContext('2d', { alpha: true }) : null;

  let mood = 'idle';
  let moodUntil = 0;
  let colorKey = 'green';
  let evilMode = false;
  let audioCtx = null;
  let taps = [];
  let bubbleTimer = 0;
  let lastSpeak = 0;
  let nextBlink = performance.now() + 2600;
  let blinkUntil = 0;
  let heroVisible = true;
  let lastFrame = 0;

  // Morph transition state
  let morphActive = false;
  let morphTab = 'market';
  let morphStart = 0;
  const MORPH_MS = 540;

  const isMuted = () => { try { return localStorage.getItem('openzaz.ultrat.muted') === '1'; } catch { return false; } };
  const isReduced = () => { try { return localStorage.getItem('openzaz.ultrat.reduced') === '1'; } catch { return false; } };

  function pal() {
    return evilMode ? PALETTES.red : (PALETTES[colorKey] || PALETTES.green);
  }

  // Zero-shadowBlur crisp neon stroke (20x faster on Android GPU)
  function neonStroke(c, w, p) {
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.strokeStyle = p.glow;
    c.lineWidth = w * 2.7;
    c.stroke();
    c.strokeStyle = p.main;
    c.lineWidth = w;
    c.stroke();
  }

  function traceLine(c, pts, p, w, phase, off) {
    c.beginPath();
    for (let i = 0; i < pts.length; i++) {
      if (i === 0) c.moveTo(pts[i][0], pts[i][1]);
      else c.lineTo(pts[i][0], pts[i][1]);
    }
    neonStroke(c, w, p);
    const segs = pts.length - 1;
    if (segs <= 0) return;
    const t = ((phase + off) % 1 + 1) % 1;
    const s = t * segs;
    const idx = Math.min(segs - 1, Math.floor(s));
    const u = s - idx;
    const px = pts[idx][0] + (pts[idx + 1][0] - pts[idx][0]) * u;
    const py = pts[idx][1] + (pts[idx + 1][1] - pts[idx][1]) * u;
    c.beginPath();
    c.arc(px, py, w * 0.95, 0, Math.PI * 2);
    c.fillStyle = p.soft;
    c.fill();
  }

  // Draw full-body classic Ben 10 Ultra-T (Galvanic Mechamorph)
  function drawFullBody(c, cx, cy, scale, sec, p, mState, blinking) {
    c.save();
    const bob = Math.sin(sec * 2.5) * (mState === 'happy' ? 5 : 2.8);
    const armSwing = Math.sin(sec * 2.5) * 4;
    const wobble = mState === 'dizzy' ? Math.sin(sec * 16) * 0.08 : 0;
    c.translate(cx, cy + bob);
    c.scale(scale, scale);
    c.rotate(wobble);

    // Ground hover ring
    c.beginPath();
    c.ellipse(0, 122, 42, 7, 0, 0, Math.PI * 2);
    c.fillStyle = p.glow;
    c.fill();

    // LEGS (black sleek mechamorph silhouette)
    c.fillStyle = '#050706';
    // Left leg
    c.beginPath();
    c.moveTo(-24, 34);
    c.quadraticCurveTo(-30, 74, -27, 110);
    c.quadraticCurveTo(-26, 118, -36, 119);
    c.lineTo(-10, 119);
    c.quadraticCurveTo(-8, 82, -5, 42);
    c.closePath();
    c.fill();
    neonStroke(c, 2.2, p);

    // Right leg
    c.beginPath();
    c.moveTo(24, 34);
    c.quadraticCurveTo(30, 74, 27, 110);
    c.quadraticCurveTo(26, 118, 36, 119);
    c.lineTo(10, 119);
    c.quadraticCurveTo(8, 82, 5, 42);
    c.closePath();
    c.fill();
    neonStroke(c, 2.2, p);

    // ARMS (fluid athletic stance, raised when happy)
    const happyLift = mState === 'happy' ? -22 : 0;
    // Left arm
    c.beginPath();
    c.moveTo(-34, -28);
    c.bezierCurveTo(-58, -16 + happyLift * 0.4, -64, 16 + happyLift, -52 + armSwing * 0.5, 42 + happyLift);
    c.quadraticCurveTo(-48 + armSwing * 0.5, 50 + happyLift, -40 + armSwing * 0.5, 46 + happyLift);
    c.bezierCurveTo(-46, 20 + happyLift * 0.6, -42, -2 + happyLift * 0.3, -28, -8);
    c.closePath();
    c.fillStyle = '#050706';
    c.fill();
    neonStroke(c, 2.2, p);

    // Right arm
    c.beginPath();
    c.moveTo(34, -28);
    c.bezierCurveTo(58, -16 + happyLift * 0.4, 64, 16 + happyLift, 52 - armSwing * 0.5, 42 + happyLift);
    c.quadraticCurveTo(48 - armSwing * 0.5, 50 + happyLift, 40 - armSwing * 0.5, 46 + happyLift);
    c.bezierCurveTo(46, 20 + happyLift * 0.6, 42, -2 + happyLift * 0.3, 28, -8);
    c.closePath();
    c.fillStyle = '#050706';
    c.fill();
    neonStroke(c, 2.2, p);

    // TORSO (Black outer frame + iconic classic Ultra-T WHITE front chest/stomach!)
    c.beginPath();
    c.moveTo(-36, -30);
    c.quadraticCurveTo(0, -40, 36, -30);
    c.lineTo(25, 38);
    c.quadraticCurveTo(0, 44, -25, 38);
    c.closePath();
    c.fillStyle = '#050706';
    c.fill();
    neonStroke(c, 2.4, p);

    // Classic white chest & belly plate
    c.beginPath();
    c.moveTo(-22, -26);
    c.quadraticCurveTo(0, -32, 22, -26);
    c.lineTo(15, 34);
    c.quadraticCurveTo(0, 39, -15, 34);
    c.closePath();
    c.fillStyle = '#edf5f0';
    c.fill();
    c.strokeStyle = p.main;
    c.lineWidth = 1.6;
    c.stroke();

    // Chest Hex Omnitrix-inspired emblem
    c.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i - Math.PI / 6;
      const hx = Math.cos(a) * 10.5;
      const hy = -6 + Math.sin(a) * 10.5;
      if (i === 0) c.moveTo(hx, hy); else c.lineTo(hx, hy);
    }
    c.closePath();
    c.fillStyle = '#000000';
    c.fill();
    neonStroke(c, 1.8, p);
    c.beginPath();
    c.moveTo(-5, -11); c.lineTo(5, -1);
    c.moveTo(5, -11); c.lineTo(-5, -1);
    c.strokeStyle = p.main;
    c.lineWidth = 2;
    c.stroke();

    // HEAD (Smooth teardrop Galvanic Mechamorph head)
    c.beginPath();
    c.moveTo(0, -110);
    c.bezierCurveTo(32, -110, 42, -84, 38, -56);
    c.bezierCurveTo(35, -38, 22, -30, 0, -28);
    c.bezierCurveTo(-22, -30, -35, -38, -38, -56);
    c.bezierCurveTo(-42, -84, -32, -110, 0, -110);
    c.closePath();
    c.fillStyle = '#040605';
    c.fill();
    neonStroke(c, 2.6, p);

    // LIVE FLOWING CIRCUIT TRACES (head, arms, torso flanks, legs)
    const ph = sec * (mState === 'happy' ? 0.95 : 0.45);
    traceLine(c, [[0, -109], [0, -90]], p, 2.0, ph, 0.0);
    traceLine(c, [[-22, -101], [-13, -88]], p, 1.8, ph, 0.15);
    traceLine(c, [[22, -101], [13, -88]], p, 1.8, ph, 0.15);
    traceLine(c, [[-37, -70], [-25, -70], [-20, -64]], p, 1.8, ph, 0.3);
    traceLine(c, [[37, -70], [25, -70], [20, -64]], p, 1.8, ph, 0.3);
    // Arms circuits
    traceLine(c, [[-34, -22], [-48, -2 + happyLift * 0.3], [-48 + armSwing * 0.3, 34 + happyLift]], p, 1.9, ph, 0.45);
    traceLine(c, [[34, -22], [48, -2 + happyLift * 0.3], [48 - armSwing * 0.3, 34 + happyLift]], p, 1.9, ph, 0.45);
    // Legs circuits
    traceLine(c, [[-18, 42], [-21, 78], [-20, 114]], p, 1.9, ph, 0.65);
    traceLine(c, [[18, 42], [21, 78], [20, 114]], p, 1.9, ph, 0.65);

    // ICONIC CENTRAL OPTIC RING EYE
    const rx = mState === 'happy' ? 21 : 19;
    const ry = blinking ? 2.5 : (mState === 'wink' ? 5.5 : (mState === 'happy' ? 15.5 : 13.5));
    c.save();
    c.translate(0, -68);
    if (mState === 'dizzy') {
      c.beginPath();
      for (let t = 0; t < Math.PI * 4.5; t += 0.25) {
        const r = t * 1.25;
        const sx = Math.cos(t + sec * 10) * r;
        const sy = Math.sin(t + sec * 10) * r * 0.72;
        if (t === 0) c.moveTo(sx, sy); else c.lineTo(sx, sy);
      }
      neonStroke(c, 2.6, p);
    } else {
      c.beginPath();
      c.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      c.fillStyle = '#000000';
      c.fill();
      neonStroke(c, 4.6, p);
      if (ry > 5) {
        c.beginPath();
        c.ellipse(0, 0, rx * 0.54, ry * 0.48, 0, 0, Math.PI * 2);
        c.strokeStyle = p.soft;
        c.lineWidth = 1.2;
        c.stroke();
        c.beginPath();
        c.arc(Math.sin(sec * 1.2) * 2.5, 0, 2.8, 0, Math.PI * 2);
        c.fillStyle = p.main;
        c.fill();
      }
      if (evilMode) {
        c.fillStyle = '#040605';
        c.beginPath();
        c.moveTo(-24, -18); c.lineTo(0, -6); c.lineTo(24, -18);
        c.lineTo(24, -26); c.lineTo(-24, -26); c.closePath();
        c.fill();
        c.beginPath();
        c.moveTo(-21, -15); c.lineTo(0, -6); c.lineTo(21, -15);
        neonStroke(c, 2.0, p);
      }
    }
    c.restore();
    c.restore();
  }

  // Draw target object that Ultra-T merges into & upgrades during tab transition!
  function drawMorphObject(c, kind, cx, cy, r, prog, p) {
    // prog 0..0.45: Ultra-T leaps & melts into liquid nanotech stream toward object
    // prog 0.45..0.82: Nanotech wraps the object, coats it in glowing green circuits & upgrades its shape!
    // prog 0.82..1.0: Energy pulse ring expands and fades cleanly into the tab!
    c.save();
    const wrap = Math.max(0, Math.min(1, (prog - 0.32) / 0.45));
    const upgraded = Math.max(0, Math.min(1, (prog - 0.62) / 0.25));
    const fadeOut = prog > 0.80 ? 1 - (prog - 0.80) / 0.20 : 1;
    c.globalAlpha = Math.max(0, Math.min(1, fadeOut));

    // Dark AMOLED scrim behind morph object
    c.fillStyle = `rgba(0,0,0,${0.72 * fadeOut})`;
    c.fillRect(0, 0, c.canvas.width, c.canvas.height);

    // Phase 1: Ultra-T liquid nanotech swoop into the target box/object
    if (prog < 0.52) {
      const u = prog / 0.52;
      const ease = u * u * (3 - 2 * u);
      const startX = cx - r * 1.65;
      const startY = cy - r * 0.9;
      const curX = startX + (cx - startX) * ease;
      const curY = startY + (cy - startY) * ease;
      const stretchX = 1 + Math.sin(u * Math.PI) * 0.65;
      const stretchY = 1 - Math.sin(u * Math.PI) * 0.35;

      // Liquid nanotech trail ribbons
      for (let k = -1; k <= 1; k++) {
        c.beginPath();
        c.moveTo(startX, startY + k * 14);
        c.quadraticCurveTo((startX + curX) * 0.5, curY + k * 24, curX, curY + k * 8);
        neonStroke(c, 3.2 * (1 - u * 0.5), p);
      }
      // Shrinking diving Ultra-T silhouette
      c.save();
      c.translate(curX, curY);
      c.scale((1 - ease * 0.65) * stretchX, (1 - ease * 0.65) * stretchY);
      drawFullBody(c, 0, 0, 0.55, prog * 4, p, 'happy', false);
      c.restore();
    }

    // Phase 2: Target Object (Box for Market, Relay for Tunnel, Core for Agents, Deck for More)
    c.save();
    c.translate(cx, cy);
    const scalePop = 1 + upgraded * 0.16;
    c.scale(scalePop, scalePop);

    if (kind === 'market') {
      // 3D Isometric Crate/Box -> Upgraded Cyber Market Vault!
      const s = r * 0.72;
      // Top face
      c.beginPath();
      c.moveTo(0, -s); c.lineTo(s, -s * 0.45); c.lineTo(0, s * 0.08); c.lineTo(-s, -s * 0.45);
      c.closePath();
      c.fillStyle = wrap > 0.2 ? '#040a06' : '#181c1a';
      c.fill();
      neonStroke(c, 2.4 + upgraded * 1.4, p);

      // Left face
      c.beginPath();
      c.moveTo(-s, -s * 0.45); c.lineTo(0, s * 0.08); c.lineTo(0, s); c.lineTo(-s, s * 0.48);
      c.closePath();
      c.fillStyle = wrap > 0.2 ? '#020604' : '#101412';
      c.fill();
      neonStroke(c, 2.2 + upgraded * 1.2, p);

      // Right face
      c.beginPath();
      c.moveTo(s, -s * 0.45); c.lineTo(0, s * 0.08); c.lineTo(0, s); c.lineTo(s, s * 0.48);
      c.closePath();
      c.fillStyle = wrap > 0.2 ? '#030805' : '#141816';
      c.fill();
      neonStroke(c, 2.2 + upgraded * 1.2, p);

      // Circuit takeover veins across the crate faces + Ultra-T optic eye on front!
      if (wrap > 0.05) {
        traceLine(c, [[-s * 0.7, -s * 0.1], [-s * 0.35, s * 0.12], [-s * 0.35, s * 0.65]], p, 2.2, prog * 2, 0);
        traceLine(c, [[s * 0.7, -s * 0.1], [s * 0.35, s * 0.12], [s * 0.35, s * 0.65]], p, 2.2, prog * 2, 0.2);
        // Upgraded floating lid energy + optic ring eye on top
        c.beginPath();
        c.ellipse(0, -s * 0.46, s * 0.34 * wrap, s * 0.18 * wrap, 0, 0, Math.PI * 2);
        c.fillStyle = '#000';
        c.fill();
        neonStroke(c, 3.2, p);
      }
      if (upgraded > 0.1) {
        // Upgraded cyber wings/fins pop out of the box!
        c.beginPath();
        c.moveTo(-s, -s * 0.15); c.lineTo(-s - 20 * upgraded, -s * 0.35); c.lineTo(-s - 14 * upgraded, s * 0.2); c.lineTo(-s, s * 0.25);
        c.moveTo(s, -s * 0.15); c.lineTo(s + 20 * upgraded, -s * 0.35); c.lineTo(s + 14 * upgraded, s * 0.2); c.lineTo(s, s * 0.25);
        neonStroke(c, 2.4, p);
      }
    } else if (kind === 'tunnel') {
      // Relay Satellite -> Upgraded IPv6 Beacon
      const s = r * 0.75;
      c.beginPath();
      c.arc(0, 0, s * 0.45, 0, Math.PI * 2);
      c.fillStyle = '#030805';
      c.fill();
      neonStroke(c, 3.2, p);
      for (let ring = 1; ring <= 2; ring++) {
        c.beginPath();
        c.arc(0, 0, s * (0.45 + ring * 0.28 * (0.4 + wrap * 0.8)), -Math.PI * 0.75, -Math.PI * 0.25);
        neonStroke(c, 2.4, p);
        c.beginPath();
        c.arc(0, 0, s * (0.45 + ring * 0.28 * (0.4 + wrap * 0.8)), Math.PI * 0.25, Math.PI * 0.75);
        neonStroke(c, 2.4, p);
      }
      c.beginPath();
      c.ellipse(0, 0, 18 * wrap, 12 * wrap, 0, 0, Math.PI * 2);
      neonStroke(c, 3.4, p);
    } else if (kind === 'agents') {
      // CPU Chip -> Upgraded Neural Core
      const s = r * 0.62;
      c.fillStyle = '#030805';
      c.fillRect(-s, -s, s * 2, s * 2);
      c.strokeRect(-s, -s, s * 2, s * 2);
      c.beginPath();
      c.rect(-s, -s, s * 2, s * 2);
      neonStroke(c, 2.8, p);
      // Pins extending when upgraded
      for (let i = -2; i <= 2; i++) {
        const o = i * (s * 0.36);
        const len = 14 + upgraded * 12;
        c.beginPath();
        c.moveTo(o, -s); c.lineTo(o, -s - len);
        c.moveTo(o, s); c.lineTo(o, s + len);
        c.moveTo(-s, o); c.lineTo(-s - len, o);
        c.moveTo(s, o); c.lineTo(s + len, o);
        neonStroke(c, 2.0, p);
      }
      c.beginPath();
      c.ellipse(0, 0, s * 0.52 * wrap, s * 0.36 * wrap, 0, 0, Math.PI * 2);
      neonStroke(c, 3.6, p);
    } else {
      // More / Home: Hex nanotech portal & Ultra-T upgrade surge
      const s = r * 0.72;
      c.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i + prog * 1.4;
        const hx = Math.cos(a) * s;
        const hy = Math.sin(a) * s;
        if (i === 0) c.moveTo(hx, hy); else c.lineTo(hx, hy);
      }
      c.closePath();
      c.fillStyle = '#030805';
      c.fill();
      neonStroke(c, 3.0, p);
      c.beginPath();
      c.ellipse(0, 0, 24 * wrap, 16 * wrap, 0, 0, Math.PI * 2);
      neonStroke(c, 3.8, p);
    }
    c.restore();

    // Expanding upgrade shockwave ring
    if (upgraded > 0) {
      c.beginPath();
      c.arc(cx, cy, r * (0.7 + upgraded * 1.6), 0, Math.PI * 2);
      c.strokeStyle = p.main;
      c.globalAlpha = Math.max(0, (1 - upgraded) * 0.85);
      c.lineWidth = 3;
      c.stroke();
    }
    c.restore();
  }

  const reducedMotion = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function loop(now) {
    requestAnimationFrame(loop);
    if (document.hidden) return;

    if (moodUntil && now >= moodUntil) setMood('idle');
    if (now >= nextBlink) {
      blinkUntil = now + 130;
      nextBlink = now + 2600 + Math.random() * 2600;
    }

    const p = pal();

    // 1) Render morph transition overlay at full 60fps when active
    if (morphActive && morphCanvas && mctx) {
      const prog = Math.min(1, (now - morphStart) / MORPH_MS);
      const w = morphCanvas.width;
      const h = morphCanvas.height;
      mctx.clearRect(0, 0, w, h);
      drawMorphObject(mctx, morphTab, w * 0.5, h * 0.46, Math.min(w, h) * 0.19, prog, p);
      if (prog >= 1) {
        morphActive = false;
        morphCanvas.hidden = true;
        mctx.clearRect(0, 0, w, h);
      }
    }

    // 2) Render full-body Ultra-T hero (throttled cleanly to ~30fps on mobile for zero scroll jank)
    const interval = reducedMotion() ? 500 : 32;
    if (ctx && heroVisible && now - lastFrame >= interval) {
      lastFrame = now;
      ctx.clearRect(0, 0, 260, 300);
      drawFullBody(ctx, 130, 152, 1.08, reducedMotion() ? 0 : now / 1000, p, mood, now < blinkUntil && mood === 'idle');
    }
  }

  function applyColor(key, persist = false) {
    if (!PALETTES[key]) key = 'green';
    colorKey = key;
    if (colorSel) colorSel.value = evilMode ? 'red' : key;
    if (host) host.dataset.color = evilMode ? 'red' : key;
    if (persist) { try { localStorage.setItem('openzaz.ultrat.color', key); } catch {} }
  }

  function setEvil(on) {
    evilMode = Boolean(on);
    if (host) host.dataset.evil = evilMode ? '1' : '0';
    if (colorSel) colorSel.value = evilMode ? 'red' : colorKey;
    if (mood === 'idle' && moodEl) moodEl.textContent = evilMode ? 'Overclock' : MOODS.idle[0];
  }

  function setMood(next) {
    if (!MOODS[next]) next = 'idle';
    mood = next;
    const dur = MOODS[next][1];
    moodUntil = dur > 0 ? performance.now() + dur : 0;
    if (host) host.dataset.mood = next;
    if (moodEl) moodEl.textContent = (next === 'idle' && evilMode) ? 'Overclock' : MOODS[next][0];
  }

  async function playSound(kind = 'chirp') {
    if (isMuted() || !window.AudioContext) return;
    try {
      audioCtx ??= new AudioContext();
      await audioCtx.resume();
      const t = audioCtx.currentTime;
      const tone = (type, f1, f2, off, dur, amp = 0.045) => {
        const o = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        o.type = type;
        o.frequency.setValueAtTime(f1, t + off);
        o.frequency.exponentialRampToValueAtTime(f2, t + off + dur);
        g.gain.setValueAtTime(0.0001, t + off);
        g.gain.exponentialRampToValueAtTime(amp, t + off + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, t + off + dur);
        o.connect(g).connect(audioCtx.destination);
        o.onended = () => { o.disconnect(); g.disconnect(); };
        o.start(t + off);
        o.stop(t + off + dur + 0.02);
      };
      if (kind === 'upgrade') {
        tone('triangle', 280, 560, 0.00, 0.09, 0.05);
        tone('sine', 560, 1180, 0.08, 0.14, 0.045);
      } else if (kind === 'glitch') {
        tone('sawtooth', 400, 170, 0.00, 0.10, 0.04);
      } else {
        tone('sine', 460, 880, 0.00, 0.07, 0.04);
      }
    } catch {}
  }

  function showBubble(text, ms = 2800) {
    if (!bubbleEl || !text) return;
    bubbleEl.textContent = text;
    bubbleEl.hidden = false;
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(() => { bubbleEl.hidden = true; }, ms);
  }

  function say(text, opts = {}) {
    const { mood: m = 'happy', sound = 'chirp', force = false, duration = 2800 } = opts;
    if (isReduced() && !force) return false;
    const now = performance.now();
    if (!force && now - lastSpeak < 2600) return false;
    lastSpeak = now;
    if (m) setMood(m);
    showBubble(text, duration);
    if (sound) void playSound(sound);
    return true;
  }

  function morphTo(tab) {
    if (!morphCanvas || !mctx || reducedMotion()) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const w = Math.round(window.innerWidth * dpr);
    const h = Math.round(window.innerHeight * dpr);
    if (morphCanvas.width !== w || morphCanvas.height !== h) {
      morphCanvas.width = w;
      morphCanvas.height = h;
    }
    morphTab = tab;
    morphStart = performance.now();
    morphActive = true;
    morphCanvas.hidden = false;
    setMood('happy');
    void playSound('upgrade');
  }

  if (canvas && 'IntersectionObserver' in window) {
    new IntersectionObserver(entries => {
      heroVisible = Boolean(entries[0]?.isIntersecting);
    }, { threshold: 0.02 }).observe(canvas);
  }

  if (colorSel) {
    try {
      const saved = localStorage.getItem('openzaz.ultrat.color');
      if (saved && PALETTES[saved]) colorKey = saved;
    } catch {}
    applyColor(colorKey, false);
    colorSel.addEventListener('change', () => {
      applyColor(colorSel.value, true);
      say('Cor atualizada.', { mood: 'happy', sound: 'upgrade', force: true });
    });
  }

  if (petBtn) {
    petBtn.addEventListener('click', () => {
      const now = performance.now();
      taps = taps.filter(t => now - t < 1100);
      taps.push(now);
      if (taps.length >= 3) {
        taps = [];
        say('Sobrecarga!', { mood: 'dizzy', sound: 'glitch', force: true, duration: 2200 });
      } else {
        say(PET_LINES[Math.floor(Math.random() * PET_LINES.length)], { mood: 'wink', sound: 'chirp', force: true, duration: 2000 });
      }
    });
  }

  requestAnimationFrame(loop);

  return { react: setMood, say, setEvil, applyColor, play: playSound, morphTo };
})();
