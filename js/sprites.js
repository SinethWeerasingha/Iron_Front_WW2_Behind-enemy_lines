/* IRON FRONT: WW2 — procedural sprite drawing (soldiers, weapons, pickups, props).
 * Characters are drawn from above with a rotated body, helmet silhouette, backpack, arms holding a weapon,
 * and alternating boots for the walk cycle. Allies and enemies differ in uniform, helmet shape AND markers,
 * so they never rely on colour alone. */
(function (IF) {
  'use strict';
  const TAU = IF.U.TAU;

  const PAL = {
    player: { cloth: '#5d6e3c', cloth2: '#4a5a2f', helmet: '#53643a', rim: '#3a4727', skin: '#d2a679', boots: '#33291d', gear: '#6f5f3b', accent: '#e8e2c4' },
    ally: { cloth: '#7a6b45', cloth2: '#645737', helmet: '#6a6b49', rim: '#4f5036', skin: '#c99a70', boots: '#33291d', gear: '#5a4c30', accent: '#e8e2c4' },
    enemy: { cloth: '#6a7078', cloth2: '#555b63', helmet: '#4c525a', rim: '#383d44', skin: '#d0a27c', boots: '#1e1e20', gear: '#3f4348', accent: '#c0392b' }
  };
  const MUZZLE = { rifle: 27, smg: 19, lmg: 28, pistol: 10, sniper: 33, shotgun: 24, greasegun: 18 };

  const S = { PAL, MUZZLE };

  /** Draw a weapon in local space: origin at the firing hand, barrel pointing +x. */
  S.weapon = function (x, shape) {
    const wood = '#6b4a2a', steel = '#2a2d30', light = '#55595d';
    switch (shape) {
      case 'pistol':
        x.fillStyle = steel; x.fillRect(0, -1.6, 10, 3.2); x.fillStyle = wood; x.fillRect(-1, -1.6, 4, 4); break;
      case 'smg': // Thompson / MP40
        x.fillStyle = wood; x.fillRect(-5, -2, 7, 4); x.fillStyle = steel; x.fillRect(2, -2.2, 12, 4.4);
        x.fillStyle = light; x.fillRect(14, -1, 6, 2); x.fillStyle = '#222'; x.beginPath(); x.arc(8, 4, 3.4, 0, TAU); x.fill(); break;
      case 'greasegun':
        x.fillStyle = steel; x.fillRect(0, -2, 12, 4); x.fillStyle = light; x.fillRect(12, -1, 6, 2);
        x.strokeStyle = steel; x.lineWidth = 1; x.beginPath(); x.moveTo(0, -1.5); x.lineTo(-8, -1.5); x.lineTo(-8, 1.5); x.lineTo(0, 1.5); x.stroke();
        x.fillStyle = '#222'; x.fillRect(5, 2, 3, 7); break;
      case 'lmg': // BAR / MG-42
        x.fillStyle = wood; x.fillRect(-7, -2.2, 9, 4.4); x.fillStyle = steel; x.fillRect(2, -2.6, 14, 5.2);
        x.fillStyle = light; x.fillRect(16, -1.1, 12, 2.2);
        x.strokeStyle = steel; x.lineWidth = 1.2; x.beginPath(); x.moveTo(20, 0); x.lineTo(23, -5); x.moveTo(20, 0); x.lineTo(23, 5); x.stroke(); break;
      case 'sniper':
        x.fillStyle = wood; x.fillRect(-6, -2, 9, 4); x.fillStyle = steel; x.fillRect(3, -1.6, 12, 3.2); x.fillStyle = light; x.fillRect(15, -0.9, 18, 1.8);
        x.fillStyle = '#15181a'; x.fillRect(6, -4.4, 9, 2.4); x.fillStyle = '#6fa0c8'; x.fillRect(14.6, -4.2, 1, 2); break;
      case 'shotgun':
        x.fillStyle = wood; x.fillRect(-6, -2, 8, 4); x.fillStyle = steel; x.fillRect(2, -1.8, 10, 3.6); x.fillStyle = light; x.fillRect(12, -1.3, 12, 2.6); x.fillStyle = wood; x.fillRect(11, -2.4, 6, 4.8); break;
      default: // rifle (Garand / Kar98k)
        x.fillStyle = wood; x.fillRect(-6, -2, 9, 4); x.fillStyle = steel; x.fillRect(3, -1.7, 8, 3.4);
        x.fillStyle = wood; x.fillRect(9, -2, 9, 4); x.fillStyle = light; x.fillRect(18, -1, 9, 2);
    }
  };

  /** World position of the muzzle for a body at (x,y) facing angle a (written into out). */
  S.muzzle = function (shape, x, y, a, out) {
    const len = 3 + (MUZZLE[shape] || 20), side = 3.5, c = Math.cos(a), s = Math.sin(a);
    out.x = x + c * len - s * side; out.y = y + s * len + c * side;
    return out;
  };

  /**
   * Draw a soldier. Fields of spec `s`: x, y, a (facing), pal, shape, kind, phase (walk cycle),
   * scale, kick (recoil px), alpha, hands (arms raised, for captives), melee (0..1 swing).
   */
  S.soldier = function (ctx, s) {
    const P = s.pal, sc = s.scale || 1, kind = s.kind || 'rifleman', al = s.alpha == null ? 1 : s.alpha;
    ctx.save(); ctx.translate(s.x, s.y);
    ctx.globalAlpha = 0.28 * al; ctx.fillStyle = '#000'; ctx.beginPath(); ctx.ellipse(2, 3, 11 * sc, 8.5 * sc, 0, 0, TAU); ctx.fill();
    ctx.globalAlpha = al; ctx.rotate(s.a); ctx.scale(sc, sc);
    const ph = Math.sin(s.phase || 0) * 4.5;
    // boots
    ctx.fillStyle = P.boots; ctx.fillRect(ph - 3, -8, 7, 4.6); ctx.fillRect(-ph - 3, 3.4, 7, 4.6);
    // backpack / officer sash
    if (kind === 'officer' || kind === 'commander') { ctx.fillStyle = P.cloth2; ctx.fillRect(-9, -4, 4, 8); }
    else { ctx.fillStyle = P.gear; ctx.fillRect(-11.5, -5.5, 6.5, 11); ctx.fillStyle = P.cloth2; ctx.fillRect(-11.5, -0.8, 6.5, 1.6); }
    // torso
    ctx.fillStyle = P.cloth; ctx.beginPath(); ctx.ellipse(-0.5, 0, 6.3, 10.9, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = P.cloth2; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(-3, -9); ctx.lineTo(3, 6); ctx.moveTo(-3, 9); ctx.lineTo(3, -6); ctx.stroke();
    if (kind === 'heavy') { ctx.fillStyle = P.cloth2; ctx.beginPath(); ctx.ellipse(1, 0, 4, 9, 0, 0, TAU); ctx.fill(); }
    // armband accent (white for allies/player, red for enemies)
    ctx.fillStyle = P.accent; ctx.fillRect(-1.5, -10.8, 3, 2.4);
    // weapon + arms
    const kick = s.kick || 0;
    if (s.hands) {
      ctx.strokeStyle = P.cloth; ctx.lineWidth = 3.6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(0, -8.5); ctx.lineTo(9, -5); ctx.moveTo(0, 8.5); ctx.lineTo(9, 5); ctx.stroke();
      ctx.fillStyle = P.skin; ctx.beginPath(); ctx.arc(9.5, -5, 2.2, 0, TAU); ctx.arc(9.5, 5, 2.2, 0, TAU); ctx.fill();
    } else {
      ctx.save(); ctx.translate(3 - kick, 3.5);
      if (s.melee) { ctx.rotate(-0.6 + s.melee * 1.4); ctx.fillStyle = '#c8ccd0'; ctx.fillRect(2, -1, 11, 2); ctx.fillStyle = '#3a2a18'; ctx.fillRect(-2, -1.4, 4, 2.8); }
      else S.weapon(ctx, s.shape || 'rifle');
      ctx.restore();
      ctx.strokeStyle = P.cloth; ctx.lineWidth = 3.8; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(0, -8.6); ctx.lineTo(11 - kick, 2.5); ctx.moveTo(0, 8.6); ctx.lineTo(4 - kick, 4); ctx.stroke();
      ctx.fillStyle = P.skin; ctx.beginPath(); ctx.arc(11.5 - kick, 2.8, 2.1, 0, TAU); ctx.arc(4 - kick, 4, 2.1, 0, TAU); ctx.fill();
    }
    // headgear: each faction/role has its own silhouette
    if (kind === 'officer' || kind === 'commander') {
      ctx.fillStyle = P.helmet; ctx.beginPath(); ctx.ellipse(-0.5, 0, 5.8, 6.4, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = P.rim; ctx.fillRect(3.6, -4.2, 4.6, 8.4); // peaked visor
      ctx.fillStyle = P.accent; ctx.beginPath(); ctx.arc(0.8, 0, 1.5, 0, TAU); ctx.fill();
    } else if (kind === 'scout') {
      ctx.fillStyle = P.helmet; ctx.beginPath(); ctx.arc(-0.5, 0, 5.2, 0, TAU); ctx.fill();
      ctx.fillStyle = P.rim; ctx.fillRect(2.5, -3.6, 2.8, 7.2);
    } else if (kind === 'sniper') {
      ctx.fillStyle = '#4b5a33'; ctx.beginPath(); ctx.ellipse(-1, 0, 7, 6.8, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#3a4a28'; for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.arc(-4 + i * 2, ((i * 7) % 6) - 3, 1.7, 0, TAU); ctx.fill(); }
    } else if (P === PAL.enemy) { // Stahlhelm: flared rear + angled brim
      ctx.fillStyle = P.rim; ctx.beginPath(); ctx.ellipse(-1.2, 0, 8.2, 6.8, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = P.helmet; ctx.beginPath(); ctx.ellipse(-0.2, 0, 6.6, 5.6, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.beginPath(); ctx.ellipse(1, -1.6, 3, 1.5, 0, 0, TAU); ctx.fill();
    } else { // M1 helmet: round dome with a rim ring
      ctx.fillStyle = P.rim; ctx.beginPath(); ctx.arc(-0.4, 0, 7.4, 0, TAU); ctx.fill();
      ctx.fillStyle = P.helmet; ctx.beginPath(); ctx.arc(-0.4, 0, 5.9, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.beginPath(); ctx.ellipse(1, -1.7, 2.8, 1.5, 0, 0, TAU); ctx.fill();
      if (P === PAL.player) { ctx.fillStyle = P.accent; ctx.fillRect(-1.2, -1.2, 2.4, 2.4); }
    }
    ctx.restore();
  };

  /** A fallen soldier lying on the ground. */
  S.corpse = function (ctx, x, y, a, pal, scale, alpha) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.scale(scale || 1, scale || 1); ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(1, 2, 13, 8, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = pal.cloth2; ctx.beginPath(); ctx.ellipse(0, 0, 10, 6.5, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = pal.boots; ctx.fillRect(-14, -4, 5, 3); ctx.fillRect(-13, 1.5, 5, 3);
    ctx.fillStyle = pal.helmet; ctx.beginPath(); ctx.ellipse(11, -1, 4.8, 4.3, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#25282a'; ctx.fillRect(-2, 5, 14, 2.4);
    ctx.restore();
  };

  /** Small shape-coded marker drawn above a soldier. type: 'ally' | 'suspect' | 'alert' | 'officer'. */
  S.marker = function (ctx, x, y, type, t) {
    ctx.save(); ctx.translate(x, y - 22);
    ctx.lineJoin = 'round';
    if (type === 'ally') {
      ctx.fillStyle = '#f2ecd0'; ctx.strokeStyle = '#1b2014'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(-4.5, -4); ctx.lineTo(4.5, -4); ctx.lineTo(0, 3); ctx.closePath(); ctx.stroke(); ctx.fill();
    } else if (type === 'suspect' || type === 'alert') {
      const pulse = 1 + Math.sin(t * 12) * 0.08 * (type === 'alert' ? 1.6 : 0);
      ctx.scale(pulse, pulse);
      ctx.font = 'bold 17px "Arial Black", Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 3.5; ctx.strokeStyle = '#120f0a'; ctx.fillStyle = type === 'alert' ? '#ff5236' : '#f2b83a';
      const ch = type === 'alert' ? '!' : '?';
      ctx.strokeText(ch, 0, 0); ctx.fillText(ch, 0, 0);
    } else if (type === 'officer') {
      ctx.fillStyle = '#f2ecd0'; ctx.strokeStyle = '#1b2014'; ctx.lineWidth = 1.4; ctx.beginPath();
      for (let i = 0; i < 10; i++) { const r = i % 2 ? 2.6 : 6, a = -Math.PI / 2 + i * Math.PI / 5; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
      ctx.closePath(); ctx.stroke(); ctx.fill();
    }
    ctx.restore();
  };

  /** Pickups and interactive props. p: { type, x, y, hold, need, taken, weaponId } */
  S.prop = function (ctx, p, t) {
    ctx.save(); ctx.translate(p.x, p.y);
    const bob = Math.sin(t * 3 + p.x) * 1.2;
    ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.beginPath(); ctx.ellipse(1, 5, 11, 6, 0, 0, TAU); ctx.fill();
    switch (p.type) {
      case 'ammo':
        ctx.fillStyle = '#58623a'; ctx.fillRect(-9, -6 + bob, 18, 12); ctx.strokeStyle = '#2d341c'; ctx.lineWidth = 1.5; ctx.strokeRect(-9, -6 + bob, 18, 12);
        ctx.fillStyle = '#e0c85a'; for (let i = 0; i < 3; i++) ctx.fillRect(-5 + i * 4, -2 + bob, 2, 6); break;
      case 'med':
        ctx.fillStyle = '#e8e4d2'; ctx.fillRect(-9, -7 + bob, 18, 14); ctx.strokeStyle = '#8a8672'; ctx.lineWidth = 1.5; ctx.strokeRect(-9, -7 + bob, 18, 14);
        ctx.fillStyle = '#c0392b'; ctx.fillRect(-1.8, -5 + bob, 3.6, 10); ctx.fillRect(-5, -1.8 + bob, 10, 3.6); break;
      case 'armor':
        ctx.fillStyle = '#4a5560'; ctx.beginPath(); ctx.moveTo(-8, -7 + bob); ctx.lineTo(8, -7 + bob); ctx.lineTo(8, 2 + bob); ctx.lineTo(0, 9 + bob); ctx.lineTo(-8, 2 + bob); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#98a4ae'; ctx.lineWidth = 1.5; ctx.stroke(); break;
      case 'grenades':
        for (let i = -1; i <= 1; i += 2) { ctx.fillStyle = '#4c5a2a'; ctx.beginPath(); ctx.ellipse(i * 5, bob, 4.4, 5.6, 0, 0, TAU); ctx.fill(); ctx.fillStyle = '#9a9a8a'; ctx.fillRect(i * 5 - 1.5, -8 + bob, 3, 3); } break;
      case 'weapon':
        ctx.rotate(-0.4); ctx.scale(0.9, 0.9); S.weapon(ctx, p.shape || 'rifle'); break;
      case 'supply': {
        const open = p.taken;
        ctx.fillStyle = open ? '#5d4a2d' : '#6a7a3a'; ctx.fillRect(-12, -9, 24, 18); ctx.strokeStyle = '#2e3a16'; ctx.lineWidth = 2; ctx.strokeRect(-12, -9, 24, 18);
        ctx.fillStyle = open ? '#3a2e1c' : '#d8c25a'; ctx.fillRect(-9, -2, 18, 4); if (!open) { ctx.fillStyle = '#2e3a16'; ctx.fillRect(-2, -9, 4, 18); } break; }
      case 'intel':
        ctx.rotate(0.2); ctx.fillStyle = '#d8c8a0'; ctx.fillRect(-8, -6 + bob, 16, 12); ctx.strokeStyle = '#8a7a52'; ctx.strokeRect(-8, -6 + bob, 16, 12);
        ctx.fillStyle = '#c0392b'; ctx.fillRect(-6, -3 + bob, 12, 3); ctx.fillStyle = '#6a5a3a'; ctx.fillRect(-6, 2 + bob, 9, 1.6); break;
      case 'radio':
        ctx.fillStyle = '#3d4636'; ctx.fillRect(-12, -8, 24, 16); ctx.strokeStyle = '#1c2218'; ctx.lineWidth = 2; ctx.strokeRect(-12, -8, 24, 16);
        ctx.fillStyle = '#d8c25a'; ctx.beginPath(); ctx.arc(-5, 0, 4, 0, TAU); ctx.fill(); ctx.fillStyle = '#1c2218'; ctx.fillRect(2, -5, 7, 3); ctx.fillRect(2, 1, 7, 3);
        ctx.strokeStyle = '#cfcfc8'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(9, -8); ctx.lineTo(13, -18); ctx.stroke(); break;
      case 'comms':
        ctx.fillStyle = '#3a4350'; ctx.fillRect(-13, -9, 26, 18); ctx.strokeStyle = '#161b22'; ctx.lineWidth = 2; ctx.strokeRect(-13, -9, 26, 18);
        for (let i = 0; i < 3; i++) { ctx.fillStyle = (Math.floor(t * 3) + i) % 3 === 0 ? '#ff7a3a' : '#2a323c'; ctx.beginPath(); ctx.arc(-7 + i * 7, -3, 2.2, 0, TAU); ctx.fill(); }
        ctx.fillStyle = '#161b22'; ctx.fillRect(-9, 3, 18, 3); ctx.strokeStyle = '#cfcfc8'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(10, -9); ctx.lineTo(14, -20); ctx.stroke(); break;
      default:
        ctx.fillStyle = '#c8b878'; ctx.fillRect(-7, -7, 14, 14);
    }
    ctx.restore();
  };

  IF.Sprites = S;
})(window.IF = window.IF || {});
