/* IRON FRONT: WW2 — projectile systems (object-pooled).
 * Bullets are swept in <=8px sub-steps against the tile map and the spatial hashes, so fast rounds
 * (the Springfield flies at 1500px/s) can never tunnel through walls or soldiers.
 * Grenades are separate arcing bodies with a fuse and call World.explode() when they detonate. */
(function (IF) {
  'use strict';
  const U = IF.U, TAU = U.TAU;

  // ---- bullets ------------------------------------------------------------
  const pool = new IF.Pool(360, () => ({ x: 0, y: 0, px: 0, py: 0, vx: 0, vy: 0, speed: 0, dmg: 0, range: 0, eff: 0, travel: 0, owner: 'p', ox: 0, oy: 0, col: '#ffe9a8', w: 1.6, whiz: false, ang: 0 }));
  let _w = null, _b = null, _hit = false;

  function damageAt(b) {
    const d = b.travel;
    return d > b.eff * 0.75 ? b.dmg * Math.max(0.45, 1 - (d - b.eff * 0.75) / (b.eff * 0.5)) : b.dmg;
  }
  // Static callbacks keep the per-bullet hot path free of closure allocation.
  function cbEnemy(e) {
    if (_hit || e.dead) return;
    const dx = e.x - _b.x, dy = e.y - _b.y, rr = e.r + 2;
    if (dx * dx + dy * dy < rr * rr) {
      _hit = true;
      const dmg = damageAt(_b);
      e.hurt(dmg, _b.ang, { sx: _b.ox, sy: _b.oy, src: _b.owner, bullet: true });
      IF.FX.hit(_b.x, _b.y, _b.ang);
      if (_b.owner === 'p') { _w.stats.hits++; _w.hitMarker(e.dead); }
    }
  }
  function cbAlly(a) {
    if (_hit || a.dead) return;
    const dx = a.x - _b.x, dy = a.y - _b.y, rr = a.r + 2;
    if (dx * dx + dy * dy < rr * rr) { _hit = true; a.hurt(damageAt(_b), _b.ang); IF.FX.hit(_b.x, _b.y, _b.ang); }
  }
  function hitEntities(b, world) {
    _b = b; _w = world; _hit = false;
    if (b.owner === 'e') {
      const p = world.player;
      if (!p.dead) {
        const dx = p.x - b.x, dy = p.y - b.y;
        if (!b.whiz && dx * dx + dy * dy < 1600) { b.whiz = true; IF.Audio.play('whiz'); }
        if (dx * dx + dy * dy < (p.r + 2) * (p.r + 2)) { _hit = true; p.hurt(damageAt(b), b.ox, b.oy, 'bullet'); IF.FX.hit(b.x, b.y, b.ang); return true; }
      }
      world.allyHash.query(b.x, b.y, 18, cbAlly);
    } else {
      world.enemyHash.query(b.x, b.y, 18, cbEnemy);
    }
    return _hit;
  }
  function stopAtTile(b, world, f) {
    const map = world.map, tx = Math.floor(b.x / map.ts), ty = Math.floor(b.y / map.ts);
    const wall = (f & 2) !== 0;
    IF.FX.impact(b.x, b.y, b.ang, wall ? 'wall' : 'dirt');
    if (U.chance(0.5)) IF.Audio.playAt(wall ? 'ricochet' : 'impact', b.x, b.y, { range: 500, vol: 0.7 });
    if (!wall) map.damageTile(tx, ty, b.dmg);
    b.active = false;
  }

  const Bullets = {
    pool,
    clear() { pool.clear(); },
    /** owner: 'p' player, 'a' ally, 'e' enemy. */
    fire(owner, x, y, ang, speed, dmg, range, o) {
      const b = pool.spawn(); if (!b) return null;
      o = o || {};
      b.x = b.px = x; b.y = b.py = y; b.ang = ang; b.vx = Math.cos(ang) * speed; b.vy = Math.sin(ang) * speed;
      b.speed = speed; b.dmg = dmg; b.range = range * 1.15; b.eff = range; b.travel = 0; b.owner = owner;
      b.ox = o.ox == null ? x : o.ox; b.oy = o.oy == null ? y : o.oy;
      b.col = o.col || (owner === 'e' ? '#ff9a5a' : '#ffe9a8'); b.w = o.w || 1.6; b.whiz = false;
      return b;
    },
    update(dt, world) {
      const map = world.map, items = pool.items;
      for (let i = 0; i < items.length; i++) {
        const b = items[i]; if (!b.active) continue;
        const dist = b.speed * dt, n = Math.max(1, Math.ceil(dist / 8));
        const sx = b.vx * dt / n, sy = b.vy * dt / n, step = dist / n;
        b.px = b.x; b.py = b.y;
        for (let s = 0; s < n; s++) {
          b.x += sx; b.y += sy; b.travel += step;
          if (b.travel > b.range) { b.active = false; break; }
          const f = map.flagsAt(b.x, b.y);
          if (f & 2) { stopAtTile(b, world, f); break; }
          if (f & 4) {
            const ox = b.x - b.ox, oy = b.y - b.oy;
            if (ox * ox + oy * oy > 44 * 44) { stopAtTile(b, world, f); break; } // shooters hugging cover can fire over it
          }
          if (hitEntities(b, world)) { b.active = false; break; }
        }
      }
    },
    draw(ctx, cam) {
      const items = pool.items;
      ctx.lineCap = 'round';
      for (let i = 0; i < items.length; i++) {
        const b = items[i]; if (!b.active || !cam.visible(b.x, b.y, 40)) continue;
        const len = Math.min(b.travel, 34) / b.speed, tx = b.x - b.vx * len * 1, ty = b.y - b.vy * len * 1;
        ctx.strokeStyle = b.col; ctx.globalAlpha = 0.9; ctx.lineWidth = b.w;
        ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(b.x, b.y); ctx.stroke();
        ctx.globalAlpha = 0.25; ctx.lineWidth = b.w * 3; ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
  };

  // ---- grenades ------------------------------------------------------------
  const GRAV = 900;
  const gpool = new IF.Pool(14, () => ({ x: 0, y: 0, vx: 0, vy: 0, z: 0, vz: 0, fuse: 0, spin: 0, owner: 'p' }));
  const Grenades = {
    pool: gpool,
    clear() { gpool.clear(); },
    /** Throw so the grenade first lands roughly `dist` px away. */
    throw(x, y, ang, dist, owner) {
      const g = gpool.spawn(); if (!g) return null;
      const T = 0.65;
      g.x = x; g.y = y; g.z = 14; g.vx = Math.cos(ang) * dist / T; g.vy = Math.sin(ang) * dist / T;
      g.vz = (GRAV * T) / 2 - 14 / T; g.fuse = IF.Weapons.GRENADE.fuse; g.spin = 0; g.owner = owner || 'p';
      return g;
    },
    update(dt, world) {
      const map = world.map, items = gpool.items;
      for (let i = 0; i < items.length; i++) {
        const g = items[i]; if (!g.active) continue;
        g.fuse -= dt; g.spin += dt * 9;
        g.vz -= GRAV * dt; g.z += g.vz * dt;
        if (g.z <= 0) { g.z = 0; if (Math.abs(g.vz) > 60) g.vz = -g.vz * 0.35; else g.vz = 0; g.vx *= 0.55; g.vy *= 0.55; }
        if (g.z === 0 && g.vz === 0) { const k = Math.exp(-5 * dt); g.vx *= k; g.vy *= k; }
        const nx = g.x + g.vx * dt, ny = g.y + g.vy * dt;
        const blockedX = (map.flagsAt(nx, g.y) & (g.z < 12 ? 1 : 2)) !== 0, blockedY = (map.flagsAt(g.x, ny) & (g.z < 12 ? 1 : 2)) !== 0;
        if (blockedX) g.vx *= -0.4; else g.x = nx;
        if (blockedY) g.vy *= -0.4; else g.y = ny;
        if (g.fuse <= 0) { g.active = false; world.explode(g.x, g.y, IF.Weapons.GRENADE.radius, IF.Weapons.GRENADE.dmg, g.owner); }
      }
    },
    draw(ctx, cam) {
      const items = gpool.items;
      for (let i = 0; i < items.length; i++) {
        const g = items[i]; if (!g.active || !cam.visible(g.x, g.y, 30)) continue;
        ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(g.x, g.y + 2, 5, 3, 0, 0, TAU); ctx.fill();
        ctx.save(); ctx.translate(g.x, g.y - g.z * 0.55); ctx.rotate(g.spin);
        ctx.fillStyle = '#4c5a2a'; ctx.beginPath(); ctx.ellipse(0, 0, 4.6, 5.8, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = '#2b3418'; ctx.lineWidth = 1; ctx.stroke();
        ctx.fillStyle = '#a0a090'; ctx.fillRect(-1.5, -7.4, 3, 3);
        ctx.restore();
        if (g.fuse < 0.7 && Math.floor(g.fuse * 14) % 2 === 0) { ctx.fillStyle = 'rgba(255,90,50,0.55)'; ctx.beginPath(); ctx.arc(g.x, g.y - g.z * 0.55, 9, 0, TAU); ctx.fill(); }
      }
    }
  };

  IF.Bullets = Bullets; IF.Grenades = Grenades;
})(window.IF = window.IF || {});
