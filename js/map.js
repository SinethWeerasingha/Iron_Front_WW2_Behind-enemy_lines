/* IRON FRONT: WW2 — battlefield map.
 * Contains: tile constants, the GameMap class (terrain + object layers, destructibles, culled drawing),
 * procedural textures (no image files), a Builder with level-design helpers, terrain generation and
 * a grid A* pathfinder. Tile size is 32 world units. */
(function (IF) {
  'use strict';
  const U = IF.U, TAU = U.TAU;

  // Ground types and object types
  const G = { GRASS: 0, DIRT: 1, ROAD: 2, MUD: 3, FLOOR: 4, TRENCH: 5, FOREST: 6 };
  const O = { NONE: 0, TREE: 1, WALL: 2, BUNKER: 3, SANDBAG: 4, CRATE: 5, WRECK: 6, STONE: 7, WIRE: 8, RUBBLE: 9 };
  // Flag bits per object: 1 solid, 2 tall (blocks sight + bullets), 4 low cover, 8 slows movement
  const FL = [0, 3, 3, 3, 5, 5, 5, 5, 8, 5];
  const OBJ_HP = { 4: 120, 5: 30 };
  const TS = 32;

  // ------------------------------------------------------------------ GameMap
  class GameMap {
    constructor(w, h) {
      this.w = w; this.h = h; this.ts = TS; this.pw = w * TS; this.ph = h * TS;
      const n = w * h;
      this.ground = new Uint8Array(n); this.obj = new Uint8Array(n); this.flags = new Uint8Array(n);
      this.hp = new Uint16Array(n); this.variant = new Uint8Array(n);
      this.marks = new Map(); this.decals = []; this.mini = null; this.miniCtx = null; this._pf = null;
      this.onDestroy = null;
      for (let i = 0; i < n; i++) this.variant[i] = (U.hash2(i % w, (i / w) | 0) * 255) | 0;
    }
    inb(tx, ty) { return tx >= 0 && ty >= 0 && tx < this.w && ty < this.h; }
    isSolidTile(tx, ty) { return tx < 0 || ty < 0 || tx >= this.w || ty >= this.h || (this.flags[ty * this.w + tx] & 1) !== 0; }
    flagsAt(px, py) {
      const tx = Math.floor(px / TS), ty = Math.floor(py / TS);
      return (tx < 0 || ty < 0 || tx >= this.w || ty >= this.h) ? 3 : this.flags[ty * this.w + tx];
    }
    setObj(tx, ty, o, mark) {
      if (!this.inb(tx, ty)) return;
      const i = ty * this.w + tx;
      this.obj[i] = o; this.flags[i] = FL[o]; this.hp[i] = mark ? 60 : (OBJ_HP[o] || 0);
      if (mark) this.marks.set(i, mark); else this.marks.delete(i);
    }
    /** Apply damage to a destructible tile. Sandbags shrug off bullets; explosions wreck them. */
    damageTile(tx, ty, dmg, explosive) {
      if (!this.inb(tx, ty)) return false;
      const i = ty * this.w + tx;
      if (!this.hp[i]) return false;
      if (this.obj[i] === O.SANDBAG && !explosive) dmg *= 0.12;
      if (dmg >= this.hp[i]) {
        const o = this.obj[i], mark = this.marks.get(i);
        this.hp[i] = 0; this.obj[i] = 0; this.flags[i] = 0; this.marks.delete(i);
        this.paintMini(tx, ty);
        if (this.onDestroy) this.onDestroy(tx, ty, o, mark);
        return true;
      }
      this.hp[i] -= dmg;
      return false;
    }
    /** Walkable tile centre nearest to (tx,ty), in world pixels. */
    findFree(tx, ty, maxR) {
      for (let r = 0; r <= (maxR || 8); r++) {
        for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          if (!this.isSolidTile(tx + dx, ty + dy) && !(this.flags[(ty + dy) * this.w + tx + dx] & 8)) return { x: (tx + dx) * TS + TS / 2, y: (ty + dy) * TS + TS / 2 };
        }
      }
      return { x: tx * TS + TS / 2, y: ty * TS + TS / 2 };
    }
    slowFactor(x, y) { return (this.flagsAt(x, y) & 8) ? 0.55 : 1; }

    // ---- minimap layer (1px per tile) ----
    miniColor(i) {
      const o = this.obj[i], g = this.ground[i];
      if (o === O.TREE) return '#2f4421'; if (o === O.WALL) return '#8a8172'; if (o === O.BUNKER) return '#a8a79c';
      if (o === O.SANDBAG || o === O.CRATE || o === O.WRECK || o === O.STONE || o === O.RUBBLE) return '#8d7a52';
      if (o === O.WIRE) return '#6d6d6d';
      return ['#56693a', '#7e6b49', '#8a826f', '#4e4232', '#6a5f4c', '#3e3426', '#40552b'][g];
    }
    buildMini() {
      const c = document.createElement('canvas'); c.width = this.w; c.height = this.h;
      const x = c.getContext('2d'); this.mini = c; this.miniCtx = x;
      for (let ty = 0; ty < this.h; ty++) for (let tx = 0; tx < this.w; tx++) { x.fillStyle = this.miniColor(ty * this.w + tx); x.fillRect(tx, ty, 1, 1); }
    }
    paintMini(tx, ty) { if (this.miniCtx) { this.miniCtx.fillStyle = this.miniColor(ty * this.w + tx); this.miniCtx.fillRect(tx, ty, 1, 1); } }

    // ---- rendering (only tiles inside the camera are touched) ----
    drawBase(ctx, cam, t, detail) {
      const x0 = Math.max(0, Math.floor(cam.left() / TS)), x1 = Math.min(this.w - 1, Math.floor(cam.right() / TS));
      const y0 = Math.max(0, Math.floor(cam.top() / TS)), y1 = Math.min(this.h - 1, Math.floor(cam.bottom() / TS));
      const gt = Tex.ground, w = this.w;
      ctx.beginPath(); let tufts = false;
      for (let ty = y0; ty <= y1; ty++) {
        for (let tx = x0; tx <= x1; tx++) {
          const i = ty * w + tx, g = this.ground[i];
          ctx.drawImage(gt[g][this.variant[i] & 3], tx * TS, ty * TS, TS + 0.7, TS + 0.7);
          if (detail && (g === G.GRASS || g === G.FOREST) && this.variant[i] > 224 && !this.obj[i]) {
            const sw = Math.sin(t * 1.9 + tx * 0.8 + ty * 0.37) * 1.7, px = tx * TS + (this.variant[i] % 20) + 6, py = ty * TS + ((this.variant[i] >> 2) % 20) + 8;
            ctx.moveTo(px, py + 4); ctx.lineTo(px + sw, py - 3); ctx.moveTo(px + 3, py + 4); ctx.lineTo(px + 3 + sw * 1.2, py - 4); ctx.moveTo(px - 3, py + 4); ctx.lineTo(px - 3 + sw * 0.8, py - 2);
            tufts = true;
          }
        }
      }
      if (tufts) { ctx.strokeStyle = '#7d9a4c'; ctx.lineWidth = 1.2; ctx.stroke(); }
      for (let ty = y0; ty <= y1; ty++) {
        for (let tx = x0; tx <= x1; tx++) {
          const i = ty * w + tx, o = this.obj[i];
          if (!o || o === O.TREE) continue;
          const arr = Tex.obj[o], marked = this.marks.has(i);
          const img = o === O.CRATE && marked ? Tex.marked : arr[this.variant[i] % arr.length];
          ctx.drawImage(img, tx * TS, ty * TS, TS + 0.7, TS + 0.7);
          if ((o === O.WALL || o === O.BUNKER) && ty + 1 < this.h && !(this.flags[i + w] & 2)) { ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(tx * TS, (ty + 1) * TS, TS, 5); }
        }
      }
    }
    /** Tree canopies are drawn over soldiers so characters walk "under" the forest edge. */
    drawCanopy(ctx, cam, t) {
      const x0 = Math.max(0, Math.floor(cam.left() / TS) - 1), x1 = Math.min(this.w - 1, Math.floor(cam.right() / TS) + 1);
      const y0 = Math.max(0, Math.floor(cam.top() / TS) - 1), y1 = Math.min(this.h - 1, Math.floor(cam.bottom() / TS) + 1);
      for (let ty = y0; ty <= y1; ty++) {
        for (let tx = x0; tx <= x1; tx++) {
          const i = ty * this.w + tx;
          if (this.obj[i] !== O.TREE) continue;
          const sway = Math.sin(t * 1.3 + tx * 0.9 + ty * 0.6) * 1.4;
          ctx.drawImage(Tex.obj[O.TREE][this.variant[i] % 3], tx * TS - 24 + sway, ty * TS - 24, 80, 80);
        }
      }
    }
  }

  // ------------------------------------------------------------------ Procedural textures
  const Tex = { ground: [], obj: {}, marked: null, ready: false };
  function cv(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function rr(x, px, py, w, h, r) { x.beginPath(); x.moveTo(px + r, py); x.arcTo(px + w, py, px + w, py + h, r); x.arcTo(px + w, py + h, px, py + h, r); x.arcTo(px, py + h, px, py, r); x.arcTo(px, py, px + w, py, r); x.closePath(); }

  Tex.build = function () {
    if (Tex.ready) return;
    const rng = U.rng(4242);
    const defs = [
      { base: ['#506734', '#526a36', '#4e6533', '#556c38'], sp: ['#5f7a40', '#44582b', '#6a8645'], n: 42 },
      { base: ['#7a6644', '#776442', '#7e6a47', '#756240'], sp: ['#8c7954', '#5f4e32', '#9a8660'], n: 36 },
      { base: ['#6e675a', '#696254', '#736c5e', '#665f52'], sp: ['#82796a', '#51493d', '#8a8172'], n: 48 },
      { base: ['#4e4230', '#4a3e2c', '#52462f', '#463a29'], sp: ['#3a3022', '#5e5039', '#2f271b'], n: 30 },
      { base: ['#5d5242', '#625746', '#584d3e', '#665a49'], sp: ['#4a4034', '#716552'], n: 14 },
      { base: ['#3e3426', '#41372a', '#3a3023', '#443a2c'], sp: ['#2c241a', '#554837'], n: 22 },
      { base: ['#3f5229', '#41542b', '#3c4e27', '#43572d'], sp: ['#506a35', '#2f3f1e', '#5a7440'], n: 36 }
    ];
    defs.forEach((d, g) => {
      const arr = [];
      for (let v = 0; v < 4; v++) {
        const c = cv(TS, TS), x = c.getContext('2d');
        x.fillStyle = d.base[v]; x.fillRect(0, 0, TS, TS);
        for (let i = 0; i < d.n; i++) { x.fillStyle = d.sp[(rng() * d.sp.length) | 0]; x.fillRect(rng() * TS, rng() * TS, 1 + rng() * 2, 1 + rng() * 2); }
        if (g === G.FLOOR) { x.fillStyle = 'rgba(0,0,0,0.28)'; for (let y = 0; y < TS; y += 8) x.fillRect(0, y, TS, 1); x.fillRect(((v * 11) % 24) + 4, 0, 1, 8); x.fillRect(((v * 7) % 24) + 6, 16, 1, 8); }
        if (g === G.TRENCH) { x.fillStyle = 'rgba(0,0,0,0.3)'; for (let y = 3; y < TS; y += 10) x.fillRect(0, y, TS, 2); }
        if (g === G.MUD && v > 1) { x.fillStyle = 'rgba(58,74,82,0.5)'; x.beginPath(); x.ellipse(8 + rng() * 16, 8 + rng() * 16, 6, 3.5, rng() * 3, 0, TAU); x.fill(); }
        if (g === G.ROAD) { x.fillStyle = 'rgba(0,0,0,0.12)'; x.fillRect(0, 9, TS, 3); x.fillRect(0, 21, TS, 3); }
        arr.push(c);
      }
      Tex.ground[g] = arr;
    });

    // trees (3 variants, 80x80 canvases, drawn with a 24px overhang)
    Tex.obj[O.TREE] = [];
    for (let v = 0; v < 3; v++) {
      const c = cv(80, 80), x = c.getContext('2d');
      x.fillStyle = 'rgba(0,0,0,0.28)'; x.beginPath(); x.ellipse(46, 48, 27, 22, 0, 0, TAU); x.fill();
      const cols = ['#2c4520', '#336027', '#3b6c2d', '#2a4a1f'];
      x.fillStyle = '#2d4a21'; x.beginPath(); x.arc(40, 38, 25, 0, TAU); x.fill();
      for (let i = 0; i < 7; i++) {
        const a = rng() * TAU, d = 8 + rng() * 14;
        x.fillStyle = cols[(rng() * cols.length) | 0]; x.beginPath(); x.arc(40 + Math.cos(a) * d, 38 + Math.sin(a) * d, 9 + rng() * 6, 0, TAU); x.fill();
      }
      x.fillStyle = 'rgba(140,190,90,0.35)'; for (let i = 0; i < 4; i++) { x.beginPath(); x.arc(30 + rng() * 10, 28 + rng() * 10, 4 + rng() * 3, 0, TAU); x.fill(); }
      Tex.obj[O.TREE].push(c);
    }
    // walls (brick) + variants with cracks
    Tex.obj[O.WALL] = [];
    for (let v = 0; v < 2; v++) {
      const c = cv(TS, TS), x = c.getContext('2d');
      x.fillStyle = '#7d756a'; x.fillRect(0, 0, TS, TS);
      x.strokeStyle = '#5a5348'; x.lineWidth = 1;
      for (let row = 0; row < 4; row++) {
        const y = row * 8; x.beginPath(); x.moveTo(0, y + 0.5); x.lineTo(TS, y + 0.5); x.stroke();
        const off = row % 2 ? 8 : 0; for (let bx = off; bx < TS; bx += 16) { x.beginPath(); x.moveTo(bx + 0.5, y); x.lineTo(bx + 0.5, y + 8); x.stroke(); }
      }
      for (let i = 0; i < 18; i++) { x.fillStyle = rng() < 0.5 ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.08)'; x.fillRect(rng() * TS, rng() * TS, 4, 3); }
      x.fillStyle = '#a39a8b'; x.fillRect(0, 0, TS, 2); x.fillStyle = '#4d463c'; x.fillRect(0, TS - 2, TS, 2);
      if (v) { x.strokeStyle = 'rgba(0,0,0,0.5)'; x.beginPath(); x.moveTo(6, 2); x.lineTo(12, 14); x.lineTo(9, 26); x.stroke(); }
      Tex.obj[O.WALL].push(c);
    }
    { // bunker concrete
      const c = cv(TS, TS), x = c.getContext('2d');
      x.fillStyle = '#8c8c82'; x.fillRect(0, 0, TS, TS); x.strokeStyle = '#6a6a62'; x.strokeRect(1.5, 1.5, TS - 3, TS - 3);
      x.beginPath(); x.moveTo(TS / 2, 0); x.lineTo(TS / 2, TS); x.moveTo(0, TS / 2); x.lineTo(TS, TS / 2); x.stroke();
      x.fillStyle = '#55554f'; [[4, 4], [24, 4], [4, 24], [24, 24]].forEach((p) => x.fillRect(p[0], p[1], 3, 3));
      for (let i = 0; i < 20; i++) { x.fillStyle = 'rgba(0,0,0,0.08)'; x.fillRect(rng() * TS, rng() * TS, 3, 2); }
      Tex.obj[O.BUNKER] = [c];
    }
    { // sandbags
      const c = cv(TS, TS), x = c.getContext('2d');
      x.fillStyle = 'rgba(0,0,0,0.25)'; x.fillRect(3, 24, 28, 6);
      for (let row = 0; row < 2; row++) for (let i = 0; i < 3; i++) {
        const px = 1 + i * 10 + (row ? 5 : 0), py = 4 + row * 12;
        x.fillStyle = row ? '#a8966a' : '#b8a678'; rr(x, px, py, 11, 11, 4); x.fill();
        x.strokeStyle = '#7f6f48'; x.lineWidth = 1; x.stroke();
        x.beginPath(); x.moveTo(px + 3, py + 5.5); x.lineTo(px + 8, py + 5.5); x.stroke();
      }
      Tex.obj[O.SANDBAG] = [c];
    }
    { // crates: plain + marked target variant
      const mk = (marked) => {
        const c = cv(TS, TS), x = c.getContext('2d');
        x.fillStyle = 'rgba(0,0,0,0.28)'; x.fillRect(5, 6, 27, 26);
        x.fillStyle = marked ? '#6b6a4c' : '#8a6a3c'; x.fillRect(2, 2, 27, 27);
        x.strokeStyle = marked ? '#4a4934' : '#5b4326'; x.lineWidth = 2; x.strokeRect(3, 3, 25, 25);
        x.lineWidth = 1.5; x.beginPath(); x.moveTo(4, 4); x.lineTo(27, 27); x.moveTo(27, 4); x.lineTo(4, 27); x.stroke();
        if (marked) { x.strokeStyle = '#d6422b'; x.lineWidth = 3; x.beginPath(); x.moveTo(8, 8); x.lineTo(23, 23); x.moveTo(23, 8); x.lineTo(8, 23); x.stroke(); x.fillStyle = '#e6d36a'; x.fillRect(6, 25, 19, 2); }
        else { x.fillStyle = '#3b2c18'; [[4, 4], [25, 4], [4, 25], [25, 25]].forEach((p) => x.fillRect(p[0], p[1], 2, 2)); }
        return c;
      };
      Tex.obj[O.CRATE] = [mk(false), mk(false)]; Tex.marked = mk(true);
    }
    { // wrecked vehicle
      const c = cv(TS, TS), x = c.getContext('2d');
      x.fillStyle = 'rgba(0,0,0,0.3)'; x.fillRect(4, 8, 28, 22);
      x.fillStyle = '#17171a'; [[2, 4], [2, 22], [22, 4], [22, 22]].forEach((p) => x.fillRect(p[0], p[1], 7, 5));
      x.fillStyle = '#4a4a42'; rr(x, 1, 6, 29, 20, 3); x.fill();
      x.fillStyle = '#6b4a2e'; x.fillRect(5, 8, 9, 7); x.fillRect(18, 17, 8, 7);
      x.fillStyle = '#2a2a26'; x.fillRect(19, 9, 8, 7); x.strokeStyle = '#2d2d28'; x.strokeRect(1.5, 6.5, 28, 19);
      Tex.obj[O.WRECK] = [c];
    }
    { // stone barrier
      const c = cv(TS, TS), x = c.getContext('2d');
      x.fillStyle = 'rgba(0,0,0,0.26)'; x.fillRect(3, 22, 28, 8);
      [['#8c8a84', 2, 6, 14, 14], ['#7d7b75', 15, 4, 15, 16], ['#979590', 8, 14, 16, 13]].forEach((s) => { x.fillStyle = s[0]; rr(x, s[1], s[2], s[3], s[4], 4); x.fill(); x.strokeStyle = '#5e5c57'; x.stroke(); });
      Tex.obj[O.STONE] = [c];
    }
    { // barbed wire
      const c = cv(TS, TS), x = c.getContext('2d');
      x.fillStyle = '#4b4036'; x.fillRect(2, 2, 3, 3); x.fillRect(27, 27, 3, 3);
      x.strokeStyle = '#a0a0a0'; x.lineWidth = 1.2; x.beginPath(); x.moveTo(2, 4);
      for (let i = 0; i < 9; i++) x.lineTo(2 + i * 3.6, i % 2 ? 11 : 22 - i * 1.4);
      x.stroke(); x.beginPath(); x.moveTo(30, 28); for (let i = 0; i < 9; i++) x.lineTo(30 - i * 3.6, i % 2 ? 20 : 8 + i * 1.4); x.stroke();
      Tex.obj[O.WIRE] = [c];
    }
    { // rubble
      const c = cv(TS, TS), x = c.getContext('2d');
      x.fillStyle = 'rgba(0,0,0,0.22)'; x.fillRect(4, 18, 26, 10);
      const cols = ['#7d756a', '#675f55', '#8e8678', '#5a5348', '#8a5a3a'];
      for (let i = 0; i < 14; i++) { x.fillStyle = cols[(rng() * cols.length) | 0]; x.save(); x.translate(4 + rng() * 24, 6 + rng() * 20); x.rotate(rng() * 3); x.fillRect(-3, -2, 5 + rng() * 5, 3 + rng() * 3); x.restore(); }
      Tex.obj[O.RUBBLE] = [c];
    }
    Tex.ready = true;
  };

  // ------------------------------------------------------------------ Builder (level-design helpers)
  function lineTiles(x0, y0, x1, y1, fn) {
    x0 |= 0; y0 |= 0; x1 |= 0; y1 |= 0;
    const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx - dy;
    for (let g = 0; g < 2000; g++) {
      fn(x0, y0);
      if (x0 === x1 && y0 === y1) break;
      const e2 = err * 2;
      if (e2 > -dy) { err -= dy; x0 += sx; }
      if (e2 < dx) { err += dx; y0 += sy; }
    }
  }

  class Builder {
    constructor(map, rng) { this.map = map; this.rng = rng; this.w = map.w; this.h = map.h; }
    ground(x, y, w, h, g) { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (this.map.inb(i, j)) this.map.ground[j * this.w + i] = g; }
    clear(x, y, w, h) { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (this.map.inb(i, j)) this.map.setObj(i, j, 0); }
    circle(cx, cy, r, g, clearObj) {
      for (let j = cy - r; j <= cy + r; j++) for (let i = cx - r; i <= cx + r; i++) {
        if ((i - cx) * (i - cx) + (j - cy) * (j - cy) <= r * r && this.map.inb(i, j)) { this.map.ground[j * this.w + i] = g; if (clearObj) this.map.setObj(i, j, 0); }
      }
    }
    free(i, j) { return this.map.inb(i, j) && !this.map.obj[j * this.w + i]; }
    put(i, j, o, mark) { if (this.map.inb(i, j) && (!this.map.obj[j * this.w + i] || o === 0)) this.map.setObj(i, j, o, mark); }
    /** Thick polyline road/path; removes trees in its way. */
    road(pts, width, g) {
      const half = Math.floor(width / 2);
      for (let k = 0; k < pts.length - 1; k++) {
        lineTiles(pts[k][0], pts[k][1], pts[k + 1][0], pts[k + 1][1], (x, y) => {
          for (let j = -half; j < width - half; j++) for (let i = -half; i < width - half; i++) {
            if (this.map.inb(x + i, y + j)) { this.map.ground[(y + j) * this.w + x + i] = g == null ? G.ROAD : g; this.map.setObj(x + i, y + j, 0); }
          }
        });
      }
    }
    forest(cx, cy, rx, ry, dens) {
      for (let j = cy - ry; j <= cy + ry; j++) for (let i = cx - rx; i <= cx + rx; i++) {
        const dx = (i - cx) / rx, dy = (j - cy) / ry;
        if (dx * dx + dy * dy > 1 || !this.map.inb(i, j)) continue;
        const gi = j * this.w + i;
        if (this.map.ground[gi] === G.ROAD || this.map.ground[gi] === G.FLOOR) continue;
        this.map.ground[gi] = G.FOREST;
        if (this.rng() < dens) this.put(i, j, O.TREE);
      }
    }
    /** Walled building with interior floor, doors and random ruin gaps. Returns the interior centre. */
    building(x, y, w, h, opt) {
      opt = opt || {};
      const mat = opt.mat || O.WALL, ruin = opt.ruin == null ? 0.12 : opt.ruin;
      this.ground(x, y, w, h, G.FLOOR);
      const doors = opt.doors || [opt.door || 's'];
      const cx = x + (w >> 1), cy = y + (h >> 1);
      const isDoor = (i, j) => doors.some((d) => (d === 's' && j === y + h - 1 && (i === cx || i === cx - 1)) || (d === 'n' && j === y && (i === cx || i === cx - 1)) ||
        (d === 'e' && i === x + w - 1 && (j === cy || j === cy - 1)) || (d === 'w' && i === x && (j === cy || j === cy - 1)));
      for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) {
        const edge = i === x || j === y || i === x + w - 1 || j === y + h - 1;
        if (!this.map.inb(i, j)) continue;
        this.map.setObj(i, j, 0);
        if (!edge || isDoor(i, j)) continue;
        const corner = (i === x || i === x + w - 1) && (j === y || j === y + h - 1);
        if (!corner && this.rng() < ruin) { if (this.rng() < 0.5) this.map.setObj(i, j, O.RUBBLE); continue; }
        this.map.setObj(i, j, mat);
      }
      if (opt.crates) this.crates(x + 1, y + 1, opt.crates, Math.max(1, Math.min(w, h) - 3));
      return { x: cx, y: cy };
    }
    sandbags(x0, y0, x1, y1) { lineTiles(x0, y0, x1, y1, (i, j) => this.put(i, j, O.SANDBAG)); }
    stones(x0, y0, x1, y1) { lineTiles(x0, y0, x1, y1, (i, j) => this.put(i, j, O.STONE)); }
    wire(x0, y0, x1, y1) { lineTiles(x0, y0, x1, y1, (i, j) => this.put(i, j, O.WIRE)); }
    crates(x, y, n, spread) {
      for (let k = 0; k < n; k++) this.put(x + ((this.rng() * (spread || 3)) | 0), y + ((this.rng() * (spread || 3)) | 0), O.CRATE);
    }
    wreck(x, y) { this.put(x, y, O.WRECK); }
    mark(x, y, id) { this.map.setObj(x, y, O.CRATE, id); }
    /** Trench: two-wide dug floor with a sandbag parapet along both sides (gaps left for access). */
    trench(pts) {
      for (let k = 0; k < pts.length - 1; k++) {
        lineTiles(pts[k][0], pts[k][1], pts[k + 1][0], pts[k + 1][1], (x, y) => {
          for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { if (this.map.inb(x + i, y + j)) { this.map.ground[(y + j) * this.w + x + i] = G.TRENCH; this.map.setObj(x + i, y + j, 0); } }
        });
        const horiz = Math.abs(pts[k + 1][0] - pts[k][0]) >= Math.abs(pts[k + 1][1] - pts[k][1]);
        let n = 0;
        lineTiles(pts[k][0], pts[k][1], pts[k + 1][0], pts[k + 1][1], (x, y) => {
          n++; if (n % 7 > 4) return;
          if (horiz) { this.put(x, y - 1, O.SANDBAG); this.put(x, y + 2, O.SANDBAG); } else { this.put(x - 1, y, O.SANDBAG); this.put(x + 2, y, O.SANDBAG); }
        });
      }
    }
    craters(n, x, y, w, h) {
      for (let k = 0; k < n; k++) {
        const cx = x + ((this.rng() * w) | 0), cy = y + ((this.rng() * h) | 0), r = 1 + ((this.rng() * 2) | 0);
        this.circle(cx, cy, r, G.MUD, true);
        this.map.decals.push({ x: cx * TS + 16, y: cy * TS + 16, r: (r + 0.6) * TS * 0.7 });
      }
    }
  }

  // ------------------------------------------------------------------ Terrain + creation
  function baseTerrain(map, seed, theme) {
    const w = map.w, h = map.h;
    for (let ty = 0; ty < h; ty++) {
      for (let tx = 0; tx < w; tx++) {
        const i = ty * w + tx;
        const n1 = U.noise2(tx * 0.07, ty * 0.07, seed), n2 = U.noise2(tx * 0.15 + 40, ty * 0.15, seed + 9), nf = U.noise2(tx * 0.055 + 90, ty * 0.055 + 90, seed + 3);
        let g = G.GRASS;
        if (n2 > theme.dirt) g = G.DIRT;
        if (n1 > theme.mud) g = G.MUD;
        map.ground[i] = g;
        if (nf > theme.forest) { map.ground[i] = G.FOREST; if (U.hash2(tx + seed, ty) < 0.55) map.setObj(tx, ty, O.TREE); }
        if (tx === 0 || ty === 0 || tx === w - 1 || ty === h - 1) map.setObj(tx, ty, O.TREE);
      }
    }
  }

  const MapGen = {
    /** Build the map for a mission definition; returns { map, meta }. */
    create(def) {
      const map = new GameMap(def.w, def.h);
      baseTerrain(map, def.seed, def.theme || { forest: 0.6, mud: 0.8, dirt: 0.74 });
      const b = new Builder(map, U.rng(def.seed * 7 + 1));
      const meta = def.build(b, def) || {};
      // Safety net: guarantee the key points are reachable from the start (carve a corridor if not).
      const pts = (meta.keyPoints || []);
      const s = meta.start;
      const savedMarks = Array.from(map.marks.entries()); // objective crates must survive the corridor clearing below
      for (const p of pts) {
        b.clear(p[0] - 2, p[1] - 2, 5, 5);
        const path = Path.find(map, s[0] * TS + 16, s[1] * TS + 16, p[0] * TS + 16, p[1] * TS + 16, 6000);
        const last = path && path[path.length - 1];
        if (!last || Math.hypot(last.x - (p[0] * TS + 16), last.y - (p[1] * TS + 16)) > TS * 2) {
          lineTiles(s[0], s[1], p[0], p[1], (x, y) => { for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { if (x + i > 0 && y + j > 0 && x + i < map.w - 1 && y + j < map.h - 1) map.setObj(x + i, y + j, 0); } });
        }
      }
      b.clear(s[0] - 2, s[1] - 2, 5, 5);
      savedMarks.forEach((m) => map.setObj(m[0] % map.w, (m[0] / map.w) | 0, O.CRATE, m[1]));
      map.buildMini();
      return { map, meta };
    }
  };

  // ------------------------------------------------------------------ A* pathfinding (8-way, grid)
  const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
  const Path = {
    /** Returns an array of world-space waypoints (start excluded) or null. Partial paths are returned when the node budget is hit. */
    find(map, sx, sy, ex, ey, maxNodes) {
      const W = map.w, H = map.h, n = W * H;
      let stx = Math.floor(sx / TS), sty = Math.floor(sy / TS), etx = Math.floor(ex / TS), ety = Math.floor(ey / TS);
      stx = U.clamp(stx, 0, W - 1); sty = U.clamp(sty, 0, H - 1); etx = U.clamp(etx, 0, W - 1); ety = U.clamp(ety, 0, H - 1);
      if (map.isSolidTile(etx, ety)) {
        let found = false;
        for (let r = 1; r <= 5 && !found; r++) for (let dy = -r; dy <= r && !found; dy++) for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) === r && !map.isSolidTile(etx + dx, ety + dy)) { etx += dx; ety += dy; found = true; break; }
        }
        if (!found) return null;
      }
      const s = sty * W + stx, e = ety * W + etx;
      if (s === e) return [{ x: ex, y: ey }];
      let pf = map._pf;
      if (!pf) pf = map._pf = { stamp: new Int32Array(n), closed: new Int32Array(n), g: new Float32Array(n), f: new Float32Array(n), parent: new Int32Array(n), cur: 0 };
      const cur = ++pf.cur, { stamp, closed, g, f, parent } = pf;
      const heap = [];
      const push = (i) => { heap.push(i); let k = heap.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (f[heap[p]] <= f[heap[k]]) break; const t = heap[p]; heap[p] = heap[k]; heap[k] = t; k = p; } };
      const pop = () => {
        const top = heap[0], last = heap.pop();
        if (heap.length) {
          heap[0] = last; let k = 0;
          for (;;) { const l = k * 2 + 1, r = l + 1; let m = k; if (l < heap.length && f[heap[l]] < f[heap[m]]) m = l; if (r < heap.length && f[heap[r]] < f[heap[m]]) m = r; if (m === k) break; const t = heap[m]; heap[m] = heap[k]; heap[k] = t; k = m; }
        }
        return top;
      };
      const hf = (i) => { const dx = Math.abs((i % W) - etx), dy = Math.abs(((i / W) | 0) - ety); return (dx + dy) + (1.414 - 2) * Math.min(dx, dy); };
      stamp[s] = cur; g[s] = 0; f[s] = hf(s); parent[s] = -1; push(s);
      let best = s, bestH = hf(s), expanded = 0;
      const limit = maxNodes || 900;
      while (heap.length && expanded < limit) {
        const c = pop();
        if (closed[c] === cur) continue;
        closed[c] = cur; expanded++;
        if (c === e) { best = c; break; }
        const cx = c % W, cy = (c / W) | 0, hc = hf(c);
        if (hc < bestH) { bestH = hc; best = c; }
        for (let d = 0; d < 8; d++) {
          const nx = cx + DIRS[d][0], ny = cy + DIRS[d][1];
          if (map.isSolidTile(nx, ny)) continue;
          if (d >= 4 && (map.isSolidTile(cx + DIRS[d][0], cy) || map.isSolidTile(cx, cy + DIRS[d][1]))) continue;
          const m = ny * W + nx;
          if (closed[m] === cur) continue;
          const ng = g[c] + DIRS[d][2] * ((map.flags[m] & 8) ? 2.2 : 1);
          if (stamp[m] !== cur || ng < g[m]) { stamp[m] = cur; g[m] = ng; f[m] = ng + hf(m) * 1.001; parent[m] = c; push(m); }
        }
      }
      const out = [];
      for (let c = best; c !== -1 && c !== s; c = parent[c]) out.push({ x: (c % W) * TS + TS / 2, y: ((c / W) | 0) * TS + TS / 2 });
      out.reverse();
      if (best === e && out.length) { const l = out[out.length - 1]; if (Math.abs(l.x - ex) < TS && Math.abs(l.y - ey) < TS && !IF.Collision.blocked(map, ex, ey, 8)) { l.x = ex; l.y = ey; } }
      return out.length ? Path.smooth(map, out, sx, sy) : null;
    },
    /** String-pulling: drop waypoints that a straight, collision-free segment can skip. */
    smooth(map, pts, sx, sy) {
      const out = []; let ax = sx, ay = sy, i = 0;
      while (i < pts.length) {
        let j = Math.min(pts.length - 1, i + 10);
        while (j > i && !IF.Collision.segmentFree(map, ax, ay, pts[j].x, pts[j].y, 9)) j--;
        out.push(pts[j]); ax = pts[j].x; ay = pts[j].y; i = j + 1;
      }
      return out;
    }
  };

  IF.G = G; IF.O = O; IF.TS = TS; IF.GameMap = GameMap; IF.Tex = Tex; IF.MapGen = MapGen; IF.Path = Path;
})(window.IF = window.IF || {});
