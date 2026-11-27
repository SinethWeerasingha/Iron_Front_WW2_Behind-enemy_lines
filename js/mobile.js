/* IRON FRONT: WW2 — Platform Mode + touch controls.
 * Platform.mode is 'desktop' or 'mobile' (resolved from the Auto/Desktop/Mobile setting). It switches
 * the control scheme, HUD scale and effect budget live, with no restart and the same gameplay engine. */
(function (IF) {
  'use strict';
  const U = IF.U;

  const Platform = {
    mode: 'desktop',
    detect() {
      let coarse = false;
      try { coarse = window.matchMedia('(pointer: coarse)').matches; } catch (e) { /* old browser */ }
      const touch = (navigator.maxTouchPoints || 0) > 0 || 'ontouchstart' in window;
      const small = Math.min(screen.width || 9999, screen.height || 9999) < 820;
      return (coarse && touch) || (touch && small) ? 'mobile' : 'desktop';
    },
    /** Re-evaluate the setting and reconfigure input/HUD/quality. Safe to call at any time. */
    apply() {
      const S = IF.Save.data.settings, P = IF.Save.data.progress;
      const m = S.platform === 'auto' ? Platform.detect() : S.platform;
      // first launch on a phone: choose lighter defaults once, player can change them afterwards
      if (!P.seenMobileDefaults && S.platform === 'auto') {
        P.seenMobileDefaults = true;
        if (m === 'mobile') { S.graphics = 'medium'; S.particles = 'medium'; S.autoFire = true; }
        IF.Save.save();
      }
      Platform.mode = m;
      document.body.dataset.platform = m;
      IF.Input.reset();
      Platform.refresh();
      if (IF.Game && IF.Game.onPlatformChange) IF.Game.onPlatformChange();
    },
    /** Show touch controls only while a mission is on screen in mobile mode. */
    refresh() {
      const g = IF.Game;
      const live = g && (g.state === 'playing' || g.state === 'paused');
      Mobile.setVisible(Platform.mode === 'mobile' && !!live && g.state === 'playing');
      const hasAllies = g && g.world && g.world.allies.length > 0;
      const cmd = document.getElementById('b-command');
      if (cmd) cmd.style.display = hasAllies ? '' : 'none';
    }
  };

  const Mobile = {
    root: null, built: false,
    build() {
      if (this.built) return;
      this.built = true;
      const root = this.root = document.createElement('div');
      root.id = 'touch'; root.className = 'hidden';
      document.body.appendChild(root);
      const I = IF.Input;
      const mk = (cls, id, parent) => { const d = document.createElement('div'); d.className = cls; if (id) d.id = id; (parent || root).appendChild(d); return d; };

      // --- floating virtual sticks ---
      const makeStick = (zoneId, uiId, target, isAim) => {
        const zone = mk('zone', zoneId), ui = mk('stick', uiId), knob = mk('knob', null, ui);
        let pid = null, ox = 0, oy = 0;
        const R = () => Math.max(44, Math.min(window.innerWidth, window.innerHeight) * 0.11);
        const setKnob = (dx, dy) => { knob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)'; };
        zone.addEventListener('pointerdown', (e) => {
          if (pid !== null) return;
          e.preventDefault(); pid = e.pointerId;
          try { zone.setPointerCapture(pid); } catch (err) { /* synthetic pointers cannot be captured */ }
          ox = e.clientX; oy = e.clientY;
          ui.style.left = ox + 'px'; ui.style.top = oy + 'px'; ui.classList.add('on'); setKnob(0, 0);
          if (isAim) target.active = true;
        });
        zone.addEventListener('pointermove', (e) => {
          if (e.pointerId !== pid) return;
          const r = R(), gain = IF.Save.data.settings.joySens;
          let dx = e.clientX - ox, dy = e.clientY - oy;
          const len = Math.hypot(dx, dy);
          if (len > r) { dx = dx / len * r; dy = dy / len * r; }
          setKnob(dx, dy);
          let nx = dx / r * gain, ny = dy / r * gain;
          const m = Math.hypot(nx, ny);
          if (m > 1) { nx /= m; ny /= m; }
          const dead = 0.12;
          target.x = m < dead ? 0 : nx; target.y = m < dead ? 0 : ny; target.mag = m < dead ? 0 : Math.min(1, m);
          if (isAim && target.mag > 0.2) I.lastAimAt = performance.now();
        });
        const end = (e) => {
          if (e.pointerId !== pid) return;
          pid = null; ui.classList.remove('on'); target.x = target.y = target.mag = 0;
          if (isAim) target.active = false;
        };
        zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end);
      };
      makeStick('zoneL', 'stickL', I.stickL, false);
      makeStick('zoneR', 'stickR', I.stickR, true);

      // --- buttons: [id, label, action, hold?] ---
      const buttons = [
        ['b-fire', 'FIRE', 'fire', true], ['b-reload', 'RELOAD', 'reload', false], ['b-grenade', 'GRENADE', 'grenade', true],
        ['b-switch', 'SWAP', 'switch', false], ['b-sprint', 'SPRINT', 'sprint', true], ['b-crouch', 'CROUCH', 'crouch', false],
        ['b-interact', 'USE', 'interact', true], ['b-heal', 'MED', 'heal', false], ['b-roll', 'ROLL', 'roll', false],
        ['b-melee', 'KNIFE', 'melee', false], ['b-command', 'SQUAD', 'command', false], ['b-pause', 'II', 'pause', false]
      ];
      buttons.forEach((b) => {
        const el = mk('tbtn', b[0]); el.textContent = b[1]; el.setAttribute('role', 'button'); el.setAttribute('aria-label', b[1]);
        const act = b[2], hold = b[3];
        el.addEventListener('pointerdown', (e) => {
          e.preventDefault(); e.stopPropagation();
          try { el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
          el.classList.add('on'); I.vpressed[act] = true;
          if (hold) I.vdown[act] = true;
          if (navigator.vibrate) { try { navigator.vibrate(6); } catch (err) { /* ignore */ } }
        });
        const end = (e) => {
          e.preventDefault(); el.classList.remove('on');
          if (hold && I.vdown[act]) { I.vdown[act] = false; I.vreleased[act] = true; }
        };
        el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end); el.addEventListener('lostpointercapture', end);
      });
    },
    setVisible(v) { if (this.root) this.root.classList.toggle('hidden', !v); }
  };

  // Stop the page from scrolling/zooming while a mission is running.
  document.addEventListener('touchmove', (e) => { if (IF.Game && IF.Game.state === 'playing') e.preventDefault(); }, { passive: false });
  ['gesturestart', 'gesturechange'].forEach((n) => document.addEventListener(n, (e) => e.preventDefault()));

  IF.Platform = Platform; IF.Mobile = Mobile;
})(window.IF = window.IF || {});
