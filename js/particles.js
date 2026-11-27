/* IRON FRONT: WW2 — pooled particle system and ground decals.
 * Fixed-size pool (no per-frame allocation); the active budget scales with the particle quality
 * setting, Platform Mode and the "reduced effects" accessibility option. */
(function (IF) {
  'use strict';
  const U = IF.U, TAU = U.TAU;
  // particle kinds
  const PUFF = 0, SPARK = 1, DEBRIS = 2, CASING = 3, RING = 4, FLASH = 5, BLADE = 6;

  const FX = {
    pool: null, mult: 1, decals: [], decalIdx: 0, decalMax: 140,
    init() {
      this.pool = new IF.Pool(480, () => ({ kind: 0, x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, size: 1, grow: 0, drag: 0, rot: 0, spin: 0, col: '#fff', a: 1, add: false }));
    },
    setQuality(level, mobile, reduced) {
      const base = { off: 0, low: 0.35, medium: 0.65, high: 1 }[level];
      this.mult = (base == null ? 1 : base) * (mobile ? 0.75 : 1) * (reduced ? 0.5 : 1);
    },
    clear() { if (this.pool) this.pool.clear(); this.decals.length = 0; this.decalIdx = 0; },
    /** Low-level spawn; `force` ignores the quality budget (used for gameplay-critical effects). */
    emit(kind, x, y, vx, vy, life, size, col, o, force) {
      if (!force && Math.random() > this.mult) return null;
      const p = this.pool.spawn(); if (!p) return null;
      p.kind = kind; p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.life = p.max = life; p.size = size; p.col = col;
      p.grow = 0; p.drag = 0; p.rot = Math.random() * TAU; p.spin = 0; p.a = 1; p.add = kind === SPARK || kind === FLASH;
      if (o) { if (o.grow != null) p.grow = o.grow; if (o.drag != null) p.drag = o.drag; if (o.spin != null) p.spin = o.spin; if (o.a != null) p.a = o.a; }
      return p;
    },
    // ---- effect presets ----
    muzzle(x, y, a, size) {
      this.emit(FLASH, x, y, 0, 0, 0.06, (size || 1) * 11, '#ffd27a', null, true);
      for (let i = 0; i < 3; i++) {
        const s = U.rand(120, 320), aa = a + U.rand(-0.35, 0.35);
        this.emit(SPARK, x, y, Math.cos(aa) * s, Math.sin(aa) * s, U.rand(0.05, 0.12), 1.4, '#ffcf6a');
      }
      this.emit(PUFF, x, y, Math.cos(a) * 30, Math.sin(a) * 30, 0.5, 3, '#cfcfc8', { grow: 14, drag: 3, a: 0.3 });
    },
    casing(x, y, a) {
      const side = a + Math.PI / 2 + U.rand(-0.4, 0.4), s = U.rand(60, 120);
      this.emit(CASING, x, y, Math.cos(side) * s, Math.sin(side) * s, U.rand(4, 7), 2.2, '#c9a24a', { drag: 5, spin: U.rand(-12, 12) });
    },
    impact(x, y, a, kind) {
      const wall = kind === 'wall';
      for (let i = 0; i < 3; i++) {
        const aa = a + Math.PI + U.rand(-1, 1), s = U.rand(60, 200);
        this.emit(SPARK, x, y, Math.cos(aa) * s, Math.sin(aa) * s, U.rand(0.08, 0.2), 1.2, wall ? '#ffe0a0' : '#d9c79a');
      }
      this.emit(PUFF, x, y, U.rand(-12, 12), U.rand(-12, 12), 0.45, 3, wall ? '#a09a8c' : '#8a7a5a', { grow: 12, drag: 2, a: 0.45 });
    },
    hit(x, y, a) { // blood-free hit feedback: dust burst + sparks
      this.emit(PUFF, x, y, Math.cos(a) * 25, Math.sin(a) * 25, 0.4, 3, '#bdb7a0', { grow: 14, drag: 3, a: 0.5 });
      for (let i = 0; i < 3; i++) { const aa = a + U.rand(-0.7, 0.7); this.emit(SPARK, x, y, Math.cos(aa) * 150, Math.sin(aa) * 150, 0.12, 1.2, '#fff2c0'); }
    },
    smoke(x, y, n, size, col) {
      for (let i = 0; i < n; i++) this.emit(PUFF, x + U.rand(-4, 4), y + U.rand(-4, 4), U.rand(-22, 22), U.rand(-30, -4), U.rand(0.8, 1.8), size || 8, col || '#55524a', { grow: U.rand(10, 24), drag: 1.4, a: 0.5 });
    },
    dust(x, y, n) {
      for (let i = 0; i < n; i++) this.emit(PUFF, x, y, U.rand(-30, 30), U.rand(-30, 30), U.rand(0.4, 0.9), 4, '#8c7b57', { grow: 14, drag: 2.5, a: 0.35 });
    },
    grass(x, y) { this.emit(BLADE, x + U.rand(-5, 5), y + U.rand(-5, 5), U.rand(-24, 24), U.rand(-24, 24), U.rand(0.35, 0.6), 3, '#7a9a4a', { drag: 4, spin: U.rand(-6, 6) }); },
    debris(x, y, n, col) {
      for (let i = 0; i < n; i++) { const a = Math.random() * TAU, s = U.rand(60, 240); this.emit(DEBRIS, x, y, Math.cos(a) * s, Math.sin(a) * s, U.rand(0.5, 1.1), U.rand(2, 4), col || '#6b5636', { drag: 2.2, spin: U.rand(-14, 14) }); }
    },
    explosion(x, y, R) {
      this.emit(FLASH, x, y, 0, 0, 0.18, R * 0.9, '#ffb04a', null, true);
      this.emit(RING, x, y, 0, 0, 0.35, 8, '#ffe0a0', { grow: R * 3 }, true);
      for (let i = 0; i < 22; i++) { const a = Math.random() * TAU, s = U.rand(120, 520); this.emit(SPARK, x, y, Math.cos(a) * s, Math.sin(a) * s, U.rand(0.2, 0.55), 1.8, '#ffb34d'); }
      this.debris(x, y, 14, '#5a4a30');
      this.smoke(x, y, 12, R * 0.25, '#3d3a35');
      this.dust(x, y, 10);
      this.decal(x, y, R * 0.55, 0);
    },
    decal(x, y, r, kind) {
      const d = this.decals[this.decalIdx] || (this.decals[this.decalIdx] = {});
      d.x = x; d.y = y; d.r = r; d.kind = kind; d.rot = Math.random() * TAU;
      this.decalIdx = (this.decalIdx + 1) % this.decalMax;
    },
    update(dt) {
      const items = this.pool.items;
      for (let i = 0; i < items.length; i++) {
        const p = items[i]; if (!p.active) continue;
        p.life -= dt; if (p.life <= 0) { p.active = false; continue; }
        const k = p.drag > 0 ? Math.exp(-p.drag * dt) : 1;
        p.vx *= k; p.vy *= k; p.x += p.vx * dt; p.y += p.vy * dt;
        p.size += p.grow * dt; p.rot += p.spin * dt;
      }
    },
    drawDecals(ctx, cam) {
      for (let i = 0; i < this.decals.length; i++) {
        const d = this.decals[i];
        if (!cam.visible(d.x, d.y, d.r)) continue;
        ctx.fillStyle = d.kind === 0 ? 'rgba(18,14,9,0.42)' : 'rgba(40,30,18,0.5)';
        ctx.beginPath(); ctx.ellipse(d.x, d.y, d.r, d.r * 0.82, d.rot, 0, TAU); ctx.fill();
        ctx.fillStyle = 'rgba(8,6,4,0.35)';
        ctx.beginPath(); ctx.ellipse(d.x, d.y, d.r * 0.55, d.r * 0.45, d.rot, 0, TAU); ctx.fill();
      }
    },
    draw(ctx, cam) {
      const items = this.pool.items;
      let add = false;
      for (let i = 0; i < items.length; i++) {
        const p = items[i]; if (!p.active) continue;
        if (!cam.visible(p.x, p.y, p.size + 30)) continue;
        if (p.add !== add) { add = p.add; ctx.globalCompositeOperation = add ? 'lighter' : 'source-over'; }
        const f = p.life / p.max;
        ctx.globalAlpha = Math.min(1, f * 1.6) * p.a;
        switch (p.kind) {
          case PUFF: case FLASH:
            ctx.fillStyle = p.col; ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(0.5, p.size), 0, TAU); ctx.fill(); break;
          case SPARK:
            ctx.strokeStyle = p.col; ctx.lineWidth = p.size; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.04, p.y - p.vy * 0.04); ctx.stroke(); break;
          case RING:
            ctx.strokeStyle = p.col; ctx.lineWidth = 2.5 * f + 0.5; ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1, p.size), 0, TAU); ctx.stroke(); break;
          default: // DEBRIS, CASING, BLADE: small rotated rectangle
            ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.col;
            if (p.kind === BLADE) ctx.fillRect(-p.size, -0.5, p.size * 2, 1.2); else ctx.fillRect(-p.size, -p.size * 0.5, p.size * 2, p.size);
            ctx.restore();
        }
      }
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    }
  };
  FX.init();
  IF.FX = FX;
})(window.IF = window.IF || {});
