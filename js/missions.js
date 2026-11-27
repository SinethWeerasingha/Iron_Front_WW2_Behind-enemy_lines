/* IRON FRONT: WW2 — campaign data and the objective system.
 * Each mission has a briefing, loadout rules, a procedurally built map (Builder helper calls), enemy/ally/prop
 * placement, objectives, optional triggers (reinforcements) and rewards. All coordinates are in TILES.
 * MissionRunner evaluates the objective types: reach, patrol (kill or bypass), kill target, clear area,
 * destroy, rescue, escort, capture, collect, disable (hold interact), survive, stealth and extract. */
(function (IF) {
  'use strict';
  const O = IF.O, G = IF.G, TS = IF.TS;

  const E = (t, x, y, o) => Object.assign({ t, x, y }, o || {});
  const ring = (cx, cy, r, n, a0) => { const out = []; for (let i = 0; i < n; i++) { const a = (a0 || 0) + i / n * Math.PI * 2; out.push([Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r)]); } return out; };
  const zone = (x, y, r) => ({ x: x * TS + TS / 2, y: y * TS + TS / 2, r: r * TS });

  // ------------------------------------------------------------------ MISSION 1
  const M1 = {
    id: 1, title: 'BEHIND ENEMY LINES', place: 'Ardennes forest, Belgium', date: 'November 1944', night: 0,
    briefing: 'You have dropped alone into the occupied Ardennes. Reach the enemy radio station on the far ridge before dawn. A German patrol works the forest road. Take them out or slip past them, then signal command from the station.',
    w: 110, h: 80, seed: 11, theme: { forest: 0.5, mud: 0.8, dirt: 0.76 }, par: 480, ref: 2600,
    loadout: { primary: ['garand', 'thompson'], support: ['none'], grenades: 2, meds: 1, sidearmSup: false },
    reward: { score: 500, unlock: 'm3', text: 'Unlocks the M3 Grease Gun' },
    build(b) {
      b.road([[0, 44], [30, 40], [55, 36], [80, 24], [109, 20]], 3, G.ROAD);
      b.road([[8, 66], [20, 56], [30, 42]], 2, G.DIRT);
      b.craters(10, 30, 20, 50, 40);
      // checkpoint on the road
      b.sandbags(62, 32, 62, 38); b.sandbags(66, 30, 66, 36); b.wreck(60, 40); b.crates(64, 39, 4, 3);
      // radio station compound
      b.clear(82, 6, 26, 18); b.ground(82, 6, 26, 18, G.DIRT);
      b.building(87, 9, 9, 7, { door: 's', ruin: 0.08, crates: 2 });
      b.wire(82, 6, 82, 22); b.wire(82, 22, 107, 22); b.sandbags(86, 18, 90, 18); b.sandbags(94, 18, 98, 18);
      b.wreck(101, 14); b.crates(100, 9, 3, 3);
      b.trench([[40, 52], [52, 52], [52, 58]]);
      return {
        start: [8, 66], keyPoints: [[24, 54], [66, 34], [91, 13]],
        enemies: [
          E('rifleman', 42, 40, { tag: 'patrol', patrol: [[42, 40], [50, 38], [56, 36], [50, 38]] }), E('rifleman', 46, 41, { tag: 'patrol', patrol: [[46, 41], [38, 42], [30, 41], [38, 42]] }),
          E('rifleman', 36, 44, { tag: 'patrol', patrol: [[36, 44], [44, 44], [44, 50], [36, 50]] }), E('scout', 28, 46, { tag: 'patrol', patrol: [[28, 46], [34, 38], [28, 46], [20, 50]] }),
          E('rifleman', 64, 33, { angle: Math.PI }), E('rifleman', 65, 38, { angle: Math.PI }), E('gunner', 61, 35, { angle: Math.PI, fixed: true }),
          E('sniper', 58, 52, { angle: -0.6 }), E('rifleman', 72, 28, { patrol: [[72, 28], [78, 24], [72, 28], [66, 31]] }),
          E('rifleman', 90, 19, { patrol: [[84, 19], [98, 19]] }), E('rifleman', 96, 20, { angle: 3 }), E('rifleman', 100, 12, { angle: 3.2 }),
          E('officer', 91, 12, { angle: 1.57 }), E('gunner', 88, 18, { angle: 1.57, fixed: true })
        ],
        allies: [],
        props: [
          { type: 'ammo', x: 12, y: 64 }, { type: 'med', x: 50, y: 60 }, { type: 'grenades', x: 36, y: 48 }, { type: 'ammo', x: 63, y: 41 },
          { type: 'radio', x: 91, y: 13 }, { type: 'med', x: 95, y: 11 }, { type: 'weapon', x: 14, y: 62, weaponId: 'thompson' }
        ],
        objectives: [
          { id: 'forest', type: 'reach', text: 'Enter the occupied forest', zone: zone(24, 54, 4) },
          { id: 'patrol', type: 'patrol', text: 'Eliminate or avoid the patrol', group: 'patrol', pass: zone(70, 30, 6) },
          { id: 'radio', type: 'reach', text: 'Reach the radio station', zone: zone(91, 14, 3.5), needs: ['forest', 'patrol'] }
        ]
      };
    }
  };

  // ------------------------------------------------------------------ MISSION 2 (night, stealth)
  const M2 = {
    id: 2, title: 'SILENT APPROACH', place: 'Outpost Falke, Ardennes', date: 'November 1944, 02:10', night: 0.62,
    briefing: 'Night. A fortified outpost is relaying artillery corrections. Slip through the wire, disable the communications equipment inside the signals hut, then withdraw to the extraction point. You carry a suppressed pistol. If the alarm sounds, reinforcements will arrive from the east.',
    w: 100, h: 80, seed: 22, theme: { forest: 0.52, mud: 0.82, dirt: 0.78 }, par: 540, ref: 3000,
    loadout: { primary: ['garand', 'thompson', 'm3'], support: ['none', 'springfield'], grenades: 1, meds: 1, sidearmSup: true },
    reward: { score: 600, unlock: 'springfield', text: 'Unlocks the M1903 Springfield' },
    build(b) {
      b.road([[0, 72], [30, 60], [50, 46], [70, 40]], 3, G.DIRT);
      b.road([[70, 30], [99, 30]], 3, G.ROAD);
      b.clear(50, 14, 40, 36); b.ground(50, 14, 40, 36, G.DIRT);
      b.wire(50, 14, 89, 14); b.wire(89, 14, 89, 49); b.wire(50, 49, 89, 49); b.wire(50, 14, 50, 38); b.wire(50, 43, 50, 49);
      b.building(72, 18, 9, 7, { door: 's', ruin: 0.05 }); b.building(56, 20, 7, 6, { door: 'e', ruin: 0.1, crates: 2 });
      b.building(66, 36, 8, 6, { door: 'n', ruin: 0.1 }); b.building(78, 36, 7, 6, { door: 'w', ruin: 0.12, crates: 3 });
      b.sandbags(56, 31, 62, 31); b.sandbags(70, 29, 76, 29); b.sandbags(60, 44, 66, 44); b.sandbags(80, 28, 84, 28);
      b.wreck(60, 38); b.wreck(86, 44); b.crates(70, 44, 5, 3); b.building(55, 34, 4, 4, { mat: O.BUNKER, door: 'e', ruin: 0 });
      b.forest(20, 20, 16, 12, 0.5); b.craters(6, 20, 30, 30, 30);
      return {
        start: [8, 72], keyPoints: [[50, 40], [76, 22], [8, 10]],
        lights: [[76, 23, 200], [60, 24, 170], [70, 40, 180], [82, 40, 170], [58, 36, 150], [66, 30, 140]],
        reinforce: { delay: 5, from: [[98, 30], [98, 34]], squad: [['rifleman', 0], ['rifleman', 0], ['rifleman', 0], ['scout', 0], ['heavy', 0]] },
        enemies: [
          E('rifleman', 55, 14, { patrol: [[53, 16], [70, 16], [86, 16], [70, 16]] }), E('rifleman', 87, 18, { patrol: [[87, 18], [87, 46], [87, 30]] }), E('rifleman', 54, 47, { patrol: [[54, 47], [70, 47], [86, 47]] }),
          E('rifleman', 58, 24, { angle: 0 }), E('rifleman', 74, 27, { angle: 1.6 }), E('rifleman', 68, 33, { patrol: [[64, 33], [76, 33]] }),
          E('gunner', 56, 36, { angle: 0, fixed: true }), E('rifleman', 80, 33, { angle: 3 }), E('officer', 76, 22, { angle: 1.57 }),
          E('rifleman', 82, 40, { angle: 0.8 }), E('sniper', 85, 21, { angle: 2.5 }), E('rifleman', 62, 42, { patrol: [[62, 42], [72, 42]] }),
          E('scout', 30, 52, { patrol: [[30, 52], [44, 44], [30, 52], [20, 60]] }), E('rifleman', 40, 30, { patrol: [[40, 30], [46, 24], [40, 30]] })
        ],
        allies: [],
        props: [
          { type: 'comms', x: 77, y: 22, id: 'comms', need: 4 }, { type: 'ammo', x: 12, y: 70 }, { type: 'med', x: 45, y: 50 }, { type: 'supply', x: 60, y: 22 }, { type: 'grenades', x: 36, y: 56 }
        ],
        objectives: [
          { id: 'infiltrate', type: 'reach', text: 'Infiltrate the outpost', zone: zone(56, 40, 5) },
          { id: 'comms', type: 'disable', text: 'Disable the communications equipment', flag: 'comms', needs: ['infiltrate'] },
          { id: 'extract', type: 'reach', text: 'Escape to the extraction point', zone: zone(8, 10, 4), needs: ['comms'], extract: true },
          { id: 'stealth', type: 'stealth', text: 'Do not raise the alarm', optional: true }
        ]
      };
    }
  };

  // ------------------------------------------------------------------ MISSION 3
  const M3 = {
    id: 3, title: 'THE LOST SQUAD', place: 'Village of Sainte-Aube, France', date: 'December 1944', night: 0,
    briefing: 'A patrol from the 3rd Platoon vanished in the ruined village of Sainte-Aube. Three survivors are held in cellars under guard. Find them, free them (hold the interact key beside each soldier), then escort at least two of them north to the friendly line.',
    w: 110, h: 90, seed: 33, theme: { forest: 0.62, mud: 0.8, dirt: 0.72 }, par: 600, ref: 3400,
    loadout: { primary: ['garand', 'thompson', 'm3', 'bar'], support: ['none', 'springfield', 'bar'], grenades: 2, meds: 2, sidearmSup: false },
    reward: { score: 700, unlock: 'bar', text: 'Unlocks the M1918 BAR' },
    build(b) {
      b.road([[0, 80], [30, 70], [55, 45], [80, 30], [109, 22]], 3, G.ROAD);
      b.road([[55, 45], [55, 5]], 3, G.ROAD); b.road([[55, 45], [20, 25]], 2, G.DIRT); b.road([[55, 45], [90, 70]], 2, G.DIRT);
      b.craters(18, 20, 15, 70, 60);
      b.building(30, 26, 9, 7, { door: 's', ruin: 0.22 }); b.building(44, 32, 8, 8, { door: 'e', ruin: 0.25 }); b.building(60, 36, 10, 8, { door: 'n', ruin: 0.2 });
      b.building(58, 58, 8, 7, { door: 'w', ruin: 0.25, crates: 2 }); b.building(76, 24, 9, 7, { door: 's', ruin: 0.2 }); b.building(36, 56, 7, 6, { door: 'e', ruin: 0.3 });
      b.building(80, 52, 8, 7, { door: 'n', ruin: 0.2, crates: 2 }); b.building(20, 44, 7, 6, { door: 's', ruin: 0.3 });
      b.sandbags(52, 48, 58, 48); b.sandbags(40, 44, 40, 50); b.sandbags(70, 48, 76, 48); b.stones(50, 28, 50, 34);
      b.wreck(54, 40); b.wreck(66, 50); b.crates(48, 52, 4, 3); b.crates(72, 30, 4, 3);
      b.clear(94, 4, 14, 14); b.ground(94, 4, 14, 14, G.DIRT); b.sandbags(94, 18, 107, 18); b.sandbags(94, 4, 94, 17);
      return {
        start: [10, 80], keyPoints: [[34, 30], [64, 61], [80, 27], [100, 10]],
        enemies: [
          E('rifleman', 33, 31, { angle: 1.6, id: 'g1' }), E('rifleman', 36, 34, { patrol: [[36, 34], [44, 36], [36, 34]] }), E('gunner', 28, 28, { fixed: true, angle: 1.2 }),
          E('rifleman', 62, 59, { angle: 3 }), E('rifleman', 66, 62, { patrol: [[66, 62], [62, 54], [66, 62]] }), E('heavy', 60, 66, { angle: 1.5 }),
          E('rifleman', 78, 28, { angle: 1.6 }), E('rifleman', 82, 30, { patrol: [[82, 30], [74, 30]] }), E('officer', 80, 25, { angle: 1.5 }), E('sniper', 90, 36, { angle: 3.2 }),
          E('rifleman', 54, 44, { patrol: [[50, 44], [62, 44], [56, 38]] }), E('rifleman', 48, 46, { patrol: [[44, 46], [50, 52]] }), E('scout', 40, 62, { patrol: [[40, 62], [30, 70], [40, 62], [48, 54]] }),
          E('rifleman', 70, 40, { patrol: [[70, 40], [76, 46]] }), E('rifleman', 22, 40, { angle: 0.5 }), E('rifleman', 84, 56, { angle: 3 }), E('gunner', 88, 50, { fixed: true, angle: 3 })
        ],
        allies: [{ x: 34, y: 30, captive: true, tag: 'squad', idx: 0 }, { x: 64, y: 62, captive: true, tag: 'squad', idx: 1 }, { x: 80, y: 27, captive: true, tag: 'squad', idx: 2 }],
        props: [
          { type: 'ammo', x: 14, y: 78 }, { type: 'med', x: 24, y: 66 }, { type: 'supply', x: 48, y: 54 }, { type: 'med', x: 52, y: 44 }, { type: 'armor', x: 72, y: 32 }, { type: 'ammo', x: 60, y: 48 }
        ],
        triggers: [{ when: 'rescued>=3', spawn: [['rifleman', 98, 40], ['rifleman', 98, 44], ['scout', 98, 36], ['rifleman', 98, 48]], to: 'player', text: 'ENEMY COUNTERATTACK FROM THE EAST' }],
        objectives: [
          { id: 'rescue', type: 'rescue', text: 'Rescue the lost squad', total: 3 },
          { id: 'escort', type: 'escort', text: 'Escort the squad to safety (2 must survive)', zone: zone(100, 10, 5), need: 2, needs: ['rescue'], extract: true }
        ],
        failIfAlliesBelow: 2
      };
    }
  };

  // ------------------------------------------------------------------ MISSION 4
  const M4 = {
    id: 4, title: 'SUPPLY RAID', place: 'Ammunition depot Nord, Lorraine', date: 'December 1944', night: 0,
    briefing: 'The Wehrmacht is stockpiling shells at depot Nord. Five crates are marked for demolition: shoot them or use grenades. Grabbing the depot manifest will show enemy positions on your map. Expect reinforcements once the first crate goes up.',
    w: 110, h: 80, seed: 44, theme: { forest: 0.58, mud: 0.8, dirt: 0.7 }, par: 540, ref: 3200,
    loadout: { primary: ['garand', 'thompson', 'm3', 'bar'], support: ['none', 'springfield', 'bar'], grenades: 4, meds: 1, sidearmSup: false },
    reward: { score: 800, unlock: null, text: 'Depot destroyed' },
    build(b) {
      b.road([[0, 14], [30, 20], [55, 30], [75, 40], [109, 68]], 3, G.ROAD);
      b.clear(52, 20, 50, 40); b.ground(52, 20, 50, 40, G.DIRT);
      b.wire(52, 20, 101, 20); b.wire(101, 20, 101, 59); b.wire(52, 59, 101, 59); b.wire(52, 20, 52, 34); b.wire(52, 38, 52, 59);
      b.building(58, 24, 10, 8, { door: 's', ruin: 0.05, crates: 3 }); b.building(76, 24, 12, 8, { door: 's', ruin: 0.05, crates: 3 });
      b.building(62, 44, 12, 9, { door: 'n', ruin: 0.05, crates: 4 }); b.building(86, 44, 10, 8, { door: 'w', ruin: 0.08, crates: 2 });
      b.sandbags(56, 36, 62, 36); b.sandbags(70, 36, 76, 36); b.sandbags(78, 38, 84, 38); b.stones(54, 40, 54, 50); b.wreck(70, 38); b.wreck(98, 30);
      b.mark(63, 28, 'm1'); b.mark(82, 28, 'm2'); b.mark(66, 49, 'm3'); b.mark(90, 48, 'm4'); b.mark(92, 36, 'm5');
      b.crates(58, 38, 5, 3); b.crates(94, 52, 4, 3);
      b.forest(20, 50, 14, 14, 0.55); b.craters(6, 10, 10, 30, 30);
      return {
        start: [8, 14], keyPoints: [[52, 36], [63, 30], [82, 30], [66, 51], [90, 50], [94, 38], [104, 70]],
        reinforce: { delay: 4, trigger: 'crate', from: [[100, 36], [100, 40]], squad: [['rifleman', 0], ['rifleman', 0], ['scout', 0], ['rifleman', 0]] },
        enemies: [
          E('rifleman', 54, 28, { patrol: [[54, 26], [54, 34], [54, 26]] }), E('rifleman', 66, 34, { patrol: [[56, 34], [70, 34]] }), E('rifleman', 80, 34, { patrol: [[72, 34], [90, 34]] }),
          E('gunner', 58, 38, { fixed: true, angle: 3.1 }), E('rifleman', 64, 46, { angle: 1.6 }), E('rifleman', 90, 40, { angle: 0 }), E('officer', 80, 28, { angle: 1.57 }),
          E('rifleman', 70, 54, { patrol: [[60, 56], [80, 56]] }), E('heavy', 88, 46, { angle: 3 }), E('sniper', 98, 24, { angle: 2.4 }), E('rifleman', 94, 56, { angle: 3.6 }),
          E('scout', 40, 30, { patrol: [[40, 30], [48, 24], [40, 30], [44, 40]] }), E('rifleman', 96, 36, { patrol: [[96, 28], [96, 44]] }), E('gunner', 84, 52, { fixed: true, angle: 3.6 }),
          E('rifleman', 74, 30, { angle: 1.6 }), E('rifleman', 62, 30, { angle: 1.6 }), E('rifleman', 100, 66, { angle: 3 }), E('rifleman', 90, 62, { patrol: [[84, 63], [98, 63]] })
        ],
        allies: [],
        props: [
          { type: 'ammo', x: 12, y: 16 }, { type: 'grenades', x: 18, y: 14 }, { type: 'med', x: 44, y: 28 }, { type: 'intel', x: 70, y: 32, id: 'manifest' },
          { type: 'supply', x: 60, y: 36 }, { type: 'ammo', x: 78, y: 40 }, { type: 'med', x: 98, y: 50 }, { type: 'weapon', x: 20, y: 18, weaponId: 'thompson' }
        ],
        objectives: [
          { id: 'crates', type: 'destroy', text: 'Destroy the marked supply crates', group: ['m1', 'm2', 'm3', 'm4', 'm5'] },
          { id: 'intel', type: 'collect', text: 'Collect the depot manifest (shows enemy positions)', flag: 'manifest', optional: true },
          { id: 'extract', type: 'reach', text: 'Escape to the extraction point', zone: zone(104, 70, 4), needs: ['crates'], extract: true }
        ]
      };
    }
  };

  // ------------------------------------------------------------------ MISSION 5
  const M5 = {
    id: 5, title: 'HOLD THE CROSSROADS', place: 'Crossroads at Bastogne road', date: 'December 1944', night: 0,
    briefing: 'Command needs the crossroads held for as long as it takes the column to pass. Four riflemen are dug in with you. Hold the position through repeated assaults, then repel the final armoured infantry push. Use the supply crates and keep your squad alive. If the enemy takes the crossroads, the mission fails.',
    w: 80, h: 70, seed: 55, theme: { forest: 0.66, mud: 0.84, dirt: 0.78 }, par: 420, ref: 3000,
    loadout: { primary: ['garand', 'thompson', 'm3', 'bar'], support: ['none', 'springfield', 'bar'], grenades: 4, meds: 2, sidearmSup: false },
    reward: { score: 900, unlock: null, text: 'Crossroads held' },
    build(b) {
      b.clear(2, 2, 76, 66); b.ground(2, 2, 76, 66, G.GRASS);
      b.road([[1, 35], [78, 35]], 4, G.ROAD); b.road([[40, 1], [40, 68]], 4, G.ROAD);
      b.circle(40, 35, 8, G.DIRT, true);
      b.craters(10, 8, 8, 64, 54);
      b.sandbags(30, 28, 36, 28); b.sandbags(44, 28, 50, 28); b.sandbags(30, 42, 36, 42); b.sandbags(44, 42, 50, 42);
      b.sandbags(33, 31, 33, 33); b.sandbags(47, 31, 47, 33); b.sandbags(33, 37, 33, 39); b.sandbags(47, 37, 47, 39);
      b.crates(38, 30, 3, 3); b.crates(38, 38, 3, 3); b.wreck(26, 33); b.wreck(54, 37);
      b.building(14, 12, 8, 7, { door: 'e', ruin: 0.25 }); b.building(58, 12, 8, 7, { door: 'w', ruin: 0.25 });
      b.building(14, 50, 8, 7, { door: 'e', ruin: 0.25 }); b.building(58, 50, 8, 7, { door: 'w', ruin: 0.25 });
      b.forest(8, 35, 5, 24, 0.5); b.forest(72, 35, 5, 24, 0.5);
      b.trench([[22, 34], [30, 34]]); b.trench([[50, 34], [58, 34]]);
      return {
        start: [40, 35], keyPoints: [[40, 8], [40, 62], [10, 35], [70, 35]], hold: true,
        defend: { zone: zone(40, 35, 7) },
        waves: {
          spawns: [[3, 35], [77, 35], [40, 3], [40, 67]],
          timeline: [
            { t: 6, list: [['rifleman', 4]] }, { t: 26, list: [['rifleman', 4], ['scout', 1]] }, { t: 46, list: [['rifleman', 5], ['gunner', 1]] }, { t: 64, list: [['rifleman', 4], ['sniper', 1], ['scout', 1]] }
          ],
          final: [['heavy', 3], ['rifleman', 6], ['officer', 1], ['scout', 2]]
        },
        enemies: [],
        allies: [{ x: 36, y: 31, idx: 0 }, { x: 44, y: 31, idx: 1 }, { x: 36, y: 39, idx: 2 }, { x: 44, y: 39, idx: 3 }],
        squadCmd: 'hold',
        props: [
          { type: 'supply', x: 39, y: 33 }, { type: 'supply', x: 41, y: 37 }, { type: 'ammo', x: 37, y: 35 }, { type: 'med', x: 43, y: 35 }, { type: 'grenades', x: 40, y: 32 }, { type: 'armor', x: 40, y: 38 }
        ],
        objectives: [
          { id: 'survive', type: 'survive', text: 'Hold the crossroads', time: 80 },
          { id: 'final', type: 'clear', text: 'Repel the final assault', group: 'wave', needs: ['survive'], waitFinal: true },
          { id: 'protect', type: 'protect', text: 'Keep at least two soldiers alive', min: 2, optional: true }
        ]
      };
    }
  };

  // ------------------------------------------------------------------ MISSION 6
  const M6 = {
    id: 6, title: 'OPERATION IRON FRONT', place: 'Fortress Eisenwall, Rhineland', date: 'January 1945', night: 0,
    briefing: 'The final objective: the fortified command post at Eisenwall. Blow up the three ammunition dumps, kill the garrison commander in the headquarters and withdraw to the extraction zone. Optionally capture the signal tower for extra support. Expect everything: snipers, heavy infantry and machine-gun nests.',
    w: 130, h: 100, seed: 66, theme: { forest: 0.56, mud: 0.78, dirt: 0.72 }, par: 900, ref: 4800,
    loadout: { primary: ['garand', 'thompson', 'm3', 'bar'], support: ['none', 'springfield', 'bar'], grenades: 5, meds: 2, sidearmSup: false },
    reward: { score: 1500, unlock: null, text: 'Campaign complete' },
    build(b) {
      b.road([[0, 90], [30, 80], [55, 60], [80, 40], [100, 26], [129, 20]], 3, G.ROAD);
      b.road([[80, 40], [80, 90]], 2, G.DIRT); b.road([[55, 60], [20, 30]], 2, G.DIRT);
      b.craters(24, 20, 20, 90, 70);
      b.trench([[40, 66], [60, 66], [60, 78]]); b.trench([[64, 52], [64, 40], [76, 30]]); b.trench([[30, 50], [30, 66]]);
      b.wire(36, 84, 70, 84); b.wire(66, 34, 66, 58); b.wire(26, 40, 26, 70); b.wire(40, 60, 62, 60);
      b.clear(82, 8, 44, 34); b.ground(82, 8, 44, 34, G.DIRT);
      b.wire(82, 8, 82, 41); b.wire(82, 41, 125, 41);
      b.building(96, 14, 12, 9, { door: 's', ruin: 0.04, crates: 2 }); b.building(112, 14, 9, 8, { door: 's', ruin: 0.06 });
      b.building(90, 28, 8, 7, { door: 'e', ruin: 0.1, crates: 2 }); b.building(106, 28, 9, 7, { door: 'w', ruin: 0.1 });
      b.building(86, 12, 5, 5, { mat: O.BUNKER, door: 's', ruin: 0 }); b.building(70, 56, 6, 6, { mat: O.BUNKER, door: 'w', ruin: 0 }); b.building(44, 72, 6, 5, { mat: O.BUNKER, door: 'n', ruin: 0 });
      b.sandbags(84, 26, 90, 26); b.sandbags(100, 26, 106, 26); b.sandbags(96, 36, 104, 36); b.stones(82, 16, 82, 24);
      b.wreck(60, 60); b.wreck(92, 46); b.wreck(110, 38); b.crates(70, 70, 5, 3); b.crates(100, 40, 4, 3);
      b.mark(104, 20, 'd1'); b.mark(92, 31, 'd2'); b.mark(84, 56, 'd3');
      b.circle(78, 52, 3, G.DIRT, true);
      return {
        start: [10, 90], keyPoints: [[84, 55], [92, 33], [101, 24], [101, 16], [120, 94], [78, 52]],
        enemies: [
          E('rifleman', 40, 70, { patrol: [[40, 70], [52, 70], [40, 70]] }), E('rifleman', 50, 66, { angle: 0 }), E('gunner', 46, 74, { fixed: true, angle: 0.4 }), E('rifleman', 30, 56, { patrol: [[30, 52], [30, 64]] }),
          E('rifleman', 56, 62, { angle: 0.3 }), E('rifleman', 62, 70, { angle: 3 }), E('heavy', 72, 60, { angle: 3 }), E('gunner', 73, 58, { fixed: true, angle: 3.3 }),
          E('scout', 60, 46, { patrol: [[60, 46], [70, 40], [60, 46], [50, 52]] }), E('rifleman', 68, 40, { angle: 3 }), E('rifleman', 72, 34, { patrol: [[68, 34], [76, 28]] }),
          E('sniper', 86, 24, { angle: 3.2 }), E('sniper', 76, 76, { angle: 2.2 }), E('rifleman', 80, 56, { patrol: [[78, 56], [88, 56], [88, 50]] }), E('rifleman', 84, 54, { angle: 3 }),
          E('rifleman', 90, 34, { angle: 1.6 }), E('rifleman', 94, 30, { patrol: [[92, 30], [100, 33]] }), E('heavy', 98, 34, { angle: 3.2 }), E('officer', 96, 26, { angle: 1.57 }),
          E('rifleman', 104, 24, { angle: 1.5 }), E('rifleman', 108, 22, { angle: 1.5 }), E('gunner', 88, 14, { fixed: true, angle: 1.57 }), E('rifleman', 100, 20, { patrol: [[96, 24], [108, 24]] }),
          E('commander', 101, 18, { angle: 1.57, id: 'cmd' }), E('heavy', 99, 20, { angle: 1.57 }), E('heavy', 104, 20, { angle: 1.57 }), E('officer', 114, 20, { angle: 1.5 }), E('rifleman', 114, 24, { angle: 1.5 }),
          E('rifleman', 110, 34, { angle: 3.3 }), E('rifleman', 118, 36, { patrol: [[112, 36], [122, 36]] }), E('sniper', 122, 30, { angle: 2.5 }), E('scout', 116, 60, { patrol: [[116, 60], [100, 70], [116, 60]] }),
          E('rifleman', 118, 90, { angle: 3 }), E('rifleman', 122, 94, { patrol: [[118, 94], [124, 88]] }), E('rifleman', 96, 78, { patrol: [[90, 78], [104, 78]] }), E('gunner', 104, 70, { fixed: true, angle: 3.6 }),
          E('rifleman', 84, 70, { angle: 0 }), E('rifleman', 26, 44, { patrol: [[26, 38], [26, 50]] }), E('rifleman', 22, 36, { angle: 0.6 })
        ],
        allies: [{ x: 12, y: 88, idx: 0 }, { x: 12, y: 92, idx: 1 }],
        props: [
          { type: 'ammo', x: 14, y: 88 }, { type: 'grenades', x: 16, y: 90 }, { type: 'med', x: 28, y: 76 }, { type: 'supply', x: 48, y: 68 }, { type: 'armor', x: 58, y: 66 },
          { type: 'ammo', x: 74, y: 52 }, { type: 'med', x: 82, y: 50 }, { type: 'supply', x: 92, y: 36 }, { type: 'intel', x: 96, y: 18, id: 'plans' }, { type: 'med', x: 108, y: 30 }, { type: 'weapon', x: 24, y: 80, weaponId: 'springfield' }
        ],
        capture: zone(78, 52, 3.5),
        objectives: [
          { id: 'dumps', type: 'destroy', text: 'Destroy the ammunition dumps', group: ['d1', 'd2', 'd3'] },
          { id: 'cmd', type: 'kill', text: 'Eliminate the garrison commander', target: 'cmd' },
          { id: 'tower', type: 'capture', text: 'Capture the signal tower (bonus)', zone: zone(78, 52, 3.5), hold: 8, optional: true },
          { id: 'extract', type: 'reach', text: 'Reach the extraction zone', zone: zone(120, 94, 4), needs: ['dumps', 'cmd'], extract: true }
        ]
      };
    }
  };

  const LIST = [M1, M2, M3, M4, M5, M6];

  // ======================================================================= Objective runner
  class MissionRunner {
    constructor(world, def, meta) {
      this.world = world; this.def = def; this.meta = meta; this.t = 0; this.tick = 0;
      this.objs = meta.objectives.map((o) => Object.assign({ done: false, failed: false, prog: 0, progMax: 0, t: 0 }, o));
      this.flags = world.flags; this.triggers = (meta.triggers || []).map((t) => Object.assign({ fired: false }, t));
      this.waveIdx = 0; this.waveNum = 0; this.finalSpawned = false; this.reinforced = false; this.reinfT = -1; this.control = 100;
      this.destroyed = new Set();
    }
    byId(id) { return this.objs.find((o) => o.id === id); }
    gated(o) { return !o.needs || o.needs.every((id) => { const x = this.byId(id); return x && x.done; }); }
    /** The first unfinished, required objective that is currently unlocked (shown on the HUD / minimap). */
    current() { return this.objs.find((o) => !o.done && !o.optional && !o.failed && this.gated(o)) || this.objs.find((o) => !o.done && !o.failed && this.gated(o)) || null; }
    markDestroyed(id) { this.destroyed.add(id); }

    update(dt) {
      const w = this.world, p = w.player;
      this.t += dt;
      this.updateWaves(dt); this.updateTriggers(dt); this.updateReinforce(dt);
      this.tick -= dt; if (this.tick > 0) { this.updateContinuous(dt); return; }
      this.tick = 0.2;
      for (const o of this.objs) { if (o.done || o.failed) continue; this.evalObjective(o, 0.2); }
      const required = this.objs.filter((o) => !o.optional);
      if (required.every((o) => o.done) && !w.ended) {
        this.objs.forEach((o) => { if ((o.type === 'stealth' || o.type === 'protect') && !o.failed) o.done = true; });
        w.end('won', 'MISSION COMPLETE');
      }
    }
    updateContinuous() { /* kept for clarity: defend/control runs in updateWaves */ }
    inZone(z) { const p = this.world.player; return Math.hypot(p.x - z.x, p.y - z.y) < z.r; }
    enemiesAlive(pred) { return this.world.enemies.filter((e) => !e.dead && pred(e)); }

    evalObjective(o, dt) {
      const w = this.world, p = w.player;
      switch (o.type) {
        case 'reach': if (this.gated(o) && this.inZone(o.zone)) o.done = true; break;
        case 'patrol': { const g = w.enemies.filter((e) => e.tag === o.group); const dead = g.filter((e) => e.dead).length; o.prog = dead; o.progMax = g.length; if (dead === g.length || this.inZone(o.pass)) o.done = true; break; }
        case 'kill': { const e = w.enemies.find((x) => x.id === o.target); if (e && e.dead) o.done = true; break; }
        case 'clear': {
          const g = w.enemies.filter((e) => (e.tag === o.group) || (o.group === 'wave' && e.wave));
          if (o.waitFinal && !this.finalSpawned) { o.prog = 0; o.progMax = 0; break; }
          o.prog = g.filter((e) => e.dead).length; o.progMax = g.length;
          if (g.length > 0 && o.prog === g.length) o.done = true;
          break; }
        case 'destroy': o.progMax = o.group.length; o.prog = o.group.filter((id) => this.destroyed.has(id)).length; if (o.prog >= o.progMax) o.done = true; break;
        case 'rescue': o.progMax = o.total; o.prog = w.stats.rescued; if (o.prog >= o.total) o.done = true; break;
        case 'escort': {
          const alive = w.allies.filter((a) => !a.dead && !a.captive);
          const inside = alive.filter((a) => Math.hypot(a.x - o.zone.x, a.y - o.zone.y) < o.zone.r);
          o.progMax = o.need; o.prog = Math.min(o.need, inside.length);
          if (this.gated(o) && inside.length >= o.need && this.inZone(o.zone)) o.done = true;
          break; }
        case 'capture': {
          const contested = this.enemiesAlive((e) => Math.hypot(e.x - o.zone.x, e.y - o.zone.y) < o.zone.r + 90).length > 0;
          if (this.inZone(o.zone) && !contested) o.t += dt; else o.t = Math.max(0, o.t - dt * 0.5);
          o.prog = Math.floor(o.t); o.progMax = o.hold; if (o.t >= o.hold) { o.done = true; w.toast('SIGNAL TOWER CAPTURED'); w.intel = true; }
          break; }
        case 'collect': case 'disable': if (w.flags[o.flag]) o.done = true; break;
        case 'survive': if (this.gated(o)) { o.t += dt; o.prog = Math.floor(o.t); o.progMax = o.time; if (o.t >= o.time) o.done = true; } break;
        case 'stealth': if (w.stats.alarm) { o.failed = true; w.toast('ALARM RAISED'); } break;
        case 'protect': if (w.allies.filter((a) => !a.dead).length < o.min) { o.failed = true; } break;
        default: break;
      }
      if (o.done && !o.announced) { o.announced = true; w.toast('OBJECTIVE COMPLETE: ' + o.text.toUpperCase()); IF.Audio.play('pickup'); }
    }

    // ---- wave director (mission 5) ----
    updateWaves(dt) {
      const w = this.world, cfg = this.meta.waves; if (!cfg) return;
      const sp = (i) => ({ x: cfg.spawns[i % cfg.spawns.length][0] * TS + 16, y: cfg.spawns[i % cfg.spawns.length][1] * TS + 16 });
      const spawnList = (list) => {
        let n = 0;
        list.forEach((e) => { for (let k = 0; k < e[1]; k++) { const s = sp(n + Math.floor(Math.random() * 3)); n++; w.spawnEnemy(e[0], s.x + IF.U.rand(-40, 40), s.y + IF.U.rand(-40, 40), { wave: true, noAlarm: true, tag: 'wave', alerted: { x: this.meta.defend.zone.x, y: this.meta.defend.zone.y } }); } });
      };
      while (this.waveIdx < cfg.timeline.length && this.t >= cfg.timeline[this.waveIdx].t) {
        spawnList(cfg.timeline[this.waveIdx].list); this.waveIdx++; this.waveNum = this.waveIdx;
        w.toast('WAVE ' + this.waveIdx + ' INCOMING'); IF.Audio.play('alert');
      }
      const surv = this.byId('survive');
      if (surv && surv.done && !this.finalSpawned) { this.finalSpawned = true; spawnList(cfg.final); w.toast('FINAL ASSAULT - HEAVY INFANTRY'); IF.Audio.play('spotted'); this.waveNum = cfg.timeline.length + 1; }
      // crossroads control meter: enemies in the zone drain it, friendlies refill it
      const z = this.meta.defend.zone; let en = 0, fr = 0;
      for (const e of w.enemies) if (!e.dead && Math.hypot(e.x - z.x, e.y - z.y) < z.r) en++;
      for (const a of w.allies) if (!a.dead && Math.hypot(a.x - z.x, a.y - z.y) < z.r) fr++;
      if (!w.player.dead && Math.hypot(w.player.x - z.x, w.player.y - z.y) < z.r) fr += 2;
      if (en > fr) this.control -= (en - fr) * 3.2 * dt; else this.control = Math.min(100, this.control + 4 * dt);
      if (this.control <= 0 && !w.ended) w.end('lost', 'THE CROSSROADS HAVE FALLEN');
    }
    // ---- scripted triggers (e.g. counter-attack after rescuing the squad) ----
    updateTriggers() {
      const w = this.world;
      for (const t of this.triggers) {
        if (t.fired) continue;
        let ok = false;
        if (t.when === 'rescued>=3') ok = w.stats.rescued >= 3;
        if (!ok) continue;
        t.fired = true; w.toast(t.text); IF.Audio.play('alert');
        t.spawn.forEach((s) => w.spawnEnemy(s[0], s[1] * TS + 16, s[2] * TS + 16, { alerted: { x: w.player.x, y: w.player.y }, noAlarm: true, tag: 'reinf' }));
      }
    }
    /** Called by the world when the alarm is raised (or a marked crate blows up) for missions that have reinforcements. */
    requestReinforce(kind) {
      const r = this.meta.reinforce;
      if (!r || this.reinforced || this.reinfT >= 0) return;
      if (r.trigger === 'crate' && kind !== 'crate') return;
      if (!r.trigger && kind !== 'alarm') return;
      this.reinfT = r.delay;
      this.world.toast('REINFORCEMENTS INBOUND');
    }
    updateReinforce(dt) {
      if (this.reinfT < 0 || this.reinforced) return;
      this.reinfT -= dt;
      if (this.reinfT > 0) return;
      this.reinforced = true;
      const w = this.world, r = this.meta.reinforce;
      r.squad.forEach((s, i) => {
        const f = r.from[i % r.from.length];
        w.spawnEnemy(s[0], f[0] * TS + 16, f[1] * TS + 16 + i * 10, { alerted: { x: w.player.x, y: w.player.y }, noAlarm: true, tag: 'reinf' });
      });
    }
  }

  IF.Missions = { LIST, MissionRunner, zone };
})(window.IF = window.IF || {});
