/* Visual & sound effects: snowfall, confetti, Web Audio jingles */
(function () {
  "use strict";
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  /* ---------- snowfall ---------- */
  function startSnow(canvas) {
    const ctx = canvas.getContext("2d");
    let w, h, flakes = [], raf = null;
    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth; h = canvas.clientHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.round(Math.min(90, (w * h) / 16000));
      flakes = Array.from({ length: count }, () => ({
        x: Math.random() * w, y: Math.random() * h,
        r: 1.5 + Math.random() * 3.5, s: 0.4 + Math.random() * 1.1, d: Math.random() * Math.PI * 2
      }));
    }
    function tick() {
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "rgba(255,255,255,.85)";
      for (const f of flakes) {
        f.y += f.s; f.d += 0.01; f.x += Math.sin(f.d) * 0.4;
        if (f.y > h + 5) { f.y = -5; f.x = Math.random() * w; }
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.fill();
      }
      raf = requestAnimationFrame(tick);
    }
    function toggle() {
      cancelAnimationFrame(raf);
      if (reduceMotion.matches || document.hidden) { ctx.clearRect(0, 0, w, h); return; }
      raf = requestAnimationFrame(tick);
    }
    resize();
    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", toggle);
    reduceMotion.addEventListener?.("change", toggle);
    toggle();
  }

  /* ---------- confetti ---------- */
  const COLORS = ["#c8102e", "#1b7f4b", "#f6b93b", "#ffffff", "#2563eb", "#db2777"];
  let confettiCanvas, cctx, parts = [], craf = null;
  function confetti(amount = 140) {
    if (reduceMotion.matches) return;
    if (!confettiCanvas) {
      confettiCanvas = document.getElementById("confetti");
      cctx = confettiCanvas.getContext("2d");
    }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = confettiCanvas.clientWidth, h = confettiCanvas.clientHeight;
    confettiCanvas.width = w * dpr; confettiCanvas.height = h * dpr;
    cctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (let i = 0; i < amount; i++) {
      const fromLeft = i % 2 === 0;
      parts.push({
        x: fromLeft ? 0 : w, y: h * 0.75,
        vx: (fromLeft ? 1 : -1) * (4 + Math.random() * 9), vy: -(9 + Math.random() * 11),
        r: 5 + Math.random() * 6, rot: Math.random() * 6, vr: (Math.random() - .5) * .4,
        c: COLORS[(Math.random() * COLORS.length) | 0], life: 0, shape: Math.random() > .5 ? 0 : 1
      });
    }
    if (!craf) loop();
    function loop() {
      cctx.clearRect(0, 0, w, h);
      parts = parts.filter((p) => p.y < h + 30 && p.life < 260);
      for (const p of parts) {
        p.vy += 0.32; p.vx *= 0.985; p.x += p.vx; p.y += p.vy; p.rot += p.vr; p.life++;
        cctx.save(); cctx.translate(p.x, p.y); cctx.rotate(p.rot); cctx.fillStyle = p.c;
        if (p.shape) cctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2);
        else { cctx.beginPath(); cctx.arc(0, 0, p.r / 2.4, 0, Math.PI * 2); cctx.fill(); }
        cctx.restore();
      }
      if (parts.length) craf = requestAnimationFrame(loop);
      else { craf = null; cctx.clearRect(0, 0, w, h); }
    }
  }

  /* ---------- sound (Web Audio, no files needed) ---------- */
  let actx = null, muted = localStorage.getItem("xmas.muted") === "1";
  function ac() {
    if (muted) return null;
    if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; } }
    if (actx.state === "suspended") actx.resume();
    return actx;
  }
  function tone(freq, start, dur, type = "sine", vol = 0.18) {
    const a = ac(); if (!a) return;
    const o = a.createOscillator(), g = a.createGain();
    o.type = type; o.frequency.value = freq;
    const t = a.currentTime + start;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.05);
  }
  const sound = {
    tick() { tone(880 + Math.random() * 400, 0, 0.06, "triangle", 0.08); },
    bell() { // little sleigh-bell sparkle
      [0, 0.05, 0.1].forEach((s, i) => tone(2093 + i * 220, s, 0.25, "sine", 0.06));
    },
    jingle() { // "jingle bells, jingle bells" opening
      const E = 659.25, G = 783.99, C = 523.25, D = 587.33;
      const seq = [[E, .18], [E, .18], [E, .36], [E, .18], [E, .18], [E, .36], [E, .18], [G, .18], [C, .27], [D, .09], [E, .5]];
      let t = 0;
      seq.forEach(([f, d]) => { tone(f, t, d * 1.4, "triangle", 0.16); tone(f * 2, t, d, "sine", 0.04); t += d; });
    },
    tada() { [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, i * 0.09, 0.5, "triangle", 0.14)); },
    get muted() { return muted; },
    setMuted(v) { muted = v; localStorage.setItem("xmas.muted", v ? "1" : "0"); }
  };

  window.XmasFx = { startSnow, confetti, sound, reduceMotion };
})();
