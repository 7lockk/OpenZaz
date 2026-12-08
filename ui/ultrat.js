/* openzaz/ui/ultrat.js — Classic Ben 10 Ultra-T (Upgrade) full-body & tech-merge animations (60fps, zero shadowBlur) */
(() => {
  'use strict';

  const PALETTES = {
    green:  { main: '#00ff55', bright: '#b8ffd0', glow: 'rgba(0,255,85,0.28)',  soft: 'rgba(0,255,85,0.12)',  dim: '#0a5e28' },
    purple: { main: '#b967ff', bright: '#ecd2ff', glow: 'rgba(185,103,255,0.28)', soft: 'rgba(185,103,255,0.12)', dim: '#4a1b7a' },
    cyan:   { main: '#00e5ff', bright: '#ccf9ff', glow: 'rgba(0,229,255,0.28)',  soft: 'rgba(0,229,255,0.12)',  dim: '#085966' },
    red:    { main: '#ff2a55', bright: '#ffc8d4', glow: 'rgba(255,42,85,0.28)',  soft: 'rgba(255,42,85,0.12)',  dim: '#6e0d22' },
    gold:   { main: '#ffc82e', bright: '#fff1bf', glow: 'rgba(255,200,46,0.28)', soft: 'rgba(255,200,46,0.12)', dim: '#6e5107' },
  };

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeOutCubic = t => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  const easeInOutCubic = t => {
    const x = clamp(t, 0, 1);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  };
  const easeOutBack = t => {
    const x = clamp(t, 0, 1);
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  };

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
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.exponentialRampToValueAtTime(520, now + 0.11);
        osc.frequency.exponentialRampToValueAtTime(980, now + 0.24);
        gain.gain.setValueAtTime(0.032, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
        osc.start(now);
        osc.stop(now + 0.29);
      } else if (kind === 'beam') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(860, now);
        osc.frequency.exponentialRampToValueAtTime(340, now + 0.14);
        gain.gain.setValueAtTime(0.03, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
        osc.start(now);
        osc.stop(now + 0.17);
      } else {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.exponentialRampToValueAtTime(760, now + 0.08);
        gain.gain.setValueAtTime(0.025, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
        osc.start(now);
        osc.stop(now + 0.13);
      }
    } catch {}
  }

  /* Fast 2-pass neon stroke (ZERO ctx.shadowBlur for locked 60fps on Android Chrome) */
  function neonStroke(ctx, pal, width = 2.0, alpha = 1.0, tracePath) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    tracePath(ctx);
    ctx.strokeStyle = pal.glow;
    ctx.globalAlpha = 0.72 * alpha;
    ctx.lineWidth = width * 3.1;
    ctx.stroke();

    ctx.strokeStyle = pal.main;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = width;
    ctx.stroke();
    ctx.restore();
  }

  function drawNode(ctx, x, y, r, pal, alpha = 1) {
    ctx.save();
    ctx.globalAlpha = 0.35 * alpha;
    ctx.fillStyle = pal.main;
    ctx.beginPath();
    ctx.arc(x, y, r * 2.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = pal.bright;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawPolyline(ctx, pts) {
    if (!pts.length) return;
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  }

  function samplePolyline(pts, u) {
    if (pts.length < 2) return pts[0] || [0, 0];
    let total = 0;
    const lens = [];
    for (let i = 1; i < pts.length; i++) {
      const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      lens.push(d);
      total += d;
    }
    let target = clamp(u, 0, 1) * total;
    for (let i = 0; i < lens.length; i++) {
      if (target <= lens[i] || i === lens.length - 1) {
        const f = lens[i] > 0 ? target / lens[i] : 0;
        return [lerp(pts[i][0], pts[i + 1][0], f), lerp(pts[i][1], pts[i + 1][1], f)];
      }
      target -= lens[i];
    }
    return pts[pts.length - 1];
  }

  /* ============================================================================
     1. FULL-BODY CLASSIC BEN 10 (2005) ULTRA-T CHARACTER RENDERER
     ============================================================================ */
  const state = {
    color: 'green',
    evil: false,
    mood: 'idle',
    moodUntil: 0,
    busy: false,
    beamUntil: 0,
    lookX: 0,
    lookY: 0,
    blink: 0,
    nextBlink: 2.6,
    visible: true,
    raf: 0,
    lastTs: 0,
    time: 0,
    bubbleTimer: 0,
  };

  function getPal() {
    if (state.evil) return PALETTES.red;
    return PALETTES[state.color] || PALETTES.green;
  }

  function drawUpgradeEye(ctx, cx, cy, rx, ry, pal, t, opts = {}) {
    const blinkScale = opts.blinkScale ?? 1;
    const mood = opts.mood || 'idle';
    const busy = Boolean(opts.busy);
    const lx = (opts.lookX || 0) * 3.5;
    const ly = (opts.lookY || 0) * 2.2;
    const pulse = 0.92 + 0.08 * Math.sin(t * 4.2);

    ctx.save();
    ctx.translate(cx + lx, cy + ly);

    // Outer ambient halo (no shadowBlur)
    ctx.fillStyle = pal.soft;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx * 1.48 * pulse, ry * 1.48 * blinkScale * pulse, 0, 0, Math.PI * 2);
    ctx.fill();

    // Dark optic recess
    ctx.fillStyle = '#020403';
    ctx.beginPath();
    ctx.ellipse(0, 0, rx * 1.05, Math.max(2, ry * 1.05 * blinkScale), 0, 0, Math.PI * 2);
    ctx.fill();

    // Iconic Ben 10 Upgrade thick glowing green ring eye
    const rScaleY = Math.max(0.08, blinkScale);
    ctx.save();
    ctx.scale(1, rScaleY);

    if (mood === 'happy' || mood === 'wink') {
      // Expressive happy optic curve
      neonStroke(ctx, pal, 4.4, 1, c => {
        c.arc(0, 3, rx * 0.86, Math.PI * 1.08, Math.PI * 1.92);
      });
      neonStroke(ctx, { ...pal, main: pal.bright }, 1.6, 0.95, c => {
        c.arc(0, 3, rx * 0.86, Math.PI * 1.12, Math.PI * 1.88);
      });
    } else {
      // Full glowing ring
      neonStroke(ctx, pal, 4.6, 1, c => {
        c.ellipse(0, 0, rx * 0.88, ry * 0.88, 0, 0, Math.PI * 2);
      });
      // Crisp bright inner core stroke
      ctx.strokeStyle = pal.bright;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx * 0.88, ry * 0.88, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Inner dark center + fine concentric micro-ring
      ctx.fillStyle = '#030805';
      ctx.beginPath();
      ctx.ellipse(0, 0, rx * 0.56, ry * 0.56, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = pal.main;
      ctx.globalAlpha = 0.45 + 0.25 * Math.sin(t * 5);
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx * 0.36, ry * 0.36, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;

      // Active thinking / streaming spinning reticle segments
      if (busy || mood === 'alert') {
        ctx.save();
        ctx.rotate(t * (busy ? 4.4 : 2.6));
        ctx.strokeStyle = pal.bright;
        ctx.lineWidth = 1.9;
        for (let i = 0; i < 4; i++) {
          const a = i * (Math.PI / 2);
          ctx.beginPath();
          ctx.arc(0, 0, rx * 1.18, a, a + 0.55);
          ctx.stroke();
        }
        ctx.restore();
      }
    }
    ctx.restore();
    ctx.restore();
  }

  function drawOmnitrixEmblem(ctx, cx, cy, r, pal, t) {
    ctx.save();
    ctx.translate(cx, cy);

    // Metallic dark outer bezel
    ctx.fillStyle = '#0a0f0c';
    ctx.strokeStyle = '#2b3a31';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Glowing green ring
    neonStroke(ctx, pal, 1.9, 0.95, c => {
      c.arc(0, 0, r * 0.95, 0, Math.PI * 2);
    });

    // Classic hourglass / twin-triangle core
    ctx.fillStyle = pal.main;
    ctx.globalAlpha = 0.85 + 0.15 * Math.sin(t * 3.5);
    ctx.beginPath();
    ctx.moveTo(-r * 0.62, -r * 0.58);
    ctx.lineTo(r * 0.62, -r * 0.58);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(-r * 0.62, r * 0.58);
    ctx.lineTo(r * 0.62, r * 0.58);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fill();

    // Inner bright diamond sparkle
    ctx.fillStyle = pal.bright;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawFullUltraT(ctx, W, H, t) {
    const pal = getPal();
    ctx.clearRect(0, 0, W, H);

    const cx = W * 0.5;
    const breath = Math.sin(t * 2.4) * 2.2;
    const floatY = Math.sin(t * 1.9) * 3.5;
    const armWave = Math.sin(t * 2.2) * 0.045;
    const isBeam = t < state.beamUntil;
    const activeMood = t < state.moodUntil ? state.mood : (state.busy ? 'thinking' : 'idle');

    // Subtle ground hologram pad beneath feet
    const padY = H - 22;
    ctx.save();
    ctx.fillStyle = pal.soft;
    ctx.beginPath();
    ctx.ellipse(cx, padY, 64, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    neonStroke(ctx, pal, 1.4, 0.72, c => {
      c.ellipse(cx, padY, 56, 8.5, 0, 0, Math.PI * 2);
    });
    // Rotating ticks on pad
    ctx.strokeStyle = pal.main;
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 6; i++) {
      const a = t * 0.9 + (i * Math.PI) / 3;
      const x1 = cx + Math.cos(a) * 44;
      const y1 = padY + Math.sin(a) * 6.5;
      const x2 = cx + Math.cos(a) * 54;
      const y2 = padY + Math.sin(a) * 8.2;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
    ctx.restore();

    ctx.save();
    ctx.translate(cx, floatY);

    // Floating nanite droplets orbiting Upgrade
    for (let i = 0; i < 6; i++) {
      const ang = t * (0.9 + i * 0.12) + i * 1.1;
      const ox = Math.cos(ang) * (66 + (i % 3) * 14);
      const oy = 126 + Math.sin(ang * 1.3) * 70;
      drawNode(ctx, ox, oy, 1.5 + (i % 2) * 0.7, pal, 0.55);
    }

    // ---- 1. SILHOUETTE BODY FILL (Liquid-metal black Galvanic Mechamorph) ----
    const bodyGrad = ctx.createLinearGradient(-55, 25, 55, 270);
    bodyGrad.addColorStop(0, '#0c1310');
    bodyGrad.addColorStop(0.5, '#050807');
    bodyGrad.addColorStop(1, '#020403');

    // Legs (sleek athletic stance)
    ctx.fillStyle = bodyGrad;
    ctx.strokeStyle = '#14261c';
    ctx.lineWidth = 1.2;

    // Left Leg
    ctx.beginPath();
    ctx.moveTo(-24, 174);
    ctx.quadraticCurveTo(-32, 212, -30, 248);
    ctx.quadraticCurveTo(-31, 266, -42, 272);
    ctx.quadraticCurveTo(-36, 277, -18, 274);
    ctx.quadraticCurveTo(-13, 265, -14, 245);
    ctx.quadraticCurveTo(-10, 214, -4, 184);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Right Leg
    ctx.beginPath();
    ctx.moveTo(24, 174);
    ctx.quadraticCurveTo(32, 212, 30, 248);
    ctx.quadraticCurveTo(31, 266, 42, 272);
    ctx.quadraticCurveTo(36, 277, 18, 274);
    ctx.quadraticCurveTo(13, 265, 14, 245);
    ctx.quadraticCurveTo(10, 214, 4, 184);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Left Arm (fluid hero pose, slightly raised)
    ctx.save();
    ctx.translate(-39, 96 + breath * 0.5);
    ctx.rotate(armWave + (activeMood === 'happy' ? -0.18 : 0));
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.quadraticCurveTo(-24, -4, -30, 28);
    ctx.quadraticCurveTo(-34, 58, -26, 82);
    // Tapered Upgrade fingers
    ctx.lineTo(-32, 95);
    ctx.lineTo(-24, 91);
    ctx.lineTo(-22, 99);
    ctx.lineTo(-15, 90);
    ctx.lineTo(-10, 94);
    ctx.lineTo(-10, 80);
    ctx.quadraticCurveTo(-16, 54, -10, 28);
    ctx.quadraticCurveTo(-4, 12, 8, 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Left arm Upgrade circuits
    const lArmTrace1 = [[-6, -4], [-18, 6], [-22, 32], [-18, 56], [-21, 78]];
    const lArmTrace2 = [[-13, 18], [-25, 28], [-25, 48]];
    neonStroke(ctx, pal, 1.5, 0.9, c => { drawPolyline(c, lArmTrace1); drawPolyline(c, lArmTrace2); });
    const pLA = samplePolyline(lArmTrace1, (t * 0.55) % 1);
    drawNode(ctx, pLA[0], pLA[1], 2.1, pal, 0.95);
    drawNode(ctx, -21, 78, 1.7, pal, 0.85);
    ctx.restore();

    // Right Arm
    ctx.save();
    ctx.translate(39, 96 + breath * 0.5);
    ctx.rotate(-armWave + (state.busy ? -0.22 : (activeMood === 'happy' ? 0.18 : 0)));
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.quadraticCurveTo(24, -4, 30, 28);
    ctx.quadraticCurveTo(34, 58, 26, 82);
    ctx.lineTo(32, 95);
    ctx.lineTo(24, 91);
    ctx.lineTo(22, 99);
    ctx.lineTo(15, 90);
    ctx.lineTo(10, 94);
    ctx.lineTo(10, 80);
    ctx.quadraticCurveTo(16, 54, 10, 28);
    ctx.quadraticCurveTo(4, 12, -8, 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Right arm Upgrade circuits
    const rArmTrace1 = [[6, -4], [18, 6], [22, 32], [18, 56], [21, 78]];
    const rArmTrace2 = [[13, 18], [25, 28], [25, 48]];
    neonStroke(ctx, pal, 1.5, 0.9, c => { drawPolyline(c, rArmTrace1); drawPolyline(c, rArmTrace2); });
    const pRA = samplePolyline(rArmTrace1, (t * 0.55 + 0.5) % 1);
    drawNode(ctx, pRA[0], pRA[1], 2.1, pal, 0.95);
    drawNode(ctx, 21, 78, 1.7, pal, 0.85);
    ctx.restore();

    // Torso + Continuous Neck + Sleek Aerodynamic Head (Classic 2005 Upgrade shape)
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    // Top of smooth dome head
    ctx.moveTo(0, 18 + breath * 0.4);
    ctx.bezierCurveTo(26, 18, 34, 34, 30, 56);
    // Fluid jaw/neck curve seamlessly into broad shoulders
    ctx.bezierCurveTo(27, 68, 24, 74, 44, 84 + breath * 0.4);
    // Broad athletic shoulders down to tapered waist
    ctx.bezierCurveTo(50, 96, 44, 122, 31, 146);
    ctx.bezierCurveTo(27, 158, 28, 170, 24, 182);
    // Pelvis curve
    ctx.quadraticCurveTo(0, 192, -24, 182);
    ctx.bezierCurveTo(-28, 170, -27, 158, -31, 146);
    ctx.bezierCurveTo(-44, 122, -50, 96, -44, 84 + breath * 0.4);
    ctx.bezierCurveTo(-24, 74, -27, 68, -30, 56);
    ctx.bezierCurveTo(-34, 34, -26, 18, 0, 18 + breath * 0.4);
    ctx.closePath();
    ctx.fill();

    // Subtle specular liquid-metal rim on head & shoulders
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // ---- 2. SIGNATURE CLASSIC BEN 10 WHITE CHEST & BELLY FRONT PANEL ----
    const whiteGrad = ctx.createLinearGradient(0, 74, 0, 182);
    whiteGrad.addColorStop(0, '#f5faf6');
    whiteGrad.addColorStop(0.55, '#e2ece6');
    whiteGrad.addColorStop(1, '#c3d2c9');

    ctx.fillStyle = whiteGrad;
    ctx.beginPath();
    // Collar curve under chin
    ctx.moveTo(0, 73 + breath * 0.4);
    ctx.bezierCurveTo(18, 73, 27, 82, 28, 96 + breath * 0.4);
    // Pectoral flare -> tapered waist -> sleek lower belly chevron
    ctx.bezierCurveTo(29, 114, 21, 130, 18, 148);
    ctx.bezierCurveTo(16, 162, 13, 174, 0, 183);
    ctx.bezierCurveTo(-13, 174, -16, 162, -18, 148);
    ctx.bezierCurveTo(-21, 130, -29, 114, -28, 96 + breath * 0.4);
    ctx.bezierCurveTo(-27, 82, -18, 73, 0, 73 + breath * 0.4);
    ctx.closePath();
    ctx.fill();

    // Crisp glowing neon circuit outline hugging the white chest plate
    neonStroke(ctx, pal, 1.85, 0.95, c => {
      c.moveTo(0, 73 + breath * 0.4);
      c.bezierCurveTo(18, 73, 27, 82, 28, 96 + breath * 0.4);
      c.bezierCurveTo(29, 114, 21, 130, 18, 148);
      c.bezierCurveTo(16, 162, 13, 174, 0, 183);
      c.bezierCurveTo(-13, 174, -16, 162, -18, 148);
      c.bezierCurveTo(-21, 130, -29, 114, -28, 96 + breath * 0.4);
      c.bezierCurveTo(-27, 82, -18, 73, 0, 73 + breath * 0.4);
    });

    // Subtle chest anatomical contour lines on white plate
    ctx.strokeStyle = 'rgba(0, 40, 18, 0.14)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(-18, 114);
    ctx.quadraticCurveTo(0, 121, 18, 114);
    ctx.moveTo(-13, 136);
    ctx.quadraticCurveTo(0, 141, 13, 136);
    ctx.stroke();

    // Centered Omnitrix-style emblem on the white chest!
    drawOmnitrixEmblem(ctx, 0, 104 + breath * 0.4, 10.5, pal, t);

    // ---- 3. AUTHENTIC SYMMETRICAL BEN 10 PCB CIRCUIT GRID ----
    const circuits = [
      // Crown & forehead orthogonal PCB lines framing the eye
      [[0, 19], [0, 29]],
      [[-10, 22], [-10, 31], [-22, 39], [-22, 54], [-15, 64]],
      [[10, 22], [10, 31], [22, 39], [22, 54], [15, 64]],
      [[-27, 46], [-20, 46]],
      [[27, 46], [20, 46]],
      // Collar / shoulders
      [[-16, 70], [-30, 78], [-42, 88], [-39, 106]],
      [[16, 70], [30, 78], [42, 88], [39, 106]],
      // Side rib flanks (black sections beside white torso)
      [[-37, 102], [-31, 114], [-31, 132], [-24, 146]],
      [[37, 102], [31, 114], [31, 132], [24, 146]],
      [[-28, 122], [-36, 122]],
      [[28, 122], [36, 122]],
      // Left leg circuits
      [[-20, 182], [-24, 206], [-18, 222], [-22, 248], [-32, 267]],
      [[-12, 192], [-16, 214]],
      // Right leg circuits
      [[20, 182], [24, 206], [18, 222], [22, 248], [32, 267]],
      [[12, 192], [16, 214]],
    ];

    neonStroke(ctx, pal, 1.55, 0.9, c => {
      for (const poly of circuits) drawPolyline(c, poly);
    });

    // Traveling circuit energy pulses along flanks & legs
    const pulsePaths = [circuits[1], circuits[2], circuits[7], circuits[8], circuits[11], circuits[13]];
    for (let i = 0; i < pulsePaths.length; i++) {
      const pt = samplePolyline(pulsePaths[i], (t * 0.48 + i * 0.19) % 1);
      drawNode(ctx, pt[0], pt[1], 1.85, pal, 0.92);
    }

    // ---- 4. ICONIC GLOWING GREEN RING EYE ----
    const blinkScale = state.blink > 0 ? Math.max(0.06, 1 - Math.sin(state.blink * Math.PI)) : 1;
    drawUpgradeEye(ctx, 0, 48 + breath * 0.4, 14.5, 11.5, pal, t, {
      blinkScale,
      mood: activeMood,
      busy: state.busy,
      lookX: state.lookX,
      lookY: state.lookY,
    });

    // Optional green optic plasma beam on tap/action!
    if (isBeam) {
      const bf = clamp((state.beamUntil - t) / 0.36, 0, 1);
      ctx.save();
      ctx.globalAlpha = bf;
      neonStroke(ctx, pal, 5.5 * bf + 1.5, bf, c => {
        c.moveTo(0, 48 + breath * 0.4);
        c.lineTo(0, -14);
      });
      drawNode(ctx, 0, 48 + breath * 0.4, 5 * bf, pal, bf);
      ctx.restore();
    }

    ctx.restore();
  }

  /* ============================================================================
     2. CINEMATIC TECH-MERGE & UPGRADE TRANSITION ANIMATIONS (morphTo(tab))
     ============================================================================ */
  let morphRaf = 0;

  function drawUpgradeGelBlob(ctx, cx, cy, r, pal, t, spikes = 9) {
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i <= 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      const wobble = 1 + 0.16 * Math.sin(a * spikes + t * 14) + 0.09 * Math.cos(a * (spikes - 3) - t * 11);
      const x = cx + Math.cos(a) * r * wobble;
      const y = cy + Math.sin(a) * r * wobble;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = '#050a07';
    ctx.fill();
    neonStroke(ctx, pal, 2.2, 0.95, c => {
      for (let i = 0; i <= 48; i++) {
        const a = (i / 48) * Math.PI * 2;
        const wobble = 1 + 0.16 * Math.sin(a * spikes + t * 14) + 0.09 * Math.cos(a * (spikes - 3) - t * 11);
        const x = cx + Math.cos(a) * r * wobble;
        const y = cy + Math.sin(a) * r * wobble;
        if (i === 0) c.moveTo(x, y);
        else c.lineTo(x, y);
      }
      c.closePath();
    });
    ctx.restore();
  }

  function drawMorphTech(ctx, tab, cx, cy, mergeP, upP, pal, t) {
    // mergeP: 0..1 liquid covering hardware; upP: 0..1 hardware morphing into Upgraded Cyber form
    const u = easeOutBack(upP);

    if (tab === 'chat') {
      // Plain smartphone -> Upgraded Cyber Terminal Deck with holographic wings + Upgrade Eye!
      const w = lerp(74, 118, clamp(u, 0, 1.12));
      const h = lerp(128, 152, clamp(u, 0, 1.12));
      const rx = cx - w / 2;
      const ry = cy - h / 2;

      // Pop-out cyber side wings
      if (upP > 0.05) {
        const wingW = 34 * clamp(u, 0, 1.15);
        ctx.fillStyle = '#060c08';
        for (const dir of [-1, 1]) {
          ctx.beginPath();
          const sx = cx + dir * (w / 2);
          ctx.moveTo(sx, cy - h * 0.34);
          ctx.lineTo(sx + dir * wingW, cy - h * 0.22);
          ctx.lineTo(sx + dir * wingW * 0.85, cy + h * 0.28);
          ctx.lineTo(sx, cy + h * 0.36);
          ctx.closePath();
          ctx.fill();
          neonStroke(ctx, pal, 2, upP, c => {
            c.moveTo(sx, cy - h * 0.34);
            c.lineTo(sx + dir * wingW, cy - h * 0.22);
            c.lineTo(sx + dir * wingW * 0.85, cy + h * 0.28);
            c.lineTo(sx, cy + h * 0.36);
          });
        }
      }

      // Main chassis (plain dark steel -> black Mechamorph armor)
      ctx.fillStyle = mergeP < 0.3 ? '#1e2428' : '#050a07';
      ctx.beginPath();
      ctx.roundRect(rx, ry, w, h, 14);
      ctx.fill();

      ctx.strokeStyle = mergeP < 0.2 ? '#4a5560' : pal.main;
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // Glowing Upgrade circuits crawling across the phone
      if (mergeP > 0.1) {
        const sweep = clamp((mergeP - 0.1) / 0.85, 0, 1);
        neonStroke(ctx, pal, 2.2, sweep, c => {
          c.roundRect(rx, ry, w, h, 14);
          // Internal PCB lines
          c.moveTo(rx + 12, ry + 18); c.lineTo(rx + w * 0.35, ry + 18); c.lineTo(rx + w * 0.42, ry + 30);
          c.moveTo(rx + w - 12, ry + 18); c.lineTo(rx + w * 0.65, ry + 18); c.lineTo(rx + w * 0.58, ry + 30);
          c.moveTo(rx + 12, ry + h - 22); c.lineTo(rx + w - 12, ry + h - 22);
        });
      }

      // Upgraded screen HUD code bars + Upgrade Eye awakening!
      if (upP > 0.1) {
        drawUpgradeEye(ctx, cx, cy - 16, 20 * clamp(upP, 0, 1), 15 * clamp(upP, 0, 1), pal, t, { busy: true });
        for (let i = 0; i < 3; i++) {
          const bw = (w - 34) * (0.45 + 0.45 * Math.abs(Math.sin(t * 7 + i))) * clamp(upP, 0, 1);
          ctx.fillStyle = i === 0 ? pal.bright : pal.main;
          ctx.globalAlpha = 0.78 * upP;
          ctx.fillRect(rx + 17, cy + 20 + i * 13, bw, 5);
        }
        ctx.globalAlpha = 1;
      }
      return;
    }

    if (tab === 'market') {
      // Plain 3D Cargo Crate -> Ultra-T merges into box, coats it in glowing circuits, opens upgraded Cyber Vault!
      const s = lerp(52, 68, clamp(u, 0, 1.12));
      const lidLift = 26 * clamp(u, 0, 1.1);

      // Isometric box base
      ctx.fillStyle = mergeP < 0.3 ? '#242a2e' : '#050a07';
      ctx.beginPath();
      ctx.moveTo(cx, cy - s * 0.15);
      ctx.lineTo(cx + s, cy - s * 0.55);
      ctx.lineTo(cx + s, cy + s * 0.48);
      ctx.lineTo(cx, cy + s * 0.92);
      ctx.lineTo(cx - s, cy + s * 0.48);
      ctx.lineTo(cx - s, cy - s * 0.55);
      ctx.closePath();
      ctx.fill();

      // Floating upgraded lid panels
      ctx.fillStyle = mergeP < 0.3 ? '#30383e' : '#07110b';
      ctx.beginPath();
      ctx.moveTo(cx, cy - s * 0.98 - lidLift);
      ctx.lineTo(cx + s * 1.06, cy - s * 0.55 - lidLift * 0.85);
      ctx.lineTo(cx, cy - s * 0.12 - lidLift * 0.7);
      ctx.lineTo(cx - s * 1.06, cy - s * 0.55 - lidLift * 0.85);
      ctx.closePath();
      ctx.fill();

      // Upgrade circuit frame over all 3D edges
      neonStroke(ctx, pal, 2.3, clamp(mergeP * 1.2, 0.25, 1), c => {
        c.moveTo(cx - s, cy - s * 0.55); c.lineTo(cx, cy - s * 0.15); c.lineTo(cx + s, cy - s * 0.55);
        c.lineTo(cx + s, cy + s * 0.48); c.lineTo(cx, cy + s * 0.92); c.lineTo(cx - s, cy + s * 0.48); c.closePath();
        c.moveTo(cx, cy - s * 0.15); c.lineTo(cx, cy + s * 0.92);
        // Lid edges
        c.moveTo(cx, cy - s * 0.98 - lidLift);
        c.lineTo(cx + s * 1.06, cy - s * 0.55 - lidLift * 0.85);
        c.lineTo(cx, cy - s * 0.12 - lidLift * 0.7);
        c.lineTo(cx - s * 1.06, cy - s * 0.55 - lidLift * 0.85);
        c.closePath();
      });

      // Glowing Upgrade eye emerging from inside the upgraded box!
      if (upP > 0.08) {
        drawUpgradeEye(ctx, cx, cy - s * 0.32 - lidLift * 0.25, 22 * clamp(upP, 0, 1), 15 * clamp(upP, 0, 1), pal, t, { busy: true });
        // Energy beams shooting out of crate
        for (let i = -1; i <= 1; i++) {
          neonStroke(ctx, pal, 1.8, upP * 0.8, c => {
            c.moveTo(cx + i * 20, cy - s * 0.2);
            c.lineTo(cx + i * 44, cy - s * 1.25 - lidLift);
          });
        }
      }
      return;
    }

    if (tab === 'tunnel') {
      // Plain antenna -> Upgraded Orbital Hyper-Relay Tower emitting glowing green IPv6 signal rings!
      const h = lerp(90, 134, clamp(u, 0, 1.1));
      const baseW = lerp(34, 62, clamp(u, 0, 1.1));

      ctx.fillStyle = '#050a07';
      ctx.beginPath();
      ctx.moveTo(cx, cy - h * 0.58);
      ctx.lineTo(cx + baseW * 0.55, cy + h * 0.48);
      ctx.lineTo(cx - baseW * 0.55, cy + h * 0.48);
      ctx.closePath();
      ctx.fill();

      neonStroke(ctx, pal, 2.4, clamp(mergeP * 1.2, 0.3, 1), c => {
        c.moveTo(cx, cy - h * 0.58);
        c.lineTo(cx + baseW * 0.55, cy + h * 0.48);
        c.lineTo(cx - baseW * 0.55, cy + h * 0.48);
        c.closePath();
        // Cross struts
        c.moveTo(cx - baseW * 0.22, cy - h * 0.05); c.lineTo(cx + baseW * 0.22, cy - h * 0.05);
        c.moveTo(cx - baseW * 0.38, cy + h * 0.22); c.lineTo(cx + baseW * 0.38, cy + h * 0.22);
      });

      // Signal rings & Upgrade Eye at apex
      const topY = cy - h * 0.58;
      for (let i = 0; i < 3; i++) {
        const rr = (18 + ((t * 95 + i * 32) % 92)) * clamp(upP + 0.2, 0, 1);
        const alpha = (1 - rr / 115) * clamp(upP, 0, 1);
        if (alpha > 0.04) {
          neonStroke(ctx, pal, 2.0, alpha, c => { c.arc(cx, topY, rr, 0, Math.PI * 2); });
        }
      }
      if (upP > 0.05) {
        drawUpgradeEye(ctx, cx, cy + 12, 17 * clamp(upP, 0, 1), 12 * clamp(upP, 0, 1), pal, t, { busy: true });
      }
      return;
    }

    if (tab === 'agents') {
      // Dark silicon chip -> Upgraded Neural Core with glowing energy conduits & spinning optic!
      const s = lerp(46, 62, clamp(u, 0, 1.1));
      const pinLen = lerp(12, 34, clamp(u, 0, 1.15));

      ctx.fillStyle = '#050a07';
      ctx.beginPath();
      ctx.roundRect(cx - s, cy - s, s * 2, s * 2, 14);
      ctx.fill();

      neonStroke(ctx, pal, 2.3, clamp(mergeP * 1.2, 0.3, 1), c => {
        c.roundRect(cx - s, cy - s, s * 2, s * 2, 14);
        for (let i = -2; i <= 2; i++) {
          const off = i * (s * 0.34);
          c.moveTo(cx + off, cy - s); c.lineTo(cx + off, cy - s - pinLen);
          c.moveTo(cx + off, cy + s); c.lineTo(cx + off, cy + s + pinLen);
          c.moveTo(cx - s, cy + off); c.lineTo(cx - s - pinLen, cy + off);
          c.moveTo(cx + s, cy + off); c.lineTo(cx + s + pinLen, cy + off);
        }
      });

      if (upP > 0.08) {
        drawUpgradeEye(ctx, cx, cy, 24 * clamp(upP, 0, 1), 18 * clamp(upP, 0, 1), pal, t, { busy: true });
      }
      return;
    }

    // Default / 'more' / 'home': Upgraded Cyber Turbine Matrix
    const outerR = lerp(44, 68, clamp(u, 0, 1.15));
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(t * 2.4);
    neonStroke(ctx, pal, 2.6, clamp(mergeP * 1.2, 0.3, 1), c => {
      const teeth = 8;
      for (let i = 0; i < teeth; i++) {
        const a1 = (i / teeth) * Math.PI * 2;
        const a2 = ((i + 0.38) / teeth) * Math.PI * 2;
        const a3 = ((i + 0.52) / teeth) * Math.PI * 2;
        const a4 = ((i + 0.9) / teeth) * Math.PI * 2;
        const rIn = outerR * 0.74;
        const p1x = Math.cos(a1) * rIn, p1y = Math.sin(a1) * rIn;
        if (i === 0) c.moveTo(p1x, p1y); else c.lineTo(p1x, p1y);
        c.lineTo(Math.cos(a2) * outerR, Math.sin(a2) * outerR);
        c.lineTo(Math.cos(a3) * outerR, Math.sin(a3) * outerR);
        c.lineTo(Math.cos(a4) * rIn, Math.sin(a4) * rIn);
      }
      c.closePath();
    });
    ctx.restore();
    if (upP > 0.08) {
      drawUpgradeEye(ctx, cx, cy, 22 * clamp(upP, 0, 1), 17 * clamp(upP, 0, 1), pal, t, { busy: true });
    }
  }

  function morphTo(tab) {
    if (REDUCED_MOTION()) return;
    const canvas = document.getElementById('ultrat-morph');
    if (!canvas) return;
    cancelAnimationFrame(morphRaf);

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = window.innerWidth;
    const H = window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    canvas.hidden = false;

    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const pal = getPal();
    playTone('morph');

    const LABELS = {
      chat: 'UPGRADE // OPENCODE CHAT',
      market: 'UPGRADE // TECH VAULT',
      tunnel: 'UPGRADE // ORBITAL RELAY',
      agents: 'UPGRADE // NEURAL CORE',
      more: 'UPGRADE // OVERCLOCK MATRIX',
      home: 'ULTRA-T // ONLINE',
    };
    const label = LABELS[tab] || 'UPGRADE // SYNC';

    const startTs = performance.now();
    const DUR = 720;
    const cx = W * 0.5;
    const cy = H * 0.46;

    // Pre-generate liquid tendril angles for smooth 60fps splash
    const tendrils = Array.from({ length: 10 }, (_, i) => ({
      angle: (i / 10) * Math.PI * 2 + (i % 2 ? 0.18 : -0.14),
      dist: 120 + (i % 3) * 48,
      speed: 0.85 + (i % 4) * 0.12,
    }));

    function frame(now) {
      const elapsed = now - startTs;
      const p = clamp(elapsed / DUR, 0, 1);
      const t = elapsed * 0.001;
      ctx.clearRect(0, 0, W, H);

      // Fade in & fade out backdrop veil
      const veilAlpha = p < 0.16 ? p / 0.16 : (p > 0.74 ? (1 - p) / 0.26 : 1);
      ctx.fillStyle = `rgba(0, 0, 0, ${(0.84 * veilAlpha).toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);

      // Subtle green PCB scan lines during peak upgrade
      ctx.save();
      ctx.globalAlpha = 0.16 * veilAlpha;
      ctx.strokeStyle = pal.main;
      ctx.lineWidth = 1;
      const step = 42;
      const shift = (t * 90) % step;
      for (let y = shift; y < H; y += step) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
      }
      ctx.restore();

      // Phase 1 (0..0.38): Ultra-T liquefies from bottom/top tendrils & splashes onto the hardware
      const mergeP = easeInOutCubic(p / 0.44);
      // Phase 2 (0.34..0.82): Hardware physically upgrades with neon circuits & Upgrade Eye
      const upP = easeOutCubic((p - 0.30) / 0.48);

      ctx.save();
      ctx.globalAlpha = veilAlpha;

      // Liquid Mechamorph tendrils rushing into center hardware
      if (p < 0.62) {
        const tendAlpha = p < 0.38 ? 1 : (0.62 - p) / 0.24;
        for (const tr of tendrils) {
          const rOuter = lerp(tr.dist, 16, easeInOutCubic(clamp(p * 2.1 * tr.speed, 0, 1)));
          const sx = cx + Math.cos(tr.angle) * rOuter;
          const sy = cy + Math.sin(tr.angle) * rOuter;
          neonStroke(ctx, pal, 3.2 * tendAlpha, tendAlpha * 0.9, c => {
            c.moveTo(sx, sy);
            const mx = (sx + cx) * 0.5 + Math.cos(tr.angle + 1.5) * 18 * Math.sin(t * 10);
            const my = (sy + cy) * 0.5 + Math.sin(tr.angle + 1.5) * 18 * Math.sin(t * 10);
            c.quadraticCurveTo(mx, my, cx, cy);
          });
          drawNode(ctx, sx, sy, 3.4 * tendAlpha, pal, tendAlpha);
        }
      }

      // Liquid splash core during initial wrap
      if (p < 0.50) {
        const blobR = lerp(24, 92, easeOutCubic(p / 0.36)) * (p > 0.34 ? (0.50 - p) / 0.16 : 1);
        if (blobR > 4) drawUpgradeGelBlob(ctx, cx, cy, blobR, pal, t, 8);
      }

      // Draw the morphing target tech!
      drawMorphTech(ctx, tab, cx, cy, mergeP, upP, pal, t);

      // Shockwave upgrade ring burst when transformation locks in
      if (p > 0.42) {
        const sp = (p - 0.42) / 0.58;
        const ringR = lerp(28, Math.min(W, H) * 0.52, easeOutCubic(sp));
        const ringA = (1 - sp) * 0.9;
        neonStroke(ctx, pal, 2.8 * (1 - sp) + 0.8, ringA, c => {
          c.arc(cx, cy, ringR, 0, Math.PI * 2);
        });
      }

      // Minimal monospace tech readout below hardware
      if (p > 0.22 && p < 0.88) {
        ctx.font = '700 11px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = pal.bright;
        ctx.fillText(label, cx, cy + 128);
      }

      ctx.restore();

      if (p < 1) {
        morphRaf = requestAnimationFrame(frame);
      } else {
        canvas.hidden = true;
        ctx.clearRect(0, 0, W, H);
      }
    }

    morphRaf = requestAnimationFrame(frame);
  }

  /* ============================================================================
     3. PUBLIC API & LIFECYCLE
     ============================================================================ */
  let heroCanvas = null;
  let heroCtx = null;
  let heroW = 240;
  let heroH = 290;

  function setupHeroCanvas() {
    heroCanvas = document.getElementById('ultrat-canvas');
    if (!heroCanvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    heroW = 240;
    heroH = 290;
    heroCanvas.width = Math.round(heroW * dpr);
    heroCanvas.height = Math.round(heroH * dpr);
    heroCtx = heroCanvas.getContext('2d');
    heroCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver(entries => {
        state.visible = Boolean(entries[0]?.isIntersecting);
      }, { threshold: 0.05 });
      io.observe(heroCanvas);
    }

    const petBtn = document.getElementById('pet');
    if (petBtn) {
      petBtn.addEventListener('click', () => {
        state.beamUntil = state.time + 0.36;
        react('happy');
        playTone('beam');
        const quips = [
          'Circuitos prontos.',
          'Modo Upgrade ativo.',
          'Pode mandar o código.',
          'Tudo sincronizado.',
          'Nanotech 100%.',
        ];
        say(quips[Math.floor(Math.random() * quips.length)], { mood: 'wink', force: true });
      });
    }

    const pick = document.getElementById('pet-color');
    if (pick) {
      try {
        const saved = localStorage.getItem('openzaz.ultrat.color');
        if (saved && PALETTES[saved]) {
          state.color = saved;
          pick.value = saved;
        }
      } catch {}
      pick.addEventListener('change', () => setColor(pick.value));
    }

    // Subtle eye tracking on touch/pointer move
    window.addEventListener('pointermove', e => {
      if (!state.visible || !heroCanvas) return;
      const r = heroCanvas.getBoundingClientRect();
      if (!r.width) return;
      const dx = (e.clientX - (r.left + r.width / 2)) / 180;
      const dy = (e.clientY - (r.top + r.height * 0.25)) / 180;
      state.lookX = clamp(dx, -1, 1);
      state.lookY = clamp(dy, -1, 1);
    }, { passive: true });
  }

  function loop(ts) {
    state.raf = requestAnimationFrame(loop);
    if (document.hidden || !state.visible || !heroCtx) {
      state.lastTs = ts;
      return;
    }
    const dt = state.lastTs ? Math.min(0.05, (ts - state.lastTs) * 0.001) : 0.016;
    state.lastTs = ts;
    state.time += dt;

    // Natural blink timer
    if (state.blink > 0) {
      state.blink += dt * 6.5;
      if (state.blink >= 1) state.blink = 0;
    } else if (state.time >= state.nextBlink) {
      state.blink = 0.01;
      state.nextBlink = state.time + 2.4 + Math.random() * 3.4;
    }

    // Gentle decay of look direction back to center
    state.lookX *= 0.96;
    state.lookY *= 0.96;

    drawFullUltraT(heroCtx, heroW, heroH, state.time);
  }

  function react(mood = 'happy') {
    state.mood = mood;
    state.moodUntil = state.time + 2.2;
    const comp = document.querySelector('.companion');
    if (comp) comp.dataset.mood = mood;
    const moodEl = document.getElementById('mood');
    if (moodEl) {
      const labels = {
        idle: 'Online',
        happy: 'Upgrade',
        wink: 'Pronto',
        alert: 'Alerta',
        thinking: 'Processando',
      };
      moodEl.textContent = labels[mood] || 'Online';
    }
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
    clearTimeout(state.bubbleTimer);
    state.bubbleTimer = setTimeout(() => { el.hidden = true; }, 4200);
  }

  function setColor(color) {
    if (!PALETTES[color]) return;
    state.color = color;
    const comp = document.querySelector('.companion');
    if (comp) comp.dataset.color = color;
    try { localStorage.setItem('openzaz.ultrat.color', color); } catch {}
    playTone('chirp');
  }

  function setEvil(on) {
    state.evil = Boolean(on);
    const comp = document.querySelector('.companion');
    if (comp) comp.dataset.evil = state.evil ? '1' : '0';
  }

  function setBusy(on) {
    state.busy = Boolean(on);
    if (state.busy) react('thinking');
    else react('idle');
  }

  window.ultrat = { react, say, setColor, setEvil, setBusy, morphTo, playTone };

  function init() {
    setupHeroCanvas();
    if (heroCtx) {
      drawFullUltraT(heroCtx, heroW, heroH, 0);
      if (!REDUCED_MOTION()) state.raf = requestAnimationFrame(loop);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
