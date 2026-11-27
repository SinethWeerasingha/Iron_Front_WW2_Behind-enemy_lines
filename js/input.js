/* IRON FRONT: WW2 — unified input layer.
 * Keyboard bindings are remappable (stored in Save). Mouse and the on-screen touch controls feed
 * the same action names, so gameplay code never cares which device produced an action. */
(function (IF) {
  'use strict';
  const I = {
    codesDown: new Set(), codesPressed: new Set(), codesReleased: new Set(),
    vdown: {}, vpressed: {}, vreleased: {},
    mouse: { x: 0, y: 0, left: false, right: false, leftPressed: false },
    stickL: { x: 0, y: 0, mag: 0 }, stickR: { x: 0, y: 0, mag: 0, active: false },
    lastAimAt: 0, rebinding: null, canvas: null
  };

  function bindings() { return IF.Save.data.bindings; }
  function playing() { return IF.Game && (IF.Game.state === 'playing'); }

  I.init = function (canvas) {
    I.canvas = canvas;
    window.addEventListener('keydown', (e) => {
      if (I.rebinding) { e.preventDefault(); finishRebind(e.code); return; }
      if (e.repeat) { if (playing()) e.preventDefault(); return; }
      if (!I.codesDown.has(e.code)) I.codesPressed.add(e.code);
      I.codesDown.add(e.code);
      if (playing()) {
        const b = bindings();
        for (const a in b) if (b[a].includes(e.code)) { e.preventDefault(); break; }
      }
    });
    window.addEventListener('keyup', (e) => {
      I.codesDown.delete(e.code); I.codesReleased.add(e.code);
    });
    window.addEventListener('blur', I.reset);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointermove', (e) => { I.mouse.x = e.clientX; I.mouse.y = e.clientY; });
    canvas.addEventListener('pointerdown', (e) => {
      I.mouse.x = e.clientX; I.mouse.y = e.clientY;
      if (e.button === 0) { I.mouse.left = true; I.mouse.leftPressed = true; }
      if (e.button === 2) I.mouse.right = true;
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* not critical */ }
    });
    const up = (e) => { if (e.button === 0) I.mouse.left = false; if (e.button === 2) I.mouse.right = false; };
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', () => { I.mouse.left = false; I.mouse.right = false; });
  };

  /** Clear every held input (window blur, state change) so keys never get "stuck". */
  I.reset = function () {
    I.codesDown.clear(); I.codesPressed.clear(); I.codesReleased.clear();
    I.vdown = {}; I.vpressed = {}; I.vreleased = {};
    I.mouse.left = false; I.mouse.right = false; I.mouse.leftPressed = false;
    I.stickL.x = I.stickL.y = I.stickL.mag = 0;
    I.stickR.x = I.stickR.y = I.stickR.mag = 0; I.stickR.active = false;
  };

  function anyCode(set, action) {
    const codes = bindings()[action];
    if (!codes) return false;
    for (let i = 0; i < codes.length; i++) if (set.has(codes[i])) return true;
    return false;
  }
  I.isDown = function (a) {
    if (a === 'fire') return I.mouse.left || !!I.vdown.fire;
    if (a === 'focus') return I.mouse.right || !!I.vdown.focus;
    return anyCode(I.codesDown, a) || !!I.vdown[a];
  };
  I.pressed = function (a) {
    if (a === 'fire') return I.mouse.leftPressed || !!I.vpressed.fire;
    return anyCode(I.codesPressed, a) || !!I.vpressed[a];
  };
  I.released = function (a) { return anyCode(I.codesReleased, a) || !!I.vreleased[a]; };
  I.endFrame = function () {
    I.codesPressed.clear(); I.codesReleased.clear();
    for (const k in I.vpressed) delete I.vpressed[k];
    for (const k in I.vreleased) delete I.vreleased[k];
    I.mouse.leftPressed = false;
  };

  /** Write the movement vector (x right, y down, length <= 1) into `out`. */
  I.getMove = function (out) {
    if (IF.Platform.mode === 'mobile' && I.stickL.mag > 0.05) { out.x = I.stickL.x; out.y = I.stickL.y; return out; }
    let x = 0, y = 0;
    if (I.isDown('left')) x -= 1;
    if (I.isDown('right')) x += 1;
    if (I.isDown('up')) y -= 1;
    if (I.isDown('down')) y += 1;
    const l = Math.hypot(x, y);
    out.x = l > 1 ? x / l : x; out.y = l > 1 ? y / l : y;
    return out;
  };

  // ---- key rebinding -------------------------------------------------------
  function finishRebind(code) {
    const rb = I.rebinding; I.rebinding = null;
    if (!rb) return;
    if (code !== 'Escape') {
      const b = bindings();
      for (const a in b) if (a !== rb.action) b[a] = b[a].filter((c) => c !== code);
      for (const a in b) if (!b[a].length) b[a] = IF.Save.DEF_BIND[a].slice(0, 1);
      b[rb.action] = [code].concat(b[rb.action].slice(1).filter((c) => c !== code));
      IF.Save.save();
    }
    I.codesDown.clear(); I.codesPressed.clear();
    rb.done();
  }
  I.beginRebind = function (action, done) { I.rebinding = { action, done }; };

  const NAMES = { Space: 'Space', Escape: 'Esc', ShiftLeft: 'L-Shift', ShiftRight: 'R-Shift', ControlLeft: 'L-Ctrl', ControlRight: 'R-Ctrl', AltLeft: 'L-Alt', Tab: 'Tab', Enter: 'Enter', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Backquote: '`' };
  I.keyLabel = function (code) {
    if (NAMES[code]) return NAMES[code];
    if (code.startsWith('Key')) return code.slice(3);
    if (code.startsWith('Digit')) return code.slice(5);
    return code;
  };
  I.actionKey = function (action) {
    const c = bindings()[action];
    return c && c.length ? I.keyLabel(c[0]) : '?';
  };

  IF.Input = I;
})(window.IF = window.IF || {});
