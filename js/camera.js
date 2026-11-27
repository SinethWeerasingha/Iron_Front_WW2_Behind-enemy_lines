/* IRON FRONT: WW2 — smooth-follow camera. Works in canvas backing-store pixels; `zoom` is chosen so the
 * visible battlefield area stays roughly constant across screen sizes (more zoomed-in on phones). */
(function (IF) {
  'use strict';
  const U = IF.U;
  const Cam = {
    x: 0, y: 0, w: 1280, h: 720, cssW: 1280, cssH: 720, pxScale: 1,
    zoom: 1, zoomMul: 1, zoomT: 1, sx: 0, sy: 0, trauma: 0, shakeMul: 1, mapW: 3000, mapH: 3000,
    resize(cssW, cssH, pxScale) {
      this.cssW = cssW; this.cssH = cssH; this.pxScale = pxScale;
      this.w = Math.max(2, Math.round(cssW * pxScale)); this.h = Math.max(2, Math.round(cssH * pxScale));
    },
    baseZoom() {
      const m = IF.Platform && IF.Platform.mode === 'mobile';
      return Math.max(this.w / (m ? 760 : 900), this.h / (m ? 420 : 540));
    },
    setBounds(w, h) { this.mapW = w; this.mapH = h; },
    snap(x, y) { this.x = x; this.y = y; this.zoomMul = this.zoomT = 1; this.zoom = this.baseZoom(); this.trauma = 0; },
    update(dt, tx, ty) {
      this.zoomMul = U.damp(this.zoomMul, this.zoomT, 5, dt);
      this.zoom = this.baseZoom() * this.zoomMul;
      const hw = this.w / this.zoom / 2, hh = this.h / this.zoom / 2;
      const cx = this.mapW < hw * 2 ? this.mapW / 2 : U.clamp(tx, hw, this.mapW - hw);
      const cy = this.mapH < hh * 2 ? this.mapH / 2 : U.clamp(ty, hh, this.mapH - hh);
      this.x = U.damp(this.x, cx, 7, dt); this.y = U.damp(this.y, cy, 7, dt);
      this.trauma = Math.max(0, this.trauma - dt * 2.2);
      const amt = this.trauma * this.trauma * 16 * this.shakeMul;
      this.sx = (Math.random() * 2 - 1) * amt; this.sy = (Math.random() * 2 - 1) * amt;
    },
    addShake(a) { this.trauma = Math.min(1, this.trauma + a * this.shakeMul); },
    begin(ctx) {
      const z = this.zoom;
      ctx.setTransform(z, 0, 0, z, Math.round(this.w / 2 - this.x * z + this.sx), Math.round(this.h / 2 - this.y * z + this.sy));
    },
    left() { return this.x - this.w / this.zoom / 2 - 8; },
    right() { return this.x + this.w / this.zoom / 2 + 8; },
    top() { return this.y - this.h / this.zoom / 2 - 8; },
    bottom() { return this.y + this.h / this.zoom / 2 + 8; },
    visible(x, y, r) { return x + r > this.left() && x - r < this.right() && y + r > this.top() && y - r < this.bottom(); },
    /** Convert CSS-pixel pointer coordinates to world coordinates (written into `out`). */
    toWorld(cx, cy, out) {
      out.x = (cx * this.pxScale - this.w / 2) / this.zoom + this.x;
      out.y = (cy * this.pxScale - this.h / 2) / this.zoom + this.y;
      return out;
    },
    /** World -> backing-store pixel coordinates. */
    toScreen(wx, wy, out) {
      out.x = (wx - this.x) * this.zoom + this.w / 2;
      out.y = (wy - this.y) * this.zoom + this.h / 2;
      return out;
    }
  };
  IF.Camera = Cam;
})(window.IF = window.IF || {});
