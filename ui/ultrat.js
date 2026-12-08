/* openzaz/ui/ultrat.js — Animated Ultra-T (Galvanic Mechamorph) [by Zaz] */
const ultrat = (() => {
  'use strict';

  const PALETTES = {
    green:  { main: '#00ff66', soft: '#b9ffd4', dim: '#004d1f' },
    purple: { main: '#b84dff', soft: '#ebd1ff', dim: '#3b1163' },
    cyan:   { main: '#00e5ff', soft: '#ccf8ff', dim: '#004954' },
    red:    { main: '#ff1e42', soft: '#ffc2cc', dim: '#590817' },
    gold:   { main: '#ffd000', soft: '#fff3b8', dim: '#594700' },
  };

  const MOODS = {
    idle:     ['Online', 0],
    wink:     ['Pronto!', 1100],
    happy:    ['Upgraded!', 1600],
    thinking: ['Sincronizando…', 1900],
    alert:    ['Alerta!', 2000],
    dizzy:    ['Sobrecarga…', 2400],
  };

  const PET_LINES = [
    'Ultra-T conectado, Zaz.',
    'Sistemas integrados.',
    'Circuitos em 100%.',
    'Pronto pro upgrade.',
  ];

  const canvas = document.getElementById('ultrat-canvas');
  const petBtn = document.getElementById('pet');
  const moodEl = document.getElementById('mood');
  const bubbleEl = document.getElementById('ultrat-bubble');
  const colorSel = document.getElementById('pet-color');
  const host = document.querySelector('.companion');

  let ctx = canvas ? canvas.getContext('2d') : null;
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
  let rafId = 0;

  const isMuted = () => { try { return localStorage.getItem('openzaz.ultrat.muted') === '1'; } catch { return false; } };
  const isReduced = () => { try { return localStorage.getItem('openzaz.ultrat.reduced') === '1'; } catch { return false; } };

  function activePalette() {
    if (evilMode) return PALETTES.red;
    return PALETTES[colorKey] || PALETTES.green;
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
      const tone = (type, f1, f2, off, dur, amp = 0.05) => {
        const o = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        o.type = type;
        o.frequency.setValueAtTime(f1, t + off);
        o.frequency.exponentialRampToValueAtTime(f2, t + off + dur);
        g.gain.setValueAtTime(0.0001, t + off);
        g.gain.exponentialRampToValueAtTime(amp, t + off + Math.min(0.018, dur * 0.25));
        g.gain.exponentialRampToValueAtTime(0.0001, t + off + dur);
        o.connect(g).connect(audioCtx.destination);
        o.onended = () => { o.disconnect(); g.disconnect(); };
        o.start(t + off);
        o.stop(t + off + dur + 0.02);
      };
      if (kind === 'upgrade') {
        tone('triangle', 320, 640, 0.00, 0.09, 0.055);
        tone('sine', 640, 1280, 0.08, 0.14, 0.05);
      } else if (kind === 'glitch') {
        tone('sawtooth', 420, 180, 0.00, 0.11, 0.045);
        tone('square', 240, 520, 0.09, 0.09, 0.035);
      } else {
        tone('sine', 480, 920, 0.00, 0.08, 0.05);
        tone('triangle', 920, 660, 0.07, 0.09, 0.04);
      }
    } catch {}
  }

  function showBubble(text, ms = 3200) {
    if (!bubbleEl || !text) return;
    bubbleEl.textContent = text;
    bubbleEl.hidden = false;
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(() => { bubbleEl.hidden = true; }, ms);
  }

  function say(text, opts = {}) {
    const { mood: m = 'happy', sound = 'chirp', force = false, duration = 3200 } = opts;
    if (isReduced() && !force) return false;
    const now = performance.now();
    if (!force && now - lastSpeak < 2600) return false;
    lastSpeak = now;
    if (m) setMood(m);
    showBubble(text, duration);
    if (sound) void playSound(sound);
    return true;
  }

  function drawTrace(c, pts, pal, phase, offset) {
    c.beginPath();
    pts.forEach(([x, y], i) => { if (i === 0) c.moveTo(x, y); else c.lineTo(x, y); });
    c.strokeStyle = pal.main;
    c.lineWidth = 3.2;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.shadowColor = pal.main;
    c.shadowBlur = 7;
    c.stroke();

    const segs = pts.length - 1;
    if (segs <= 0) return;
    const t = ((phase + offset) % 1 + 1) % 1;
    const scaled = t * segs;
    const idx = Math.min(segs - 1, Math.floor(scaled));
    const local = scaled - idx;
    const [x1, y1] = pts[idx];
    const [x2, y2] = pts[idx + 1];
    const px = x1 + (x2 - x1) * local;
    const py = y1 + (y2 - y1) * local;
    c.beginPath();
    c.arc(px, py, 2.8, 0, Math.PI * 2);
    c.fillStyle = pal.soft;
    c.shadowBlur = 12;
    c.fill();
  }

  function render(now) {
    rafId = requestAnimationFrame(render);
    if (!ctx || document.hidden) return;

    if (moodUntil && now >= moodUntil) setMood('idle');
    if (now >= nextBlink) {
      blinkUntil = now + 135;
      nextBlink = now + 2600 + Math.random() * 2800;
    }

    const pal = activePalette();
    const w = 240, h = 240;
    const sec = now / 1000;
    const bob = Math.sin(sec * 2.4) * (mood === 'happy' ? 5.5 : 3.0);
    const wobble = mood === 'dizzy' ? Math.sin(sec * 18) * 0.08 : (mood === 'alert' ? (Math.random() - 0.5) * 0.04 : 0);
    const pulse = 0.5 + 0.5 * Math.sin(sec * 3.6);

    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.translate(w / 2, h / 2 + bob);
    ctx.rotate(wobble);

    // Subtle ambient aura
    const aura = ctx.createRadialGradient(0, -10, 12, 0, -10, 108);
    aura.addColorStop(0, pal.main + '33');
    aura.addColorStop(0.65, pal.dim + '14');
    aura.addColorStop(1, '#00000000');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, -10, 108, 0, Math.PI * 2);
    ctx.fill();

    // Orbiting radar ticks when thinking or evil
    if (mood === 'thinking' || evilMode) {
      ctx.save();
      ctx.rotate(sec * (evilMode ? -1.4 : 2.6));
      ctx.strokeStyle = pal.main + '66';
      ctx.lineWidth = 2;
      ctx.setLineDash([12, 16]);
      ctx.beginPath();
      ctx.arc(0, -14, 86, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Ultra-T Silhouette (AMOLED pure liquid black + neon outline)
    ctx.beginPath();
    ctx.moveTo(-78, 108);
    ctx.bezierCurveTo(-76, 56, -54, 30, -24, 24);
    ctx.lineTo(-24, 14);
    ctx.bezierCurveTo(-50, 2, -62, -24, -58, -50);
    ctx.bezierCurveTo(-54, -84, -30, -100, 0, -100);
    ctx.bezierCurveTo(30, -100, 54, -84, 58, -50);
    ctx.bezierCurveTo(62, -24, 50, 2, 24, 14);
    ctx.lineTo(24, 24);
    ctx.bezierCurveTo(54, 30, 76, 56, 78, 108);
    ctx.closePath();
    ctx.fillStyle = '#030504';
    ctx.fill();
    ctx.strokeStyle = pal.main;
    ctx.lineWidth = 3.2;
    ctx.shadowColor = pal.main;
    ctx.shadowBlur = 10 + pulse * 6;
    ctx.stroke();

    // Circuit Traces with live flowing packets
    const phase = sec * (mood === 'happy' ? 0.9 : mood === 'thinking' ? 1.2 : 0.42);
    drawTrace(ctx, [[0, -98], [0, -68]], pal, phase, 0.0);
    drawTrace(ctx, [[-30, -90], [-18, -72], [-18, -62]], pal, phase, 0.18);
    drawTrace(ctx, [[30, -90], [18, -72], [18, -62]], pal, phase, 0.18);
    drawTrace(ctx, [[-56, -48], [-38, -48], [-28, -38]], pal, phase, 0.35);
    drawTrace(ctx, [[56, -48], [38, -48], [28, -38]], pal, phase, 0.35);
    drawTrace(ctx, [[-54, -20], [-36, -20], [-24, -8], [-24, 10]], pal, phase, 0.55);
    drawTrace(ctx, [[54, -20], [36, -20], [24, -8], [24, 10]], pal, phase, 0.55);
    drawTrace(ctx, [[0, -6], [0, 38]], pal, phase, 0.72);
    drawTrace(ctx, [[-14, 14], [-14, 34], [-38, 56], [-38, 102]], pal, phase, 0.85);
    drawTrace(ctx, [[14, 14], [14, 34], [38, 56], [38, 102]], pal, phase, 0.85);
    drawTrace(ctx, [[-64, 68], [-42, 68], [-26, 82], [26, 82], [42, 68], [64, 68]], pal, phase, 0.48);

    // Chest Hex Core
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i - Math.PI / 6;
      const hx = Math.cos(a) * 14;
      const hy = 58 + Math.sin(a) * 14;
      if (i === 0) ctx.moveTo(hx, hy); else ctx.lineTo(hx, hy);
    }
    ctx.closePath();
    ctx.fillStyle = '#000000';
    ctx.fill();
    ctx.strokeStyle = pal.main;
    ctx.lineWidth = 2.6;
    ctx.stroke();

    // Central Optic Ring Eye (Iconic Ultra-T Face)
    const blinking = now < blinkUntil && mood === 'idle';
    const eyeRx = mood === 'happy' ? 30 : 27;
    const eyeRy = blinking ? 3.5 : (mood === 'wink' ? 8 : (mood === 'happy' ? 22 : 19));

    ctx.save();
    ctx.translate(0, -37);
    ctx.shadowColor = pal.main;
    ctx.shadowBlur = 16 + pulse * 8;

    if (mood === 'dizzy') {
      ctx.strokeStyle = pal.main;
      ctx.lineWidth = 4;
      ctx.beginPath();
      for (let t = 0; t < Math.PI * 5; t += 0.2) {
        const r = t * 1.7;
        const sx = Math.cos(t + sec * 10) * r;
        const sy = Math.sin(t + sec * 10) * r * 0.72;
        if (t === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
      }
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.ellipse(0, 0, eyeRx, eyeRy, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#000000';
      ctx.fill();
      ctx.strokeStyle = pal.main;
      ctx.lineWidth = 7.5;
      ctx.stroke();

      if (eyeRy > 7) {
        ctx.beginPath();
        ctx.ellipse(0, 0, eyeRx * 0.56, eyeRy * 0.5, 0, 0, Math.PI * 2);
        ctx.strokeStyle = pal.soft;
        ctx.lineWidth = 1.6;
        ctx.stroke();

        const px = Math.sin(sec * 1.1) * 3.5;
        ctx.beginPath();
        ctx.arc(px, 0, mood === 'happy' ? 5.2 : 3.8, 0, Math.PI * 2);
        ctx.fillStyle = pal.main;
        ctx.fill();
      }

      // Overclock / Evil angled brow slash
      if (evilMode) {
        ctx.fillStyle = '#030504';
        ctx.beginPath();
        ctx.moveTo(-34, -26);
        ctx.lineTo(0, -10);
        ctx.lineTo(34, -26);
        ctx.lineTo(34, -36);
        ctx.lineTo(-34, -36);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = pal.main;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(-30, -21);
        ctx.lineTo(0, -10);
        ctx.lineTo(30, -21);
        ctx.stroke();
      }
    }
    ctx.restore();
    ctx.restore();
  }

  if (colorSel) {
    try {
      const saved = localStorage.getItem('openzaz.ultrat.color');
      if (saved && PALETTES[saved]) colorKey = saved;
    } catch {}
    applyColor(colorKey, false);
    colorSel.addEventListener('change', () => {
      applyColor(colorSel.value, true);
      say('Paleta do Ultra-T atualizada.', { mood: 'happy', sound: 'upgrade', force: true });
    });
  }

  if (petBtn) {
    petBtn.addEventListener('click', () => {
      const now = performance.now();
      taps = taps.filter(t => now - t < 1100);
      taps.push(now);
      if (taps.length >= 3) {
        taps = [];
        say('Sobrecarga nos circuitos!', { mood: 'dizzy', sound: 'glitch', force: true, duration: 2400 });
      } else {
        const line = PET_LINES[Math.floor(Math.random() * PET_LINES.length)];
        say(line, { mood: 'wink', sound: 'chirp', force: true, duration: 2200 });
      }
    });
  }

  if (canvas && ctx) {
    rafId = requestAnimationFrame(render);
  }

  return {
    react: setMood,
    say,
    setEvil,
    applyColor,
    play: playSound,
  };
})();
