/* IRON FRONT: WW2 — persistent save data (settings, key bindings, campaign progress).
 * Everything lives in localStorage. Missing, corrupted or hand-edited data falls back to defaults. */
(function (IF) {
  'use strict';
  const KEY = 'ironfront-ww2-save-v1';

  const DEF_SETTINGS = {
    master: 0.8, music: 0.45, sfx: 0.9,
    graphics: 'high', particles: 'high', shake: 1, reducedFx: false,
    platform: 'auto', ctrlSens: 1, mouseSens: 1, joySens: 1,
    aimAssist: true, autoFire: false, dmgIndicators: true, minimap: true, markers: true,
    language: 'en', fpsCounter: false
  };
  const DEF_BIND = {
    up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
    reload: ['KeyR'], switch: ['KeyQ'], slot1: ['Digit1'], slot2: ['Digit2'], slot3: ['Digit3'],
    grenade: ['KeyG'], sprint: ['ShiftLeft', 'ShiftRight'], crouch: ['KeyC'], interact: ['KeyE'],
    melee: ['KeyF'], minimap: ['KeyM'], pause: ['Escape', 'KeyP'], roll: ['Space'], heal: ['KeyH'], command: ['KeyV']
  };
  const DEF_PROGRESS = { unlocked: 1, completed: {}, unlocks: [], seenMobileDefaults: false };

  const clone = (o) => JSON.parse(JSON.stringify(o));

  /** Build a fully-valid data object from untrusted input. */
  function sanitize(src) {
    const out = { settings: clone(DEF_SETTINGS), bindings: clone(DEF_BIND), progress: clone(DEF_PROGRESS) };
    if (!src || typeof src !== 'object') return out;
    const s = src.settings;
    if (s && typeof s === 'object') {
      for (const k in DEF_SETTINGS) if (typeof s[k] === typeof DEF_SETTINGS[k]) out.settings[k] = s[k];
      const num = (k, lo, hi) => { out.settings[k] = Math.min(hi, Math.max(lo, Number(out.settings[k]) || 0)); };
      ['master', 'music', 'sfx'].forEach((k) => num(k, 0, 1));
      num('shake', 0, 1.5); num('ctrlSens', 0.4, 2); num('mouseSens', 0.4, 2); num('joySens', 0.4, 2);
      if (!['low', 'medium', 'high'].includes(out.settings.graphics)) out.settings.graphics = 'high';
      if (!['off', 'low', 'medium', 'high'].includes(out.settings.particles)) out.settings.particles = 'high';
      if (!['auto', 'desktop', 'mobile'].includes(out.settings.platform)) out.settings.platform = 'auto';
    }
    const b = src.bindings;
    if (b && typeof b === 'object') {
      for (const k in DEF_BIND) {
        if (Array.isArray(b[k]) && b[k].length && b[k].every((c) => typeof c === 'string' && c.length < 24)) out.bindings[k] = b[k].slice(0, 3);
      }
    }
    const p = src.progress;
    if (p && typeof p === 'object') {
      if (Number.isFinite(p.unlocked)) out.progress.unlocked = Math.min(6, Math.max(1, p.unlocked | 0));
      if (Array.isArray(p.unlocks)) out.progress.unlocks = p.unlocks.filter((u) => typeof u === 'string').slice(0, 20);
      out.progress.seenMobileDefaults = !!p.seenMobileDefaults;
      if (p.completed && typeof p.completed === 'object') {
        for (let id = 1; id <= 6; id++) {
          const c = p.completed[id];
          if (c && typeof c === 'object' && Number.isFinite(c.score)) {
            out.progress.completed[id] = {
              score: c.score | 0, time: Number(c.time) || 0, kills: c.kills | 0,
              rank: ['S', 'A', 'B', 'C'].includes(c.rank) ? c.rank : 'C'
            };
          }
        }
      }
    }
    return out;
  }

  const Save = {
    data: null, _t: 0, DEF_BIND, DEF_SETTINGS,
    load() {
      let raw = null;
      try { raw = JSON.parse(localStorage.getItem(KEY)); } catch (e) { raw = null; }
      this.data = sanitize(raw);
      return this.data;
    },
    /** Debounced save. */
    save() { clearTimeout(this._t); this._t = setTimeout(() => this.flush(), 150); },
    flush() {
      try { localStorage.setItem(KEY, JSON.stringify(this.data)); return true; } catch (e) { return false; }
    },
    resetProgress() { this.data.progress = clone(DEF_PROGRESS); this.flush(); },
    resetBindings() { this.data.bindings = clone(DEF_BIND); this.flush(); },
    isUnlocked(id) { return id <= this.data.progress.unlocked; },
    hasWeapon(id) { return ['garand', 'thompson', 'm1911'].includes(id) || this.data.progress.unlocks.includes(id); },
    completeMission(id, res) {
      const p = this.data.progress, prev = p.completed[id];
      if (!prev || res.score > prev.score) p.completed[id] = { score: res.score, time: res.time, rank: res.rank, kills: res.kills };
      if (id + 1 > p.unlocked) p.unlocked = Math.min(6, id + 1);
      if (res.unlock && !p.unlocks.includes(res.unlock)) p.unlocks.push(res.unlock);
      this.flush();
    }
  };
  IF.Save = Save;
})(window.IF = window.IF || {});
