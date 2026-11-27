/* IRON FRONT: WW2 — the running mission world.
 * Owns the map, player, enemies, allies, pickups/props, spatial hashes and the mission runner.
 * Provides the services the other systems call: noise propagation, alerting neighbours, explosions,
 * interaction (pickups, rescue, hold-to-hack), scoring and the frame draw order. A fresh World is created for
 * every mission start/restart, so nothing leaks between attempts. */
(function (IF) {
  'use strict';
  const U = IF.U, TAU = U.TAU, TS = IF.TS, Col = IF.Collision;
  const AUTO = { ammo: 1, med: 1, grenades: 1, armor: 1 };
  const INTERACT = { weapon: 0, supply: 0, intel: 0.8, comms: 4 };
  const _t = { x: 0, y: 0 };
  let _nx = 0, _ny = 0, _nr = 0, _nw = null;
  function cbNoise(e) {
    if (e.dead) return;
    const dx = e.x - _nx, dy = e.y - _ny, d = Math.hypot(dx, dy);
    if (d > _nr) return;
    let eff = _nr;
    if (!Col.los(_nw.map, _nx, _ny, e.x, e.y, false)) eff *= 0.65;
    if (d < eff) e.hear(_nx, _ny, 1 - d / eff);
  }

  class World {
    constructor(def, choice) {
      this.def = def;
      const res = IF.MapGen.create(def);
      this.map = res.map; this.meta = res.meta;
      const map = this.map;
      this.time = 0; this.enemies = []; this.allies = []; this.props = []; this.officers = [];
      this.enemyHash = new IF.SpatialHash(96, map.pw, map.ph); this.allyHash = new IF.SpatialHash(96, map.pw, map.ph);
      this.flags = {}; this.intel = false; this.night = def.night || 0;
      this.lights = (this.meta.lights || []).map((l) => ({ x: l[0] * TS + 16, y: l[1] * TS + 16, r: l[2] }));
      this.stats = { kills: 0, shots: 0, hits: 0, dmgTaken: 0, grenades: 0, rescued: 0, takedowns: 0, time: 0, alarm: false };
      this.ended = null; this.msgs = []; this.dmgInd = []; this.hitT = 0; this.hitKill = false; this.pathBudget = 3;
      this.interactTarget = null; this.squadCmd = this.meta.squadCmd || 'follow'; this.maxAware = 0; this.hostileCount = 0; this.dark = null;

      IF.FX.clear(); IF.Bullets.clear(); IF.Grenades.clear();
      map.decals.forEach((d) => IF.FX.decal(d.x, d.y, d.r, 1));
      map.onDestroy = (tx, ty, o, mark) => this.onTileDestroyed(tx, ty, o, mark);

      const ld = def.loadout;
      const loadout = { primary: choice.primary, support: choice.support, grenades: ld.grenades, meds: ld.meds, sidearmSup: ld.sidearmSup };
      const s = this.meta.start;
      this.player = new IF.Player(this, s[0] * TS + 16, s[1] * TS + 16, loadout);
      (this.meta.enemies || []).forEach((e) => this.spawnEnemy(e.t, e.x * TS + 16, e.y * TS + 16, e));
      (this.meta.allies || []).forEach((a) => this.allies.push(new IF.Ally(this, a.x * TS + 16, a.y * TS + 16, a)));
      (this.meta.props || []).forEach((p) => this.addProp(p.type, p.x * TS + 16, p.y * TS + 16, p));
      this.runner = new IF.Missions.MissionRunner(this, def, this.meta);
      IF.Camera.setBounds(map.pw, map.ph); IF.Camera.snap(this.player.x, this.player.y);
      if (this.allies.some((a) => !a.captive)) this.toast('SQUAD COMMANDS: [' + IF.Input.actionKey('command') + '] CYCLE FOLLOW / HOLD / ATTACK');
    }

    // ------------------------------------------------------------ spawning
    spawnEnemy(type, x, y, o) {
      const f = Col.nearestFree(this.map, x, y, 12, 5);
      const e = new IF.Enemy(this, type, f.x, f.y, o || {});
      this.enemies.push(e);
      return e;
    }
    addProp(type, x, y, o) {
      o = o || {};
      if (this.props.length > 140) return null;
      const p = { type, x, y, r: 16, taken: false, hold: 0, id: o.id || null, need: o.need != null ? o.need : (INTERACT[type] || 0), weaponId: o.weaponId, shape: o.weaponId ? IF.Weapons.DEFS[o.weaponId].shape : null };
      this.props.push(p);
      return p;
    }
    toast(text) { this.msgs.unshift({ text, t: 3.6 }); if (this.msgs.length > 4) this.msgs.length = 4; }
    addDmgIndicator(ang) { this.dmgInd.push({ ang, t: 1.3 }); if (this.dmgInd.length > 6) this.dmgInd.shift(); }
    hitMarker(kill) { this.hitT = 0.2; this.hitKill = kill; IF.Audio.play('hit'); }
    isLit(x, y) { for (const l of this.lights) if (Math.hypot(x - l.x, y - l.y) < l.r) return true; return false; }
    aura(e) {
      for (let i = 0; i < this.officers.length; i++) { const o = this.officers[i]; if (o !== e && !o.dead && Math.hypot(o.x - e.x, o.y - e.y) < 320) return true; }
      return false;
    }
    cycleCommand() {
      if (!this.allies.some((a) => !a.captive && !a.dead)) { this.toast('NO SQUAD TO COMMAND'); return; }
      const order = ['follow', 'hold', 'attack'], names = { follow: 'FOLLOW ME', hold: 'HOLD POSITION', attack: 'ATTACK NEARBY ENEMIES' };
      this.squadCmd = order[(order.indexOf(this.squadCmd) + 1) % 3];
      this.allies.forEach((a) => { a.holdPos = null; });
      this.toast('SQUAD: ' + names[this.squadCmd]); IF.Audio.play('radio');
    }

    // ------------------------------------------------------------ noise & alerts
    makeNoise(x, y, radius) { _nx = x; _ny = y; _nr = radius; _nw = this; this.enemyHash.query(x, y, radius, cbNoise); }
    alertAround(src, radius, amount) {
      const lk = src.lastKnown;
      for (const e of this.enemies) {
        if (e === src || e.dead) continue;
        const d = Math.hypot(e.x - src.x, e.y - src.y);
        if (d < radius) e.hear(lk.x, lk.y, amount * (1 - d / radius * 0.5));
      }
    }
    onEnemyAlerted(e) {
      if (!e.noAlarm && !this.stats.alarm) { this.stats.alarm = true; this.runner.requestReinforce('alarm'); }
    }

    // ------------------------------------------------------------ events
    onEnemyKilled(e, o) {
      this.stats.kills++;
      if (e.cfg.boss) this.toast('COMMANDER ELIMINATED');
      else if (e.cfg.officer) this.toast('OFFICER ELIMINATED');
      if (!o.silent) {
        for (const n of this.enemies) if (!n.dead && !n.hostile && Math.hypot(n.x - e.x, n.y - e.y) < 280) n.hear(e.x, e.y, 0.7);
      }
      if (U.chance(0.24) && !e.wave) {
        const r = Math.random(), type = r < 0.5 ? 'ammo' : r < 0.72 ? 'grenades' : r < 0.92 ? 'med' : 'armor';
        this.addProp(type, e.x, e.y);
      }
      IF.Camera.addShake(0.04);
    }
    onAllyKilled() {
      this.toast('SQUAD MEMBER LOST'); IF.Audio.play('death');
      const min = this.meta.failIfAlliesBelow;
      if (min && this.allies.filter((a) => !a.dead).length < min) this.end('lost', 'TOO MANY SOLDIERS LOST');
    }
    onPlayerDead() { this.end('lost', 'KILLED IN ACTION'); }
    onTileDestroyed(tx, ty, o, mark) {
      const x = tx * TS + 16, y = ty * TS + 16;
      IF.FX.debris(x, y, 8, o === IF.O.SANDBAG ? '#a8966a' : '#8a6a3c'); IF.FX.dust(x, y, 4);
      IF.Audio.playAt('impact', x, y, { range: 800 });
      if (mark) {
        this.runner.markDestroyed(mark); this.toast('TARGET DESTROYED');
        this.explode(x, y, 95, 110, 'p');
        this.runner.requestReinforce('crate');
      } else if (o === IF.O.CRATE && U.chance(0.3)) {
        this.addProp(U.pick(['ammo', 'grenades', 'med']), x, y);
      }
    }
    end(result, reason) {
      if (this.ended) return;
      this.ended = { result, reason, t: 0 };
      if (result === 'lost') IF.Audio.play('lose'); else IF.Audio.play('win');
    }

    // ------------------------------------------------------------ explosions
    explode(x, y, R, dmg, owner) {
      const p = this.player;
      IF.FX.explosion(x, y, R); IF.Audio.playAt('explosion', x, y, { range: 1700 });
      IF.Camera.addShake(U.clamp(1 - Math.hypot(p.x - x, p.y - y) / 750, 0, 1) * 0.85);
      this.makeNoise(x, y, 900);
      const map = this.map;
      for (const e of this.enemies) {
        if (e.dead) continue;
        const d = Math.hypot(e.x - x, e.y - y);
        if (d > R + e.r) continue;
        let dm = dmg * Math.pow(1 - d / (R + e.r), 0.8);
        if (!Col.los(map, x, y, e.x, e.y, false)) dm *= 0.4;
        e.hurt(dm, Math.atan2(e.y - y, e.x - x), { explosion: true, src: owner === 'e' ? '' : owner, sx: p.x, sy: p.y });
        if (owner === 'p' && dm > 0) this.stats.hits++;
      }
      for (const a of this.allies) {
        if (a.dead) continue;
        const d = Math.hypot(a.x - x, a.y - y);
        if (d < R) a.hurt(dmg * 0.6 * (1 - d / R), Math.atan2(a.y - y, a.x - x));
      }
      const pd = Math.hypot(p.x - x, p.y - y);
      if (pd < R && !p.dead) {
        let dm = dmg * 0.8 * Math.pow(1 - pd / R, 0.8);
        if (!Col.los(map, x, y, p.x, p.y, false)) dm *= 0.4;
        p.hurtExplosion(dm, x, y);
      }
      const tr = Math.ceil(R / TS);
      for (let j = -tr; j <= tr; j++) for (let i = -tr; i <= tr; i++) {
        const tx = Math.floor(x / TS) + i, ty = Math.floor(y / TS) + j, d = Math.hypot(tx * TS + 16 - x, ty * TS + 16 - y);
        if (d < R) map.damageTile(tx, ty, dmg * 1.2 * (1 - d / R), true);
      }
    }

    // ------------------------------------------------------------ interaction & pickups
    updateInteraction(dt) {
      const p = this.player, I = IF.Input;
      let best = null, bd = 46;
      for (const pr of this.props) {
        if (pr.taken || INTERACT[pr.type] === undefined) continue;
        const d = Math.hypot(pr.x - p.x, pr.y - p.y);
        if (d < bd) { bd = d; best = { kind: 'prop', ref: pr, need: pr.need }; }
      }
      for (const a of this.allies) {
        if (!a.captive || a.dead) continue;
        const d = Math.hypot(a.x - p.x, a.y - p.y);
        if (d < bd) { bd = d; best = { kind: 'ally', ref: a, need: 1.5 }; }
      }
      this.interactTarget = best;
      const decay = (o) => { if (o.hold > 0) o.hold = Math.max(0, o.hold - dt * 2); };
      for (const pr of this.props) if (!best || pr !== best.ref) decay(pr);
      for (const a of this.allies) if (a.captive && (!best || a !== best.ref)) { a.hold = a.hold || 0; decay(a); }
      if (!best || p.dead) return;
      const r = best.ref;
      if (best.need <= 0) { if (I.pressed('interact')) this.completeInteract(best); return; }
      if (I.isDown('interact')) {
        r.hold = (r.hold || 0) + dt;
        if (best.kind === 'prop' && r.type === 'comms' && Math.random() < 0.15) IF.Audio.play('beep', { vol: 0.5 });
        if (r.hold >= best.need) { r.hold = 0; this.completeInteract(best); }
      } else decay(r);
    }
    completeInteract(t) {
      const p = this.player, r = t.ref;
      if (t.kind === 'ally') { r.free(); return; }
      r.taken = true;
      switch (r.type) {
        case 'weapon': { const res = p.giveWeapon(r.weaponId); this.toast((res === 'new' ? 'PICKED UP ' : 'AMMO FOR ') + IF.Weapons.DEFS[r.weaponId].name.toUpperCase()); IF.Audio.play('pickup'); break; }
        case 'supply': p.grenades = Math.min(IF.Weapons.GRENADE.maxCarry, p.grenades + 2); p.addAmmo(1); if (p.meds < 3) p.meds++; this.toast('SUPPLY CRATE: GRENADES, AMMO, MEDKIT'); IF.Audio.play('pickup'); break;
        case 'intel': this.flags[r.id] = true; this.intel = true; this.toast('INTEL COLLECTED - ENEMY POSITIONS MARKED'); IF.Audio.play('radio'); break;
        case 'comms': this.flags[r.id] = true; this.toast('COMMUNICATIONS DISABLED'); IF.Audio.play('radio'); IF.FX.smoke(r.x, r.y, 6, 8, '#333'); break;
        default: break;
      }
    }
    updatePickups() {
      const p = this.player;
      for (const pr of this.props) {
        if (pr.taken || !AUTO[pr.type]) continue;
        if (Math.hypot(pr.x - p.x, pr.y - p.y) > 20) continue;
        let used = false;
        if (pr.type === 'ammo') { if (p.weapons.some((w) => w && w.reserve < w.cfg.reserveMax)) { p.addAmmo(1); used = true; this.toast('AMMUNITION'); } }
        else if (pr.type === 'med') { if (p.meds < 3) { p.meds++; used = true; this.toast('MEDKIT'); } }
        else if (pr.type === 'grenades') { if (p.grenades < IF.Weapons.GRENADE.maxCarry) { p.grenades = Math.min(IF.Weapons.GRENADE.maxCarry, p.grenades + 2); used = true; this.toast('+2 GRENADES'); } }
        else if (pr.type === 'armor') { if (p.armor < p.maxArmor) { p.armor = Math.min(p.maxArmor, p.armor + 50); used = true; this.toast('BODY ARMOUR'); } }
        if (used) { pr.taken = true; IF.Audio.play('pickup'); }
      }
      if (this.props.length > 60 && this.time % 5 < 0.02) this.props = this.props.filter((q) => !q.taken || q.type === 'supply');
    }

    // ------------------------------------------------------------ frame update
    update(dt) {
      const p = this.player;
      this.time += dt; this.stats.time += dt; this.pathBudget = 3;
      this.enemyHash.clear(); this.allyHash.clear();
      for (let i = 0; i < this.enemies.length; i++) if (!this.enemies[i].dead) this.enemyHash.insert(this.enemies[i]);
      for (let i = 0; i < this.allies.length; i++) if (!this.allies[i].dead) this.allyHash.insert(this.allies[i]);
      p.update(dt);
      let maxAware = 0, hostile = 0;
      for (let i = 0; i < this.enemies.length; i++) {
        const e = this.enemies[i]; e.update(dt);
        if (!e.dead) { if (e.aware > maxAware && Math.hypot(e.x - p.x, e.y - p.y) < 800) maxAware = e.aware; if (e.hostile) hostile++; }
      }
      this.maxAware = maxAware; this.hostileCount = hostile;
      for (let i = 0; i < this.allies.length; i++) this.allies[i].update(dt);
      IF.Bullets.update(dt, this); IF.Grenades.update(dt, this);
      this.updateInteraction(dt); this.updatePickups();
      this.runner.update(dt);
      this.updateFx(dt);
      IF.Audio.tension = U.damp(IF.Audio.tension, Math.min(1, hostile / 4), 1.2, dt);
    }
    /** Effects/camera only: runs on its own after the mission has ended (victory/defeat slow-motion). */
    updateFx(dt) {
      const p = this.player, cam = IF.Camera, S = IF.Save.data.settings;
      IF.FX.update(dt);
      if (this.ended) { IF.Bullets.update(dt, this); this.ended.t += dt; }
      this.hitT = Math.max(0, this.hitT - dt);
      for (let i = this.msgs.length - 1; i >= 0; i--) { this.msgs[i].t -= dt; if (this.msgs[i].t <= 0) this.msgs.splice(i, 1); }
      for (let i = this.dmgInd.length - 1; i >= 0; i--) { this.dmgInd[i].t -= dt; if (this.dmgInd[i].t <= 0) this.dmgInd.splice(i, 1); }
      cam.shakeMul = S.reducedFx ? 0 : S.shake;
      const focus = !p.dead && IF.Platform.mode !== 'mobile' && IF.Input.isDown('focus');
      const lead = focus ? 0.4 : 0.16;
      let ax = (p.aimX - p.x) * lead, ay = (p.aimY - p.y) * lead; const al = Math.hypot(ax, ay), cap = focus ? 260 : 130;
      if (al > cap) { ax *= cap / al; ay *= cap / al; }
      cam.update(dt, p.x + ax, p.y + ay);
      IF.Audio.listener.x = p.x; IF.Audio.listener.y = p.y;
    }

    // ------------------------------------------------------------ scoring
    result() {
      const s = this.stats, d = this.def, p = this.player, objs = this.runner.objs;
      let score = s.kills * 100 + s.takedowns * 50;
      objs.forEach((o) => { if (o.done) score += o.optional ? 300 : 250; });
      score += Math.round(Math.max(0, d.par - s.time) * 3);
      if (!s.alarm) score += 400;
      score += Math.round(p.hp * 3) + this.allies.filter((a) => !a.dead && !a.captive).length * 150 + (d.reward ? d.reward.score : 0);
      const ratio = score / d.ref;
      const rank = ratio >= 1.0 ? 'S' : ratio >= 0.75 ? 'A' : ratio >= 0.5 ? 'B' : 'C';
      return { score, time: s.time, kills: s.kills, rank, acc: s.shots ? Math.round(s.hits / s.shots * 100) : 0, unlock: d.reward ? d.reward.unlock : null };
    }

    // ------------------------------------------------------------ drawing
    drawZones(ctx, t) {
      const cur = this.runner.current();
      if (!cur) return;
      const z = cur.zone || (cur.type === 'patrol' ? null : null);
      if (z) {
        ctx.save(); ctx.strokeStyle = 'rgba(255,196,80,0.8)'; ctx.lineWidth = 3; ctx.setLineDash([14, 10]); ctx.lineDashOffset = -t * 18;
        ctx.beginPath(); ctx.arc(z.x, z.y, z.r, 0, TAU); ctx.stroke();
        ctx.fillStyle = 'rgba(255,196,80,0.07)'; ctx.fill(); ctx.restore();
      }
      if (this.meta.defend) {
        const d = this.meta.defend.zone; ctx.save(); ctx.strokeStyle = 'rgba(120,200,255,0.45)'; ctx.lineWidth = 2; ctx.setLineDash([4, 8]);
        ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, TAU); ctx.stroke(); ctx.restore();
      }
    }
    draw(ctx) {
      const cam = IF.Camera, t = this.time, map = this.map, G = IF.Game, detail = G.detail;
      cam.begin(ctx);
      map.drawBase(ctx, cam, t, detail);
      IF.FX.drawDecals(ctx, cam);
      this.drawZones(ctx, t);
      for (const pr of this.props) { if (cam.visible(pr.x, pr.y, 40) && (!pr.taken || pr.type === 'supply')) IF.Sprites.prop(ctx, pr, t); }
      for (const a of this.allies) if (a.captive && !a.dead && cam.visible(a.x, a.y, 40)) { ctx.strokeStyle = 'rgba(255,255,255,' + (0.35 + Math.sin(t * 4) * 0.2) + ')'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(a.x, a.y, 20 + Math.sin(t * 3) * 2, 0, TAU); ctx.stroke(); }
      map.drawCanopy(ctx, cam, t); // trees are drawn beneath characters so soldiers stay readable at forest edges
      for (const e of this.enemies) if (e.dead && cam.visible(e.x, e.y, 40)) e.draw(ctx, t);
      for (const a of this.allies) if (a.dead && cam.visible(a.x, a.y, 40)) a.draw(ctx, t);
      for (const e of this.enemies) if (!e.dead && cam.visible(e.x, e.y, 40)) e.draw(ctx, t);
      for (const a of this.allies) if (!a.dead && cam.visible(a.x, a.y, 40)) a.draw(ctx, t);
      this.player.draw(ctx, t);
      IF.Grenades.draw(ctx, cam); IF.Bullets.draw(ctx, cam);
      IF.FX.draw(ctx, cam);
      const showM = IF.Save.data.settings.markers;
      for (const e of this.enemies) if (!e.dead && cam.visible(e.x, e.y, 50)) e.drawMarker(ctx, t, showM);
      if (showM) for (const a of this.allies) if (!a.dead && cam.visible(a.x, a.y, 50)) a.drawMarker(ctx, t);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (this.night > 0) this.drawDarkness(ctx);
    }
    /** Night missions: a half-resolution darkness layer with soft holes for the player's glow and lamps. */
    drawDarkness(ctx) {
      const cam = IF.Camera, k = 0.5, w = Math.ceil(cam.w * k), h = Math.ceil(cam.h * k);
      if (!this.dark) { this.dark = document.createElement('canvas'); this.dctx = this.dark.getContext('2d'); }
      if (this.dark.width !== w || this.dark.height !== h) { this.dark.width = w; this.dark.height = h; }
      const dc = this.dctx;
      dc.globalCompositeOperation = 'source-over'; dc.setTransform(1, 0, 0, 1, 0, 0); dc.clearRect(0, 0, w, h);
      dc.fillStyle = 'rgba(4,8,20,' + this.night + ')'; dc.fillRect(0, 0, w, h);
      dc.globalCompositeOperation = 'destination-out';
      const hole = (wx, wy, r, a) => {
        cam.toScreen(wx, wy, _t);
        const x = _t.x * k, y = _t.y * k, rr = r * cam.zoom * k;
        if (x + rr < 0 || y + rr < 0 || x - rr > w || y - rr > h) return;
        const g = dc.createRadialGradient(x, y, rr * 0.12, x, y, rr);
        g.addColorStop(0, 'rgba(0,0,0,' + a + ')'); g.addColorStop(1, 'rgba(0,0,0,0)');
        dc.fillStyle = g; dc.fillRect(x - rr, y - rr, rr * 2, rr * 2);
      };
      const p = this.player;
      hole(p.x, p.y, 175, 0.82);
      if (p.muzzleT > 0 && !(p.weapon && p.weapon.sup)) hole(p.x, p.y, 280, 0.6);
      for (const l of this.lights) hole(l.x, l.y, l.r, 0.9);
      for (const e of this.enemies) if (!e.dead && e.muzzleT > 0) hole(e.x, e.y, 150, 0.5);
      ctx.drawImage(this.dark, 0, 0, w, h, 0, 0, cam.w, cam.h);
    }
  }

  IF.World = World;
})(window.IF = window.IF || {});
