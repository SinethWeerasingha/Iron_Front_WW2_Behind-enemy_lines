/* IRON FRONT: WW2 — circle-vs-tile collision, grid ray casting for line of sight, and cover tests.
 * Tile flag bits (see map.js): 1 = blocks movement, 2 = tall (blocks sight and bullets),
 * 4 = low cover (blocks bullets from shooters who are not hugging it), 8 = slows movement. */
(function (IF) {
  'use strict';

  const C = {
    /** True if a circle at (x,y) radius r overlaps any solid tile. */
    blocked(map, x, y, r) {
      const ts = map.ts;
      const x0 = Math.floor((x - r) / ts), x1 = Math.floor((x + r) / ts);
      const y0 = Math.floor((y - r) / ts), y1 = Math.floor((y + r) / ts);
      for (let ty = y0; ty <= y1; ty++) {
        for (let tx = x0; tx <= x1; tx++) {
          if (!map.isSolidTile(tx, ty)) continue;
          const rx = tx * ts, ry = ty * ts;
          const cx = x < rx ? rx : (x > rx + ts ? rx + ts : x);
          const cy = y < ry ? ry : (y > ry + ts ? ry + ts : y);
          const dx = x - cx, dy = y - cy;
          if (dx * dx + dy * dy < r * r) return true;
        }
      }
      return false;
    },
    /** Move entity `e` (x, y, r) by (dx, dy) sliding along walls. Returns true if anything blocked it. */
    move(map, e, dx, dy) {
      let hit = false;
      if (dx !== 0) { if (!C.blocked(map, e.x + dx, e.y, e.r)) e.x += dx; else hit = true; }
      if (dy !== 0) { if (!C.blocked(map, e.x, e.y + dy, e.r)) e.y += dy; else hit = true; }
      return hit;
    },
    /** Straight path check for a circle of radius r (sampled every ~10px). */
    segmentFree(map, x1, y1, x2, y2, r) {
      const dx = x2 - x1, dy = y2 - y1, d = Math.hypot(dx, dy);
      const n = Math.max(1, Math.ceil(d / 10));
      for (let i = 1; i <= n; i++) {
        const t = i / n;
        if (C.blocked(map, x1 + dx * t, y1 + dy * t, r)) return false;
      }
      return true;
    },
    /**
     * Line of sight between two points using a grid DDA.
     * Tall tiles always block. With lowBlocks, low cover blocks too unless it is within
     * `lowIgnore` px of the shooter (a soldier hugging sandbags can fire over them).
     */
    los(map, x1, y1, x2, y2, lowBlocks, lowIgnore) {
      const ts = map.ts;
      let tx = Math.floor(x1 / ts), ty = Math.floor(y1 / ts);
      const ex = Math.floor(x2 / ts), ey = Math.floor(y2 / ts);
      if (tx === ex && ty === ey) return true;
      const dx = x2 - x1, dy = y2 - y1;
      const sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1;
      const tdx = dx !== 0 ? Math.abs(ts / dx) : Infinity, tdy = dy !== 0 ? Math.abs(ts / dy) : Infinity;
      let tmx = dx !== 0 ? (dx > 0 ? ((tx + 1) * ts - x1) : (x1 - tx * ts)) / Math.abs(dx) : Infinity;
      let tmy = dy !== 0 ? (dy > 0 ? ((ty + 1) * ts - y1) : (y1 - ty * ts)) / Math.abs(dy) : Infinity;
      const ign2 = (lowIgnore || 0) * (lowIgnore || 0);
      for (let guard = 0; guard < 400; guard++) {
        if (tmx < tmy) { tx += sx; tmx += tdx; } else { ty += sy; tmy += tdy; }
        if (tx < 0 || ty < 0 || tx >= map.w || ty >= map.h) return false;
        if (tx === ex && ty === ey) {
          // target tile itself: only a tall block there matters (low cover target stays visible)
          return (map.flags[ty * map.w + tx] & 2) === 0;
        }
        const f = map.flags[ty * map.w + tx];
        if (f & 2) return false;
        if (lowBlocks && (f & 4)) {
          const cx = tx * ts + ts / 2 - x1, cy = ty * ts + ts / 2 - y1;
          if (cx * cx + cy * cy > ign2) return false;
        }
      }
      return true;
    },
    /**
     * Damage multiplier for an entity that is crouching/taking cover when fire comes from (fx, fy).
     * Looks for solid cover close to the entity on the side facing the shooter.
     */
    coverFactor(map, e, fx, fy) {
      const a = Math.atan2(fy - e.y, fx - e.x), ca = Math.cos(a), sa = Math.sin(a);
      for (let d = 18; d <= 34; d += 8) {
        if (map.flagsAt(e.x + ca * d, e.y + sa * d) & 6) return 0.5;
      }
      return 1;
    },
    /** Search outward for the nearest walkable point (returns the original point if it is free). */
    nearestFree(map, x, y, r, maxR) {
      if (!C.blocked(map, x, y, r)) return { x, y };
      const ts = map.ts;
      for (let rad = 1; rad <= (maxR || 6); rad++) {
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2, px = x + Math.cos(a) * rad * ts, py = y + Math.sin(a) * rad * ts;
          if (!C.blocked(map, px, py, r)) return { x: px, y: py };
        }
      }
      return { x, y };
    }
  };
  IF.Collision = C;
})(window.IF = window.IF || {});
