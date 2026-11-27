/* IRON FRONT: WW2 — weapon definitions. Every weapon is fully data-driven and each one behaves differently:
 * rate = shots per second (or bolt cycle for the Springfield), spread/recoil in degrees, speed in px/s,
 * range in px, noise = radius (px) within which enemies can hear a shot, moveMul = movement speed multiplier. */
(function (IF) {
  'use strict';

  const DEFS = {
    garand: {
      id: 'garand', name: 'M1 Garand', cat: 'Semi-auto rifle', slot: 0, dmg: 38, rate: 3.4, mag: 8, reserve: 56, reserveMax: 88,
      reload: 2.3, speed: 1000, spread: 1.0, recoil: 1.9, maxBloom: 4, moveSpread: 2.2, range: 640, auto: false,
      moveMul: 1, sound: 'garand', shape: 'rifle', kick: 3.5, shake: 0.1, noise: 720, flash: 1.1, desc: 'Accurate, hard-hitting, 8-round en-bloc clip.'
    },
    thompson: {
      id: 'thompson', name: 'Thompson M1928', cat: 'Submachine gun', slot: 0, dmg: 19, rate: 11, mag: 30, reserve: 120, reserveMax: 180,
      reload: 2.5, speed: 820, spread: 3.2, recoil: 1.5, maxBloom: 8, moveSpread: 2.4, range: 400, auto: true,
      moveMul: 0.98, sound: 'thompson', shape: 'smg', kick: 2.2, shake: 0.06, noise: 620, flash: 0.9, desc: 'Fast fire rate, strong recoil. Best at close range.'
    },
    bar: {
      id: 'bar', name: 'M1918 BAR', cat: 'Automatic rifle', slot: 2, dmg: 31, rate: 8, mag: 20, reserve: 100, reserveMax: 140,
      reload: 3.1, speed: 960, spread: 2.0, recoil: 2.1, maxBloom: 7, moveSpread: 3.2, range: 580, auto: true,
      moveMul: 0.84, sound: 'bar', shape: 'lmg', kick: 3.4, shake: 0.12, noise: 760, flash: 1.2, desc: 'Heavy and powerful. Slows you down while equipped.'
    },
    m1911: {
      id: 'm1911', name: 'M1911 Pistol', cat: 'Sidearm', slot: 1, dmg: 25, rate: 5, mag: 7, reserve: 42, reserveMax: 56,
      reload: 1.4, speed: 780, spread: 2.0, recoil: 2.8, maxBloom: 5, moveSpread: 1.5, range: 340, auto: false,
      moveMul: 1.05, sound: 'pistol', shape: 'pistol', kick: 2.5, shake: 0.05, noise: 520, flash: 0.7, switchTime: 0.2, desc: 'Fast to draw. Can be suppressed on stealth missions.'
    },
    springfield: {
      id: 'springfield', name: 'M1903 Springfield', cat: 'Bolt-action sniper', slot: 2, dmg: 100, rate: 0.95, mag: 5, reserve: 25, reserveMax: 35,
      reload: 3.2, speed: 1500, spread: 0.2, recoil: 5, maxBloom: 3, moveSpread: 4.5, range: 1100, auto: false, bolt: true,
      moveMul: 0.9, sound: 'sniper', shape: 'sniper', kick: 6, shake: 0.25, noise: 950, flash: 1.5, desc: 'One shot, one kill. Slow bolt, extreme accuracy.'
    },
    m3: {
      id: 'm3', name: 'M3 Grease Gun', cat: 'Compact SMG', slot: 0, dmg: 21, rate: 7.2, mag: 32, reserve: 128, reserveMax: 192,
      reload: 2.6, speed: 760, spread: 3.4, recoil: 1.1, maxBloom: 6, moveSpread: 1.2, range: 360, auto: true,
      moveMul: 1.02, sound: 'grease', shape: 'greasegun', kick: 1.8, shake: 0.05, noise: 520, flash: 0.8, desc: 'Compact and steady. Little penalty for moving.'
    }
  };
  const GRENADE = { name: 'Mk II Fragmentation Grenade', dmg: 150, radius: 118, fuse: 2.2, maxCarry: 6, minThrow: 70, maxThrow: 380 };
  /** Weapons unlocked through campaign rewards (everything else is available from the start). */
  const UNLOCK_BY = { m3: 'Complete Mission 1', springfield: 'Complete Mission 2', bar: 'Complete Mission 3' };

  /** Runtime state for one carried weapon. */
  function create(id, sup) {
    const c = DEFS[id];
    return { id, cfg: c, ammo: c.mag, reserve: c.reserve, sup: !!sup };
  }

  IF.Weapons = { DEFS, GRENADE, UNLOCK_BY, create };
})(window.IF = window.IF || {});
