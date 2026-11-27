# IRON FRONT: WW2

Try the game - https://sinethweerasingha.github.io/Iron_Front_WW2_Behind-enemy_lines/

A top-down WW2 **infantry** shooter for the browser. Europe, 1944: you are an Allied soldier behind enemy lines, fighting on foot through six missions of stealth, firefights, rescues, demolition and defence.

Pure **HTML5 + CSS3 + vanilla JavaScript** (Canvas and Web Audio). No frameworks, no build step, no npm, no backend, no external assets. All graphics and sounds are generated in code.

## Features

- **Six-mission campaign** with progressive unlocks and saved progress: Behind Enemy Lines, Silent Approach (night, stealth), The Lost Squad (rescue and escort), Supply Raid (demolition), Hold the Crossroads (waves), Operation Iron Front (fortress assault).
- **Six weapons plus grenades**, each with its own behaviour: M1 Garand, Thompson, M1918 BAR, M1911 (suppressed on stealth missions), M1903 Springfield (bolt action), M3 Grease Gun, Mk II frag grenade with a throw indicator and fuse.
- **Enemy AI**: Rifleman, Machine Gunner, Scout, Sniper, Officer, Heavy Infantry (plus a Commander boss). Perception from distance, field of view, line of sight, your stance, speed, light and gunfire. States: idle, patrol, investigate, alert, chase, attack, cover, search, retreat. Grid A* pathfinding. They only know where you were last seen or heard.
- **Stealth**: crouch, slow movement, knife takedowns, suppressed pistol, hiding behind low cover, detection meter and shape-coded `?` / `!` icons.
- **Cover**: sandbags, crates, wrecks, stone and trenches block distant fire, can be shot apart (crates, sandbags under explosives), and reduce damage when you crouch behind them. You are never invincible.
- **Allies**: rescue captives, squad commands (Follow / Hold / Attack), covering fire. Allies never shoot you.
- **Objectives**: reach, patrol (kill or bypass), eliminate target, destroy, rescue, escort, capture, collect intel, disable comms (hold to interact), survive, stealth, extract. Objective markers, edge arrows and a minimap that only shows enemies within detection range (or all, with intel).
- **Platform Mode**: Desktop / Mobile / Auto, switchable at any time in Settings with no restart. Same engine, different controls, HUD scale and effect budget.
- **Performance**: delta-time simulation, camera culling, object pooling (bullets, particles), spatial hashing, Low/Medium/High graphics, particle quality, automatic quality reduction on slow devices.
- **PWA**: installable, offline after first load, safe update prompt.
- **Accessibility**: remappable keys, volume sliders, screen shake and reduced-effects options, shape-coded markers (not colour alone), large touch targets, pause on tab switch.

## Controls

### Keyboard and mouse (defaults, all remappable in Settings)

| Action | Input |
| --- | --- |
| Move | W A S D |
| Aim | Mouse |
| Fire | Left mouse button |
| Focus aim (steadier, wider view) | Right mouse button |
| Reload | R |
| Next weapon / slots | Q / 1 2 3 |
| Grenade | Hold G to aim, release to throw |
| Sprint | Shift |
| Crouch (toggle) | C |
| Dodge roll | Space |
| Interact (hold for some actions) | E |
| Knife / silent takedown | F |
| Use medkit | H |
| Squad command | V |
| Toggle minimap | M |
| Pause | Esc or P |

### Touch (Mobile mode)

Left stick moves, right stick aims (turn on Auto-fire in Settings to shoot by pushing the stick). On-screen buttons: FIRE, RELOAD, GRENADE (hold to aim), SWAP, SPRINT, CROUCH, USE (hold), MED, ROLL, KNIFE, SQUAD, pause. Landscape is recommended; portrait shows a rotate prompt (you can dismiss it). The game never relies on orientation lock.

## Mobile instructions

1. Open the published URL in Chrome, Safari or Firefox on your phone or tablet. Mobile mode is detected automatically (Settings, Platform mode, to override).
2. For the best experience install it (below) and rotate to landscape.
3. If it runs slowly, set Graphics to Low or Particles to Off. The game also lowers its render resolution automatically when the frame rate drops.

