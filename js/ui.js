/* IRON FRONT: WW2 — menu/screen layer (DOM). Every button is wired through one delegated handler using
 * data-action attributes, so there are no dead buttons. Screens: loading, main menu, campaign, briefing
 * (with weapon selection), settings (+ key rebinding), pause, mission result, plus a modal for help/confirm. */
(function (IF) {
  'use strict';
  const U = IF.U, $ = U.$;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pct = (v) => Math.round(v * 100) + '%';

  const SCHEMA = [
    { h: 'Audio' },
    { k: 'master', l: 'Master volume', t: 'range', min: 0, max: 1, step: 0.05, f: pct },
    { k: 'music', l: 'Music volume', t: 'range', min: 0, max: 1, step: 0.05, f: pct },
    { k: 'sfx', l: 'Sound effects volume', t: 'range', min: 0, max: 1, step: 0.05, f: pct },
    { h: 'Display' },
    { k: 'graphics', l: 'Graphics quality', t: 'select', o: [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']] },
    { k: 'particles', l: 'Particle quality', t: 'select', o: [['off', 'Off'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']] },
    { k: 'shake', l: 'Screen shake', t: 'range', min: 0, max: 1.5, step: 0.1, f: pct },
    { k: 'reducedFx', l: 'Reduced visual effects', t: 'toggle' },
    { k: 'fullscreen', l: 'Fullscreen', t: 'button' },
    { k: 'fpsCounter', l: 'Show FPS counter', t: 'toggle' },
    { h: 'Platform and controls' },
    { k: 'platform', l: 'Platform mode', t: 'select', o: [['auto', 'Auto-detect'], ['desktop', 'Desktop: keyboard and mouse'], ['mobile', 'Mobile: touch controls']] },
    { k: 'ctrlSens', l: 'Control sensitivity (turn speed)', t: 'range', min: 0.4, max: 2, step: 0.1, f: (v) => v.toFixed(1) + 'x' },
    { k: 'mouseSens', l: 'Mouse sensitivity (aim reach)', t: 'range', min: 0.4, max: 2, step: 0.1, f: (v) => v.toFixed(1) + 'x' },
    { k: 'joySens', l: 'Mobile joystick sensitivity', t: 'range', min: 0.4, max: 2, step: 0.1, f: (v) => v.toFixed(1) + 'x' },
    { k: 'aimAssist', l: 'Aim assist (mobile)', t: 'toggle' },
    { k: 'autoFire', l: 'Auto-fire when aiming at an enemy', t: 'toggle' },
    { h: 'Interface' },
    { k: 'dmgIndicators', l: 'Show damage direction indicators', t: 'toggle' },
    { k: 'minimap', l: 'Show minimap', t: 'toggle' },
    { k: 'markers', l: 'Shape markers over soldiers', t: 'toggle' },
    { k: 'language', l: 'Language', t: 'select', o: [['en', 'English (more languages planned)']] }
  ];
  const ACTIONS = [['up', 'Move up'], ['down', 'Move down'], ['left', 'Move left'], ['right', 'Move right'], ['sprint', 'Sprint'], ['crouch', 'Crouch (toggle)'], ['roll', 'Dodge roll'],
    ['reload', 'Reload'], ['switch', 'Next weapon'], ['slot1', 'Weapon slot 1'], ['slot2', 'Weapon slot 2'], ['slot3', 'Weapon slot 3'], ['grenade', 'Grenade (hold to aim)'],
    ['interact', 'Interact (hold)'], ['melee', 'Knife / takedown'], ['heal', 'Use medkit'], ['command', 'Squad command'], ['minimap', 'Toggle minimap'], ['pause', 'Pause']];
  const SCREENS = ['loading', 'menu', 'campaign', 'briefing', 'settings', 'pause', 'end'];

  const UI = {
    current: 'loading', settingsReturn: 'menu', selected: 1, pick: { primary: 'garand', support: 'none' }, installEvt: null, _confirm: null,

    init() {
      document.body.addEventListener('click', (e) => {
        const b = e.target.closest('[data-action]');
        if (!b || b.disabled) return;
        IF.Audio.unlock(); IF.Audio.play('ui');
        UI.act(b.dataset.action, b);
      });
      document.body.addEventListener('mouseover', (e) => { const b = e.target.closest('.btn:not(.locked)'); if (b && b !== UI._hov) { UI._hov = b; IF.Audio.play('hover'); } });
      UI.buildSettings();
      UI.refreshInstall();
    },
    show(id) {
      UI.current = id;
      SCREENS.forEach((s) => { const el = $('s-' + s); if (el) el.classList.toggle('active', s === id); });
      if (id === 'menu') UI.renderMenu();
      if (id === 'campaign') UI.renderCampaign();
      if (id === 'settings') { UI.syncSettings(); UI.renderKeys(); }
    },
    hideAll() { UI.current = null; SCREENS.forEach((s) => { const el = $('s-' + s); if (el) el.classList.remove('active'); }); },
    onState(s) {
      if (s === 'playing') UI.hideAll();
      else if (s === 'menu') UI.show('menu');
      else if (s === 'paused') UI.show('pause');
    },
    setLoading(f, text) { const b = $('loadbar'); if (b) b.style.width = Math.round(f * 100) + '%'; if (text) $('loadtext').textContent = text; },
    setRotate(show) { $('rotate').classList.toggle('hidden', !show); },

    // ------------------------------------------------------------ actions
    act(a, el) {
      const G = IF.Game;
      switch (a) {
        case 'menu-continue': { const p = IF.Save.data.progress; let id = 1; for (let i = 1; i <= p.unlocked; i++) { if (!p.completed[i]) { id = i; break; } id = i; } UI.openBriefing(id); break; }
        case 'menu-campaign': UI.show('campaign'); break;
        case 'menu-settings': UI.settingsReturn = 'menu'; UI.show('settings'); break;
        case 'menu-help': UI.helpModal(); break;
        case 'menu-install': UI.installModal(); break;
        case 'back-menu': UI.show('menu'); break;
        case 'mission-pick': UI.openBriefing(Number(el.dataset.id)); break;
        case 'pick-primary': UI.pick.primary = el.dataset.id; UI.renderBriefing(); break;
        case 'pick-support': UI.pick.support = el.dataset.id; UI.renderBriefing(); break;
        case 'deploy': G.startMission(UI.selected, { primary: UI.pick.primary, support: UI.pick.support }); break;
        case 'briefing-back': UI.show('campaign'); break;
        case 'pause-resume': G.resume(); break;
        case 'pause-restart': G.restart(); break;
        case 'pause-settings': UI.settingsReturn = 'pause'; UI.show('settings'); break;
        case 'pause-menu': UI.confirm('Leave this mission? Progress in the mission will be lost.', 'Return to menu', () => G.quitToMenu()); break;
        case 'settings-back': UI.show(UI.settingsReturn); break;
        case 'fullscreen': UI.toggleFullscreen(); break;
        case 'reset-controls': IF.Save.resetBindings(); IF.Input.reset(); UI.renderKeys(); break;
        case 'reset-progress': UI.confirm('Erase all campaign progress and unlocks? Settings are kept.', 'Reset progress', () => { IF.Save.resetProgress(); UI.renderCampaign(); UI.renderMenu(); UI.flash('Progress reset'); }); break;
        case 'end-next': UI.openBriefing(Math.min(6, G.selected + 1)); break;
        case 'end-retry': G.restart(); break;
        case 'end-campaign': G.quitToMenu(); UI.show('campaign'); break;
        case 'end-menu': G.quitToMenu(); break;
        case 'modal-close': UI.closeModal(); break;
        case 'modal-confirm': { const f = UI._confirm; UI.closeModal(); if (f) f(); break; }
        case 'install-now': UI.doInstall(); break;
        case 'rotate-anyway': G.forcePortrait = true; UI.setRotate(false); break;
        case 'reload-update': if (UI._updateCb) UI._updateCb(); break;
        case 'dismiss-toast': $('toast').classList.add('hidden'); break;
        default: break;
      }
    },

    // ------------------------------------------------------------ menu / campaign
    renderMenu() {
      const p = IF.Save.data.progress, done = Object.keys(p.completed).length;
      let id = 1; for (let i = 1; i <= p.unlocked; i++) { if (!p.completed[i]) { id = i; break; } id = i; }
      const def = IF.Missions.LIST[id - 1];
      $('continueLabel').textContent = done === 0 ? 'Start campaign' : (done >= 6 ? 'Replay: ' + def.title : 'Continue: Mission ' + id);
      $('menuProgress').textContent = done + ' of 6 missions completed';
    },
    renderCampaign() {
      const p = IF.Save.data.progress;
      $('missionList').innerHTML = IF.Missions.LIST.map((m) => {
        const open = IF.Save.isUnlocked(m.id), c = p.completed[m.id];
        const status = !open ? 'Locked: finish mission ' + (m.id - 1) : (c ? 'Rank ' + c.rank + '  |  Best ' + c.score + '  |  ' + U.fmtTime(c.time) : 'Ready to deploy');
        return '<button class="card ' + (open ? '' : 'locked') + (c ? ' done' : '') + '" ' + (open ? 'data-action="mission-pick" data-id="' + m.id + '"' : 'disabled') + '>' +
          '<span class="num">' + m.id + '</span><span class="ct"><strong>' + esc(m.title) + '</strong><em>' + esc(m.place) + '</em><span class="st">' + esc(status) + '</span></span>' +
          (c ? '<span class="stamp">' + c.rank + '</span>' : '') + '</button>';
      }).join('');
    },

    // ------------------------------------------------------------ briefing & loadout
    objectivesFor(def) {
      if (!def._objText) {
        const nop = new Proxy({}, { get: () => () => undefined });
        try { def._objText = (def.build(nop).objectives || []).map((o) => ({ t: o.text, opt: !!o.optional })); } catch (e) { def._objText = []; }
      }
      return def._objText;
    },
    openBriefing(id) {
      UI.selected = id;
      const def = IF.Missions.LIST[id - 1];
      const prim = def.loadout.primary.filter((w) => IF.Save.hasWeapon(w)), sup = def.loadout.support.filter((w) => w === 'none' || IF.Save.hasWeapon(w));
      if (!prim.includes(UI.pick.primary)) UI.pick.primary = prim[0];
      if (!sup.includes(UI.pick.support)) UI.pick.support = sup[0];
      UI.show('briefing'); UI.renderBriefing();
    },
    renderBriefing() {
      const def = IF.Missions.LIST[UI.selected - 1], D = IF.Weapons.DEFS, S = IF.Save;
      const opt = (id, action, cur) => {
        if (id === 'none') return '<button class="opt ' + (cur === id ? 'sel' : '') + '" data-action="' + action + '" data-id="none">None</button>';
        const have = S.hasWeapon(id);
        return '<button class="opt ' + (cur === id ? 'sel' : '') + (have ? '' : ' locked') + '" ' + (have ? 'data-action="' + action + '" data-id="' + id + '"' : 'disabled') + '>' + esc(D[id].name) + (have ? '' : ' (' + IF.Weapons.UNLOCK_BY[id].toLowerCase() + ')') + '</button>';
      };
      const w = D[UI.pick.primary], s2 = UI.pick.support !== 'none' ? D[UI.pick.support] : null;
      const info = (c) => '<div class="wi"><strong>' + esc(c.name) + '</strong> <em>' + esc(c.cat) + '</em><p>' + esc(c.desc) + '</p><span>Damage ' + c.dmg + '  |  Magazine ' + c.mag + '  |  ' + (c.bolt ? 'Bolt-action' : c.auto ? 'Automatic' : 'Semi-auto') + '  |  Range ' + Math.round(c.range / 32) + ' tiles</span></div>';
      $('brief').innerHTML =
        '<div class="bcol"><h2>Mission ' + def.id + ': ' + esc(def.title) + '</h2><p class="meta">' + esc(def.place) + ', ' + esc(def.date) + '</p>' +
        '<p class="body">' + esc(def.briefing) + '</p><h3>Objectives</h3><ul class="objs">' + UI.objectivesFor(def).map((o) => '<li class="' + (o.opt ? 'optional' : '') + '">' + esc(o.t) + (o.opt ? ' (optional)' : '') + '</li>').join('') + '</ul>' +
        '<p class="meta">Par time ' + U.fmtTime(def.par) + '  |  Reward: ' + esc(def.reward.text) + (def.night ? '  |  Night mission' : '') + '</p></div>' +
        '<div class="bcol"><h3>Primary weapon</h3><div class="opts">' + def.loadout.primary.map((id) => opt(id, 'pick-primary', UI.pick.primary)).join('') + '</div>' + info(w) +
        '<h3>Support weapon (slot 3)</h3><div class="opts">' + def.loadout.support.map((id) => opt(id, 'pick-support', UI.pick.support)).join('') + '</div>' + (s2 ? info(s2) : '<div class="wi"><p>Travel light. You keep your M1911' + (def.loadout.sidearmSup ? ' (suppressed)' : '') + ' and ' + def.loadout.grenades + ' grenades.</p></div>') +
        '<p class="meta">Starting kit: M1911 sidearm, ' + def.loadout.grenades + ' grenades, ' + def.loadout.meds + ' medkit' + (def.loadout.meds > 1 ? 's' : '') + '.</p></div>';
    },

    // ------------------------------------------------------------ settings
    buildSettings() {
      const body = $('settingsBody'); body.innerHTML = '';
      SCHEMA.forEach((r) => {
        if (r.h) { const h = document.createElement('h3'); h.textContent = r.h; body.appendChild(h); return; }
        const row = document.createElement('label'); row.className = 'srow'; row.dataset.key = r.k;
        const name = document.createElement('span'); name.className = 'sl'; name.textContent = r.l; row.appendChild(name);
        let ctl;
        if (r.t === 'range') {
          ctl = document.createElement('input'); ctl.type = 'range'; ctl.min = r.min; ctl.max = r.max; ctl.step = r.step;
          const val = document.createElement('span'); val.className = 'sv'; val.dataset.val = r.k;
          ctl.addEventListener('input', () => { IF.Save.data.settings[r.k] = Number(ctl.value); val.textContent = r.f(Number(ctl.value)); UI.applySetting(r.k); });
          row.appendChild(ctl); row.appendChild(val);
        } else if (r.t === 'select') {
          ctl = document.createElement('select');
          r.o.forEach((o) => { const op = document.createElement('option'); op.value = o[0]; op.textContent = o[1]; ctl.appendChild(op); });
          ctl.addEventListener('change', () => { IF.Save.data.settings[r.k] = ctl.value; UI.applySetting(r.k); });
          row.appendChild(ctl);
        } else if (r.t === 'toggle') {
          ctl = document.createElement('input'); ctl.type = 'checkbox'; ctl.className = 'tg';
          ctl.addEventListener('change', () => { IF.Save.data.settings[r.k] = ctl.checked; UI.applySetting(r.k); });
          row.appendChild(ctl);
        } else { // fullscreen button
          ctl = document.createElement('button'); ctl.type = 'button'; ctl.className = 'btn small'; ctl.dataset.action = 'fullscreen'; ctl.id = 'fsBtn'; row.appendChild(ctl);
        }
        ctl.dataset.ctl = r.k; ctl.id = ctl.id || 'ctl-' + r.k;
        body.appendChild(row);
      });
    },
    syncSettings() {
      const S = IF.Save.data.settings;
      SCHEMA.forEach((r) => {
        if (!r.k || r.t === 'button') return;
        const c = document.querySelector('[data-ctl="' + r.k + '"]'); if (!c) return;
        if (r.t === 'toggle') c.checked = !!S[r.k]; else c.value = S[r.k];
        if (r.t === 'range') { const v = document.querySelector('[data-val="' + r.k + '"]'); if (v) v.textContent = r.f(S[r.k]); }
      });
      const fs = $('fsBtn'); if (fs) fs.textContent = document.fullscreenElement ? 'Exit fullscreen' : 'Enter fullscreen';
    },
    applySetting(k) {
      IF.Save.save();
      if (['master', 'music', 'sfx'].includes(k)) IF.Audio.applyVolumes();
      else if (k === 'platform') IF.Platform.apply();
      else if (['graphics', 'particles', 'reducedFx', 'shake'].includes(k)) IF.Game.applyQuality();
    },
    renderKeys() {
      const b = IF.Save.data.bindings;
      $('keysBody').innerHTML = ACTIONS.map((a) => '<div class="krow"><span>' + a[1] + '</span><button class="kbtn" type="button" data-key="' + a[0] + '">' + esc(b[a[0]].map((c) => IF.Input.keyLabel(c)).join(' / ')) + '</button></div>').join('') +
        '<p class="meta">Mouse: left button fires, right button focuses your aim. Click a key, then press the new key (Esc cancels).</p>';
      $('keysBody').querySelectorAll('.kbtn').forEach((btn) => btn.addEventListener('click', () => {
        btn.textContent = 'Press a key...'; btn.classList.add('wait');
        IF.Input.beginRebind(btn.dataset.key, () => UI.renderKeys());
      }));
    },
    toggleFullscreen() {
      try {
        const el = document.documentElement;
        if (!document.fullscreenElement && !document.webkitFullscreenElement) {
          const f = el.requestFullscreen || el.webkitRequestFullscreen;
          if (f) { const r = f.call(el); if (r && r.catch) r.catch(() => UI.flash('Fullscreen is not available here')); } else UI.flash('Fullscreen is not supported on this device. Install the app for a full-screen window.');
        } else (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      } catch (e) { UI.flash('Fullscreen is not available here'); }
      setTimeout(UI.syncSettings, 250);
    },

    // ------------------------------------------------------------ mission end
    showEnd(world, res) {
      const won = world.ended.result === 'won', id = IF.Game.selected, def = world.def;
      let h = '<div class="endhead ' + (won ? 'won' : 'lost') + '"><h1>' + (won ? 'Mission complete' : 'Mission failed') + '</h1><p>' + esc(world.ended.reason) + '</p></div>';
      if (won) {
        h += '<div class="stats"><div><b>' + U.fmtTime(res.time) + '</b><span>Time</span></div><div><b>' + res.kills + '</b><span>Enemies down</span></div><div><b>' + res.acc + '%</b><span>Accuracy</span></div><div><b>' + res.score + '</b><span>Score</span></div></div>' +
          '<div class="rank"><span>Rank</span><b>' + res.rank + '</b></div><p class="meta">' + (world.stats.alarm ? 'Alarm was raised.' : 'Stealth bonus earned: no alarm raised.') + '  Reward: ' + esc(def.reward.text) + '.</p>' +
          (id === 6 ? '<p class="body">Eisenwall has fallen and the road to the Rhine is open. Campaign complete.</p>' : '');
      } else h += '<p class="body">Regroup, change your loadout and try a different approach. Crouching and flanking beat a head-on rush.</p>';
      h += '<div class="btnrow">' + (won && id < 6 ? '<button class="btn primary" data-action="end-next">Next mission</button>' : '') + '<button class="btn ' + (won ? '' : 'primary') + '" data-action="end-retry">' + (won ? 'Replay mission' : 'Retry mission') + '</button><button class="btn" data-action="end-campaign">Campaign</button><button class="btn" data-action="end-menu">Main menu</button></div>';
      $('endBody').innerHTML = h;
      UI.show('end');
    },

    // ------------------------------------------------------------ modals / toast
    modal(html, buttons) {
      $('modalBox').innerHTML = html + '<div class="btnrow">' + buttons.map((b) => '<button class="btn ' + (b.primary ? 'primary' : '') + '" data-action="' + b.action + '">' + esc(b.label) + '</button>').join('') + '</div>';
      $('modal').classList.add('open');
    },
    closeModal() { $('modal').classList.remove('open'); },
    confirm(text, label, cb) { UI._confirm = cb; UI.modal('<h2>Are you sure?</h2><p class="body">' + esc(text) + '</p>', [{ label: 'Cancel', action: 'modal-close' }, { label: label, action: 'modal-confirm', primary: true }]); },
    helpModal() {
      const K = (a) => esc(IF.Input.actionKey(a));
      UI.modal('<h2>How to play</h2><div class="help"><div><h3>Keyboard and mouse</h3><p><b>' + K('up') + K('left') + K('down') + K('right') + '</b> move &nbsp; <b>Mouse</b> aim &nbsp; <b>Left click</b> fire &nbsp; <b>Right click</b> focus aim</p>' +
        '<p><b>' + K('reload') + '</b> reload &nbsp; <b>' + K('switch') + '</b> / <b>1 2 3</b> weapons &nbsp; <b>' + K('grenade') + '</b> hold to aim, release to throw</p>' +
        '<p><b>' + K('sprint') + '</b> sprint &nbsp; <b>' + K('crouch') + '</b> crouch &nbsp; <b>' + K('roll') + '</b> roll &nbsp; <b>' + K('interact') + '</b> interact (hold) &nbsp; <b>' + K('melee') + '</b> knife &nbsp; <b>' + K('heal') + '</b> medkit</p>' +
        '<p><b>' + K('command') + '</b> squad command &nbsp; <b>' + K('minimap') + '</b> minimap &nbsp; <b>' + K('pause') + '</b> pause</p></div>' +
        '<div><h3>Touch</h3><p>Left stick moves, right stick aims (with auto-fire on, push it to shoot). Buttons: FIRE, RELOAD, GRENADE (hold to aim), SWAP, SPRINT, CROUCH, USE, MED, ROLL, KNIFE, SQUAD.</p><h3>Tactics</h3>' +
        '<p>Crouch and move slowly to stay unseen. Enemies investigate gunfire and searched positions, so break line of sight and reposition. Knife an unaware soldier from behind for a silent takedown. Low cover (sandbags, crates) blocks fire from a distance; stay behind it.</p></div></div>',
      [{ label: 'Close', action: 'modal-close', primary: true }]);
    },
    installModal() {
      const can = !!UI.installEvt;
      UI.modal('<h2>Install the game</h2><p class="body">Iron Front is a Progressive Web App. Installing it gives you a full-screen window or home-screen icon and lets you play offline after the first load. It is not a native EXE or APK; it runs in your browser engine.</p>' +
        '<p class="body"><b>Windows / desktop:</b> in Chrome or Edge use the install icon in the address bar (or the browser menu: Install app). It opens in its own window.<br><b>Android:</b> browser menu, Install app or Add to Home screen.<br><b>iOS:</b> Share button, Add to Home Screen.</p>' +
        (can ? '' : '<p class="meta">If no install option appears, the game must be served over HTTPS (GitHub Pages is) and may already be installed.</p>'),
      (can ? [{ label: 'Install now', action: 'install-now', primary: true }] : []).concat([{ label: 'Close', action: 'modal-close' }]));
    },
    refreshInstall() {
      const standalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone;
      const b = $('btn-install'); if (b) b.style.display = standalone ? 'none' : '';
    },
    doInstall() {
      const e = UI.installEvt; if (!e) return;
      UI.closeModal(); e.prompt(); e.userChoice.then(() => { UI.installEvt = null; UI.refreshInstall(); }).catch(() => {});
    },
    flash(msg) { const t = $('toast'); t.innerHTML = '<span>' + esc(msg) + '</span>'; t.classList.remove('hidden'); clearTimeout(UI._ft); UI._ft = setTimeout(() => t.classList.add('hidden'), 3200); },
    updateToast(cb) {
      UI._updateCb = cb; const t = $('toast');
      t.innerHTML = '<span>A new version is ready.</span><button class="btn small primary" data-action="reload-update">Update now</button><button class="btn small" data-action="dismiss-toast">Later</button>';
      t.classList.remove('hidden');
    }
  };

  IF.UI = UI;
})(window.IF = window.IF || {});
