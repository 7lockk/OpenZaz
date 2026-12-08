/* openzaz/ui/ultrat.js — True 3D ASCII Sculpture Engine for ULTRA-T (Canvas 2D Z-Buffered, Mobile-First) */
(() => {
  'use strict';

  const RAMP = ' .:-=+*#%@';
  const RAMP_LEN = RAMP.length - 1;

  const PALETTES = {
    green: {
      circuit: ['#083b1d', '#0f7a38', '#00d957', '#00ff66', '#b8ffd4'],
      eye:     ['#008a38', '#00e65c', '#00ff66', '#d8ffe8'],
      white:   ['#202a24', '#4f6056', '#8da396', '#cbd9d0', '#f1f7f3'],
      skin:    ['#09110d', '#13221a', '#1e3528', '#2d4c3b', '#416652'],
      ring:    '#00ff66',
      accent:  '#00ff66',
      bright:  '#c8ffe0',
    },
    purple: {
      circuit: ['#2a1047', '#5c2299', '#9d4edd', '#b967ff', '#ebd4ff'],
      eye:     ['#6d28d9', '#a855f7', '#c084fc', '#f3e8ff'],
      white:   ['#24202b', '#564e63', '#968ba8', '#d3cce0', '#f5f2fa'],
      skin:    ['#0d0a12', '#1a1324', '#2a1e3b', '#3e2c57', '#523b73'],
      ring:    '#b967ff',
      accent:  '#b967ff',
      bright:  '#f0dcff',
    },
    cyan: {
      circuit: ['#073742', '#0b6e85', '#00b8d9', '#00e5ff', '#ccfbff'],
      eye:     ['#008394', '#00d2eb', '#00e5ff', '#e0fcff'],
      white:   ['#1e282b', '#4e6066', '#8ca4ab', '#ccdde3', '#f0f7fa'],
      skin:    ['#081012', '#112024', '#1b3138', '#284852', '#3a626e'],
      ring:    '#00e5ff',
      accent:  '#00e5ff',
      bright:  '#d4fbff',
    },
    red: {
      circuit: ['#450a16', '#8f132c', '#e61c44', '#ff2a55', '#ffc7d2'],
      eye:     ['#99112c', '#f01e47', '#ff2a55', '#ffd6df'],
      white:   ['#2b2023', '#614d52', '#a38990', '#ded0d4', '#faf2f4'],
      skin:    ['#12080a', '#241115', '#381b21', '#522830', '#6e3843'],
      ring:    '#ff2a55',
      accent:  '#ff2a55',
      bright:  '#ffd1da',
    },
    gold: {
      circuit: ['#423007', '#87620c', '#dba214', '#ffc82e', '#fff0bf'],
      eye:     ['#9e7308', '#ebb31a', '#ffc82e', '#fff4cc'],
      white:   ['#29261e', '#5e5848', '#9e957e', '#dbd5c5', '#f7f5ed'],
      skin:    ['#121008', '#241f10', '#38301a', '#4f4425', '#695b33'],
      ring:    '#ffc82e',
      accent:  '#ffc82e',
      bright:  '#fff2c4',
    },
  };

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const REDUCED_MOTION = () => {
    try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
  };

  /* Audio feedback (muted when setting enabled) */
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
        osc.frequency.exponentialRampToValueAtTime(760, now + 0.16);
        gain.gain.setValueAtTime(0.025, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
        osc.start(now);
        osc.stop(now + 0.21);
      } else if (kind === 'error') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.exponentialRampToValueAtTime(110, now + 0.15);
        gain.gain.setValueAtTime(0.024, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.17);
        osc.start(now);
        osc.stop(now + 0.18);
      } else {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(540, now);
        osc.frequency.exponentialRampToValueAtTime(780, now + 0.07);
        gain.gain.setValueAtTime(0.02, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);
        osc.start(now);
        osc.stop(now + 0.11);
      }
    } catch {}
  }

  /* ============================================================================
     1. PROCEDURAL 3D ULTRA-T SCULPTURE GEOMETRY (Pre-baked vertex cloud + normals)
     Material codes:
       0 = Black Mechamorph skin
       1 = Glowing neon PCB circuit trace
       2 = Signature white chest/belly armor plate
       3 = Iconic concentric neon green Ring Eye
       4 = Chest Omnitrix emblem core
       5 = Holographic orbital HUD ring
     ============================================================================ */
  function buildUltraTGeometry(densityScale = 1.0) {
    // Packed Float32 arrays for zero-GC inner loop: [x, y, z, nx, ny, nz, mat, phase]
    const list = [];
    const pushPt = (x, y, z, nx, ny, nz, mat, phase = 0) => {
      const l = Math.hypot(nx, ny, nz) || 1;
      list.push(x, y, z, nx / l, ny / l, nz / l, mat, phase);
    };

    const s = clamp(densityScale, 0.65, 1.15);

    // A) Sleek Aerodynamic Head (classic Galvanic Mechamorph dome)
    const headLat = Math.round(24 * s);
    const headLon = Math.round(36 * s);
    for (let i = 0; i <= headLat; i++) {
      const v = i / headLat;
      const phi = v * Math.PI; // 0 top .. PI bottom
      const sinP = Math.sin(phi);
      const cosP = Math.cos(phi);
      // Slight teardrop taper at chin
      const chinTaper = cosP < 0 ? 1 + cosP * 0.18 : 1 - cosP * 0.06;
      const rx = 0.50 * chinTaper;
      const ry = 0.56;
      const rz = 0.48 * chinTaper;
      const cy = -0.96;

      for (let j = 0; j < headLon; j++) {
        const theta = (j / headLon) * Math.PI * 2;
        const x = rx * sinP * Math.sin(theta);
        const y = cy - ry * cosP;
        const z = rz * sinP * Math.cos(theta);
        const nx = sinP * Math.sin(theta) / rx;
        const ny = -cosP / ry;
        const nz = sinP * Math.cos(theta) / rz;

        let mat = 0;
        let phase = (y + 1.6) * 1.4;

        // Front face: Oversized Classic Upgrade Concentric Green Ring Eye!
        if (z > 0.26) {
          const ex = x / 0.24;
          const ey = (y - (cy + 0.03)) / 0.18;
          const er = Math.hypot(ex, ey);
          if (er >= 0.58 && er <= 1.08) {
            mat = 3; // glowing eye ring
            phase = Math.atan2(ey, ex);
          } else if (er < 0.58) {
            // dark optic iris cavity (subtle center dot)
            mat = er < 0.18 ? 3 : 0;
            if (mat === 0) continue; // keep center deeply hollow like Ben 10 Upgrade!
          }
        }

        // Symmetrical PCB circuit lines across dome & temples
        if (mat === 0) {
          const ax = Math.abs(x);
          const onCrown = ax < 0.055 && y < cy - 0.16 && z > 0.05;
          const onTemple = Math.abs(ax - 0.30) < 0.045 && y > cy - 0.38 && y < cy + 0.32;
          const onBand = Math.abs(y - (cy - 0.28)) < 0.04 && ax > 0.10 && ax < 0.36;
          const onBack = z < -0.18 && (Math.abs(ax - 0.16) < 0.045 || Math.abs(y - cy) < 0.045);
          if (onCrown || onTemple || onBand || onBack) {
            mat = 1;
          }
        }

        pushPt(x, y, z, nx, ny, nz, mat, phase);
      }
    }

    // B) Fluid Neck seamlessly merging head into torso
    const neckRows = Math.round(8 * s);
    const neckCols = Math.round(22 * s);
    for (let i = 0; i <= neckRows; i++) {
      const u = i / neckRows;
      const y = lerp(-0.46, -0.22, u);
      const r = lerp(0.25, 0.34, u);
      for (let j = 0; j < neckCols; j++) {
        const a = (j / neckCols) * Math.PI * 2;
        const x = Math.sin(a) * r;
        const z = Math.cos(a) * r * 0.9;
        const isWhiteCollar = z > 0.14 && Math.abs(x) < 0.20 && u > 0.45;
        const isCircuit = Math.abs(Math.abs(x) - 0.20) < 0.045;
        const mat = isCircuit ? 1 : (isWhiteCollar ? 2 : 0);
        pushPt(x, y, z, Math.sin(a), 0.1, Math.cos(a), mat, u * 2);
      }
    }

    // C) Sculpted Athletic Torso (broad V-taper shoulders -> waist) + Signature White Front Chest Plate + Omnitrix Core
    const torsoRows = Math.round(30 * s);
    const torsoCols = Math.round(42 * s);
    for (let i = 0; i <= torsoRows; i++) {
      const u = i / torsoRows; // 0 shoulders .. 1 waist/pelvis
      const y = lerp(-0.24, 1.02, u);
      // Athletic V-taper silhouette
      const shoulderBulge = Math.exp(-Math.pow((u - 0.16) / 0.22, 2)) * 0.26;
      const rx = lerp(0.68, 0.40, Math.pow(u, 0.82)) + shoulderBulge;
      const rz = lerp(0.38, 0.29, u) + shoulderBulge * 0.25;

      for (let j = 0; j < torsoCols; j++) {
        const a = (j / torsoCols) * Math.PI * 2;
        const x = Math.sin(a) * rx;
        const z = Math.cos(a) * rz;
        const nx = Math.sin(a) / rx;
        const ny = (u < 0.15 ? -0.35 : 0.08);
        const nz = Math.cos(a) / rz;

        let mat = 0;
        const ax = Math.abs(x);
        // Classic Ben 10 Upgrade white front chest & belly chevron!
        const whiteHalfW = lerp(0.42, 0.19, u) * (u < 0.12 ? lerp(0.55, 1.0, u / 0.12) : 1);
        const inFront = z > rz * 0.35;

        if (inFront) {
          // Centered Omnitrix Emblem on upper chest
          const ox = x / 0.16;
          const oy = (y - 0.12) / 0.16;
          const or = Math.hypot(ox, oy);
          if (or <= 1.05) {
            mat = (or > 0.72 || Math.abs(ox) <= Math.abs(oy) * 0.95) ? 4 : 0;
          } else if (Math.abs(ax - whiteHalfW) < 0.055) {
            // Glowing green PCB outline hugging the white plate
            mat = 1;
          } else if (ax < whiteHalfW) {
            mat = 2; // signature white chest/belly plate
          }
        }

        // Side flanks & back PCB circuit traces
        if (mat === 0) {
          const onFlank = Math.abs(ax - rx * 0.86) < 0.06 && (Math.abs(Math.sin(u * 14)) > 0.25);
          const onRib = Math.abs(u - 0.35) < 0.045 || Math.abs(u - 0.65) < 0.045;
          const onSpine = z < -rz * 0.55 && (ax < 0.06 || Math.abs(ax - 0.24) < 0.045);
          if (onFlank || (onRib && !inFront) || onSpine) {
            mat = 1;
          }
        }

        pushPt(x, y, z, nx, ny, nz, mat, u * 3.0 + ax);
      }
    }

    // D) Left & Right Sculpted Shoulders + Arms with Glowing Circuit Stripes
    const armRows = Math.round(20 * s);
    const armCols = Math.round(16 * s);
    for (const side of [-1, 1]) {
      for (let i = 0; i <= armRows; i++) {
        const u = i / armRows;
        const cx = side * (0.76 + Math.sin(u * Math.PI * 0.7) * 0.24 + u * 0.08);
        const cy = lerp(-0.14, 0.98, u);
        const cz = Math.sin(u * Math.PI) * 0.10;
        const r = lerp(0.22, 0.13, u) * (u < 0.25 ? 1.18 : 1.0);
        for (let j = 0; j < armCols; j++) {
          const a = (j / armCols) * Math.PI * 2;
          const x = cx + Math.cos(a) * r;
          const y = cy + Math.sin(a) * r * 0.12;
          const z = cz + Math.sin(a) * r;
          const onOuterTrace = (Math.cos(a) * side > 0.45 && Math.abs(Math.sin(a)) < 0.45) || (Math.abs(u - 0.48) < 0.055);
          pushPt(x, y, z, Math.cos(a), 0, Math.sin(a), onOuterTrace ? 1 : 0, u * 2.5 + (side > 0 ? 0.5 : 0));
        }
      }
    }

    // E) Subtle Orbital Holographic Telemetry Ring around Upgrade
    const ringPts = Math.round(52 * s);
    for (let i = 0; i < ringPts; i++) {
      if (i % 5 === 0) continue; // dashed industrial HUD segments
      const a = (i / ringPts) * Math.PI * 2;
      const R = 1.46;
      const x = Math.cos(a) * R;
      const z = Math.sin(a) * R;
      const y = 0.22 + Math.sin(a * 2) * 0.06;
      pushPt(x, y, z, Math.cos(a), 0.3, Math.sin(a), 5, a);
    }

    return new Float32Array(list);
  }

  /* Lightweight 3D ASCII target shapes for tab-switch upgrade morphs */
  function buildMorphShape(tab) {
    const pts = [];
    const add = (x, y, z, isAccent) => pts.push(x, y, z, isAccent ? 1 : 0);
    if (tab === 'chat') {
      // 3D Holographic Smartphone / Terminal Slab + floating wings
      for (let y = -1.1; y <= 1.1; y += 0.14) {
        for (let x = -0.68; x <= 0.68; x += 0.14) {
          const edge = Math.abs(x) > 0.55 || Math.abs(y) > 0.94;
          const eye = Math.hypot(x / 0.34, (y + 0.18) / 0.26);
          if (edge || (eye > 0.68 && eye < 1.05) || (y > 0.38 && y < 0.72 && Math.abs(x) < 0.44 && Math.abs((y * 10) % 2) < 0.9)) {
            add(x, y, 0.12, eye < 1.05 || edge);
          }
        }
      }
      for (const s of [-1, 1]) {
        for (let y = -0.55; y <= 0.55; y += 0.16) add(s * 0.98, y, -0.05, true);
      }
    } else if (tab === 'market') {
      // 3D Isometric Cyber Vault Cube
      const step = 0.22;
      for (let a = -0.88; a <= 0.88; a += step) {
        for (let b = -0.88; b <= 0.88; b += step) {
          const edge = Math.abs(a) > 0.72 || Math.abs(b) > 0.72;
          if (!edge && Math.hypot(a, b) > 0.36) continue;
          add(a, b, 0.88, edge);
          add(a, b, -0.88, edge);
          add(a, 0.88, b, edge);
          add(a, -0.88, b, edge);
          add(0.88, a, b, edge);
          add(-0.88, a, b, edge);
        }
      }
    } else if (tab === 'tunnel') {
      // 3D Orbital Relay Spire + concentric signal rings
      for (let y = -1.1; y <= 1.05; y += 0.12) {
        const r = lerp(0.08, 0.78, (y + 1.1) / 2.15);
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2;
          add(Math.cos(a) * r, y, Math.sin(a) * r, i % 2 === 0);
        }
      }
      for (const rr of [0.55, 0.95, 1.32]) {
        for (let i = 0; i < 24; i++) {
          const a = (i / 24) * Math.PI * 2;
          add(Math.cos(a) * rr, -0.95, Math.sin(a) * rr, true);
        }
      }
    } else if (tab === 'agents') {
      // 3D Neural Microchip Core + radiating pins
      for (let x = -0.7; x <= 0.7; x += 0.14) {
        for (let y = -0.7; y <= 0.7; y += 0.14) {
          const edge = Math.abs(x) > 0.56 || Math.abs(y) > 0.56;
          const ring = Math.abs(Math.hypot(x, y) - 0.34) < 0.09;
          if (edge || ring) add(x, y, 0.15, true);
        }
      }
      for (let i = -2; i <= 2; i++) {
        const p = i * 0.25;
        for (let d = 0.78; d <= 1.24; d += 0.14) {
          add(p, -d, 0, true); add(p, d, 0, true);
          add(-d, p, 0, true); add(d, p, 0, true);
        }
      }
    } else {
      // 3D Torus / Overclock Matrix
      for (let u = 0; u < 28; u++) {
        const a = (u / 28) * Math.PI * 2;
        for (let v = 0; v < 12; v++) {
          const b = (v / 12) * Math.PI * 2;
          const R = 0.85, r = 0.26;
          add((R + r * Math.cos(b)) * Math.cos(a), (R + r * Math.cos(b)) * Math.sin(a), r * Math.sin(b), v % 3 === 0);
        }
      }
    }
    return new Float32Array(pts);
  }

  /* ============================================================================
     2. STATE MACHINE (REAL SYSTEM STATES: READY, THINKING, EXECUTING, SUCCESS, ERROR)
     ============================================================================ */
  const st = {
    mode: 'READY', // READY | THINKING | EXECUTING | SUCCESS | ERROR
    modeUntil: 0,
    color: 'green',
    evil: false,
    visible: true,
    time: 0,
    lastTs: 0,
    lastDrawTs: 0,
    raf: 0,
    yaw: 0,
    pitch: 0.06,
    dragYaw: 0,
    dragging: false,
    dragLastX: 0,
    blink: 0,
    nextBlink: 3.1,
    scanPulse: 0,
    bubbleTimer: 0,
    geom: null,
  };

  function effectiveMode() {
    if (st.modeUntil && st.time >= st.modeUntil && (st.mode === 'SUCCESS' || st.mode === 'ERROR')) {
      st.mode = 'READY';
      st.modeUntil = 0;
      syncDomState();
    }
    return st.mode;
  }

  function activePalette() {
    const m = effectiveMode();
    if (m === 'ERROR' || st.evil) return PALETTES.red;
    return PALETTES[st.color] || PALETTES.green;
  }

  function syncDomState() {
    const m = st.mode;
    const comp = document.querySelector('.companion');
    if (comp) {
      comp.dataset.state = m.toLowerCase();
      comp.dataset.mood = m.toLowerCase();
      comp.dataset.color = st.color;
      comp.dataset.evil = st.evil ? '1' : '0';
    }
    const moodEl = document.getElementById('mood');
    if (moodEl) moodEl.textContent = m;
  }

  /* ============================================================================
     3. ZERO-GC Z-BUFFERED 3D ASCII CANVAS 2D RENDERER
     ============================================================================ */
  let canvas = null;
  let ctx = null;
  let cssW = 300;
  let cssH = 260;
  let cols = 58;
  let rows = 30;
  let cellW = 5.2;
  let cellH = 8.6;
  let fontStr = '700 8.5px "JetBrains Mono", ui-monospace, Menlo, monospace';
  let zBuf = null;
  let chBuf = null;
  let colBuf = null;

  // Executing orbit particles
  const particles = Array.from({ length: 18 }, (_, i) => ({
    a: (i / 18) * Math.PI * 2,
    r: 1.05 + (i % 4) * 0.24,
    y: -0.9 + (i / 18) * 1.9,
    sp: 1.4 + (i % 3) * 0.55,
    ch: ['+', '*', '·', ':', '×'][i % 5],
  }));

  function detectQuality() {
    const cores = navigator.hardwareConcurrency || 4;
    const mem = navigator.deviceMemory || 4;
    if (cores <= 4 || mem <= 3) return { cols: 48, rows: 26, density: 0.78 };
    return { cols: 58, rows: 31, density: 1.0 };
  }

  function setupCanvas() {
    canvas = document.getElementById('ultrat-canvas');
    if (!canvas) return;
    const q = detectQuality();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    cssW = Math.max(240, Math.round(rect.width || 300));
    cssH = Math.max(210, Math.round(rect.height || 256));

    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    ctx = canvas.getContext('2d', { alpha: true });
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    cols = q.cols;
    rows = q.rows;
    cellW = cssW / cols;
    cellH = cssH / rows;
    const fs = Math.max(7.5, Math.min(cellH * 0.98, cellW * 1.62));
    fontStr = `700 ${fs.toFixed(1)}px "JetBrains Mono", ui-monospace, Menlo, monospace`;

    const size = cols * rows;
    zBuf = new Float32Array(size);
    chBuf = new Uint8Array(size);
    colBuf = new Array(size);

    if (!st.geom) st.geom = buildUltraTGeometry(q.density);
  }

  function renderFrame() {
    if (!ctx || !st.geom || !zBuf) return;
    const mode = effectiveMode();
    const pal = activePalette();
    const t = st.time;

    const total = cols * rows;
    zBuf.fill(-1e9);
    chBuf.fill(0);

    // Camera rotation driven smoothly by real system state
    let autoYaw = Math.sin(t * 0.65) * 0.34; // poised READY sway
    let breathe = Math.sin(t * 2.1) * 0.035;
    let ringSpin = t * 0.55;
    let shakeX = 0;

    if (mode === 'THINKING') {
      autoYaw = Math.sin(t * 1.25) * 0.52;
      breathe = Math.sin(t * 4.2) * 0.05;
      ringSpin = t * 1.7;
    } else if (mode === 'EXECUTING') {
      autoYaw = (t * 0.95) % (Math.PI * 2);
      breathe = Math.sin(t * 6.0) * 0.055;
      ringSpin = t * 3.1;
    } else if (mode === 'SUCCESS') {
      autoYaw = Math.sin(t * 1.8) * 0.28;
      ringSpin = t * 2.4;
    } else if (mode === 'ERROR') {
      autoYaw = Math.sin(t * 1.1) * 0.22;
      shakeX = Math.sin(t * 36) * 0.04;
      ringSpin = -t * 1.6;
    }

    st.dragYaw *= st.dragging ? 1.0 : 0.92;
    const yaw = autoYaw + st.dragYaw;
    const pitch = st.pitch + Math.sin(t * 0.9) * 0.04;

    const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
    const cosP = Math.cos(pitch), sinP = Math.sin(pitch);
    const cosR = Math.cos(ringSpin), sinR = Math.sin(ringSpin);

    // Directional key light (top-front-right) + subtle pulse
    const lx = 0.42, ly = -0.52, lz = 0.74;
    const blinkActive = st.blink > 0.15 && st.blink < 0.85;
    const successSweepY = mode === 'SUCCESS' ? lerp(-1.5, 1.3, clamp(1 - (st.modeUntil - t) / 1.4, 0, 1)) : -99;
    const pulseBoost = mode === 'THINKING' ? (0.18 * Math.sin(t * 5.2)) : (mode === 'EXECUTING' ? 0.24 : 0);

    const camDist = 3.55;
    const fovX = cols * 0.76;
    const fovY = rows * 0.78;
    const halfC = cols * 0.5;
    const halfR = rows * 0.47;

    const g = st.geom;
    const len = g.length;

    for (let i = 0; i < len; i += 8) {
      let x = g[i];
      let y = g[i + 1] + breathe;
      let z = g[i + 2];
      let nx = g[i + 3];
      let ny = g[i + 4];
      let nz = g[i + 5];
      const mat = g[i + 6];
      const phase = g[i + 7];

      // Orbital ring rotates independently
      let rx, rz, rnx, rnz;
      if (mat === 5) {
        rx = x * cosR - z * sinR;
        rz = x * sinR + z * cosR;
        rnx = nx * cosR - nz * sinR;
        rnz = nx * sinR + nz * cosR;
      } else {
        rx = x * cosY - z * sinY;
        rz = x * sinY + z * cosY;
        rnx = nx * cosY - nz * sinY;
        rnz = nx * sinY + nz * cosY;
      }

      const py = y * cosP - rz * sinP;
      const pz = y * sinP + rz * cosP;
      const pny = ny * cosP - rnz * sinP;
      const pnz = ny * sinP + rnz * cosP;

      // Back-face cull opaque body surfaces for crisp 3D solidity
      if (mat !== 5 && pnz < -0.18) continue;

      const invZ = 1 / (camDist - pz);
      const sx = Math.round(halfC + (rx + shakeX) * fovX * invZ);
      const sy = Math.round(halfR + py * fovY * invZ);
      if (sx < 0 || sx >= cols || sy < 0 || sy >= rows) continue;

      const idx = sy * cols + sx;
      if (pz <= zBuf[idx]) continue;

      // Blink hides upper/lower eye band briefly
      if (mat === 3 && blinkActive && Math.abs(y + 0.93) > 0.05) continue;

      // True 3D Lambertian + Fresnel rim illumination
      const diff = Math.max(0, rnx * lx + pny * ly + pnz * lz);
      const rim = Math.pow(1 - clamp(Math.abs(pnz), 0, 1), 2.1) * 0.45;
      let lum = clamp(0.14 + diff * 0.78 + rim + pulseBoost, 0.06, 1.0);

      // Success sweep wave highlight
      const onSuccessWave = mode === 'SUCCESS' && Math.abs(y - successSweepY) < 0.24;
      const onTapScan = st.scanPulse > 0 && Math.abs(y - lerp(-1.4, 1.2, 1 - st.scanPulse)) < 0.2;

      let chIdx;
      let color;

      if (mat === 3) {
        // Iconic glowing concentric Upgrade eye
        const eyePulse = 0.78 + 0.22 * Math.sin(t * (mode === 'THINKING' ? 9 : 4) + phase * 2);
        lum = clamp(eyePulse + (mode === 'EXECUTING' ? 0.15 : 0), 0.55, 1.0);
        chIdx = Math.round(lerp(6, RAMP_LEN, lum));
        color = pal.eye[Math.min(pal.eye.length - 1, Math.floor(lum * pal.eye.length))];
      } else if (mat === 4) {
        // Omnitrix chest core
        lum = clamp(0.72 + 0.25 * Math.sin(t * 3.8), 0.5, 1.0);
        chIdx = Math.round(lerp(6, RAMP_LEN, lum));
        color = pal.eye[pal.eye.length - 1];
      } else if (mat === 1 || onSuccessWave || onTapScan) {
        // Glowing neon PCB circuits with traveling energy wave
        const flow = 0.5 + 0.5 * Math.sin(phase * 2.6 - t * (mode === 'EXECUTING' ? 8.5 : 3.2));
        const clum = clamp(0.45 + diff * 0.35 + flow * 0.35 + (onSuccessWave || onTapScan ? 0.3 : 0), 0.3, 1.0);
        chIdx = Math.round(lerp(4, RAMP_LEN, clum));
        color = pal.circuit[Math.min(pal.circuit.length - 1, Math.floor(clum * pal.circuit.length))];
      } else if (mat === 2) {
        // Signature white front chest/belly armor plate
        chIdx = Math.round(lerp(3, RAMP_LEN, lum));
        color = pal.white[Math.min(pal.white.length - 1, Math.floor(lum * pal.white.length))];
      } else if (mat === 5) {
        // Holographic orbital telemetry ring
        const rlum = clamp(0.32 + (pz + 1.5) * 0.24, 0.18, 0.95);
        chIdx = rlum > 0.62 ? 5 : 2; // '*' or ':'
        color = rlum > 0.65 ? pal.ring : pal.circuit[1];
      } else {
        // Black liquid-metal skin (deep graphite-green shadows -> crisp rim)
        chIdx = Math.round(lerp(1, 6, lum));
        color = pal.skin[Math.min(pal.skin.length - 1, Math.floor(lum * pal.skin.length))];
      }

      zBuf[idx] = pz;
      chBuf[idx] = RAMP.charCodeAt(clamp(chIdx, 1, RAMP_LEN));
      colBuf[idx] = color;
    }

    // Active state particles for EXECUTING / THINKING
    if (mode === 'EXECUTING' || mode === 'THINKING') {
      const count = mode === 'EXECUTING' ? particles.length : 7;
      for (let i = 0; i < count; i++) {
        const p = particles[i];
        const a = p.a + t * p.sp;
        const px = Math.cos(a) * p.r;
        const pz = Math.sin(a) * p.r;
        const py = p.y + Math.sin(t * 3 + i) * 0.12;
        const invZ = 1 / (camDist - pz);
        const sx = Math.round(halfC + px * fovX * invZ);
        const sy = Math.round(halfR + py * fovY * invZ);
        if (sx < 0 || sx >= cols || sy < 0 || sy >= rows) continue;
        const idx = sy * cols + sx;
        if (pz > zBuf[idx]) {
          zBuf[idx] = pz;
          chBuf[idx] = p.ch.charCodeAt(0);
          colBuf[idx] = pz > 0 ? pal.bright : pal.circuit[2];
        }
      }
    }

    // Flush ASCII buffer to Canvas 2D (single clear + batched fillStyle)
    ctx.clearRect(0, 0, cssW, cssH);

    // Subtle HUD crosshair corners (minimal industrial framing)
    ctx.strokeStyle = pal.circuit[1];
    ctx.lineWidth = 1;
    const b = 10;
    ctx.beginPath();
    ctx.moveTo(4, 4 + b); ctx.lineTo(4, 4); ctx.lineTo(4 + b, 4);
    ctx.moveTo(cssW - 4 - b, 4); ctx.lineTo(cssW - 4, 4); ctx.lineTo(cssW - 4, 4 + b);
    ctx.moveTo(4, cssH - 4 - b); ctx.lineTo(4, cssH - 4); ctx.lineTo(4 + b, cssH - 4);
    ctx.moveTo(cssW - 4 - b, cssH - 4); ctx.lineTo(cssW - 4, cssH - 4); ctx.lineTo(cssW - 4, cssH - 4 - b);
    ctx.stroke();

    ctx.font = fontStr;
    ctx.textBaseline = 'top';
    let lastColor = '';
    for (let r = 0; r < rows; r++) {
      const py = r * cellH;
      const rowOff = r * cols;
      for (let c = 0; c < cols; c++) {
        const code = chBuf[rowOff + c];
        if (!code) continue;
        const col = colBuf[rowOff + c];
        if (col !== lastColor) {
          ctx.fillStyle = col;
          lastColor = col;
        }
        ctx.fillText(String.fromCharCode(code), c * cellW, py);
      }
    }
  }

  function loop(ts) {
    st.raf = requestAnimationFrame(loop);
    if (document.hidden || !st.visible || !ctx) {
      st.lastTs = ts;
      return;
    }
    // Adaptive FPS cap: 30fps in READY to save Android CPU/battery, 48fps when active/dragging
    const mode = effectiveMode();
    const minInterval = (mode === 'READY' && !st.dragging && st.scanPulse <= 0) ? 33 : 20;
    if (ts - st.lastDrawTs < minInterval) return;
    st.lastDrawTs = ts;

    const dt = st.lastTs ? Math.min(0.06, (ts - st.lastTs) * 0.001) : 0.033;
    st.lastTs = ts;
    st.time += dt;

    if (st.blink > 0) {
      st.blink += dt * 5.8;
      if (st.blink >= 1) st.blink = 0;
    } else if (st.time >= st.nextBlink) {
      st.blink = 0.01;
      st.nextBlink = st.time + 2.8 + Math.random() * 3.6;
    }
    if (st.scanPulse > 0) st.scanPulse = Math.max(0, st.scanPulse - dt * 2.1);

    renderFrame();
  }

  /* ============================================================================
     4. 3D ASCII HOLOGRAPHIC UPGRADE TRANSITION (morphTo(tab))
     ============================================================================ */
  let morphRaf = 0;
  const morphCache = {};

  function morphTo(tab) {
    if (REDUCED_MOTION()) return;
    const mc = document.getElementById('ultrat-morph');
    if (!mc) return;
    cancelAnimationFrame(morphRaf);

    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const W = window.innerWidth;
    const H = window.innerHeight;
    mc.width = Math.round(W * dpr);
    mc.height = Math.round(H * dpr);
    mc.style.width = W + 'px';
    mc.style.height = H + 'px';
    mc.hidden = false;

    const mctx = mc.getContext('2d');
    mctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const pal = activePalette();
    playTone('morph');

    if (!morphCache[tab]) morphCache[tab] = buildMorphShape(tab);
    const pts = morphCache[tab];

    const LABELS = {
      chat: 'ULTRA-T // OPENCODE CHAT',
      market: 'ULTRA-T // MODULE VAULT',
      tunnel: 'ULTRA-T // ORBITAL RELAY',
      agents: 'ULTRA-T // NEURAL CORE',
      more: 'ULTRA-T // SYSTEM MATRIX',
      home: 'ULTRA-T // CORE HUD',
    };
    const label = LABELS[tab] || 'ULTRA-T // SYNC';
    const startTs = performance.now();
    const DUR = 540;
    const cx = W * 0.5;
    const cy = H * 0.46;
    const scale = Math.min(W, H) * 0.34;
    const glyphs = '.:=+*#%@';

    function step(now) {
      const p = clamp((now - startTs) / DUR, 0, 1);
      mctx.clearRect(0, 0, W, H);

      const veil = p < 0.2 ? p / 0.2 : (p > 0.72 ? (1 - p) / 0.28 : 1);
      mctx.fillStyle = `rgba(0, 0, 0, ${(0.86 * veil).toFixed(3)})`;
      mctx.fillRect(0, 0, W, H);

      // Rotate 3D ASCII target sculpture as it locks in
      const ang = p * Math.PI * 1.15;
      const cosA = Math.cos(ang), sinA = Math.sin(ang);
      const explode = p < 0.32 ? (1 - p / 0.32) * 0.55 : 0;

      mctx.font = '700 11px "JetBrains Mono", ui-monospace, Menlo, monospace';
      mctx.textAlign = 'center';
      mctx.textBaseline = 'middle';
      mctx.globalAlpha = veil;

      for (let i = 0; i < pts.length; i += 4) {
        const x0 = pts[i] * (1 + explode);
        const y0 = pts[i + 1] * (1 + explode);
        const z0 = pts[i + 2];
        const accent = pts[i + 3] > 0.5;

        const rx = x0 * cosA - z0 * sinA;
        const rz = x0 * sinA + z0 * cosA;
        const inv = 1 / (2.8 - rz);
        const sx = cx + rx * scale * inv * 2.1;
        const sy = cy + y0 * scale * inv * 2.1;
        const gi = clamp(Math.floor(((rz + 1.2) / 2.4) * (glyphs.length - 1)), 0, glyphs.length - 1);

        mctx.fillStyle = accent ? pal.accent : pal.circuit[2];
        mctx.fillText(glyphs[gi], sx, sy);
      }

      // Crisp HUD label
      mctx.fillStyle = pal.bright;
      mctx.font = '700 11px "JetBrains Mono", ui-monospace, Menlo, monospace';
      mctx.fillText(label, cx, cy + scale * 0.85);
      mctx.globalAlpha = 1;

      if (p < 1) {
        morphRaf = requestAnimationFrame(step);
      } else {
        mc.hidden = true;
        mctx.clearRect(0, 0, W, H);
      }
    }
    morphRaf = requestAnimationFrame(step);
  }

  /* ============================================================================
     5. PUBLIC API (Backwards compatible + Explicit Real State Controls)
     ============================================================================ */
  function setState(modeName, opts = {}) {
    const up = String(modeName || 'READY').toUpperCase();
    const valid = ['READY', 'THINKING', 'EXECUTING', 'SUCCESS', 'ERROR'].includes(up) ? up : 'READY';
    st.mode = valid;
    if (valid === 'SUCCESS') {
      st.modeUntil = st.time + (opts.duration || 1.45);
      if (opts.sound !== false) playTone('upgrade');
    } else if (valid === 'ERROR') {
      st.modeUntil = st.time + (opts.duration || 2.8);
      if (opts.sound !== false) playTone('error');
    } else {
      st.modeUntil = 0;
    }
    syncDomState();
    if (REDUCED_MOTION()) renderFrame();
  }

  function react(mood = 'happy') {
    const map = {
      idle: 'READY',
      ready: 'READY',
      thinking: 'THINKING',
      executing: 'EXECUTING',
      happy: 'SUCCESS',
      wink: 'SUCCESS',
      success: 'SUCCESS',
      alert: 'ERROR',
      error: 'ERROR',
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
    syncDomState();
    playTone('chirp');
    if (REDUCED_MOTION()) renderFrame();
  }

  function setEvil(on) {
    st.evil = Boolean(on);
    syncDomState();
    if (REDUCED_MOTION()) renderFrame();
  }

  function setBusy(on, executing = false) {
    if (!on) setState('READY');
    else setState(executing ? 'EXECUTING' : 'THINKING');
  }

  window.ultrat = { setState, react, say, setColor, setEvil, setBusy, morphTo, playTone };

  function bindStage() {
    const pet = document.getElementById('pet');
    if (pet) {
      pet.addEventListener('pointerdown', e => {
        st.dragging = true;
        st.dragLastX = e.clientX;
      }, { passive: true });
      window.addEventListener('pointermove', e => {
        if (!st.dragging) return;
        const dx = e.clientX - st.dragLastX;
        st.dragLastX = e.clientX;
        st.dragYaw = clamp(st.dragYaw + dx * 0.014, -1.6, 1.6);
        if (REDUCED_MOTION()) renderFrame();
      }, { passive: true });
      window.addEventListener('pointerup', () => { st.dragging = false; }, { passive: true });
      pet.addEventListener('click', () => {
        st.scanPulse = 1.0;
        playTone('chirp');
        if (REDUCED_MOTION()) renderFrame();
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

    if (canvas && 'IntersectionObserver' in window) {
      const io = new IntersectionObserver(entries => {
        st.visible = Boolean(entries[0]?.isIntersecting);
      }, { threshold: 0.05 });
      io.observe(canvas);
    }

    window.addEventListener('resize', () => {
      setupCanvas();
      renderFrame();
    }, { passive: true });
  }

  function init() {
    setupCanvas();
    bindStage();
    syncDomState();
    if (ctx) {
      renderFrame();
      if (!REDUCED_MOTION()) st.raf = requestAnimationFrame(loop);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
