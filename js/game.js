/* IRON FRONT: WW2 — game state manager and main loop.
 * States: loading, menu, campaign/briefing/settings (DOM screens), playing, paused, won, lost.
 * Simulation uses a clamped variable timestep (never > 50 ms) so gameplay is frame-rate independent;
 * rendering and updating are separate. Gameplay is frozen while paused, and a restart builds a brand-new World
 * so no enemies, bullets or timers are carried over. */
(function (IF) {
  'use strict';
  const U = IF.U, $ = U.$;

  const Game = {
    state: 'loading', world: null, canvas: null, ctx: null, last: 0, detail: true, perf: 0, selected: 1, choice: null,
    slow: 1, endT: 0, endShown: false, forcePortrait: false, fpsAcc: 0, fpsN: 0, slowSecs: 0, _w: 0, _h: 0, _s: 0, _loop: null,

    init() {
      this.canvas = $('game'); this.ctx = this.canvas.getContext('2d', { alpha: false });
      IF.Save.load();
      IF.Input.init(this.canvas);
      IF.Mobile.build();
      IF.UI.init();
      IF.Platform.apply();
      this.applyQuality();
      window.addEventListener('resize', () => this.resize());
      window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 200));
      document.addEventListener('fullscreenchange', () => { this.resize(); IF.UI.syncSettings(); });
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) { if (this.state === 'playing') this.pause(); IF.Audio.suspend(); } else IF.Audio.resume();
      });
      const unlock = () => IF.Audio.unlock();
      document.addEventListener('pointerdown', unlock); document.addEventListener('keydown', unlock);
      IF.UI.setLoading(0.15, 'Building battlefield textures...');
      setTimeout(() => {
        IF.Tex.build();
        IF.UI.setLoading(1, 'Ready');
        setTimeout(() => this.setState('menu'), 220);
      }, 30);
      this._loop = (ts) => this.loop(ts);
      requestAnimationFrame(this._loop);
    },

    // ------------------------------------------------------------ quality / platform
    applyQuality() {
      const S = IF.Save.data.settings, mobile = IF.Platform.mode === 'mobile';
      this.detail = S.graphics !== 'low' && this.perf < 2;
      let pq = S.particles;
      if (this.perf >= 1 && pq === 'high') pq = 'medium'; if (this.perf >= 2) pq = 'low';
      IF.FX.setQuality(pq, mobile, S.reducedFx);
      IF.Camera.shakeMul = S.reducedFx ? 0 : S.shake;
      this._w = 0; this.resize();
    },
    onPlatformChange() { this.applyQuality(); },
    resize() {
      if (!this.canvas) return;
      const S = IF.Save.data.settings, mobile = IF.Platform.mode === 'mobile';
      const cssW = Math.max(1, window.innerWidth), cssH = Math.max(1, window.innerHeight);
      const q = { low: 0.62, medium: 0.85, high: 1 }[S.graphics] * Math.pow(0.85, this.perf);
      const scale = Math.max(0.4, Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2) * q);
      if (cssW === this._w && cssH === this._h && scale === this._s) return;
      this._w = cssW; this._h = cssH; this._s = scale;
      this.canvas.width = Math.round(cssW * scale); this.canvas.height = Math.round(cssH * scale);
      IF.Camera.resize(cssW, cssH, scale);
      IF.HUD.readSafeArea();
    },
    /** Lower the render resolution/effects automatically on slow devices. */
    perfCheck(avgDt) {
      if (this.state !== 'playing') { this.slowSecs = 0; return; }
      if (avgDt > 0.03) this.slowSecs++; else this.slowSecs = Math.max(0, this.slowSecs - 1);
      if (this.slowSecs >= 3 && this.perf < 2) {
        this.perf++; this.slowSecs = 0; this.applyQuality();
        if (this.world) this.world.toast('PERFORMANCE MODE: REDUCED QUALITY');
      }
    },

    // ------------------------------------------------------------ state flow
    setState(s) {
      this.state = s;
      IF.Input.reset();
      document.body.dataset.state = s;
      IF.UI.onState(s);
      IF.Platform.refresh();
      if (s === 'menu') { IF.Audio.startMusic('menu'); }
    },
    startMission(id, choice) {
      const def = IF.Missions.LIST[id - 1];
      this.selected = id; this.choice = choice; this.endShown = false; this.slow = 1; this.endT = 0;
      try {
        this.world = new IF.World(def, choice);
      } catch (e) {
        console.error(e); this.world = null; IF.UI.flash('Could not start the mission: ' + e.message); this.setState('menu'); return;
      }
      IF.Audio.startMusic('mission'); IF.Audio.startAmbient();
      this.setState('playing');
      IF.Platform.refresh();
    },
    restart() { IF.UI.closeModal(); this.startMission(this.selected, this.choice); },
    pause() { if (this.state === 'playing') this.setState('paused'); },
    resume() { if (this.state === 'paused') this.setState('playing'); },
    quitToMenu() {
      this.world = null; IF.FX.clear(); IF.Bullets.clear(); IF.Grenades.clear();
      IF.Audio.stopAmbient(); IF.Audio.tension = 0; IF.Audio.startMusic('menu');
      this.setState('menu');
    },
    finish() {
      const w = this.world; if (!w || this.endShown) return;
      this.endShown = true;
      let res = null;
      if (w.ended.result === 'won') { res = w.result(); IF.Save.completeMission(this.selected, res); }
      this.setState(w.ended.result === 'won' ? 'won' : 'lost');
      IF.UI.showEnd(w, res);
    },
    blockedByOrientation() {
      return IF.Platform.mode === 'mobile' && window.innerHeight > window.innerWidth * 1.05 && !this.forcePortrait;
    },

    // ------------------------------------------------------------ frame
    loop(ts) {
      requestAnimationFrame(this._loop);
      let raw = (ts - this.last) / 1000; this.last = ts;
      if (!(raw > 0) || raw > 1) raw = 0.016;
      const dt = Math.min(raw, 0.05), I = IF.Input;
      this.fpsAcc += raw; this.fpsN++;
      if (this.fpsAcc >= 1) { IF.HUD.fps = this.fpsN / this.fpsAcc; this.perfCheck(this.fpsAcc / this.fpsN); this.fpsAcc = 0; this.fpsN = 0; }
      try {
        if (this.state === 'playing' && this.world) {
          const blocked = this.blockedByOrientation();
          IF.UI.setRotate(blocked);
          if (blocked) { I.reset(); }
          else if (I.pressed('pause')) this.pause();
          else {
            if (I.pressed('minimap')) IF.HUD.minimapOn = !IF.HUD.minimapOn;
            const w = this.world;
            if (w.ended) {
              this.slow = U.damp(this.slow, 0.25, 3, dt);
              this.endT += dt;
              w.updateFx(dt * this.slow);
              if (this.endT > 1.8) this.finish();
            } else w.update(dt);
          }
        } else {
          if (this.state === 'paused' && I.pressed('pause')) this.resume();
          if ((this.state === 'won' || this.state === 'lost') && this.world) this.world.updateFx(dt * 0.3);
          if (this.state !== 'playing') IF.UI.setRotate(false);
        }
      } catch (e) {
        console.error(e);
        if (!this._errShown) { this._errShown = true; IF.UI.flash('Error: ' + e.message); }
      }
      I.endFrame();
      this.render();
    },
    render() {
      const ctx = this.ctx;
      if (!ctx) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const st = this.state;
      if (this.world && (st === 'playing' || st === 'paused' || st === 'won' || st === 'lost')) {
        try {
          this.world.draw(ctx);
          if (st === 'playing') IF.HUD.draw(ctx, this.world);
        } catch (e) { console.error(e); if (!this._errShown) { this._errShown = true; IF.UI.flash('Render error: ' + e.message); } }
      } else { ctx.fillStyle = '#12150d'; ctx.fillRect(0, 0, this.canvas.width, this.canvas.height); }
    }
  };

  IF.Game = Game;
})(window.IF = window.IF || {});
