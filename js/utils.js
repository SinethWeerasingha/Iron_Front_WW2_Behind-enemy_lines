/* IRON FRONT: WW2 — shared utilities (math, noise, pooling, spatial hashing).
 * All modules are classic scripts that attach to the single global namespace `IF`,
 * so the game also works when opened straight from disk (no ES-module CORS issues). */
(function (IF) {
  'use strict';
  const TAU = Math.PI * 2;

  const U = {
    TAU,
    clamp(v, a, b) { return v < a ? a : v > b ? b : v; },
    lerp(a, b, t) { return a + (b - a) * t; },
    /** Frame-rate independent exponential smoothing. */
    damp(a, b, k, dt) { return a + (b - a) * (1 - Math.exp(-k * dt)); },
    rand(a, b) { return a + Math.random() * (b - a); },
    randInt(a, b) { return Math.floor(a + Math.random() * (b - a + 1)); },
    chance(p) { return Math.random() < p; },
    pick(arr) { return arr[(Math.random() * arr.length) | 0]; },
    /** Bell-shaped random number in roughly [-1, 1]. */
    gauss() { return (Math.random() + Math.random() + Math.random() - 1.5) / 1.5; },
    normAngle(a) { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; },
    angleDiff(a, b) { return U.normAngle(b - a); },
    rotateToward(cur, target, step) {
      const d = U.normAngle(target - cur);
      return Math.abs(d) <= step ? target : cur + Math.sign(d) * step;
    },
    /** Deterministic integer-lattice hash in [0,1]. */
    hash2(x, y) {
      let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0;
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      h ^= h >>> 16;
      return (h >>> 0) / 4294967295;
    },
    /** Seeded PRNG (mulberry32). */
    rng(seed) {
      let s = seed | 0;
      return function () {
        s = (s + 0x6D2B79F5) | 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    },
    /** Smooth value noise in [0,1]. */
    noise2(x, y, seed) {
      const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
      const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
      const a = U.hash2(xi + seed, yi), b = U.hash2(xi + 1 + seed, yi);
      const c = U.hash2(xi + seed, yi + 1), d = U.hash2(xi + 1 + seed, yi + 1);
      return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    },
    fmtTime(s) {
      s = Math.max(0, Math.floor(s));
      return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
    },
    $(id) { return document.getElementById(id); }
  };

  /** Fixed-size object pool. Items are reused; spawn() returns null when exhausted. */
  class Pool {
    constructor(n, make) {
      this.n = n; this.cursor = 0;
      this.items = new Array(n);
      for (let i = 0; i < n; i++) { const o = make(); o.active = false; this.items[i] = o; }
    }
    spawn() {
      const n = this.n, items = this.items;
      for (let i = 0; i < n; i++) {
        const k = (this.cursor + i) % n, o = items[k];
        if (!o.active) { o.active = true; this.cursor = (k + 1) % n; return o; }
      }
      return null;
    }
    clear() { for (let i = 0; i < this.n; i++) this.items[i].active = false; }
  }

  /** Uniform-grid spatial hash for fast circle queries over moving entities. */
  class SpatialHash {
    constructor(cell, w, h) {
      this.cell = cell;
      this.cw = Math.ceil(w / cell) + 1;
      this.ch = Math.ceil(h / cell) + 1;
      this.cells = new Array(this.cw * this.ch);
      for (let i = 0; i < this.cells.length; i++) this.cells[i] = [];
      this.used = [];
    }
    clear() {
      const u = this.used;
      for (let i = 0; i < u.length; i++) u[i].length = 0;
      u.length = 0;
    }
    insert(o) {
      const cx = U.clamp((o.x / this.cell) | 0, 0, this.cw - 1);
      const cy = U.clamp((o.y / this.cell) | 0, 0, this.ch - 1);
      const c = this.cells[cy * this.cw + cx];
      if (c.length === 0) this.used.push(c);
      c.push(o);
    }
    query(x, y, r, fn) {
      const c = this.cell;
      const x0 = Math.max(0, ((x - r) / c) | 0), x1 = Math.min(this.cw - 1, ((x + r) / c) | 0);
      const y0 = Math.max(0, ((y - r) / c) | 0), y1 = Math.min(this.ch - 1, ((y + r) / c) | 0);
      for (let cy = y0; cy <= y1; cy++) {
        for (let cx = x0; cx <= x1; cx++) {
          const cell = this.cells[cy * this.cw + cx];
          for (let i = 0; i < cell.length; i++) fn(cell[i]);
        }
      }
    }
  }

  IF.U = U; IF.Pool = Pool; IF.SpatialHash = SpatialHash;
})(window.IF = window.IF || {});
