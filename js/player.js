/* IRON FRONT: WW2 — the player soldier.
 * Handles movement states (idle/walk/run/sprint/crouch/roll), independent aim and movement directions,
 * weapon handling (fire, bloom, recoil, reload, switch), grenades with a throw indicator, knife takedowns,
 * medkits, stamina, armour and damage. Works identically for keyboard+mouse and the touch sticks. */
(function (IF) {
  'use strict';
  const U = IF.U, TAU = U.TAU, DEG = Math.PI / 180;
  const SPEED = { run: 165, sprint: 255, crouch: 82 };
  const _mv = { x: 0, y: 0 }, _mp = { x: 0, y: 0 }, _mz = { x: 0, y: 0 };
  let _best = null, _bd = 0, _pl = null;

  function cbMelee(e) {
    if (e.dead) return;
    const dx = e.x - _pl.x, dy = e.y - _pl.y, d = Math.hypot(dx, dy);
    if (d > _pl.r + e.r + 17) return;
    if (Math.abs(U.angleDiff(_pl.angle, Math.atan2(dy, dx))) > 1.0) return;
    if (!_best || d < _bd) { _best = e; _bd = d; }
  }
  function cbAssist(e) {
    if (e.dead) return;
    const dx = e.x - _pl.x, dy = e.y - _pl.y, d = Math.hypot(dx, dy);
    if (d > _pl._assistRange || d < 20) return;
    const diff = U.angleDiff(_pl._assistFrom, Math.atan2(dy, dx));
    if (Math.abs(diff) < _pl._assistCone && Math.abs(diff) < _bd) {
      if (IF.Collision.los(_pl.world.map, _pl.x, _pl.y, e.x, e.y, true, 40)) { _bd = Math.abs(diff); _best = diff; }
    }
  }

  class Player {
    constructor(world, x, y, loadout) {
      this.world = world; this.x = x; this.y = y; this.r = 10.5; this.angle = 0; this.vx = 0; this.vy = 0;
      this.hp = 100; this.maxHp = 100; this.armor = 0; this.maxArmor = 100; this.stamina = 100; this.resist = 0;
      this.dead = false; this.crouch = false; this.sprinting = false; this.exhausted = false; this.stamDelay = 0;
      const W = IF.Weapons;
      this.weapons = [W.create(loadout.primary), W.create('m1911', loadout.sidearmSup), loadout.support && loadout.support !== 'none' ? W.create(loadout.support) : null];
      this.cur = 0; this.grenades = loadout.grenades; this.meds = loadout.meds;
      this.cool = 0; this.reloadT = 0; this.switchT = 0; this.throwT = 0; this.healT = 0; this.rollT = 0; this.rollCD = 0; this.invuln = 0;
      this.meleeCD = 0; this.meleeAnim = 0; this.hurtT = 0; this.flash = 0; this.bloom = 0; this.punch = 0; this.kick = 0; this.muzzleT = 0;
      this.fireBuf = 0; this.lastShot = -99; this.speedNow = 0; this.phase = 0; this.stepAcc = 0; this.vis = 1; this.boltT = 0; this.shotT = 0;
      this.aimX = x + 100; this.aimY = y; this.lastAim = -99; this.rollDir = { x: 1, y: 0 };
      this.aimingGrenade = false; this.gPow = 0; this.grenadeDist = 200; this.dryT = 0; this.prevFire = false;
      this.mx = x; this.my = y; this._muz = { x: 0, y: 0 }; this.spr = { x: 0, y: 0, a: 0, pal: IF.Sprites.PAL.player, shape: 'rifle', kind: 'rifleman', phase: 0, scale: 1, kick: 0, alpha: 1, melee: 0 };
      this._assistFrom = 0; this._assistRange = 0; this._assistCone = 0; this.state = 'idle';
    }
    get weapon() { return this.weapons[this.cur]; }
    get reloadFrac() { const w = this.weapon; return this.reloadT > 0 && w ? 1 - this.reloadT / w.cfg.reload : 0; }

    // ------------------------------------------------------------ main update
    update(dt) {
      const w = this.world, I = IF.Input, S = IF.Save.data.settings, map = w.map;
      const mobile = IF.Platform.mode === 'mobile';
      this.hurtT = Math.max(0, this.hurtT - dt); this.flash = Math.max(0, this.flash - dt * 3.2); this.muzzleT -= dt;
      if (this.dead) return;
      this.cool -= dt; this.switchT -= dt; this.throwT -= dt; this.rollCD -= dt; this.meleeCD -= dt; this.meleeAnim = Math.max(0, this.meleeAnim - dt * 4);
      this.invuln -= dt; this.fireBuf -= dt; this.dryT -= dt; this.shotT -= dt;
      this.kick = Math.max(0, this.kick - dt * 30); this.bloom = Math.max(0, this.bloom - dt * 4.5); this.punch = U.damp(this.punch, 0, 9, dt);
      if (this.reloadT > 0) { this.reloadT -= dt; if (this.reloadT <= 0) this.finishReload(); }
      if (this.healT > 0) { this.healT -= dt; if (this.healT <= 0) this.finishHeal(); }
      if (this.rollT > 0) this.rollT -= dt;
      if (this.boltT > 0) { this.boltT -= dt; if (this.boltT <= 0 && this.weapon && this.weapon.cfg.bolt) IF.Audio.play('bolt'); }

      // ---- weapon slot / action inputs ----
      if (I.pressed('slot1')) this.selectSlot(0);
      if (I.pressed('slot2')) this.selectSlot(1);
      if (I.pressed('slot3')) this.selectSlot(2);
      if (I.pressed('switch')) this.cycleWeapon();
      if (I.pressed('reload')) this.startReload();
      if (I.pressed('crouch')) this.crouch = !this.crouch;
      if (I.pressed('heal')) this.startHeal();
      if (I.pressed('melee')) this.melee();
      if (I.pressed('command')) w.cycleCommand();
      if (I.pressed('roll')) this.startRoll();

      // ---- movement ----
      I.getMove(_mv);
      const mag = Math.min(1, Math.hypot(_mv.x, _mv.y));
      const focus = !mobile && I.isDown('focus');
      const wantSprint = I.isDown('sprint') && mag > 0.1 && !this.exhausted && !focus && this.rollT <= 0;
      this.sprinting = wantSprint && this.stamina > 0;
      if (this.sprinting) { this.crouch = false; this.stamina -= 24 * dt; this.stamDelay = 0.8; if (this.stamina <= 0) { this.stamina = 0; this.exhausted = true; } }
      else { this.stamDelay -= dt; if (this.stamDelay <= 0) this.stamina = Math.min(100, this.stamina + 20 * dt); if (this.exhausted && this.stamina > 25) this.exhausted = false; }

      let sp = this.sprinting ? SPEED.sprint : (this.crouch ? SPEED.crouch : SPEED.run);
      const wp = this.weapon;
      if (focus) sp *= 0.55;
      if (wp) sp *= wp.cfg.moveMul;
      if (this.throwT > 0 || this.aimingGrenade) sp *= 0.75;
      if (this.healT > 0) sp *= 0.5;
      if (this.reloadT > 0) sp *= 0.92;
      sp *= map.slowFactor(this.x, this.y);
      let tvx = 0, tvy = 0;
      if (mag > 0.02) { const k = (mobile ? Math.max(0.4, mag) : 1) * sp / mag; tvx = _mv.x * k; tvy = _mv.y * k; }
      if (this.rollT > 0) { tvx = this.rollDir.x * 360; tvy = this.rollDir.y * 360; this.vx = tvx; this.vy = tvy; }
      else { this.vx = U.damp(this.vx, tvx, 15, dt); this.vy = U.damp(this.vy, tvy, 15, dt); }
      const px = this.x, py = this.y;
      IF.Collision.move(map, this, this.vx * dt, this.vy * dt);
      this.speedNow = Math.hypot(this.x - px, this.y - py) / Math.max(dt, 1e-4);
      this.phase += this.speedNow * dt * 0.1;
      this.footsteps(dt);

      // ---- aiming ----
      this.updateAim(dt, mobile, S);
      IF.Camera.zoomT = focus ? (wp && wp.cfg.bolt ? 0.8 : 0.92) : 1;

      // ---- stealth visibility factor used by enemy perception ----
      let v = 1;
      if (this.crouch) v *= 0.55;
      if (this.speedNow < 12) v *= 0.72; else if (this.sprinting) v *= 1.35;
      if (w.time - this.lastShot < 2.2 && !(wp && wp.sup)) v *= 1.35;
      if (w.night && !w.isLit(this.x, this.y)) v *= 0.7;
      this.vis = v;

      // ---- firing ----
      const fireHeld = I.isDown('fire') || this.autoFireWanted(mobile, S);
      if (fireHeld && !this.prevFire) this.fireBuf = 0.25;
      this.prevFire = fireHeld;
      this.tryFire(fireHeld, focus);
      this.updateGrenade(dt, mobile);
      this.updateState();
    }

    updateState() {
      if (this.dead) this.state = 'dead';
      else if (this.healT > 0) this.state = 'healing';
      else if (this.throwT > 0) this.state = 'throwing';
      else if (this.hurtT > 0.18) this.state = 'hurt';
      else if (this.reloadT > 0) this.state = 'reloading';
      else if (this.shotT > 0) this.state = 'shooting';
      else if (this.rollT > 0) this.state = 'rolling';
      else if (this.crouch) this.state = 'crouching';
      else if (this.sprinting) this.state = 'sprinting';
      else if (this.speedNow > 125) this.state = 'running';
      else if (this.speedNow > 15) this.state = 'walking';
      else this.state = 'idle';
    }

    footsteps(dt) {
      if (this.speedNow < 20) { this.stepAcc = 0; return; }
      this.stepAcc += this.speedNow * dt;
      const stride = this.sprinting ? 38 : this.crouch ? 60 : 48;
      if (this.stepAcc < stride) return;
      this.stepAcc = 0;
      if (!this.crouch) IF.Audio.play('step', { vol: 0.45 });
      const noise = this.sprinting ? 240 : this.crouch ? 0 : this.speedNow > 110 ? 130 : 60;
      if (noise) this.world.makeNoise(this.x, this.y, noise, 'step');
      const g = this.world.map.ground[Math.floor(this.y / 32) * this.world.map.w + Math.floor(this.x / 32)];
      if (g === 0 || g === 6) IF.FX.grass(this.x, this.y); else if (this.sprinting) IF.FX.dust(this.x, this.y + 4, 1);
    }

    // ------------------------------------------------------------ aiming
    updateAim(dt, mobile, S) {
      const I = IF.Input, w = this.world;
      let target = this.angle;
      if (!mobile) {
        IF.Camera.toWorld(I.mouse.x, I.mouse.y, _mp);
        this.aimX = this.x + (_mp.x - this.x) * S.mouseSens; this.aimY = this.y + (_mp.y - this.y) * S.mouseSens;
        target = Math.atan2(this.aimY - this.y, this.aimX - this.x);
      } else {
        const st = I.stickR;
        if (st.mag > 0.2) {
          target = Math.atan2(st.y, st.x); this.lastAim = w.time;
          if (S.aimAssist) target += this.assist(target, 520, 0.22);
        } else if (this.speedNow > 30 && w.time - this.lastAim > 1.2) {
          target = Math.atan2(this.vy, this.vx);
        }
        this.aimX = this.x + Math.cos(target) * 150; this.aimY = this.y + Math.sin(target) * 150;
      }
      this.angle = U.rotateToward(this.angle, target, 17 * S.ctrlSens * dt);
    }
    /** Returns a small angular correction toward the nearest enemy inside a cone around `from`. */
    assist(from, range, cone) {
      _pl = this; this._assistFrom = from; this._assistRange = range; this._assistCone = cone; _best = null; _bd = 9;
      this.world.enemyHash.query(this.x + Math.cos(from) * range * 0.5, this.y + Math.sin(from) * range * 0.5, range * 0.55, cbAssist);
      return _best === null ? 0 : U.clamp(_best * 0.6, -0.12, 0.12);
    }
    autoFireWanted(mobile, S) {
      if (!S.autoFire) return false;
      if (mobile) return IF.Input.stickR.mag > 0.55;
      const w = this.weapon; if (!w) return false;
      this.assist(this.angle, w.cfg.range * 0.85, 0.05);
      return _best !== null; // an enemy sits inside the narrow cone under the crosshair
    }

    // ------------------------------------------------------------ weapons
    selectSlot(i) {
      if (i === this.cur || !this.weapons[i] || this.dead) return;
      this.cur = i; this.reloadT = 0; this.switchT = this.weapons[i].cfg.switchTime || 0.45; this.aimingGrenade = false; this.boltT = 0;
      IF.Audio.play('pin', { vol: 0.6 });
    }
    cycleWeapon() {
      for (let k = 1; k <= 3; k++) { const i = (this.cur + k) % 3; if (this.weapons[i]) { this.selectSlot(i); return; } }
    }
    startReload() {
      const w = this.weapon;
      if (!w || this.reloadT > 0 || this.switchT > 0 || this.throwT > 0 || w.ammo >= w.cfg.mag || w.reserve <= 0 || this.rollT > 0) return;
      this.reloadT = w.cfg.reload; this.aimingGrenade = false;
      IF.Audio.play('reload', { vol: 0.8 });
    }
    finishReload() {
      const w = this.weapon; if (!w) return;
      const take = Math.min(w.cfg.mag - w.ammo, w.reserve);
      w.ammo += take; w.reserve -= take;
    }
    tryFire(held, focus) {
      const w = this.weapon;
      if (!w || !held && this.fireBuf <= 0) return;
      if (this.reloadT > 0 || this.switchT > 0 || this.throwT > 0 || this.rollT > 0 || this.healT > 0 || this.cool > 0 || this.aimingGrenade) return;
      const c = w.cfg;
      if (!c.auto && !(this.fireBuf > 0)) return;
      if (w.ammo <= 0) {
        if (this.dryT <= 0) { this.dryT = 0.4; IF.Audio.play('dry'); if (w.reserve > 0) this.startReload(); else this.world.toast('OUT OF AMMO'); }
        this.fireBuf = 0; return;
      }
      this.fireBuf = 0;
      this.fire(w, focus);
    }
    fire(w, focus) {
      const c = w.cfg, world = this.world;
      w.ammo--; this.cool = 1 / c.rate; this.lastShot = world.time; this.shotT = 0.18;
      const moving = this.speedNow > 25;
      let spread = c.spread + this.bloom + (moving ? c.moveSpread * Math.min(1, this.speedNow / 160) : 0);
      spread *= (this.crouch ? 0.7 : 1) * (focus ? 0.45 : 1);
      const ang = this.angle + this.punch + U.gauss() * spread * DEG;
      const mz = IF.Sprites.muzzle(c.shape, this.x, this.y, this.angle, this._muz);
      let sx = mz.x, sy = mz.y;
      if (IF.Collision.los(world.map, this.x, this.y, sx, sy, false) === false) { sx = this.x; sy = this.y; } // never fire from inside a wall
      IF.Bullets.fire('p', sx, sy, ang, c.speed, c.dmg, c.range, { ox: this.x, oy: this.y });
      this.bloom = Math.min(c.maxBloom, this.bloom + c.recoil);
      this.punch += U.rand(-1, 1) * c.recoil * 0.4 * DEG;
      this.kick = c.kick; this.muzzleT = 0.05;
      IF.Camera.addShake(c.shake);
      if (!w.sup) { IF.FX.muzzle(sx, sy, this.angle, c.flash); IF.FX.casing(this.x, this.y, this.angle); }
      else IF.FX.smoke(sx, sy, 1, 3, '#aaa');
      IF.Audio.play(w.sup ? 'suppressed' : c.sound, { last: w.ammo === 0 });
      world.makeNoise(this.x, this.y, w.sup ? 90 : c.noise, 'shot');
      if (c.bolt) this.boltT = 0.45;
      world.stats.shots++;
    }

    // ------------------------------------------------------------ grenades
    updateGrenade(dt, mobile) {
      const I = IF.Input, G = IF.Weapons.GRENADE;
      if (this.dead) return;
      const busy = this.reloadT > 0 || this.throwT > 0 || this.rollT > 0 || this.healT > 0;
      if (I.pressed('grenade') && this.grenades > 0 && !busy) { this.aimingGrenade = true; this.gPow = 0.35; IF.Audio.play('pin'); }
      if (this.aimingGrenade) {
        this.gPow = Math.min(1, this.gPow + dt * 0.9);
        if (!mobile) this.grenadeDist = U.clamp(Math.hypot(this.aimX - this.x, this.aimY - this.y), G.minThrow, G.maxThrow);
        else this.grenadeDist = U.lerp(G.minThrow, G.maxThrow, this.gPow);
        if (!I.isDown('grenade') || I.released('grenade')) {
          this.aimingGrenade = false;
          if (this.grenades > 0) {
            this.grenades--; this.throwT = 0.4;
            IF.Grenades.throw(this.x + Math.cos(this.angle) * 14, this.y + Math.sin(this.angle) * 14, this.angle, this.grenadeDist, 'p');
            IF.Audio.play('throw'); this.world.stats.grenades++;
          }
        }
      }
    }

    // ------------------------------------------------------------ melee, roll, heal
    melee() {
      if (this.meleeCD > 0 || this.reloadT > 0 || this.throwT > 0 || this.rollT > 0 || this.dead) return;
      this.meleeCD = 0.65; this.meleeAnim = 1; IF.Audio.play('knife');
      _pl = this; _best = null; _bd = 0;
      this.world.enemyHash.query(this.x + Math.cos(this.angle) * 18, this.y + Math.sin(this.angle) * 18, 36, cbMelee);
      const e = _best;
      if (!e) return;
      if (!e.hostile && e.takedown()) { this.world.stats.takedowns++; this.world.toast('SILENT TAKEDOWN'); }
      else e.hurt(45, this.angle, { melee: true, sx: this.x, sy: this.y, src: 'p' });
      IF.FX.hit(e.x, e.y, this.angle);
    }
    startRoll() {
      if (this.rollCD > 0 || this.stamina < 25 || this.dead || this.healT > 0) return;
      const m = Math.hypot(_mv.x, _mv.y);
      this.rollDir.x = m > 0.1 ? _mv.x / m : Math.cos(this.angle); this.rollDir.y = m > 0.1 ? _mv.y / m : Math.sin(this.angle);
      this.rollT = 0.36; this.rollCD = 0.8; this.invuln = 0.3; this.stamina -= 25; this.stamDelay = 0.9; this.crouch = false; this.reloadT = 0;
      IF.FX.dust(this.x, this.y, 4);
    }
    startHeal() {
      if (this.meds <= 0 || this.hp >= this.maxHp || this.healT > 0 || this.dead) return;
      this.healT = 1.8; this.reloadT = 0; this.aimingGrenade = false; IF.Audio.play('heal');
    }
    finishHeal() { this.meds--; this.hp = Math.min(this.maxHp, this.hp + 50); this.world.toast('+50 HEALTH'); }

    // ------------------------------------------------------------ pickups
    addAmmo(mult) {
      for (const w of this.weapons) if (w) w.reserve = Math.min(w.cfg.reserveMax, w.reserve + Math.ceil(w.cfg.mag * mult));
    }
    giveWeapon(id) {
      const W = IF.Weapons, c = W.DEFS[id];
      const have = this.weapons.find((w) => w && w.id === id);
      if (have) { have.reserve = Math.min(c.reserveMax, have.reserve + c.mag * 2); return 'ammo'; }
      let slot = c.slot === 1 ? 1 : (!this.weapons[0] ? 0 : (!this.weapons[2] ? 2 : (this.cur === 1 ? 0 : this.cur)));
      this.weapons[slot] = W.create(id);
      this.cur = slot; this.reloadT = 0; this.switchT = 0.4;
      return 'new';
    }

    // ------------------------------------------------------------ damage
    hurt(dmg, sx, sy) {
      if (this.dead || this.invuln > 0) return;
      let d = dmg;
      if (this.crouch) d *= IF.Collision.coverFactor(this.world.map, this, sx, sy);
      d *= 1 - this.resist;
      if (this.armor > 0) { const ab = Math.min(this.armor, d * 0.6); this.armor -= ab; d -= ab; }
      this.hp -= d; this.hurtT = 0.3; this.flash = 1;
      this.world.stats.dmgTaken += d;
      IF.Camera.addShake(0.18 + d / 120); IF.Audio.play('hurt');
      this.world.addDmgIndicator(Math.atan2(sy - this.y, sx - this.x));
      if (this.hp <= 0) this.die();
    }
    /** Explosion damage ignores cover direction. */
    hurtExplosion(dmg, sx, sy) {
      if (this.dead || this.invuln > 0) return;
      let d = dmg * (1 - this.resist);
      if (this.armor > 0) { const ab = Math.min(this.armor, d * 0.6); this.armor -= ab; d -= ab; }
      this.hp -= d; this.hurtT = 0.4; this.flash = 1; this.world.stats.dmgTaken += d;
      this.world.addDmgIndicator(Math.atan2(sy - this.y, sx - this.x));
      if (this.hp <= 0) this.die();
    }
    die() {
      this.hp = 0; this.dead = true; this.state = 'dead'; this.aimingGrenade = false;
      IF.Audio.play('death'); IF.Camera.addShake(0.6);
      this.world.onPlayerDead();
    }

    // ------------------------------------------------------------ rendering
    draw(ctx, t) {
      const s = this.spr, w = this.weapon;
      s.x = this.x; s.y = this.y; s.a = this.angle + (this.rollT > 0 ? this.rollT * 17 : 0); s.shape = w ? w.cfg.shape : 'rifle';
      s.phase = this.phase; s.scale = this.crouch ? 0.9 : 1; s.kick = this.kick * 0.5; s.melee = this.meleeAnim > 0 ? 1 - this.meleeAnim : 0;
      if (this.dead) { IF.Sprites.corpse(ctx, this.x, this.y, this.angle, s.pal, 1, 1); return; }
      IF.Sprites.soldier(ctx, s);
      if (this.muzzleT > 0 && w && !w.sup) {
        const mz = IF.Sprites.muzzle(s.shape, this.x, this.y, this.angle, this._muz);
        ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = 'rgba(255,200,110,0.5)'; ctx.beginPath(); ctx.arc(mz.x, mz.y, 22, 0, TAU); ctx.fill(); ctx.globalCompositeOperation = 'source-over';
      }
      if (this.flash > 0) { ctx.fillStyle = 'rgba(255,60,40,' + (this.flash * 0.45) + ')'; ctx.beginPath(); ctx.arc(this.x, this.y, 13, 0, TAU); ctx.fill(); }
      if (this.aimingGrenade) this.drawGrenadeIndicator(ctx, t);
    }
    drawGrenadeIndicator(ctx, t) {
      const d = this.grenadeDist, ex = this.x + Math.cos(this.angle) * d, ey = this.y + Math.sin(this.angle) * d, R = IF.Weapons.GRENADE.radius;
      ctx.save();
      ctx.strokeStyle = 'rgba(255,214,130,0.75)'; ctx.lineWidth = 2; ctx.setLineDash([5, 6]); ctx.lineDashOffset = -t * 20;
      ctx.beginPath(); ctx.moveTo(this.x, this.y); ctx.quadraticCurveTo((this.x + ex) / 2, (this.y + ey) / 2 - d * 0.25, ex, ey); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(255,120,60,0.12)'; ctx.beginPath(); ctx.arc(ex, ey, R, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(255,150,70,0.8)'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.restore();
    }
  }

  IF.Player = Player;
})(window.IF = window.IF || {});
