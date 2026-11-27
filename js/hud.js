/* IRON FRONT: WW2 — in-mission HUD, drawn on the canvas (no DOM churn per frame).
 * Layout adapts to Platform Mode: desktop keeps vitals bottom-left and weapons bottom-right, mobile moves
 * both away from the thumb zones. Status is never colour-only: every state also has a label or a shape. */
(function (IF) {
  'use strict';
  const U = IF.U, TAU = U.TAU, TS = IF.TS;
  const C = { panel: 'rgba(14,18,10,0.66)', line: 'rgba(201,185,135,0.5)', text: '#ece4c6', dim: 'rgba(236,228,198,0.6)', amber: '#e0a43a', red: '#e2552f', green: '#9bbf63', steel: '#8c9a9e' };
  const FONT = '"Bahnschrift","DIN Alternate","Arial Narrow","Roboto Condensed",Arial,sans-serif';
  const _s = { x: 0, y: 0 };
  let vig = null, vigKey = '';

  const HUD = {
    minimapOn: true, safe: { l: 0, t: 0, r: 0, b: 0 }, fps: 60,
    /** Read CSS safe-area insets (notches) once per resize. */
    readSafeArea() {
      try {
        const d = document.createElement('div');
        d.style.cssText = 'position:fixed;left:0;top:0;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
        document.body.appendChild(d);
        const cs = getComputedStyle(d);
        HUD.safe = { t: parseFloat(cs.paddingTop) || 0, r: parseFloat(cs.paddingRight) || 0, b: parseFloat(cs.paddingBottom) || 0, l: parseFloat(cs.paddingLeft) || 0 };
        document.body.removeChild(d);
      } catch (e) { HUD.safe = { l: 0, t: 0, r: 0, b: 0 }; }
    },
    font(ctx, size, u, weight) { ctx.font = (weight || 700) + ' ' + Math.round(size * u) + 'px ' + FONT; },
    text(ctx, s, x, y, size, color, align, u, weight) {
      HUD.font(ctx, size, u, weight); ctx.textAlign = align || 'left'; ctx.textBaseline = 'middle';
      ctx.lineWidth = Math.max(2, 3 * u); ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(8,10,5,0.85)';
      ctx.strokeText(s, x, y); ctx.fillStyle = color || C.text; ctx.fillText(s, x, y);
    },
    panel(ctx, x, y, w, h, u) {
      const c = 6 * u;
      ctx.beginPath(); ctx.moveTo(x + c, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + h - c); ctx.lineTo(x + w - c, y + h); ctx.lineTo(x, y + h); ctx.lineTo(x, y + c); ctx.closePath();
      ctx.fillStyle = C.panel; ctx.fill(); ctx.strokeStyle = C.line; ctx.lineWidth = Math.max(1, u); ctx.stroke();
    },
    bar(ctx, x, y, w, h, f, col, u, label, val) {
      ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(x, y, w, h);
      ctx.fillStyle = col; ctx.fillRect(x, y, Math.max(0, w * U.clamp(f, 0, 1)), h);
      ctx.strokeStyle = 'rgba(236,228,198,0.35)'; ctx.lineWidth = Math.max(1, u * 0.8); ctx.strokeRect(x, y, w, h);
      if (label) HUD.text(ctx, label, x + 4 * u, y + h / 2, h / u * 0.78, C.text, 'left', u);
      if (val != null) HUD.text(ctx, val, x + w - 4 * u, y + h / 2, h / u * 0.78, C.text, 'right', u);
    },

    // ================================================================== main draw
    draw(ctx, world) {
      const cam = IF.Camera, W = cam.w, H = cam.h, mobile = IF.Platform.mode === 'mobile', p = world.player;
      const u = cam.pxScale * U.clamp(cam.cssH / 700, 0.8, 1.5) * (mobile ? 1.05 : 1);
      const sf = cam.pxScale, S = { l: HUD.safe.l * sf, t: HUD.safe.t * sf, r: HUD.safe.r * sf, b: HUD.safe.b * sf };
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
      HUD.drawVignette(ctx, W, H, p, world);
      HUD.drawDamageIndicators(ctx, world, W, H, u);
      HUD.drawGuides(ctx, world, W, H, u, S);
      HUD.drawCrosshair(ctx, world, u, mobile);
      HUD.drawVitals(ctx, world, W, H, u, S, mobile);
      HUD.drawWeapons(ctx, world, W, H, u, S, mobile);
      HUD.drawObjectives(ctx, world, W, H, u, S, mobile);
      HUD.drawDetection(ctx, world, W, H, u, S, mobile);
      if (HUD.minimapOn && IF.Save.data.settings.minimap) HUD.drawMinimap(ctx, world, W, H, u, S, mobile);
      HUD.drawInfoCorner(ctx, world, W, H, u, S, mobile);
      HUD.drawMessages(ctx, world, W, H, u, S, mobile);
      HUD.drawPrompt(ctx, world, W, H, u, mobile);
      if (IF.Save.data.settings.fpsCounter) HUD.text(ctx, Math.round(HUD.fps) + ' FPS', S.l + 10 * u, H - S.b - 10 * u - (mobile ? 70 * u : 0), 11, C.dim, 'left', u);
    },

    drawVignette(ctx, W, H, p, world) {
      const key = W + 'x' + H;
      if (key !== vigKey) { vigKey = key; vig = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.42, W / 2, H / 2, Math.max(W, H) * 0.78); vig.addColorStop(0, 'rgba(0,0,0,0)'); vig.addColorStop(1, 'rgba(8,6,2,0.5)'); }
      ctx.fillStyle = vig; ctx.fillRect(0, 0, W, H);
      const low = p.hp < 30 && !p.dead ? (Math.sin(world.time * 6) * 0.5 + 0.5) * 0.25 : 0;
      const a = Math.max(p.flash * 0.45, low);
      if (a > 0.01) {
        const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.25, W / 2, H / 2, Math.max(W, H) * 0.7);
        g.addColorStop(0, 'rgba(200,20,10,0)'); g.addColorStop(1, 'rgba(200,20,10,' + a + ')');
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      }
    },
    /** Red wedges on the screen edge pointing toward whoever hit you. */
    drawDamageIndicators(ctx, world, W, H, u) {
      if (!IF.Save.data.settings.dmgIndicators) return;
      const R = Math.min(W, H) * 0.4;
      for (const d of world.dmgInd) {
        const a = d.ang, cx = W / 2 + Math.cos(a) * R, cy = H / 2 + Math.sin(a) * R;
        ctx.save(); ctx.translate(cx, cy); ctx.rotate(a); ctx.globalAlpha = Math.min(1, d.t * 1.2);
        ctx.fillStyle = '#e2552f'; ctx.strokeStyle = '#1a0d08'; ctx.lineWidth = 2 * u;
        ctx.beginPath(); ctx.moveTo(14 * u, 0); ctx.lineTo(-10 * u, -14 * u); ctx.lineTo(-4 * u, 0); ctx.lineTo(-10 * u, 14 * u); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    },
    crosshairPos(world, out) { return IF.Camera.toScreen(world.player.aimX, world.player.aimY, out); },
    drawCrosshair(ctx, world, u, mobile) {
      const p = world.player; if (p.dead) return;
      const pos = HUD.crosshairPos(world, _s), x = pos.x, y = pos.y, w = p.weapon;
      if (mobile && !IF.Input.stickR.active && p.speedNow > 5) { /* faint when not aiming */ ctx.globalAlpha = 0.45; }
      const bloom = w ? (w.cfg.spread + p.bloom) * (p.crouch ? 0.7 : 1) : 2;
      const gap = (5 + bloom * 2.6) * u, len = 7 * u;
      ctx.strokeStyle = 'rgba(8,10,5,0.9)'; ctx.lineWidth = 4 * u; HUD.crossLines(ctx, x, y, gap, len);
      ctx.strokeStyle = p.reloadT > 0 ? C.amber : C.text; ctx.lineWidth = 2 * u; HUD.crossLines(ctx, x, y, gap, len);
      ctx.fillStyle = C.text; ctx.fillRect(x - u, y - u, 2 * u, 2 * u);
      if (p.reloadT > 0) { ctx.strokeStyle = C.amber; ctx.lineWidth = 3 * u; ctx.beginPath(); ctx.arc(x, y, gap + len + 6 * u, -Math.PI / 2, -Math.PI / 2 + TAU * p.reloadFrac); ctx.stroke(); }
      if (p.healT > 0) { ctx.strokeStyle = C.green; ctx.lineWidth = 3 * u; ctx.beginPath(); ctx.arc(x, y, gap + len + 6 * u, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - p.healT / 1.8)); ctx.stroke(); }
      if (world.hitT > 0) {
        const k = world.hitT / 0.2, d = 11 * u, e = 6 * u; ctx.strokeStyle = world.hitKill ? C.red : '#fff'; ctx.lineWidth = 2.4 * u; ctx.globalAlpha = k;
        ctx.beginPath(); ctx.moveTo(x - d, y - d); ctx.lineTo(x - e, y - e); ctx.moveTo(x + d, y - d); ctx.lineTo(x + e, y - e); ctx.moveTo(x - d, y + d); ctx.lineTo(x - e, y + e); ctx.moveTo(x + d, y + d); ctx.lineTo(x + e, y + e); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    },
    crossLines(ctx, x, y, gap, len) {
      ctx.beginPath(); ctx.moveTo(x - gap - len, y); ctx.lineTo(x - gap, y); ctx.moveTo(x + gap, y); ctx.lineTo(x + gap + len, y);
      ctx.moveTo(x, y - gap - len); ctx.lineTo(x, y - gap); ctx.moveTo(x, y + gap); ctx.lineTo(x, y + gap + len); ctx.stroke();
    },

    // ================================================================== vitals & weapons
    drawVitals(ctx, world, W, H, u, S, mobile) {
      const p = world.player;
      const bw = (mobile ? 150 : 200) * u, bh = (mobile ? 13 : 16) * u, gap = 5 * u;
      const x = S.l + 16 * u, w0 = mobile ? 0 : 1;
      let y = mobile ? S.t + 14 * u : H - S.b - 16 * u - (bh * 3 + gap * 2) - 48 * u;
      const pw = bw + 20 * u, ph = bh * 3 + gap * 2 + (mobile ? 30 * u : 58 * u);
      HUD.panel(ctx, x - 8 * u, y - 8 * u, pw, ph, u);
      HUD.bar(ctx, x, y, bw, bh, p.hp / p.maxHp, p.hp < 30 ? C.red : C.green, u, 'HP', Math.ceil(p.hp));
      y += bh + gap; HUD.bar(ctx, x, y, bw, bh * 0.7, p.armor / p.maxArmor, C.steel, u, 'AR', p.armor > 0 ? Math.ceil(p.armor) : null);
      y += bh * 0.7 + gap; HUD.bar(ctx, x, y, bw, bh * 0.7, p.stamina / 100, p.exhausted ? C.red : C.amber, u, 'ST', null);
      y += bh * 0.7 + gap + 11 * u;
      // grenade + medkit counters (icons + number)
      for (let i = 0; i < p.grenades; i++) { ctx.fillStyle = '#556b2f'; ctx.strokeStyle = '#1a2210'; ctx.lineWidth = u; ctx.beginPath(); ctx.ellipse(x + 6 * u + i * 13 * u, y, 4.4 * u, 5.6 * u, 0, 0, TAU); ctx.fill(); ctx.stroke(); }
      if (!p.grenades) HUD.text(ctx, 'NO GRENADES', x, y, 11, C.dim, 'left', u);
      const mx = x + bw - 2 * u;
      ctx.fillStyle = '#e8e4d2'; ctx.fillRect(mx - 40 * u, y - 6 * u, 12 * u, 12 * u); ctx.fillStyle = C.red; ctx.fillRect(mx - 35.5 * u, y - 4 * u, 3 * u, 8 * u); ctx.fillRect(mx - 38 * u, y - 1.5 * u, 8 * u, 3 * u);
      HUD.text(ctx, 'x' + p.meds, mx - 24 * u, y, 12, C.text, 'left', u);
      if (!mobile) {
        y += 17 * u;
        const st = p.state.toUpperCase();
        HUD.text(ctx, st, x, y, 11, p.crouch ? C.green : C.dim, 'left', u);
        if (world.allies.some((a) => !a.captive && !a.dead)) HUD.text(ctx, 'SQUAD: ' + world.squadCmd.toUpperCase() + ' [' + IF.Input.actionKey('command') + ']', x + bw, y, 11, C.amber, 'right', u);
      }
    },
    drawWeapons(ctx, world, W, H, u, S, mobile) {
      const p = world.player, w = p.weapon; if (!w) return;
      const pw = (mobile ? 190 : 250) * u, ph = (mobile ? 62 : 92) * u;
      const x = mobile ? W / 2 - pw / 2 : W - S.r - 16 * u - pw, y = H - S.b - 14 * u - ph;
      HUD.panel(ctx, x, y, pw, ph, u);
      HUD.text(ctx, w.cfg.name.toUpperCase() + (w.sup ? ' (SUPPRESSED)' : ''), x + 10 * u, y + 14 * u, mobile ? 11 : 12, C.text, 'left', u);
      const big = w.ammo <= Math.ceil(w.cfg.mag * 0.25) ? C.red : C.text;
      HUD.text(ctx, String(w.ammo), x + 10 * u, y + (mobile ? 40 : 46) * u, mobile ? 26 : 34, big, 'left', u);
      HUD.text(ctx, '/ ' + w.reserve, x + (mobile ? 54 : 70) * u, y + (mobile ? 44 : 52) * u, mobile ? 13 : 16, C.dim, 'left', u);
      if (p.reloadT > 0) HUD.text(ctx, 'RELOADING', x + pw - 10 * u, y + 14 * u, 11, C.amber, 'right', u);
      else if (w.ammo === 0) HUD.text(ctx, w.reserve > 0 ? 'RELOAD [' + IF.Input.actionKey('reload') + ']' : 'EMPTY', x + pw - 10 * u, y + 14 * u, 11, C.red, 'right', u);
      if (!mobile) { // slot strip
        const sw = (pw - 20 * u) / 3;
        for (let i = 0; i < 3; i++) {
          const sx = x + 10 * u + i * sw, sy = y + ph - 24 * u, ww = p.weapons[i];
          ctx.fillStyle = i === p.cur ? 'rgba(224,164,58,0.25)' : 'rgba(0,0,0,0.35)'; ctx.fillRect(sx, sy, sw - 4 * u, 18 * u);
          ctx.strokeStyle = i === p.cur ? C.amber : 'rgba(236,228,198,0.25)'; ctx.lineWidth = u; ctx.strokeRect(sx, sy, sw - 4 * u, 18 * u);
          HUD.text(ctx, (i + 1) + ' ' + (ww ? ww.cfg.name.split(' ').slice(-1)[0].toUpperCase() : '-'), sx + 5 * u, sy + 9 * u, 10, ww ? C.text : C.dim, 'left', u);
        }
      } else {
        HUD.text(ctx, 'SLOT ' + (p.cur + 1), x + pw - 10 * u, y + ph - 12 * u, 10, C.dim, 'right', u);
      }
    },

    // ================================================================== objectives / detection / info
    drawObjectives(ctx, world, W, H, u, S, mobile) {
      const objs = world.runner.objs, cur = world.runner.current();
      const x = mobile ? W / 2 - 150 * u : S.l + 16 * u, y = mobile ? S.t + 52 * u : S.t + 16 * u;
      const lines = mobile ? [cur].filter(Boolean) : objs;
      const pw = (mobile ? 300 : 330) * u, rowH = 20 * u, ph = (mobile ? 30 : 30 + lines.length * 22) * u + (cur && cur.progMax ? 12 * u : 0);
      HUD.panel(ctx, x, y, pw, ph, u);
      HUD.text(ctx, world.def.title, x + 10 * u, y + 13 * u, 11, C.amber, 'left', u);
      if (mobile) {
        if (cur) HUD.text(ctx, cur.text, x + 10 * u, y + 28 * u, 12, C.text, 'left', u);
        if (cur && cur.progMax) HUD.bar(ctx, x + 10 * u, y + 36 * u, pw - 20 * u, 6 * u, cur.prog / cur.progMax, C.amber, u);
        return;
      }
      let yy = y + 32 * u;
      for (const o of lines) {
        const isCur = o === cur;
        // status glyph: filled check = done, cross = failed, hollow square = pending (shape + colour)
        ctx.strokeStyle = o.failed ? C.red : (o.done ? C.green : (isCur ? C.amber : C.dim)); ctx.lineWidth = 1.6 * u;
        const gx = x + 10 * u, gy = yy - 5 * u;
        ctx.strokeRect(gx, gy, 10 * u, 10 * u);
        if (o.done) { ctx.beginPath(); ctx.moveTo(gx + 2 * u, gy + 5 * u); ctx.lineTo(gx + 4.5 * u, gy + 8 * u); ctx.lineTo(gx + 9 * u, gy + 1.5 * u); ctx.stroke(); }
        if (o.failed) { ctx.beginPath(); ctx.moveTo(gx + 2 * u, gy + 2 * u); ctx.lineTo(gx + 8 * u, gy + 8 * u); ctx.moveTo(gx + 8 * u, gy + 2 * u); ctx.lineTo(gx + 2 * u, gy + 8 * u); ctx.stroke(); }
        const label = o.text + (o.optional ? ' (optional)' : '') + (o.progMax && !o.done ? '  ' + o.prog + '/' + o.progMax : '');
        HUD.text(ctx, label, x + 26 * u, yy, 12, o.done ? C.dim : (isCur ? C.text : C.dim), 'left', u, isCur ? 700 : 500);
        yy += 22 * u;
      }
      if (cur && cur.progMax) HUD.bar(ctx, x + 10 * u, yy - 8 * u, pw - 20 * u, 6 * u, cur.prog / cur.progMax, C.amber, u);
    },
    drawDetection(ctx, world, W, H, u, S, mobile) {
      const cx = W / 2, y = S.t + 16 * u, bw = 170 * u;
      let label = 'UNSEEN', col = C.green, f = 0;
      if (world.hostileCount > 0) { label = 'DETECTED'; col = C.red; f = 1; }
      else if (world.maxAware > 0.25) { label = 'SUSPICIOUS'; col = C.amber; f = world.maxAware; }
      const pulse = label === 'DETECTED' ? 0.7 + Math.sin(world.time * 9) * 0.3 : 1;
      ctx.globalAlpha = label === 'UNSEEN' ? 0.75 : pulse;
      HUD.panel(ctx, cx - bw / 2, y - 8 * u, bw, 30 * u, u);
      // eye glyph: closed line (unseen), half-open (suspicious), open with pupil (detected)
      const ex = cx - bw / 2 + 18 * u, ey = y + 7 * u;
      ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 1.8 * u;
      ctx.beginPath(); if (label === 'UNSEEN') { ctx.moveTo(ex - 8 * u, ey); ctx.lineTo(ex + 8 * u, ey); } else { const o = label === 'DETECTED' ? 6 : 3; ctx.moveTo(ex - 9 * u, ey); ctx.quadraticCurveTo(ex, ey - o * u * 1.4, ex + 9 * u, ey); ctx.quadraticCurveTo(ex, ey + o * u * 1.4, ex - 9 * u, ey); }
      ctx.stroke(); if (label !== 'UNSEEN') { ctx.beginPath(); ctx.arc(ex, ey, 2.4 * u, 0, TAU); ctx.fill(); }
      HUD.text(ctx, label, cx - bw / 2 + 34 * u, y + 4 * u, 12, col, 'left', u);
      HUD.bar(ctx, cx - bw / 2 + 34 * u, y + 12 * u, bw - 46 * u, 5 * u, f, col, u);
      ctx.globalAlpha = 1;
      if (world.meta.defend) {
        const by = y + 36 * u; HUD.panel(ctx, cx - 100 * u, by - 6 * u, 200 * u, 26 * u, u);
        HUD.text(ctx, 'CROSSROADS', cx - 92 * u, by + 5 * u, 10, C.dim, 'left', u);
        HUD.bar(ctx, cx - 18 * u, by, 110 * u, 10 * u, world.runner.control / 100, world.runner.control < 35 ? C.red : '#6fb4e8', u, null, Math.max(0, Math.round(world.runner.control)) + '%');
        if (world.runner.waveNum) HUD.text(ctx, 'WAVE ' + Math.min(world.runner.waveNum, 5), cx, by + 30 * u, 11, C.amber, 'center', u);
      }
    },
    drawInfoCorner(ctx, world, W, H, u, S, mobile) {
      const S2 = mobile ? 120 * u : 176 * u, on = HUD.minimapOn && IF.Save.data.settings.minimap;
      const y = S.t + 14 * u + (on ? S2 + 8 * u : 0);
      const x = W - S.r - 14 * u;
      HUD.text(ctx, IF.U.fmtTime(world.stats.time) + '   KILLS ' + world.stats.kills, x, y + 6 * u, 11, C.text, 'right', u);
    },
    drawMessages(ctx, world, W, H, u, S, mobile) {
      let y = S.t + (world.meta.defend ? 110 : 68) * u;
      for (let i = 0; i < world.msgs.length; i++) {
        const m = world.msgs[i]; ctx.globalAlpha = Math.min(1, m.t * 1.5);
        HUD.text(ctx, m.text, W / 2, y, mobile ? 12 : 13, C.text, 'center', u); y += 19 * u;
      }
      ctx.globalAlpha = 1;
    },
    drawPrompt(ctx, world, W, H, u, mobile) {
      const t = world.interactTarget; if (!t || world.player.dead) return;
      const r = t.ref, key = mobile ? 'USE' : IF.Input.actionKey('interact');
      let label = '';
      if (t.kind === 'ally') label = 'RESCUE SOLDIER';
      else if (r.type === 'weapon') label = 'PICK UP ' + IF.Weapons.DEFS[r.weaponId].name.toUpperCase();
      else if (r.type === 'supply') label = 'OPEN SUPPLY CRATE';
      else if (r.type === 'intel') label = 'TAKE DOCUMENTS';
      else if (r.type === 'comms') label = 'DISABLE COMMUNICATIONS';
      if (t.need > 0) label += ' (HOLD)';
      const x = W / 2, y = H * (mobile ? 0.62 : 0.7);
      HUD.text(ctx, '[' + key + ']  ' + label, x, y, 14, C.text, 'center', u);
      if (t.need > 0) HUD.bar(ctx, x - 70 * u, y + 14 * u, 140 * u, 8 * u, (r.hold || 0) / t.need, C.amber, u);
    },

    // ================================================================== minimap
    objectivePoints(world) {
      const out = [], cur = world.runner.current(); if (!cur) return out;
      const push = (x, y, k) => out.push({ x, y, k });
      if (cur.zone) push(cur.zone.x, cur.zone.y, cur.extract ? 'ext' : 'obj');
      if (cur.type === 'patrol' && cur.pass) push(cur.pass.x, cur.pass.y, 'obj');
      if (cur.type === 'destroy') world.map.marks.forEach((id, idx) => { if (cur.group.includes(id)) push((idx % world.map.w) * TS + 16, ((idx / world.map.w) | 0) * TS + 16, 'obj'); });
      if (cur.type === 'rescue') world.allies.forEach((a) => { if (a.captive && !a.dead) push(a.x, a.y, 'obj'); });
      if (cur.type === 'disable' || cur.type === 'collect') world.props.forEach((p) => { if (!p.taken && p.id === cur.flag) push(p.x, p.y, 'obj'); });
      if (cur.type === 'kill') { const e = world.enemies.find((q) => q.id === cur.target); if (e && !e.dead && (world.intel || e.aware > 0.3)) push(e.x, e.y, 'obj'); else if (e && !e.dead) { const z = e; push(z.home.x, z.home.y, 'obj'); } }
      if (cur.type === 'capture' && cur.zone) push(cur.zone.x, cur.zone.y, 'obj');
      if (cur.type === 'clear' && cur.waitFinal === undefined) { const e = world.enemies.find((q) => !q.dead && q.tag === cur.group); if (e) push(e.x, e.y, 'obj'); }
      return out;
    },
    drawMinimap(ctx, world, W, H, u, S, mobile) {
      const map = world.map, p = world.player, S2 = (mobile ? 120 : 176) * u, span = mobile ? 46 : 58;
      const mx = W - S.r - 14 * u - S2, my = S.t + 14 * u, k = S2 / span;
      const sx = p.x / TS - span / 2, sy = p.y / TS - span / 2;
      ctx.save();
      ctx.beginPath(); ctx.rect(mx, my, S2, S2); ctx.fillStyle = 'rgba(10,12,6,0.85)'; ctx.fill(); ctx.clip();
      ctx.imageSmoothingEnabled = false;
      const x0 = Math.max(0, sx), y0 = Math.max(0, sy), x1 = Math.min(map.w, sx + span), y1 = Math.min(map.h, sy + span);
      if (x1 > x0 && y1 > y0) ctx.drawImage(map.mini, x0, y0, x1 - x0, y1 - y0, mx + (x0 - sx) * k, my + (y0 - sy) * k, (x1 - x0) * k, (y1 - y0) * k);
      ctx.imageSmoothingEnabled = true;
      const tm = (wx, wy) => { _s.x = mx + (wx / TS - sx) * k; _s.y = my + (wy / TS - sy) * k; return _s; };
      // enemies: only those inside the player's detection range with sight, unless intel was collected
      for (const e of world.enemies) {
        if (e.dead) continue;
        const d = Math.hypot(e.x - p.x, e.y - p.y);
        if (!(world.intel || (d < 420 && IF.Collision.los(map, p.x, p.y, e.x, e.y, false)))) continue;
        const q = tm(e.x, e.y); ctx.fillStyle = e.hostile ? '#e2552f' : '#d9d2b8'; ctx.strokeStyle = '#1a0d08'; ctx.lineWidth = 1;
        const s = (e.cfg.officer ? 4.2 : 3.2) * u; ctx.fillRect(q.x - s, q.y - s, s * 2, s * 2); ctx.strokeRect(q.x - s, q.y - s, s * 2, s * 2);
      }
      for (const a of world.allies) {
        if (a.dead) continue; const q = tm(a.x, a.y);
        ctx.strokeStyle = '#f2ecd0'; ctx.fillStyle = a.captive ? 'rgba(242,236,208,0.2)' : '#5a8f4a'; ctx.lineWidth = 1.6 * u; ctx.beginPath(); ctx.arc(q.x, q.y, 3.6 * u, 0, TAU); ctx.fill(); ctx.stroke();
      }
      // objective markers (clamped to the map edge with a direction arrow when out of range)
      const pts = HUD.objectivePoints(world);
      for (const o of pts) {
        let q = tm(o.x, o.y); let qx = q.x, qy = q.y, out = false;
        if (qx < mx + 8 * u || qx > mx + S2 - 8 * u || qy < my + 8 * u || qy > my + S2 - 8 * u) {
          out = true; const a = Math.atan2(qy - (my + S2 / 2), qx - (mx + S2 / 2)); const r = S2 / 2 - 8 * u;
          qx = mx + S2 / 2 + Math.cos(a) * r; qy = my + S2 / 2 + Math.sin(a) * r;
        }
        ctx.save(); ctx.translate(qx, qy); ctx.fillStyle = '#f2b83a'; ctx.strokeStyle = '#1a1405'; ctx.lineWidth = 1.5 * u;
        const s = (out ? 5 : 6) * u; ctx.beginPath(); ctx.moveTo(0, -s); ctx.lineTo(s, 0); ctx.lineTo(0, s); ctx.lineTo(-s, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
        if (o.k === 'ext') { ctx.strokeStyle = '#1a1405'; ctx.beginPath(); ctx.moveTo(-2.5 * u, -2.5 * u); ctx.lineTo(2.5 * u, 2.5 * u); ctx.moveTo(2.5 * u, -2.5 * u); ctx.lineTo(-2.5 * u, 2.5 * u); ctx.stroke(); }
        ctx.restore();
      }
      // player arrow
      const pc = tm(p.x, p.y); ctx.save(); ctx.translate(pc.x, pc.y); ctx.rotate(p.angle);
      ctx.fillStyle = '#fff6d0'; ctx.strokeStyle = '#111'; ctx.lineWidth = 1.4 * u; ctx.beginPath(); ctx.moveTo(7 * u, 0); ctx.lineTo(-5 * u, 4.6 * u); ctx.lineTo(-2.5 * u, 0); ctx.lineTo(-5 * u, -4.6 * u); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
      ctx.restore();
      ctx.strokeStyle = C.line; ctx.lineWidth = Math.max(1, 1.5 * u); ctx.strokeRect(mx, my, S2, S2);
      HUD.text(ctx, world.intel ? 'INTEL' : 'LOCAL', mx + 5 * u, my + S2 - 8 * u, 9, C.dim, 'left', u);
    },
    /** Off-screen objective guidance: arrows hugging the screen edge with distances. */
    drawGuides(ctx, world, W, H, u, S) {
      const pts = HUD.objectivePoints(world), cam = IF.Camera, p = world.player;
      pts.sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y));
      for (let i = 0; i < Math.min(2, pts.length); i++) {
        const o = pts[i]; cam.toScreen(o.x, o.y, _s);
        const m = 34 * u, mt = 84 * u + S.t, mb = 150 * u + S.b; // keep guides clear of the HUD panels
        if (_s.x > m && _s.x < W - m && _s.y > mt && _s.y < H - mb) continue;
        const cx = W / 2, cy = H / 2, a = Math.atan2(_s.y - cy, _s.x - cx), dx = Math.cos(a), dy = Math.sin(a);
        const tx = Math.abs(dx) > 1e-4 ? (W / 2 - m) / Math.abs(dx) : 1e9;
        const ty = Math.abs(dy) > 1e-4 ? (dy > 0 ? (H / 2 - mb) : (H / 2 - mt)) / Math.abs(dy) : 1e9, t = Math.min(tx, ty);
        const px = cx + dx * t, py = cy + dy * t, dist = Math.round(Math.hypot(o.x - p.x, o.y - p.y) / TS * 2);
        ctx.save(); ctx.translate(px, py); ctx.rotate(a); ctx.fillStyle = '#f2b83a'; ctx.strokeStyle = '#1a1405'; ctx.lineWidth = 2 * u;
        ctx.beginPath(); ctx.moveTo(12 * u, 0); ctx.lineTo(-8 * u, -9 * u); ctx.lineTo(-3 * u, 0); ctx.lineTo(-8 * u, 9 * u); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
        HUD.text(ctx, dist + ' m', px - dx * 26 * u, py - dy * 26 * u, 11, '#f2b83a', 'center', u);
      }
    }
  };

  IF.HUD = HUD;
})(window.IF = window.IF || {});
