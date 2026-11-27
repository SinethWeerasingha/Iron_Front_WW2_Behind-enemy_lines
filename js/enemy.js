/* IRON FRONT: WW2 — soldier AI.
 * Actor: shared movement (A* path following, collision, separation, stuck recovery).
 * Enemy: perception (distance, field of view, line of sight, player stance/speed/light, gunfire) fills an
 *   awareness meter; states idle/patrol/investigate/alert/chase/attack/cover/search/retreat/dead.
 *   Enemies never know the player's position unless they see/hear them (last-known-position logic).
 * Ally: follows, holds or attacks on command, can be rescued, and never targets the player. */
(function (IF) {
  'use strict';
  const U = IF.U, TAU = U.TAU, DEG = Math.PI / 180, Col = IF.Collision, TS = 32;

  const TYPES = {
    rifleman: { name: 'Rifleman', hp: 60, speed: 105, sight: 440, fov: 110, weapon: 'kar98', cover: true, retreat: true, perception: 1, keep: 300, kind: 'rifleman' },
    gunner: { name: 'Machine Gunner', hp: 85, speed: 70, sight: 540, fov: 120, weapon: 'mg42', fixed: true, perception: 1, kind: 'rifleman' },
    scout: { name: 'Scout', hp: 45, speed: 168, sight: 620, fov: 140, weapon: 'mp40', perception: 1.5, keep: 210, alarm: 720, alarmAmt: 1, kind: 'scout' },
    sniper: { name: 'Sniper', hp: 50, speed: 82, sight: 780, fov: 70, weapon: 'k98s', keep: 540, perception: 1.1, strafe: false, kind: 'sniper' },
    officer: { name: 'Officer', hp: 75, speed: 96, sight: 480, fov: 120, weapon: 'luger', keep: 250, officer: true, alarm: 460, alarmAmt: 0.85, perception: 1.1, cover: true, kind: 'officer' },
    heavy: { name: 'Heavy Infantry', hp: 230, speed: 62, sight: 400, fov: 100, weapon: 'trench', keep: 170, armor: 0.62, perception: 0.9, r: 13, scale: 1.18, kind: 'heavy', strafe: false },
    commander: { name: 'Commander', hp: 420, speed: 80, sight: 540, fov: 130, weapon: 'mp40', keep: 280, armor: 0.7, boss: true, officer: true, alarm: 600, alarmAmt: 1, perception: 1.2, r: 12, scale: 1.12, kind: 'commander', cover: true }
  };
  const EW = {
    kar98: { dmg: 15, rate: 1.2, speed: 830, spread: 5.5, range: 540, shape: 'rifle', snd: 'rifle', pf: 1.15, pause: [0.1, 0.5] },
    mg42: { dmg: 8, rate: 11, speed: 780, spread: 7, range: 580, shape: 'lmg', snd: 'mg', burst: [8, 14], pause: [1.0, 1.7] },
    mp40: { dmg: 9, rate: 9, speed: 700, spread: 6.5, range: 360, shape: 'smg', snd: 'thompson', pf: 1.1, burst: [3, 6], pause: [0.5, 1.1] },
    k98s: { dmg: 45, rate: 0.4, speed: 1400, spread: 0.5, range: 920, shape: 'sniper', snd: 'sniper', aimTime: 1.25 },
    luger: { dmg: 12, rate: 2.5, speed: 700, spread: 5, range: 320, shape: 'pistol', snd: 'pistol', pf: 1.2, burst: [1, 2], pause: [0.5, 1.1] },
    trench: { dmg: 9, pellets: 6, rate: 1.0, speed: 640, spread: 11, range: 250, shape: 'shotgun', snd: 'shotgun', pause: [0.3, 0.8] }
  };
  const ALLY_W = { dmg: 15, rate: 2.3, speed: 860, spread: 4.5, range: 470 };

  // static callbacks (avoid per-frame closures)
  let _sa = null, _sx = 0, _sy = 0;
  function cbSep(o) {
    if (o === _sa || o.dead) return;
    const dx = _sa.x - o.x, dy = _sa.y - o.y, d2 = dx * dx + dy * dy;
    if (d2 < 484 && d2 > 0.01) { const d = Math.sqrt(d2), k = (22 - d) / 22; _sx += dx / d * k; _sy += dy / d * k; }
  }
  let _ea = null, _eb = null, _ebd = 0;
  function cbEnemyAlly(a) {
    if (a.dead || a.captive) return;
    const d = Math.hypot(a.x - _ea.x, a.y - _ea.y);
    if (d < _ea.w.range && d < _ebd && Col.los(_ea.world.map, _ea.x, _ea.y, a.x, a.y, true, 36)) { _eb = a; _ebd = d; }
  }
  function cbAllyEnemy(e) {
    if (e.dead) return;
    const d = Math.hypot(e.x - _ea.x, e.y - _ea.y);
    if (d < _ebd && Col.los(_ea.world.map, _ea.x, _ea.y, e.x, e.y, false)) { _eb = e; _ebd = d; }
  }

  // ====================================================================== Actor
  class Actor {
    constructor(world, x, y, cfg) {
      this.world = world; this.x = x; this.y = y; this.r = cfg.r || 10.5; this.angle = 0;
      this.hp = cfg.hp; this.maxHp = cfg.hp; this.vx = 0; this.vy = 0;
      this.path = null; this.pi = 0; this.pathT = 0; this.directT = 0; this.direct = false; this.dest = { x, y, set: false };
      this.stuckT = 0; this.phase = 0; this.dead = false; this.deadT = 0; this.hurtT = 0; this.kick = 0; this.cool = 0; this.muzzleT = 0;
      this.moving = false; this.moveAng = 0; this.hash = null; this._mz = { x: 0, y: 0 };
      this.spr = { x: 0, y: 0, a: 0, pal: null, shape: 'rifle', kind: 'rifleman', phase: 0, scale: 1, kick: 0, alpha: 1, hands: false };
    }
    goTo(x, y) {
      const d = this.dest;
      if (!d.set || Math.abs(d.x - x) > 20 || Math.abs(d.y - y) > 20) { d.x = x; d.y = y; d.set = true; this.path = null; this.pathT = 0; }
    }
    stop() { this.dest.set = false; this.path = null; }
    /** Follow the A* path (or go straight when the way is clear). Returns true on arrival. */
    steer(dt, speed) {
      const d = this.dest, map = this.world.map;
      if (!d.set) return true;
      const dx = d.x - this.x, dy = d.y - this.y, dist = Math.hypot(dx, dy);
      if (dist < 14) { d.set = false; return true; }
      let tx = d.x, ty = d.y;
      this.directT -= dt;
      if (this.directT <= 0) { this.directT = 0.2 + Math.random() * 0.1; this.direct = dist < 260 && Col.segmentFree(map, this.x, this.y, d.x, d.y, this.r * 0.8); }
      if (!this.direct) {
        this.pathT -= dt;
        if ((!this.path || this.pathT <= 0) && this.world.pathBudget > 0) {
          this.world.pathBudget--; this.path = IF.Path.find(map, this.x, this.y, d.x, d.y, 700); this.pi = 0; this.pathT = 1.1 + Math.random() * 0.6;
        }
        if (this.path && this.pi < this.path.length) {
          let wp = this.path[this.pi];
          if (Math.hypot(wp.x - this.x, wp.y - this.y) < 13) { this.pi++; wp = this.path[this.pi]; }
          if (wp) { tx = wp.x; ty = wp.y; }
        }
      }
      this.moveTowards(tx, ty, speed, dt);
      return false;
    }
    moveTowards(tx, ty, speed, dt) {
      const map = this.world.map, dx = tx - this.x, dy = ty - this.y, l = Math.hypot(dx, dy) || 1;
      const sp = speed * map.slowFactor(this.x, this.y);
      this.vx = U.damp(this.vx, dx / l * sp, 10, dt); this.vy = U.damp(this.vy, dy / l * sp, 10, dt);
      const px = this.x, py = this.y;
      Col.move(map, this, this.vx * dt, this.vy * dt);
      this.separate(dt);
      const moved = Math.hypot(this.x - px, this.y - py);
      this.moving = moved / Math.max(dt, 1e-4) > 8; this.moveAng = Math.atan2(dy, dx); this.phase += moved * 0.12;
      if (moved < sp * dt * 0.2) {
        this.stuckT += dt;
        if (this.stuckT > 0.5) { this.stuckT = 0; this.pathT = 0; this.path = null; this.vx += (Math.random() - 0.5) * 120; this.vy += (Math.random() - 0.5) * 120; }
      } else this.stuckT = 0;
    }
    /** Direct (non-path) move along a unit vector, used for strafing and backing off. */
    moveDir(ux, uy, speed, dt) {
      const map = this.world.map, sp = speed * map.slowFactor(this.x, this.y), px = this.x, py = this.y;
      this.vx = U.damp(this.vx, ux * sp, 10, dt); this.vy = U.damp(this.vy, uy * sp, 10, dt);
      Col.move(map, this, this.vx * dt, this.vy * dt); this.separate(dt);
      const moved = Math.hypot(this.x - px, this.y - py);
      this.moving = moved / Math.max(dt, 1e-4) > 8; this.phase += moved * 0.12;
    }
    separate(dt) {
      if (!this.hash) return;
      _sa = this; _sx = 0; _sy = 0;
      this.hash.query(this.x, this.y, 22, cbSep);
      if (_sx || _sy) Col.move(this.world.map, this, _sx * 34 * dt, _sy * 34 * dt);
    }
    faceMove(dt, rate) { if (this.moving) this.angle = U.rotateToward(this.angle, this.moveAng, (rate || 6) * dt); }
  }

  // ====================================================================== Enemy
  class Enemy extends Actor {
    constructor(world, typeId, x, y, o) {
      const cfg = TYPES[typeId] || TYPES.rifleman;
      super(world, x, y, cfg);
      o = o || {};
      this.type = typeId; this.cfg = cfg; this.w = EW[cfg.weapon]; this.tag = o.tag || null; this.id = o.id || null;
      this.fixed = !!(cfg.fixed || o.fixed); this.hash = world.enemyHash; this.seed = Math.random() * 100;
      this.home = { x, y }; this.homeAngle = o.angle == null ? Math.random() * TAU : o.angle; this.angle = this.homeAngle;
      this.patrol = o.patrol ? o.patrol.map((p) => ({ x: p[0] * TS + TS / 2, y: p[1] * TS + TS / 2 })) : null; this.pIdx = 0; this.waitT = 0;
      this.state = this.patrol ? 'patrol' : 'idle'; this.stateT = 0;
      this.aware = 0; this.hostile = false; this.vis = false; this.visDist = 0; this.visRange = 1; this.pT = Math.random() * 0.1;
      this.lastKnown = { x, y, valid: false }; this.lastSeenT = 99; this.investPos = null; this.lookT = 0; this.returning = false;
      this.burstLeft = 0; this.aimT = 0; this.strafeT = 0; this.strafeDir = 1; this.coverPos = null; this.coverCD = 0; this.peekT = 1; this.exposed = true; this.exposedT = 0;
      this.searchT = 0; this.searchN = 0; this.searchPt = null; this.searchWait = 0; this.lostT = 0; this.allyT = 0; this.allyTgt = null;
      this.fled = false; this.alarmed = false; this.relocating = false; this.retreatLimit = 4.5; this.noAlarm = !!o.noAlarm; this.wave = !!o.wave;
      this.spr.pal = IF.Sprites.PAL.enemy; this.spr.shape = this.w.shape; this.spr.kind = cfg.kind; this.spr.scale = cfg.scale || 1;
      if (cfg.officer) world.officers.push(this);
      if (o.alerted) this.forceHostile(o.alerted.x, o.alerted.y);
    }
    setState(s) { this.state = s; this.stateT = 0; }
    /** Used by wave spawns / scripted alarms: fully alert, heading for a point. */
    forceHostile(x, y) {
      this.hostile = true; this.aware = 1; this.lastKnown.x = x; this.lastKnown.y = y; this.lastKnown.valid = true; this.lastSeenT = 0.5;
      this.setState('chase');
    }

    update(dt) {
      if (this.dead) { this.deadT += dt; return; }
      this.stateT += dt; this.hurtT = Math.max(0, this.hurtT - dt); this.cool -= dt; this.coverCD -= dt; this.muzzleT -= dt;
      this.kick = Math.max(0, this.kick - dt * 25); this.moving = false;
      this.perceive(dt);
      switch (this.state) {
        case 'idle': this.doIdle(dt); break;
        case 'patrol': this.doPatrol(dt); break;
        case 'investigate': this.doInvestigate(dt); break;
        case 'alert': this.doAlert(dt); break;
        case 'chase': this.doChase(dt); break;
        case 'attack': this.doAttack(dt); break;
        case 'cover': this.doCover(dt); break;
        case 'search': this.doSearch(dt); break;
        case 'retreat': this.doRetreat(dt); break;
        default: break;
      }
    }

    // ---------------------------------------------------------- perception
    perceive(dt) {
      const w = this.world, p = w.player, cfg = this.cfg;
      this.pT -= dt;
      if (this.pT <= 0) {
        this.pT = 0.07 + Math.random() * 0.05; this.vis = false;
        if (!p.dead) {
          const dx = p.x - this.x, dy = p.y - this.y, d = Math.hypot(dx, dy), aura = w.aura(this);
          let range = cfg.sight * p.vis * (aura ? 1.1 : 1) * (this.hostile ? 1.25 : 1);
          if (p.crouch && d > 80 && Col.coverFactor(w.map, p, this.x, this.y) < 1) range *= 0.55; // hidden behind low cover
          if (d < range) {
            // peripheral sense: very close AND moving fast (noise) is noticed even from behind; creeping up on someone is not
            const inFov = this.hostile || (d < 60 && p.speedNow > 110) || Math.abs(U.angleDiff(this.angle, Math.atan2(dy, dx))) < cfg.fov * DEG / 2;
            if (inFov && Col.los(w.map, this.x, this.y, p.x, p.y, false)) { this.vis = true; this.visDist = d; this.visRange = range; }
          }
        }
      }
      if (this.vis && !p.dead) {
        const k = 1 - Math.min(1, this.visDist / Math.max(1, this.visRange));
        let rate = (0.9 + 2.6 * k) * cfg.perception * (w.aura(this) ? 1.35 : 1);
        if (this.hostile) rate *= 2;
        this.aware = Math.min(1, this.aware + rate * dt);
        this.lastKnown.x = p.x; this.lastKnown.y = p.y; this.lastKnown.valid = true; this.lastSeenT = 0;
      } else {
        this.lastSeenT += dt;
        this.aware = Math.max(0, this.aware - (this.hostile ? 0.06 : 0.22) * dt);
      }
      if (!this.hostile) {
        if (this.aware >= 1) this.becomeAlert(true);
        else if (this.aware >= 0.4 && (this.state === 'idle' || this.state === 'patrol')) { this.investPos = { x: this.lastKnown.x, y: this.lastKnown.y }; this.returning = false; this.lookT = 0; this.setState('investigate'); }
      }
    }
    becomeAlert(propagate) {
      if (this.hostile) return;
      const w = this.world, cfg = this.cfg;
      this.hostile = true; this.aware = 1;
      if (!this.lastKnown.valid) { this.lastKnown.x = w.player.x; this.lastKnown.y = w.player.y; this.lastKnown.valid = true; }
      this.lastSeenT = this.vis ? 0 : 0.8;
      w.onEnemyAlerted(this);
      IF.Audio.playAt('spotted', this.x, this.y, { range: 700, vol: 0.8 });
      if (cfg.alarm && propagate) w.alertAround(this, cfg.alarm, cfg.alarmAmt);
      else if (propagate) w.alertAround(this, 380, 0.55);
      this.setState('alert');
    }
    /** Second-hand awareness: told about the player's position by a neighbour. */
    hear(x, y, str) {
      if (this.dead) return;
      this.aware = Math.min(1, this.aware + str * 0.55);
      if (!this.hostile) {
        const s = this.state;
        if (s === 'idle' || s === 'patrol' || s === 'investigate' || s === 'search') {
          this.investPos = { x: x + U.rand(-30, 30), y: y + U.rand(-30, 30) }; this.lastKnown.x = x; this.lastKnown.y = y; this.returning = false; this.lookT = 0;
          if (s !== 'investigate') this.setState('investigate');
        }
        if (this.aware >= 1) this.becomeAlert(false);
      } else if ((this.state === 'chase' || this.state === 'search') && !this.vis) {
        this.lastKnown.x = x; this.lastKnown.y = y; this.lastKnown.valid = true;
        if (this.state === 'search') this.setState('chase');
      }
    }
    calmDown() {
      this.hostile = false; this.aware = 0.15; this.lastKnown.valid = false; this.burstLeft = 0; this.aimT = 0; this.alarmed = false;
      if (this.patrol) this.setState('patrol');
      else if (this.fixed) this.setState('idle');
      else { this.investPos = { x: this.home.x, y: this.home.y }; this.returning = true; this.lookT = 0; this.setState('investigate'); }
    }

    // ---------------------------------------------------------- passive states
    doIdle(dt) {
      this.stop();
      if (this.fixed) this.angle = U.rotateToward(this.angle, this.homeAngle + Math.sin(this.world.time * 0.4 + this.seed) * 0.6, 1.2 * dt);
      else this.angle += Math.sin(this.world.time * 0.7 + this.seed) * 0.35 * dt;
    }
    doPatrol(dt) {
      if (!this.patrol || !this.patrol.length) { this.setState('idle'); return; }
      if (this.waitT > 0) { this.waitT -= dt; this.stop(); this.angle += Math.sin(this.world.time * 1.3 + this.seed) * 0.6 * dt; return; }
      const wp = this.patrol[this.pIdx];
      this.goTo(wp.x, wp.y);
      if (this.steer(dt, this.cfg.speed * 0.55)) { this.waitT = U.rand(1, 3); this.pIdx = (this.pIdx + 1) % this.patrol.length; }
      this.faceMove(dt);
    }
    doInvestigate(dt) {
      if (!this.investPos) { this.calmDown(); return; }
      if (this.fixed) {
        this.stop(); this.angle = U.rotateToward(this.angle, Math.atan2(this.investPos.y - this.y, this.investPos.x - this.x), 3 * dt);
        if (this.stateT > 3.5) this.calmDown();
        return;
      }
      if (this.lookT > 0) {
        this.lookT -= dt; this.stop(); this.angle += Math.sin(this.world.time * 3 + this.seed) * 1.4 * dt;
        if (this.lookT <= 0) this.calmDown();
        return;
      }
      this.goTo(this.investPos.x, this.investPos.y);
      if (this.steer(dt, this.cfg.speed * 0.7)) {
        if (this.returning) { this.returning = false; this.angle = this.homeAngle; this.setState(this.patrol ? 'patrol' : 'idle'); }
        else this.lookT = U.rand(1.8, 3);
      }
      this.faceMove(dt);
      if (this.stateT > 16) this.calmDown();
    }

    // ---------------------------------------------------------- combat states
    doAlert(dt) {
      this.stop(); const lk = this.lastKnown;
      this.angle = U.rotateToward(this.angle, Math.atan2(lk.y - this.y, lk.x - this.x), 9 * dt);
      if (this.stateT > 0.35) this.engage();
    }
    engage() {
      if (this.cfg.alarm && !this.alarmed && !this.fixed && this.type === 'scout') { this.alarmed = true; this.retreatLimit = 2.5; this.setState('retreat'); return; }
      this.setState(this.fixed || this.lastSeenT < 1.5 ? 'attack' : 'chase');
    }
    doChase(dt) {
      if (this.fixed) { this.setState('attack'); return; }
      const w = this.world, p = w.player, lk = this.lastKnown;
      if (this.vis && !p.dead) {
        const d = Math.hypot(p.x - this.x, p.y - this.y);
        if (d < this.w.range * 0.9 && Col.los(w.map, this.x, this.y, p.x, p.y, true, 36)) { this.setState('attack'); return; }
      }
      this.goTo(lk.x, lk.y);
      const arrived = this.steer(dt, this.cfg.speed * 1.1);
      this.faceMove(dt, 8);
      if (arrived) { this.searchT = 8; this.searchN = 3; this.searchPt = null; this.searchWait = 0.6; this.setState('search'); }
    }
    findAlly(dt) {
      this.allyT -= dt;
      if (this.allyT <= 0) {
        this.allyT = 0.5; _ea = this; _eb = null; _ebd = 1e9;
        this.world.allyHash.query(this.x, this.y, this.w.range, cbEnemyAlly);
        this.allyTgt = _eb;
      }
      const a = this.allyTgt;
      return a && !a.dead ? a : null;
    }
    doAttack(dt) {
      const w = this.world, p = w.player, cfg = this.cfg, W = this.w, map = w.map;
      let tx, ty, isPlayer = true;
      if (!p.dead && this.lastSeenT < 1.2) { tx = p.x; ty = p.y; if (!this.vis) { tx = this.lastKnown.x; ty = this.lastKnown.y; } }
      else {
        const a = this.findAlly(dt);
        if (a) { tx = a.x; ty = a.y; isPlayer = false; }
        else { this.burstLeft = 0; this.aimT = 0; if (this.fixed) { this.searchT = 5; this.searchN = 0; this.setState('search'); } else this.setState('chase'); return; }
      }
      const dx = tx - this.x, dy = ty - this.y, d = Math.hypot(dx, dy) || 1;
      this.angle = U.rotateToward(this.angle, Math.atan2(dy, dx), 8 * dt);
      const clear = d < W.range && Col.los(map, this.x, this.y, tx, ty, true, 36);
      if (!clear) {
        this.aimT = 0;
        if (this.fixed) { this.stop(); this.lostT += dt; if (this.lostT > 3) { this.lostT = 0; this.searchT = 5; this.searchN = 0; this.setState('search'); } return; }
        this.goTo(tx, ty); this.steer(dt, cfg.speed); this.faceMove(dt, 3);
        if (this.stateT > 10 && !this.vis) this.setState('chase');
        return;
      }
      this.lostT = 0;
      if (!this.fixed) {
        const keep = cfg.keep || W.range * 0.5;
        if (d < keep * 0.7) this.moveDir(-dx / d, -dy / d, cfg.speed * 0.85, dt);
        else if (d > keep * 1.3) { this.goTo(tx, ty); this.steer(dt, cfg.speed * 0.95); }
        else if (cfg.strafe !== false) {
          this.strafeT -= dt;
          if (this.strafeT <= 0) { this.strafeDir = Math.random() < 0.5 ? -1 : 1; this.strafeT = U.rand(1.2, 2.8); }
          this.moveDir(-dy / d * this.strafeDir, dx / d * this.strafeDir, cfg.speed * 0.45, dt);
        }
        this.angle = U.rotateToward(this.angle, Math.atan2(dy, dx), 10 * dt);
      }
      if (isPlayer && cfg.cover && !this.fixed && this.coverCD <= 0 && this.hp < this.maxHp * 0.65) {
        const c = this.findCover();
        if (c) { this.coverPos = c; this.coverCD = 7; this.relocating = false; this.setState('cover'); return; }
        this.coverCD = 3;
      }
      if (cfg.retreat && !this.fled && this.hp < this.maxHp * 0.25) { this.fled = true; this.retreatLimit = 4.5; this.setState('retreat'); return; }
      this.fireLogic(dt, tx, ty, d);
    }
    fireLogic(dt, tx, ty, d) {
      const W = this.w;
      if (W.aimTime) { // sniper: telegraphed shot
        if (this.cool > 0) { this.aimT = 0; return; }
        this.aimT += dt;
        if (this.aimT >= W.aimTime) { this.aimT = 0; this.shoot(tx, ty, d); this.cool = 2.2; this.relocate(); }
        return;
      }
      if (this.cool > 0) return;
      if (this.burstLeft <= 0) this.burstLeft = W.burst ? U.randInt(W.burst[0], W.burst[1]) : 1;
      this.shoot(tx, ty, d); this.burstLeft--;
      this.cool = this.burstLeft > 0 ? 1 / W.rate : (W.pause ? U.rand(W.pause[0], W.pause[1]) : 0.4) + 1 / W.rate;
    }
    shoot(tx, ty, d) {
      const W = this.w, w = this.world, mz = IF.Sprites.muzzle(W.shape, this.x, this.y, this.angle, this._mz);
      const base = Math.atan2(ty - mz.y, tx - mz.x);
      // first shots after a soldier turns hostile are sloppy; accuracy settles over ~2s so players get a fair chance to react
      const settle = this.state === 'attack' ? 1 + Math.max(0, 1.2 - this.stateT * 0.6) : 1;
      const spread = W.spread * (0.6 + d / W.range * 0.9) * (this.moving ? 1.3 : 1) * (w.aura(this) ? 0.85 : 1) * settle;
      const n = W.pellets || 1;
      for (let i = 0; i < n; i++) IF.Bullets.fire('e', mz.x, mz.y, base + U.gauss() * spread * DEG, W.speed * (n > 1 ? U.rand(0.85, 1.05) : 1), W.dmg, W.range, { ox: this.x, oy: this.y });
      this.kick = 2.5; this.muzzleT = 0.06;
      IF.FX.muzzle(mz.x, mz.y, this.angle, 0.9);
      if (Math.random() < 0.5) IF.FX.casing(this.x, this.y, this.angle);
      IF.Audio.playAt(W.snd, this.x, this.y, { pf: W.pf, range: 1100 });
    }
    /** Snipers move to a fresh firing position after each shot. */
    relocate() {
      const p = this.world.player, map = this.world.map;
      for (let k = 0; k < 10; k++) {
        const a = Math.random() * TAU, r = U.rand(200, 380), cx = this.x + Math.cos(a) * r, cy = this.y + Math.sin(a) * r;
        if (Col.blocked(map, cx, cy, this.r + 2) || Math.hypot(cx - p.x, cy - p.y) < 300) continue;
        this.coverPos = { x: cx, y: cy }; this.relocating = true; this.setState('cover'); return;
      }
    }
    findCover() {
      const p = this.world.player, map = this.world.map;
      let best = null;
      for (let ring = 1; ring <= 3 && !best; ring++) {
        const rad = ring * 55; let bd = 1e9;
        for (let k = 0; k < 10; k++) {
          const a = k / 10 * TAU + ring, cx = this.x + Math.cos(a) * rad, cy = this.y + Math.sin(a) * rad;
          if (Col.blocked(map, cx, cy, this.r + 1) || (map.flagsAt(cx, cy) & 8)) continue;
          if (!Col.los(map, p.x, p.y, cx, cy, true, 0)) { const dd = Math.hypot(cx - p.x, cy - p.y); if (dd < bd && dd > 90) { bd = dd; best = { x: cx, y: cy }; } }
        }
      }
      return best;
    }
    doCover(dt) {
      const w = this.world, p = w.player, W = this.w;
      if (!this.coverPos) { this.setState('attack'); return; }
      const cp = this.coverPos;
      if (Math.hypot(cp.x - this.x, cp.y - this.y) > 14) {
        this.goTo(cp.x, cp.y); this.steer(dt, this.cfg.speed * 1.2); this.faceMove(dt, 8); this.exposed = false;
        if (this.stateT > 6) this.setState('attack');
        return;
      }
      this.stop();
      if (this.relocating) { this.relocating = false; this.setState('attack'); return; }
      this.peekT -= dt;
      if (this.peekT <= 0) { this.exposed = !this.exposed; this.peekT = this.exposed ? U.rand(1.4, 2.4) : U.rand(1.0, 1.8); }
      this.angle = U.rotateToward(this.angle, Math.atan2(p.y - this.y, p.x - this.x), 6 * dt);
      if (!p.dead && Col.los(w.map, p.x, p.y, this.x, this.y, true, 0)) this.exposedT += dt; else this.exposedT = 0;
      if (this.exposed && !p.dead) {
        const d = Math.hypot(p.x - this.x, p.y - this.y);
        if (d < W.range && Col.los(w.map, this.x, this.y, p.x, p.y, true, 40) && this.lastSeenT < 2) this.fireLogic(dt, p.x, p.y, d);
      }
      if (this.exposedT > 1.5 || this.stateT > 14) { this.coverPos = this.exposedT > 1.5 ? this.findCover() : null; this.exposedT = 0; this.stateT = 0; if (!this.coverPos) this.setState('attack'); }
    }
    doSearch(dt) {
      const w = this.world;
      this.searchT -= dt;
      if (this.fixed) {
        this.stop(); this.angle = this.homeAngle + Math.sin(w.time * 0.9 + this.seed) * 1.1;
        if (this.searchT <= 0) this.calmDown();
        return;
      }
      if (this.searchWait > 0) { this.searchWait -= dt; this.stop(); this.angle += Math.sin(w.time * 2.4 + this.seed) * 1.3 * dt; }
      else {
        if (!this.searchPt) {
          const lk = this.lastKnown, a = Math.random() * TAU, r = U.rand(40, 150);
          const pt = Col.nearestFree(w.map, lk.x + Math.cos(a) * r, lk.y + Math.sin(a) * r, this.r, 3);
          this.searchPt = pt;
        }
        this.goTo(this.searchPt.x, this.searchPt.y);
        if (this.steer(dt, this.cfg.speed * 0.6)) { this.searchPt = null; this.searchWait = U.rand(1, 2); this.searchN--; }
        this.faceMove(dt);
      }
      if (this.searchT <= 0 || (this.searchN <= 0 && this.searchWait <= 0)) this.calmDown();
    }
    doRetreat(dt) {
      const p = this.world.player, map = this.world.map;
      const away = Math.atan2(this.y - p.y, this.x - p.x);
      let tx = this.x + Math.cos(away) * 260, ty = this.y + Math.sin(away) * 260;
      const f = Col.nearestFree(map, tx, ty, this.r, 4); tx = f.x; ty = f.y;
      this.goTo(tx, ty); this.steer(dt, this.cfg.speed * 1.25); this.faceMove(dt, 8);
      if (this.stateT > this.retreatLimit) {
        const c = this.cfg.cover ? this.findCover() : null;
        if (c) { this.coverPos = c; this.relocating = false; this.setState('cover'); } else this.setState('attack');
      }
    }

    // ---------------------------------------------------------- damage
    takedown() {
      if (this.hostile || this.cfg.armor || this.cfg.boss) return false;
      this.die(Math.random() * TAU, { silent: true, takedown: true });
      return true;
    }
    hurt(dmg, ang, o) {
      if (this.dead) return;
      o = o || {};
      let d = dmg;
      if (this.cfg.armor && !o.explosion && !o.melee) d *= this.cfg.armor;
      if (this.state === 'cover' && !this.exposed) d *= 0.55;
      this.hp -= d; this.hurtT = 0.18; this.vx += Math.cos(ang) * 40; this.vy += Math.sin(ang) * 40;
      if (o.src === 'p' || o.src === 'a') {
        if (!this.hostile) {
          this.aware = 1;
          if (o.sx != null) { this.lastKnown.x = o.sx; this.lastKnown.y = o.sy; this.lastKnown.valid = true; }
          this.lastSeenT = 0.6; this.becomeAlert(true);
        } else if (!this.vis && o.sx != null) { this.lastKnown.x = o.sx; this.lastKnown.y = o.sy; this.lastKnown.valid = true; }
      }
      if (this.hp <= 0) this.die(ang, o);
    }
    die(ang, o) {
      if (this.dead) return;
      this.dead = true; this.state = 'dead'; this.hp = 0; this.deadT = 0; this.deathA = ang + U.rand(-0.5, 0.5); this.stop();
      IF.FX.dust(this.x, this.y, 3);
      if (!(o && o.silent)) IF.Audio.playAt('death', this.x, this.y, { range: 600 });
      this.world.onEnemyKilled(this, o || {});
    }

    // ---------------------------------------------------------- rendering
    draw(ctx, t) {
      if (this.dead) {
        const a = this.deadT > 14 ? 1 - (this.deadT - 14) / 6 : 1;
        if (a > 0) IF.Sprites.corpse(ctx, this.x, this.y, this.deathA, this.spr.pal, this.cfg.scale || 1, a);
        return;
      }
      const s = this.spr;
      s.x = this.x; s.y = this.y; s.a = this.angle; s.phase = this.phase; s.kick = this.kick * 0.5;
      s.scale = (this.cfg.scale || 1) * (this.state === 'cover' && !this.exposed ? 0.9 : 1);
      IF.Sprites.soldier(ctx, s);
      if (this.muzzleT > 0) {
        const mz = IF.Sprites.muzzle(this.w.shape, this.x, this.y, this.angle, this._mz);
        ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = 'rgba(255,170,90,0.45)'; ctx.beginPath(); ctx.arc(mz.x, mz.y, 18, 0, TAU); ctx.fill(); ctx.globalCompositeOperation = 'source-over';
      }
      if (this.hurtT > 0) { ctx.fillStyle = 'rgba(255,255,255,' + (this.hurtT * 2.2) + ')'; ctx.beginPath(); ctx.arc(this.x, this.y, 12, 0, TAU); ctx.fill(); }
      if (this.aimT > 0 && this.w.aimTime) { // sniper telegraph: thin line that brightens until the shot
        const p = this.world.player, f = this.aimT / this.w.aimTime, mz = IF.Sprites.muzzle(this.w.shape, this.x, this.y, this.angle, this._mz);
        ctx.strokeStyle = 'rgba(255,70,50,' + (0.15 + f * 0.7) + ')'; ctx.lineWidth = 1 + f; ctx.setLineDash([6, 5]);
        ctx.beginPath(); ctx.moveTo(mz.x, mz.y); ctx.lineTo(p.x, p.y); ctx.stroke(); ctx.setLineDash([]);
      }
    }
    /** Shape-coded status icons (drawn above tree canopies). */
    drawMarker(ctx, t, showMarkers) {
      if (this.dead) return;
      if (this.hostile && this.state !== 'search') IF.Sprites.marker(ctx, this.x, this.y, 'alert', t);
      else if (this.aware > 0.3 || this.state === 'investigate' || this.state === 'search') IF.Sprites.marker(ctx, this.x, this.y, 'suspect', t);
      else if (this.cfg.officer && showMarkers) IF.Sprites.marker(ctx, this.x, this.y, 'officer', t);
    }
  }

  // ====================================================================== Ally
  class Ally extends Actor {
    constructor(world, x, y, o) {
      super(world, x, y, { hp: 90, speed: 112, r: 10.5 });
      o = o || {};
      this.tag = o.tag || 'squad'; this.captive = !!o.captive; this.idx = o.idx || 0; this.hash = world.allyHash;
      this.target = null; this.tgtT = 0; this.holdPos = null; this.spr.pal = IF.Sprites.PAL.ally; this.angle = o.angle == null ? Math.random() * TAU : o.angle;
      this.rescueT = 0;
    }
    free() { this.captive = false; this.world.stats.rescued++; this.world.toast('SOLDIER RESCUED'); IF.Audio.play('pickup'); }
    hurt(dmg, ang) {
      if (this.dead) return;
      this.hp -= dmg; this.hurtT = 0.2;
      if (this.hp <= 0) { this.dead = true; this.hp = 0; this.stop(); this.deathA = ang; this.world.onAllyKilled(this); }
    }
    update(dt) {
      if (this.dead) { this.deadT += dt; return; }
      const w = this.world, p = w.player, cmd = w.squadCmd;
      this.moving = false; this.cool -= dt; this.hurtT = Math.max(0, this.hurtT - dt); this.muzzleT -= dt; this.kick = Math.max(0, this.kick - dt * 25);
      if (this.captive) { this.angle += Math.sin(w.time * 0.8 + this.idx) * 0.3 * dt; return; }
      this.tgtT -= dt;
      if (this.tgtT <= 0) { this.tgtT = 0.35; _ea = this; _eb = null; _ebd = ALLY_W.range; w.enemyHash.query(this.x, this.y, ALLY_W.range, cbAllyEnemy); this.target = _eb; }
      const t = this.target && !this.target.dead ? this.target : null;
      let speed = this.maxSpeed || 112;
      if (cmd === 'hold') {
        if (!this.holdPos) this.holdPos = { x: this.x, y: this.y };
        if (Math.hypot(this.holdPos.x - this.x, this.holdPos.y - this.y) > 24) { this.goTo(this.holdPos.x, this.holdPos.y); this.steer(dt, speed); } else this.stop();
      } else {
        this.holdPos = null;
        if (cmd === 'attack' && t && Math.hypot(t.x - this.x, t.y - this.y) > 230) { this.goTo(t.x, t.y); this.steer(dt, speed); }
        else {
          const pd = Math.hypot(p.x - this.x, p.y - this.y);
          if (pd > 120) {
            const a = p.angle + Math.PI, fx = p.x + Math.cos(a) * 60 + Math.cos(a + Math.PI / 2) * (this.idx - 1) * 38, fy = p.y + Math.sin(a) * 60 + Math.sin(a + Math.PI / 2) * (this.idx - 1) * 38;
            this.goTo(fx, fy); this.steer(dt, pd > 300 ? speed * 1.35 : speed);
          } else this.stop();
        }
      }
      if (t) {
        const ang = Math.atan2(t.y - this.y, t.x - this.x);
        this.angle = U.rotateToward(this.angle, ang, 9 * dt);
        if (this.cool <= 0 && Math.abs(U.angleDiff(this.angle, ang)) < 0.25) {
          const mz = IF.Sprites.muzzle('rifle', this.x, this.y, this.angle, this._mz);
          IF.Bullets.fire('a', mz.x, mz.y, ang + U.gauss() * ALLY_W.spread * DEG, ALLY_W.speed, ALLY_W.dmg, ALLY_W.range, { ox: this.x, oy: this.y });
          this.cool = 1 / ALLY_W.rate + U.rand(0, 0.25); this.kick = 2.5; this.muzzleT = 0.06;
          IF.FX.muzzle(mz.x, mz.y, this.angle, 0.8); IF.Audio.playAt('rifle', this.x, this.y, { range: 800, vol: 0.55 });
          w.makeNoise(this.x, this.y, 420, 'ally');
        }
      } else this.faceMove(dt, 7);
    }
    draw(ctx) {
      if (this.dead) { IF.Sprites.corpse(ctx, this.x, this.y, this.deathA || 0, this.spr.pal, 1, this.deadT > 20 ? Math.max(0, 1 - (this.deadT - 20) / 5) : 1); return; }
      const s = this.spr;
      s.x = this.x; s.y = this.y; s.a = this.angle; s.phase = this.phase; s.kick = this.kick * 0.5; s.hands = this.captive; s.shape = 'rifle';
      IF.Sprites.soldier(ctx, s);
      if (this.muzzleT > 0) { const mz = IF.Sprites.muzzle('rifle', this.x, this.y, this.angle, this._mz); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = 'rgba(255,210,120,0.4)'; ctx.beginPath(); ctx.arc(mz.x, mz.y, 16, 0, TAU); ctx.fill(); ctx.globalCompositeOperation = 'source-over'; }
      if (this.hurtT > 0) { ctx.fillStyle = 'rgba(255,60,40,' + this.hurtT * 2 + ')'; ctx.beginPath(); ctx.arc(this.x, this.y, 12, 0, TAU); ctx.fill(); }
    }
    drawMarker(ctx, t) { if (!this.dead) IF.Sprites.marker(ctx, this.x, this.y, 'ally', t); }
  }

  IF.ENEMY_TYPES = TYPES; IF.Enemy = Enemy; IF.Ally = Ally;
})(window.IF = window.IF || {});