## Installing as an app (PWA)

A Progressive Web App lets you install the game from the browser onto compatible desktop and mobile devices. It then opens in its own window or from a home-screen icon and works offline after the first successful load.

- **Windows / desktop (Chrome, Edge):** use the install icon in the address bar, or menu, Install Iron Front. It opens in a standalone window without browser navigation.
- **Android (Chrome and others):** menu, Install app / Add to Home screen. Touch controls are used automatically.
- **iOS / iPadOS (Safari):** Share, Add to Home Screen.

This is **not** a native Windows EXE or Android APK. It is a web app running in the browser engine. If you ever want a real EXE or APK, an extra packaging tool (for example Electron or Tauri for desktop, or Capacitor / a TWA for Android) would be required.

Service workers and installation need **HTTPS or localhost**. GitHub Pages provides HTTPS.

## Deploy to GitHub Pages

1. Create a new GitHub repository.
2. Upload every file and folder from this project (keep the structure: `index.html`, `style.css`, `manifest.json`, `sw.js`, `js/`, `assets/`, ...).
3. Open the repository **Settings**.
4. Open **Pages**.
5. Under *Build and deployment*, choose **Deploy from a branch**.
6. Select the **main** branch.
7. Select the **/ (root)** folder.
8. Click **Save**.
9. Wait for the deployment to finish (about a minute).
10. Open the published URL, for example `https://USERNAME.github.io/REPOSITORY/`.

Everything uses relative paths, so it works from a project sub-path. No build, no Node, no npm. You can also just open `index.html` from disk to play (the service worker only activates on HTTPS/localhost).

### Updating after you change files

Edit the `VERSION` string at the top of `sw.js` (for example `ironfront-v1.0.1`) before you push. Players with the old version get an "Update now" prompt; the old cache is deleted on activation.

### Local testing

Any static server works, for example `python3 -m http.server 8000` in this folder, then open `http://localhost:8000/`.

## Project structure

```
index.html  style.css  manifest.json  sw.js  README.md  LICENSE
assets/images/ui/        PWA icons (the only binary assets)
js/
  utils.js      math, noise, pools, spatial hash
  save.js       localStorage settings, key bindings, progress (corruption-safe)
  audio.js      Web Audio synthesis: weapons, ambience, music
  input.js      keyboard / mouse / virtual input, rebinding
  mobile.js     Platform Mode + touch sticks and buttons
  camera.js     smooth follow camera, zoom, shake
  particles.js  pooled particles and decals
  collision.js  tile collision, line of sight, cover
  map.js        tile map, procedural textures, level builder, A*
  sprites.js    soldier, weapon and prop drawing
  weapons.js    weapon data
  bullets.js    bullet + grenade projectiles
  player.js     the player soldier
  enemy.js      enemy AI, allied AI
  missions.js   campaign data and objective system
  world.js      running mission (entities, noise, explosions, drawing)
  hud.js        canvas HUD, minimap
  ui.js         menus, briefing, settings, modals
  game.js       state manager and main loop
  main.js       bootstrap, service worker, install prompt
```

## Troubleshooting

- **No sound:** browsers only allow audio after you click or press a key. Click once, and check the volume sliders in Settings.
- **Controls feel wrong on a laptop with a touchscreen:** set Settings, Platform mode, to Desktop.
- **Install option missing:** it needs HTTPS (or localhost) and may already be installed. See the Install app button on the main menu for steps.
- **Old version after an update:** make sure `VERSION` in `sw.js` was changed; otherwise hard-refresh or clear site data.
- **Reset everything:** Settings, Reset campaign progress (asks for confirmation). Corrupted saves are detected and replaced with defaults automatically.
- **Slow on an old phone:** Graphics Low, Particles Low/Off, Reduced visual effects on.

## Credits

Design, code, procedurally drawn art and synthesised audio: this project. Inspired by the European theatre of World War II; all characters, units and operations are fictional. Released under the MIT License (see `LICENSE`).
