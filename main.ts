// Emberfall — Survive the Long Night
// make.fun bounty entry: best-survival-game-20261130-2200
// main.ts is the entrypoint: `node main.ts` writes the playable,
// self-contained game to out/index.html (no network, no assets).
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, "out");
const outFile = join(outDir, "index.html");

const GAME_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Emberfall — Survive the Long Night</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: 100%; height: 100%; background: #0b0f14; overflow: hidden;
    font-family: "Segoe UI", system-ui, -apple-system, Arial, sans-serif; }
  #wrap { position: relative; width: 100vw; height: 100vh; display: flex;
    align-items: center; justify-content: center; background: #0b0f14; }
  canvas { display: block; background: #1d3a24; border-radius: 6px;
    box-shadow: 0 0 0 1px #000, 0 18px 60px rgba(0,0,0,.7); cursor: crosshair; }
  #hint { position: absolute; left: 50%; bottom: 10px; transform: translateX(-50%);
    color: rgba(255,255,255,.55); font-size: 12px; letter-spacing: .4px;
    text-shadow: 0 1px 2px #000; pointer-events: none; white-space: nowrap; }
  #toast { position: absolute; left: 50%; top: 64px; transform: translateX(-50%);
    color: #ffe9a8; font-size: 15px; font-weight: 600; text-shadow: 0 2px 6px #000;
    opacity: 0; transition: opacity .25s; pointer-events: none; }
</style>
</head>
<body>
<div id="wrap">
  <canvas id="game" width="960" height="600"></canvas>
  <div id="toast"></div>
  <div id="hint">WASD / Arrows — move &nbsp;·&nbsp; Click — chop / gather / attack &nbsp;·&nbsp; E — eat &nbsp;·&nbsp; C — campfire (5 wood + 3 stone) &nbsp;·&nbsp; V — wall (4 wood) &nbsp;·&nbsp; P — pause &nbsp;·&nbsp; M — sound</div>
</div>
<script>
"use strict";
/* ============================================================
   EMBERFALL — Survive the Long Night
   A top-down 2D survival game. One file, no assets, all art
   drawn in code on canvas, all sound via WebAudio.
   ============================================================ */
var cv = document.getElementById("game");
var ctx = cv.getContext("2d");
var W = cv.width, H = cv.height;
var toastEl = document.getElementById("toast");
var toastTimer = 0;
function toast(msg, ms) {
  toastEl.textContent = msg;
  toastEl.style.opacity = "1";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { toastEl.style.opacity = "0"; }, ms || 2200);
}
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function rand(a, b) { return a + Math.random() * (b - a); }
function randi(a, b) { return Math.floor(rand(a, b + 1)); }
function dist(ax, ay, bx, by) { var dx = ax - bx, dy = ay - by; return Math.sqrt(dx * dx + dy * dy); }
function angTo(ax, ay, bx, by) { return Math.atan2(by - ay, bx - ax); }
function lerp(a, b, t) { return a + (b - a) * t; }

/* ---------------- audio (WebAudio, no assets) ---------------- */
var AC = null, soundOn = true, masterGain = null;
function audioInit() {
  if (AC) return;
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    masterGain = AC.createGain();
    masterGain.gain.value = 0.35;
    masterGain.connect(AC.destination);
  } catch (e) { AC = null; }
}
function beep(freq, dur, type, vol, slideTo) {
  if (!AC || !soundOn) return;
  try {
    var o = AC.createOscillator(), g = AC.createGain();
    o.type = type || "sine";
    o.frequency.setValueAtTime(freq, AC.currentTime);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), AC.currentTime + dur);
    g.gain.setValueAtTime(vol || 0.2, AC.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, AC.currentTime + dur);
    o.connect(g); g.connect(masterGain);
    o.start(); o.stop(AC.currentTime + dur + 0.02);
  } catch (e) {}
}
function noiseBurst(dur, vol, low) {
  if (!AC || !soundOn) return;
  try {
    var n = Math.floor(AC.sampleRate * dur);
    var buf = AC.createBuffer(1, n, AC.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    var src = AC.createBufferSource(); src.buffer = buf;
    var f = AC.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = low || 1200;
    var g = AC.createGain(); g.gain.value = vol || 0.25;
    src.connect(f); f.connect(g); g.connect(masterGain);
    src.start();
  } catch (e) {}
}
var sfx = {
  chop: function () { noiseBurst(0.09, 0.3, 900); beep(180, 0.07, "triangle", 0.15, 90); },
  gather: function () { beep(660, 0.08, "sine", 0.16, 990); },
  stone: function () { noiseBurst(0.07, 0.28, 2400); beep(220, 0.05, "square", 0.08, 140); },
  hit: function () { noiseBurst(0.08, 0.3, 1500); beep(140, 0.1, "sawtooth", 0.12, 70); },
  hurt: function () { beep(220, 0.25, "sawtooth", 0.22, 60); noiseBurst(0.15, 0.2, 700); },
  eat: function () { beep(520, 0.09, "sine", 0.18, 700); setTimeout(function () { beep(700, 0.09, "sine", 0.16, 880); }, 90); },
  craft: function () { beep(330, 0.12, "triangle", 0.2, 495); setTimeout(function () { beep(495, 0.14, "triangle", 0.2, 660); }, 110); },
  fire: function () { noiseBurst(0.4, 0.2, 500); beep(90, 0.5, "sine", 0.2, 45); },
  die: function () { beep(160, 0.5, "sawtooth", 0.2, 40); },
  day: function () { [523, 659, 784].forEach(function (f, i) { setTimeout(function () { beep(f, 0.22, "triangle", 0.16); }, i * 120); }); },
  night: function () { [392, 311, 233].forEach(function (f, i) { setTimeout(function () { beep(f, 0.3, "triangle", 0.15); }, i * 150); }); },
  wolf: function () { beep(300, 0.4, "sawtooth", 0.1, 520); },
  click: function () { beep(800, 0.05, "sine", 0.12); }
};

/* ---------------- world ---------------- */
var TILE = 40;
var WORLD_W = 2400, WORLD_H = 1800;
var state = "title"; // title | playing | paused | over
var cam = { x: 0, y: 0 };
var day = 1, timeOfDay = 0.28; // 0..1 ; 0 = dawn, 0.5 = dusk
var DAY_LEN = 75, NIGHT_LEN = 45; // seconds
var isNight = false, nightT = 0;
var elapsed = 0, shake = 0, flashRed = 0;
var kills = 0, gathered = 0, craftedCount = 0;

var player = {
  x: WORLD_W / 2, y: WORLD_H / 2, r: 16, speed: 185,
  hp: 100, maxHp: 100, hunger: 100, maxHunger: 100,
  wood: 0, stone: 0, food: 3,
  face: 0, swing: 0, swingT: 0, hurtT: 0, moving: false,
  attackCd: 0, regenT: 0
};

var trees = [], rocks = [], bushes = [], fires = [], walls = [], enemies = [];
var parts = [], floats = [], stars = [];
var groundDots = [];

function scatter(n, margin, kind) {
  var arr = [];
  var tries = 0;
  while (arr.length < n && tries < n * 30) {
    tries++;
    var x = rand(margin, WORLD_W - margin), y = rand(margin, WORLD_H - margin);
    if (dist(x, y, player.x, player.y) < 220) continue;
    var ok = true;
    for (var i = 0; i < arr.length; i++) if (dist(x, y, arr[i].x, arr[i].y) < 70) { ok = false; break; }
    if (ok) arr.push({ x: x, y: y, kind: kind, hp: kind === "tree" ? 3 : kind === "rock" ? 3 : 2,
      maxHp: kind === "tree" ? 3 : kind === "rock" ? 3 : 2, seed: Math.random() * 6.28, sway: rand(0.5, 1.5) });
  }
  return arr;
}
function genWorld() {
  trees = scatter(85, 90, "tree");
  rocks = scatter(36, 90, "rock");
  bushes = scatter(38, 90, "bush");
  fires = []; walls = []; enemies = []; parts = []; floats = [];
  groundDots = [];
  for (var i = 0; i < 900; i++) groundDots.push({ x: rand(0, WORLD_W), y: rand(0, WORLD_H), s: rand(1, 3), c: Math.random() });
  stars = [];
  for (var s = 0; s < 130; s++) stars.push({ x: rand(0, W), y: rand(0, H * 0.6), r: rand(0.6, 1.8), p: rand(0, 6.28) });
}
genWorld();

/* ---------------- input ---------------- */
var keys = {};
var mouse = { x: W / 2, y: H / 2, down: false, clicked: false };
window.addEventListener("keydown", function (e) {
  audioInit();
  var k = e.key.toLowerCase();
  keys[k] = true;
  if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].indexOf(k) >= 0) e.preventDefault();
  if (state === "title" && (k === "enter" || k === " ")) startGame();
  else if (state === "over" && (k === "r" || k === "enter" || k === " ")) startGame();
  else if (state === "playing" && (k === "p" || k === "escape")) { state = "paused"; sfx.click(); }
  else if (state === "paused" && (k === "p" || k === "escape" || k === "enter")) { state = "playing"; sfx.click(); }
  else if (state === "playing" && k === "m") { soundOn = !soundOn; toast(soundOn ? "Sound on" : "Sound off"); }
  else if (state === "playing" && k === "e") eatFood();
  else if (state === "playing" && k === "c") craftFire();
  else if (state === "playing" && k === "v") craftWall();
  else if (state === "playing" && k === "n") { // debug: force night (also handy for testing)
    if (!isNight) { isNight = true; nightT = 0; timeOfDay = 0.55; sfx.night(); toast("Night falls..."); spawnWave(); }
  }
});
window.addEventListener("keyup", function (e) { keys[e.key.toLowerCase()] = false; });
cv.addEventListener("mousemove", function (e) {
  var r = cv.getBoundingClientRect();
  mouse.x = (e.clientX - r.left) * (W / r.width);
  mouse.y = (e.clientY - r.top) * (H / r.height);
});
cv.addEventListener("mousedown", function (e) {
  audioInit();
  var r = cv.getBoundingClientRect();
  mouse.x = (e.clientX - r.left) * (W / r.width);
  mouse.y = (e.clientY - r.top) * (H / r.height);
  if (state === "title") { startGame(); return; }
  if (state === "over") { startGame(); return; }
  if (state === "paused") { state = "playing"; return; }
  mouse.clicked = true;
});
cv.addEventListener("contextmenu", function (e) { e.preventDefault(); });

/* ---------------- particles & floating text ---------------- */
function burst(x, y, n, color, speed, life, size) {
  for (var i = 0; i < n; i++) {
    var a = rand(0, 6.283), sp = rand(speed * 0.3, speed);
    parts.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
      life: rand(life * 0.5, life), maxLife: life, size: rand(size * 0.6, size * 1.4),
      color: color, grav: 0 });
  }
}
function addFloat(x, y, text, color) {
  floats.push({ x: x, y: y, text: text, color: color || "#fff", life: 1.1, maxLife: 1.1 });
}
function updateParts(dt) {
  for (var i = parts.length - 1; i >= 0; i--) {
    var p = parts[i];
    p.life -= dt; if (p.life <= 0) { parts.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += (p.grav || 0) * dt;
    p.vx *= 0.98; p.vy *= 0.98;
  }
  for (var j = floats.length - 1; j >= 0; j--) {
    var f = floats[j];
    f.life -= dt; f.y -= 34 * dt;
    if (f.life <= 0) floats.splice(j, 1);
  }
}

/* ---------------- actions ---------------- */
function startGame() {
  audioInit();
  state = "playing";
  day = 1; timeOfDay = 0.28; isNight = false; nightT = 0;
  elapsed = 0; kills = 0; gathered = 0; craftedCount = 0;
  player.x = WORLD_W / 2; player.y = WORLD_H / 2;
  player.hp = 100; player.hunger = 100;
  player.wood = 0; player.stone = 0; player.food = 3;
  genWorld();
  sfx.day();
  toast("Day 1 — gather wood, stone and berries before dark!");
}
function eatFood() {
  if (player.food <= 0) { toast("No food! Gather berries from bushes."); return; }
  if (player.hunger >= 99 && player.hp >= 99) { toast("Already full and healthy."); return; }
  player.food--;
  player.hunger = clamp(player.hunger + 34, 0, 100);
  player.hp = clamp(player.hp + 6, 0, 100);
  sfx.eat();
  burst(player.x, player.y - 10, 8, "#ff8fb0", 60, 0.5, 3);
  addFloat(player.x, player.y - 28, "+34 hunger", "#8dff9a");
}
function craftFire() {
  if (player.wood < 5 || player.stone < 3) { toast("Campfire needs 5 wood + 3 stone."); return; }
  player.wood -= 5; player.stone -= 3; craftedCount++;
  var fx = player.x + Math.cos(player.face) * 46, fy = player.y + Math.sin(player.face) * 46;
  fires.push({ x: clamp(fx, 60, WORLD_W - 60), y: clamp(fy, 60, WORLD_H - 60), r: 26, t: rand(0, 6) });
  sfx.fire();
  burst(fx, fy, 22, "#ffb347", 90, 0.8, 4);
  addFloat(fx, fy - 30, "Campfire built!", "#ffb347");
  toast("Campfire lit — its light keeps the dark things at bay.");
}
function craftWall() {
  if (player.wood < 4) { toast("A wall needs 4 wood."); return; }
  player.wood -= 4; craftedCount++;
  var wx = player.x + Math.cos(player.face) * 52, wy = player.y + Math.sin(player.face) * 52;
  walls.push({ x: clamp(wx, 50, WORLD_W - 50), y: clamp(wy, 50, WORLD_H - 50), hp: 60, maxHp: 60 });
  sfx.craft();
  burst(wx, wy, 10, "#c89b6a", 70, 0.5, 3);
  addFloat(wx, wy - 22, "Wall raised", "#e8d5a8");
}
function nearestTarget(wx, wy, maxD) {
  var best = null, bd = maxD;
  var lists = [
    { arr: enemies, kind: "enemy" }, { arr: trees, kind: "tree" },
    { arr: rocks, kind: "rock" }, { arr: bushes, kind: "bush" }
  ];
  for (var li = 0; li < lists.length; li++) {
    var arr = lists[li].arr;
    for (var i = 0; i < arr.length; i++) {
      var o = arr[i];
      var d = dist(wx, wy, o.x, o.y);
      if (d < bd) { bd = d; best = { obj: o, kind: lists[li].kind, list: arr, idx: i }; }
    }
  }
  return best;
}
function doAction() {
  if (player.attackCd > 0) return;
  player.attackCd = 0.32;
  player.swing = 1; player.swingT = 0.22;
  var wx = cam.x + mouse.x, wy = cam.y + mouse.y;
  player.face = angTo(player.x, player.y, wx, wy);
  var t = nearestTarget(wx, wy, 95);
  if (!t) {
    // swing at air toward the click
    return;
  }
  var o = t.obj;
  var dx = o.x - player.x, dy = o.y - player.y, d = Math.sqrt(dx * dx + dy * dy) || 1;
  if (d > 110) return;
  if (t.kind === "enemy") {
    o.hp -= 14;
    o.flash = 0.25;
    sfx.hit();
    burst(o.x, o.y, 10, "#ff5a5a", 130, 0.5, 3);
    o.kx = dx / d * 160; o.ky = dy / d * 160;
    addFloat(o.x, o.y - 20, "-14", "#ff9a9a");
    if (o.hp <= 0) {
      kills++;
      player.food += 1;
      sfx.die();
      burst(o.x, o.y, 26, "#8a5cff", 170, 0.8, 4);
      burst(o.x, o.y, 12, "#ff5a5a", 120, 0.6, 3);
      addFloat(o.x, o.y - 26, "Slain! +1 food", "#ffd76a");
      t.list.splice(t.idx, 1);
    }
  } else if (t.kind === "tree") {
    o.hp--; sfx.chop();
    burst(o.x, o.y - 10, 12, "#7ddc5a", 110, 0.7, 3);
    burst(o.x, o.y + 8, 6, "#8a5a2b", 80, 0.5, 3);
    if (o.hp <= 0) {
      player.wood += 3; gathered++;
      addFloat(o.x, o.y - 30, "+3 wood", "#a8e07a");
      burst(o.x, o.y, 20, "#7ddc5a", 150, 0.8, 4);
      t.list.splice(t.idx, 1);
    }
  } else if (t.kind === "rock") {
    o.hp--; sfx.stone();
    burst(o.x, o.y, 10, "#b8bcc4", 110, 0.6, 3);
    if (o.hp <= 0) {
      player.stone += 2; gathered++;
      addFloat(o.x, o.y - 26, "+2 stone", "#cfd4dc");
      burst(o.x, o.y, 16, "#b8bcc4", 140, 0.7, 4);
      t.list.splice(t.idx, 1);
    }
  } else if (t.kind === "bush") {
    o.hp--; sfx.gather();
    burst(o.x, o.y, 10, "#ff6b81", 100, 0.6, 3);
    if (o.hp <= 0) {
      player.food += 3; gathered++;
      addFloat(o.x, o.y - 26, "+3 food", "#ff9fb0");
      burst(o.x, o.y, 16, "#ff6b81", 140, 0.7, 4);
      t.list.splice(t.idx, 1);
    }
  }
}

/* ---------------- enemies ---------------- */
function spawnWave() {
  var count = 3 + day * 2;
  for (var i = 0; i < count; i++) {
    var a = rand(0, 6.283), r = rand(480, 700);
    var x = clamp(player.x + Math.cos(a) * r, 60, WORLD_W - 60);
    var y = clamp(player.y + Math.sin(a) * r, 60, WORLD_H - 60);
    var fast = Math.random() < 0.25 + day * 0.03;
    enemies.push({
      x: x, y: y, r: 15, hp: 26 + day * 6, maxHp: 26 + day * 6,
      speed: (fast ? 112 : 78) + day * 5, dmg: 7 + Math.floor(day * 1.2),
      atkCd: 0, kx: 0, ky: 0, seed: rand(0, 6.28), fast: fast, flash: 0
    });
  }
  sfx.wolf();
  toast("Night " + day + " — " + count + " shadow wolves approach!");
}
function updateEnemies(dt) {
  for (var i = enemies.length - 1; i >= 0; i--) {
    var e = enemies[i];
    e.atkCd -= dt; e.flash -= dt;
    var d = dist(e.x, e.y, player.x, player.y);
    // campfire repels: wolves keep their distance from firelight
    var repelX = 0, repelY = 0;
    for (var f = 0; f < fires.length; f++) {
      var fd = dist(e.x, e.y, fires[f].x, fires[f].y);
      if (fd < 150) {
        var fa = angTo(fires[f].x, fires[f].y, e.x, e.y);
        repelX += Math.cos(fa) * (150 - fd) * 2.2;
        repelY += Math.sin(fa) * (150 - fd) * 2.2;
      }
    }
    var a = angTo(e.x, e.y, player.x, player.y);
    var sp = e.speed;
    if (d < 60) sp *= 0.4;
    e.x += (Math.cos(a) * sp + repelX) * dt + e.kx * dt;
    e.y += (Math.sin(a) * sp + repelY) * dt + e.ky * dt;
    e.kx *= 0.86; e.ky *= 0.86;
    // walls block wolves
    for (var w = 0; w < walls.length; w++) {
      var wl = walls[w];
      if (Math.abs(e.x - wl.x) < 30 && Math.abs(e.y - wl.y) < 30) {
        e.x -= Math.cos(a) * sp * dt * 2;
        e.y -= Math.sin(a) * sp * dt * 2;
        if (e.atkCd <= 0) {
          e.atkCd = 0.8;
          wl.hp -= e.dmg;
          burst(wl.x, wl.y, 6, "#c89b6a", 90, 0.4, 3);
          if (wl.hp <= 0) { burst(wl.x, wl.y, 18, "#c89b6a", 140, 0.7, 4); walls.splice(w, 1); }
        }
      }
    }
    e.x = clamp(e.x, 30, WORLD_W - 30);
    e.y = clamp(e.y, 30, WORLD_H - 30);
    if (d < player.r + e.r + 4 && e.atkCd <= 0 && player.hurtT <= 0) {
      e.atkCd = 1.2;
      player.hp -= e.dmg;
      player.hurtT = 0.5;
      shake = 9; flashRed = 0.35;
      sfx.hurt();
      burst(player.x, player.y, 12, "#ff5a5a", 140, 0.5, 3);
      addFloat(player.x, player.y - 26, "-" + e.dmg + " hp", "#ff7a7a");
      if (player.hp <= 0) { player.hp = 0; gameOver(); return; }
    }
  }
}
function gameOver() {
  state = "over";
  sfx.die();
  burst(player.x, player.y, 40, "#ff5a5a", 200, 1.0, 4);
}

/* ---------------- update ---------------- */
var last = performance.now();
function update(dt) {
  elapsed += dt;
  // movement
  var mx = 0, my = 0;
  if (keys["w"] || keys["arrowup"]) my -= 1;
  if (keys["s"] || keys["arrowdown"]) my += 1;
  if (keys["a"] || keys["arrowleft"]) mx -= 1;
  if (keys["d"] || keys["arrowright"]) mx += 1;
  player.moving = (mx !== 0 || my !== 0);
  if (player.moving) {
    var len = Math.sqrt(mx * mx + my * my);
    player.x += mx / len * player.speed * dt;
    player.y += my / len * player.speed * dt;
    player.face = Math.atan2(my, mx);
    if (Math.random() < dt * 6) parts.push({ x: player.x + rand(-8, 8), y: player.y + 12,
      vx: rand(-8, 8), vy: rand(2, 14), life: 0.4, maxLife: 0.4, size: 2, color: "#2c5a33", grav: 0 });
  }
  player.x = clamp(player.x, 30, WORLD_W - 30);
  player.y = clamp(player.y, 30, WORLD_H - 30);
  player.attackCd -= dt;
  player.swingT -= dt;
  if (player.swingT <= 0) player.swing = 0;
  player.hurtT -= dt;
  if (mouse.clicked) { mouse.clicked = false; doAction(); }

  // hunger drains; starving hurts
  player.hunger -= dt * (isNight ? 1.15 : 0.85);
  if (player.hunger <= 0) {
    player.hunger = 0;
    player.hp -= dt * 3.5;
    if (Math.random() < dt * 0.5) addFloat(player.x, player.y - 26, "Starving!", "#ff9a7a");
    if (player.hp <= 0) { player.hp = 0; gameOver(); return; }
  }
  // slow regen near a campfire, faster when well fed
  player.regenT -= dt;
  var nearFire = false;
  for (var f = 0; f < fires.length; f++) if (dist(player.x, player.y, fires[f].x, fires[f].y) < 130) nearFire = true;
  if (nearFire && player.hp < player.maxHp && player.regenT <= 0) {
    player.regenT = 0.8;
    player.hp = clamp(player.hp + 2, 0, player.maxHp);
    if (Math.random() < 0.5) parts.push({ x: player.x + rand(-10, 10), y: player.y - 14,
      vx: 0, vy: -26, life: 0.7, maxLife: 0.7, size: 2.5, color: "#8dff9a", grav: 0 });
  }

  // day / night clock
  var cycleLen = isNight ? NIGHT_LEN : DAY_LEN;
  timeOfDay += dt / cycleLen * (isNight ? 0.45 : 0.55);
  if (!isNight && timeOfDay >= 0.55) {
    isNight = true; nightT = 0;
    sfx.night();
    spawnWave();
  } else if (isNight && timeOfDay >= 1.0) {
    timeOfDay = 0; isNight = false; day++;
    enemies.length = 0; // dawn scatters the survivors
    sfx.day();
    toast("Day " + day + " — you survived the night! (+10 score)");
    burst(player.x, player.y, 18, "#ffd76a", 120, 0.9, 3);
  }
  if (isNight) {
    nightT += dt;
    // trickle reinforcements late in the night
    if (nightT > 18 && enemies.length < 2 + day && Math.random() < dt * 0.25) spawnWave();
  }

  // campfire flames + embers
  for (var fi = 0; fi < fires.length; fi++) {
    var fr = fires[fi];
    fr.t += dt;
    if (Math.random() < dt * 22) parts.push({ x: fr.x + rand(-8, 8), y: fr.y - 4,
      vx: rand(-12, 12), vy: rand(-70, -30), life: rand(0.4, 0.9), maxLife: 0.9,
      size: rand(2, 4.5), color: Math.random() < 0.5 ? "#ffb347" : "#ff7a2a", grav: -30 });
    if (Math.random() < dt * 3) parts.push({ x: fr.x, y: fr.y - 10, vx: rand(-6, 6), vy: rand(-40, -20),
      life: 1.4, maxLife: 1.4, size: 1.6, color: "#ffd76a", grav: -12 });
  }

  updateEnemies(dt);
  updateParts(dt);
  shake = Math.max(0, shake - dt * 30);
  flashRed = Math.max(0, flashRed - dt * 1.6);

  // camera follows player
  var tx = clamp(player.x - W / 2, 0, WORLD_W - W);
  var ty = clamp(player.y - H / 2, 0, WORLD_H - H);
  cam.x = lerp(cam.x, tx, 1 - Math.pow(0.001, dt));
  cam.y = lerp(cam.y, ty, 1 - Math.pow(0.001, dt));
}

/* ---------------- drawing ---------------- */
function drawGround() {
  // island grass with a sandy rim and water beyond
  ctx.fillStyle = "#16351f";
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.translate(-cam.x, -cam.y);
  // water
  ctx.fillStyle = "#123a4d";
  ctx.fillRect(cam.x - 20, cam.y - 20, W + 40, H + 40);
  // island
  ctx.beginPath();
  ctx.ellipse(WORLD_W / 2, WORLD_H / 2, WORLD_W / 2, WORLD_H / 2, 0, 0, 6.283);
  ctx.fillStyle = "#2c5a33";
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = "#356b3d";
  ctx.beginPath();
  ctx.ellipse(WORLD_W / 2, WORLD_H / 2, WORLD_W / 2 - 90, WORLD_H / 2 - 70, 0, 0, 6.283);
  ctx.fill();
  for (var i = 0; i < groundDots.length; i++) {
    var g = groundDots[i];
    if (g.x < cam.x - 10 || g.x > cam.x + W + 10 || g.y < cam.y - 10 || g.y > cam.y + H + 10) continue;
    ctx.fillStyle = g.c < 0.5 ? "rgba(0,0,0,0.10)" : "rgba(255,255,220,0.05)";
    ctx.fillRect(g.x, g.y, g.s, g.s);
  }
  // sandy beach ring
  ctx.strokeStyle = "#c9b078";
  ctx.lineWidth = 26;
  ctx.beginPath();
  ctx.ellipse(WORLD_W / 2, WORLD_H / 2, WORLD_W / 2 - 16, WORLD_H / 2 - 14, 0, 0, 6.283);
  ctx.stroke();
  ctx.restore();
  ctx.restore();
}
function drawShadow(x, y, r) {
  ctx.fillStyle = "rgba(0,0,0,0.28)";
  ctx.beginPath(); ctx.ellipse(x, y + r * 0.75, r * 0.9, r * 0.4, 0, 0, 6.283); ctx.fill();
}
function drawTree(t) {
  drawShadow(t.x, t.y, 18);
  var sway = Math.sin(elapsed * 1.2 * t.sway + t.seed) * 2;
  ctx.strokeStyle = "#6b4423"; ctx.lineWidth = 7; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(t.x, t.y + 12); ctx.lineTo(t.x + sway * 0.4, t.y - 8); ctx.stroke();
  ctx.fillStyle = "#2f7a35";
  ctx.beginPath(); ctx.arc(t.x + sway, t.y - 22, 20, 0, 6.283); ctx.fill();
  ctx.fillStyle = "#3c9440";
  ctx.beginPath(); ctx.arc(t.x - 8 + sway, t.y - 30, 13, 0, 6.283); ctx.fill();
  ctx.beginPath(); ctx.arc(t.x + 9 + sway, t.y - 28, 12, 0, 6.283); ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.10)";
  ctx.beginPath(); ctx.arc(t.x - 6 + sway, t.y - 32, 6, 0, 6.283); ctx.fill();
  if (t.hp < t.maxHp) drawHpBar(t.x, t.y - 48, 34, t.hp / t.maxHp);
}
function drawRock(r) {
  drawShadow(r.x, r.y, 15);
  ctx.fillStyle = "#7d838d";
  ctx.beginPath(); ctx.moveTo(r.x - 16, r.y + 8); ctx.lineTo(r.x - 12, r.y - 10);
  ctx.lineTo(r.x + 2, r.y - 16); ctx.lineTo(r.x + 15, r.y - 6); ctx.lineTo(r.x + 13, r.y + 9);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#9aa0ab";
  ctx.beginPath(); ctx.moveTo(r.x - 12, r.y - 10); ctx.lineTo(r.x + 2, r.y - 16); ctx.lineTo(r.x + 8, r.y - 2);
  ctx.lineTo(r.x - 6, r.y - 2); ctx.closePath(); ctx.fill();
  if (r.hp < r.maxHp) drawHpBar(r.x, r.y - 26, 30, r.hp / r.maxHp);
}
function drawBush(b) {
  drawShadow(b.x, b.y, 14);
  ctx.fillStyle = "#2e6b34";
  ctx.beginPath(); ctx.arc(b.x - 8, b.y, 11, 0, 6.283); ctx.fill();
  ctx.beginPath(); ctx.arc(b.x + 8, b.y, 11, 0, 6.283); ctx.fill();
  ctx.beginPath(); ctx.arc(b.x, b.y - 8, 12, 0, 6.283); ctx.fill();
  ctx.fillStyle = "#ff5a70";
  var seeds = [0, 2.1, 4.2];
  for (var i = 0; i < 3; i++) {
    var a = seeds[i] + b.seed;
    ctx.beginPath(); ctx.arc(b.x + Math.cos(a) * 9, b.y - 4 + Math.sin(a) * 7, 3.4, 0, 6.283); ctx.fill();
  }
  if (b.hp < b.maxHp) drawHpBar(b.x, b.y - 24, 28, b.hp / b.maxHp);
}
function drawHpBar(x, y, w, frac) {
  ctx.fillStyle = "rgba(0,0,0,0.55)";
  ctx.fillRect(x - w / 2 - 1, y - 1, w + 2, 6);
  ctx.fillStyle = frac > 0.5 ? "#7ddc5a" : frac > 0.25 ? "#ffb347" : "#ff5a5a";
  ctx.fillRect(x - w / 2, y, w * clamp(frac, 0, 1), 4);
}
function drawFire(f) {
  var fl = Math.sin(f.t * 9) * 2 + Math.sin(f.t * 23) * 1.2;
  drawShadow(f.x, f.y, 16);
  ctx.fillStyle = "#5a4632";
  ctx.beginPath(); ctx.arc(f.x - 10, f.y + 6, 5, 0, 6.283); ctx.fill();
  ctx.beginPath(); ctx.arc(f.x + 10, f.y + 7, 5, 0, 6.283); ctx.fill();
  ctx.beginPath(); ctx.arc(f.x, f.y + 10, 5, 0, 6.283); ctx.fill();
  ctx.fillStyle = "#8a5a2b";
  ctx.beginPath(); ctx.arc(f.x, f.y + 4, 13, 0, 6.283); ctx.fill();
  ctx.fillStyle = "#ff7a2a";
  ctx.beginPath(); ctx.moveTo(f.x - 9, f.y + 2);
  ctx.quadraticCurveTo(f.x - 6, f.y - 16 - fl, f.x, f.y - 22 - fl);
  ctx.quadraticCurveTo(f.x + 6, f.y - 16 - fl, f.x + 9, f.y + 2);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#ffd76a";
  ctx.beginPath(); ctx.moveTo(f.x - 5, f.y + 2);
  ctx.quadraticCurveTo(f.x - 3, f.y - 8 - fl, f.x, f.y - 13 - fl);
  ctx.quadraticCurveTo(f.x + 3, f.y - 8 - fl, f.x + 5, f.y + 2);
  ctx.closePath(); ctx.fill();
}
function drawWall(wl) {
  drawShadow(wl.x, wl.y, 16);
  ctx.fillStyle = "#8a6a42";
  ctx.fillRect(wl.x - 20, wl.y - 14, 40, 26);
  ctx.fillStyle = "#a8834f";
  ctx.fillRect(wl.x - 20, wl.y - 14, 40, 7);
  ctx.fillStyle = "#6b4f2e";
  ctx.fillRect(wl.x - 2, wl.y - 14, 3, 26);
  ctx.fillRect(wl.x - 20, wl.y - 2, 40, 2);
  if (wl.hp < wl.maxHp) drawHpBar(wl.x, wl.y - 24, 36, wl.hp / wl.maxHp);
}
function drawEnemy(e) {
  drawShadow(e.x, e.y, 15);
  var bob = Math.sin(elapsed * 8 + e.seed) * 2;
  var a = angTo(e.x, e.y, player.x, player.y);
  ctx.save();
  ctx.translate(e.x, e.y + bob * 0.4);
  ctx.rotate(a);
  ctx.fillStyle = e.flash > 0 ? "#c9a8ff" : (e.fast ? "#5a3a8a" : "#3a2a5e");
  ctx.beginPath(); ctx.ellipse(0, 0, 17, 11, 0, 0, 6.283); ctx.fill();
  // head + ears
  ctx.beginPath(); ctx.arc(15, 0, 9, 0, 6.283); ctx.fill();
  ctx.beginPath(); ctx.moveTo(10, -8); ctx.lineTo(13, -15); ctx.lineTo(17, -7); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(10, 8); ctx.lineTo(13, 15); ctx.lineTo(17, 7); ctx.closePath(); ctx.fill();
  // tail
  ctx.strokeStyle = e.fast ? "#5a3a8a" : "#3a2a5e"; ctx.lineWidth = 5; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(-15, 0); ctx.quadraticCurveTo(-24, -4 + bob, -26, -8 + bob); ctx.stroke();
  // glowing eyes
  ctx.fillStyle = "#ff3b3b";
  ctx.beginPath(); ctx.arc(17, -3.5, 2.2, 0, 6.283); ctx.fill();
  ctx.beginPath(); ctx.arc(17, 3.5, 2.2, 0, 6.283); ctx.fill();
  ctx.restore();
  if (e.hp < e.maxHp) drawHpBar(e.x, e.y - 26, 32, e.hp / e.maxHp);
}
function drawPlayer() {
  var p = player;
  var blink = p.hurtT > 0 && Math.floor(elapsed * 20) % 2 === 0;
  drawShadow(p.x, p.y, 15);
  ctx.save();
  ctx.translate(p.x, p.y);
  // body
  ctx.fillStyle = blink ? "#ff8a8a" : "#3f7d4e";
  ctx.beginPath(); ctx.arc(0, 0, 15, 0, 6.283); ctx.fill();
  ctx.fillStyle = blink ? "#ffb0b0" : "#57a465";
  ctx.beginPath(); ctx.arc(0, -2, 11, 0, 6.283); ctx.fill();
  // face / eyes toward facing dir
  var ex = Math.cos(p.face) * 5, ey = Math.sin(p.face) * 5;
  ctx.fillStyle = "#f2c89b";
  ctx.beginPath(); ctx.arc(ex, ey - 1, 8.5, 0, 6.283); ctx.fill();
  ctx.fillStyle = "#1d1d1d";
  ctx.beginPath(); ctx.arc(ex + Math.cos(p.face) * 3 - 2.5, ey - 3, 1.6, 0, 6.283); ctx.fill();
  ctx.beginPath(); ctx.arc(ex + Math.cos(p.face) * 3 + 2.5, ey - 3, 1.6, 0, 6.283); ctx.fill();
  // hood
  ctx.fillStyle = "#2c5a33";
  ctx.beginPath(); ctx.arc(ex * 0.4, ey * 0.4 - 4, 9, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
  // axe swing
  var swingA = p.face + (p.swing ? Math.sin((1 - p.swingT / 0.22) * Math.PI) * -1.6 : -0.5);
  var hx = Math.cos(swingA) * 20, hy = Math.sin(swingA) * 20;
  ctx.strokeStyle = "#8a5a2b"; ctx.lineWidth = 4; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(Math.cos(p.face) * 8, Math.sin(p.face) * 8); ctx.lineTo(hx, hy); ctx.stroke();
  ctx.fillStyle = "#b8bcc4";
  ctx.beginPath(); ctx.arc(hx, hy, 5, 0, 6.283); ctx.fill();
  ctx.restore();
  // interaction ring on hovered target
  var wx = cam.x + mouse.x, wy = cam.y + mouse.y;
  var t = nearestTarget(wx, wy, 95);
  if (t && dist(player.x, player.y, t.obj.x, t.obj.y) <= 130) {
    ctx.strokeStyle = "rgba(255,255,255,0.75)";
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.beginPath(); ctx.arc(t.obj.x, t.obj.y, 24, 0, 6.283); ctx.stroke();
    ctx.setLineDash([]);
  }
}
function drawParts() {
  for (var i = 0; i < parts.length; i++) {
    var p = parts[i];
    ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, 6.283); ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.font = "bold 13px 'Segoe UI', Arial, sans-serif";
  ctx.textAlign = "center";
  for (var j = 0; j < floats.length; j++) {
    var f = floats[j];
    ctx.globalAlpha = clamp(f.life / f.maxLife, 0, 1);
    ctx.fillStyle = f.color;
    ctx.strokeStyle = "rgba(0,0,0,0.7)"; ctx.lineWidth = 3;
    ctx.strokeText(f.text, f.x, f.y);
    ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
}
function drawNight() {
  if (!isNight) {
    // dusk tint as the day ends
    if (timeOfDay > 0.42) {
      ctx.fillStyle = "rgba(20,10,40," + ((timeOfDay - 0.42) / 0.13 * 0.25) + ")";
      ctx.fillRect(0, 0, W, H);
    }
    return;
  }
  // darkness with light holes around fires and the player
  var dark = document.createElement("canvas");
  dark.width = W; dark.height = H;
  var dctx = dark.getContext("2d");
  dctx.fillStyle = "rgba(6,8,26,0.82)";
  dctx.fillRect(0, 0, W, H);
  dctx.globalCompositeOperation = "destination-out";
  function hole(x, y, r) {
    var g = dctx.createRadialGradient(x, y, r * 0.15, x, y, r);
    g.addColorStop(0, "rgba(0,0,0,1)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    dctx.fillStyle = g;
    dctx.beginPath(); dctx.arc(x, y, r, 0, 6.283); dctx.fill();
  }
  hole(player.x - cam.x, player.y - cam.y, 130);
  for (var i = 0; i < fires.length; i++) hole(fires[i].x - cam.x, fires[i].y - cam.y, 190);
  ctx.drawImage(dark, 0, 0);
  // stars + moon
  ctx.fillStyle = "#f4f1de";
  ctx.beginPath(); ctx.arc(W - 90, 66, 22, 0, 6.283); ctx.fill();
  ctx.fillStyle = "rgba(6,8,26,0.85)";
  ctx.beginPath(); ctx.arc(W - 98, 60, 19, 0, 6.283); ctx.fill();
  for (var s = 0; s < stars.length; s++) {
    var st = stars[s];
    ctx.globalAlpha = 0.4 + 0.6 * Math.abs(Math.sin(elapsed * 1.5 + st.p));
    ctx.fillStyle = "#fff";
    ctx.fillRect(st.x, st.y, st.r, st.r);
  }
  ctx.globalAlpha = 1;
}
function bar(x, y, w, h, frac, color, bg) {
  ctx.fillStyle = bg || "rgba(0,0,0,0.55)";
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = color;
  ctx.fillRect(x + 1, y + 1, (w - 2) * clamp(frac, 0, 1), h - 2);
}
function drawHUD() {
  ctx.textAlign = "left";
  // top-left panel
  ctx.fillStyle = "rgba(0,0,0,0.45)";
  ctx.fillRect(12, 12, 250, 92);
  ctx.strokeStyle = "rgba(255,255,255,0.15)";
  ctx.strokeRect(12.5, 12.5, 250, 92);
  ctx.fillStyle = "#fff";
  ctx.font = "bold 13px 'Segoe UI', Arial, sans-serif";
  ctx.fillText("HEALTH", 22, 32);
  bar(88, 22, 160, 12, player.hp / player.maxHp, player.hp > 30 ? "#e5484d" : "#ff2222");
  ctx.fillText("HUNGER", 22, 54);
  bar(88, 44, 160, 12, player.hunger / player.maxHunger, player.hunger > 30 ? "#f5a623" : "#ff6a00");
  ctx.font = "12px 'Segoe UI', Arial, sans-serif";
  ctx.fillStyle = "#d8e8d8";
  ctx.fillText("Day " + day + (isNight ? "  ·  NIGHT" : "  ·  Daytime"), 22, 76);
  var clockFrac = isNight ? (timeOfDay - 0.55) / 0.45 : timeOfDay / 0.55;
  bar(22, 84, 226, 7, clockFrac, isNight ? "#7a6cff" : "#ffd76a");
  // top-right resources
  ctx.fillStyle = "rgba(0,0,0,0.45)";
  ctx.fillRect(W - 262, 12, 250, 92);
  ctx.strokeStyle = "rgba(255,255,255,0.15)";
  ctx.strokeRect(W - 261.5, 12.5, 250, 92);
  ctx.font = "bold 14px 'Segoe UI', Arial, sans-serif";
  ctx.fillStyle = "#a8e07a";
  ctx.fillText("Wood  " + player.wood, W - 248, 34);
  ctx.fillStyle = "#cfd4dc";
  ctx.fillText("Stone  " + player.stone, W - 248, 56);
  ctx.fillStyle = "#ff9fb0";
  ctx.fillText("Food  " + player.food + "  (E to eat)", W - 248, 78);
  ctx.fillStyle = "#ffd76a";
  ctx.font = "bold 12px 'Segoe UI', Arial, sans-serif";
  ctx.fillText("Kills " + kills + "   ·   Score " + score(), W - 248, 96);
  // bottom-left crafting help
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.fillRect(12, H - 34, 430, 22);
  ctx.fillStyle = "#e8e8e8";
  ctx.font = "12px 'Segoe UI', Arial, sans-serif";
  ctx.fillText("C: campfire (5 wood + 3 stone)    V: wall (4 wood)    Click: chop / gather / fight", 20, H - 19);
  // low health / hunger warnings
  if (player.hp < 30) {
    ctx.fillStyle = "rgba(229,72,77," + (0.5 + 0.4 * Math.sin(elapsed * 6)) + ")";
    ctx.font = "bold 16px 'Segoe UI', Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("LOW HEALTH — get to a campfire or eat!", W / 2, 130);
    ctx.textAlign = "left";
  } else if (player.hunger < 25) {
    ctx.fillStyle = "rgba(245,166,35," + (0.5 + 0.4 * Math.sin(elapsed * 6)) + ")";
    ctx.font = "bold 16px 'Segoe UI', Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("HUNGRY — press E to eat", W / 2, 130);
    ctx.textAlign = "left";
  }
  if (flashRed > 0) {
    ctx.fillStyle = "rgba(200,0,0," + flashRed * 0.5 + ")";
    ctx.fillRect(0, 0, W, H);
  }
}
function score() { return (day - 1) * 100 + kills * 25 + gathered * 5 + craftedCount * 10; }
function drawTitle() {
  ctx.fillStyle = "rgba(5,8,14,0.72)";
  ctx.fillRect(0, 0, W, H);
  // ember glow
  var g = ctx.createRadialGradient(W / 2, 200, 10, W / 2, 200, 320);
  g.addColorStop(0, "rgba(255,140,40,0.35)");
  g.addColorStop(1, "rgba(255,140,40,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffb347";
  ctx.font = "bold 15px 'Segoe UI', Arial, sans-serif";
  ctx.fillText("— A SURVIVAL GAME —", W / 2, 118);
  ctx.fillStyle = "#ffd76a";
  ctx.font = "bold 64px 'Segoe UI', Arial, sans-serif";
  ctx.fillText("EMBERFALL", W / 2, 185);
  ctx.fillStyle = "#fff";
  ctx.font = "bold 24px 'Segoe UI', Arial, sans-serif";
  ctx.fillText("Survive the Long Night", W / 2, 224);
  ctx.fillStyle = "#d8e8d8";
  ctx.font = "15px 'Segoe UI', Arial, sans-serif";
  ctx.fillText("You wash up alone on a wild island. Gather by day, build by dusk —", W / 2, 268);
  ctx.fillText("because when night falls, the shadow wolves come hunting.", W / 2, 290);
  ctx.fillStyle = "#a8e07a";
  ctx.font = "bold 14px 'Segoe UI', Arial, sans-serif";
  ctx.fillText("WASD / Arrows — move      Click — chop, gather, attack", W / 2, 336);
  ctx.fillText("E — eat      C — campfire      V — wooden wall      P — pause      M — sound", W / 2, 360);
  ctx.fillStyle = "#ffe9a8";
  ctx.font = "13px 'Segoe UI', Arial, sans-serif";
  ctx.fillText("Campfires heal you and hold the wolves back. Walls buy you time. Berries keep you fed.", W / 2, 396);
  ctx.fillText("Each dawn you survive is worth 100 points. How many nights can you last?", W / 2, 418);
  var pulse = 0.65 + 0.35 * Math.sin(elapsed * 3);
  ctx.globalAlpha = pulse;
  ctx.fillStyle = "#ffd76a";
  ctx.font = "bold 20px 'Segoe UI', Arial, sans-serif";
  ctx.fillText("CLICK OR PRESS ENTER TO BEGIN", W / 2, 480);
  ctx.globalAlpha = 1;
  ctx.fillStyle = "rgba(255,255,255,0.5)";
  ctx.font = "12px 'Segoe UI', Arial, sans-serif";
  ctx.fillText("Best played with sound on · No downloads, no accounts — just survive", W / 2, 540);
  ctx.textAlign = "left";
}
function drawPaused() {
  ctx.fillStyle = "rgba(5,8,14,0.6)";
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = "center";
  ctx.fillStyle = "#fff";
  ctx.font = "bold 44px 'Segoe UI', Arial, sans-serif";
  ctx.fillText("PAUSED", W / 2, H / 2 - 10);
  ctx.fillStyle = "#d8e8d8";
  ctx.font = "15px 'Segoe UI', Arial, sans-serif";
  ctx.fillText("Press P or click to keep surviving", W / 2, H / 2 + 26);
  ctx.textAlign = "left";
}
function drawGameOver() {
  ctx.fillStyle = "rgba(10,2,2,0.78)";
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = "center";
  ctx.fillStyle = "#ff6a6a";
  ctx.font = "bold 52px 'Segoe UI', Arial, sans-serif";
  ctx.fillText("THE NIGHT TOOK YOU", W / 2, 190);
  ctx.fillStyle = "#fff";
  ctx.font = "bold 22px 'Segoe UI', Arial, sans-serif";
  ctx.fillText("You survived " + (day - 1) + (day - 1 === 1 ? " night" : " nights") + "  ·  Score " + score(), W / 2, 240);
  ctx.fillStyle = "#d8e8d8";
  ctx.font = "15px 'Segoe UI', Arial, sans-serif";
  ctx.fillText("Wolves slain: " + kills + "      Resources gathered: " + gathered + "      Things built: " + craftedCount, W / 2, 278);
  ctx.fillText("Wood " + player.wood + "  ·  Stone " + player.stone + "  ·  Food " + player.food, W / 2, 304);
  var pulse = 0.65 + 0.35 * Math.sin(elapsed * 3);
  ctx.globalAlpha = pulse;
  ctx.fillStyle = "#ffd76a";
  ctx.font = "bold 20px 'Segoe UI', Arial, sans-serif";
  ctx.fillText("PRESS R OR CLICK TO TRY AGAIN", W / 2, 380);
  ctx.globalAlpha = 1;
  ctx.textAlign = "left";
}
function render() {
  ctx.save();
  if (shake > 0) ctx.translate(rand(-shake, shake), rand(-shake, shake));
  drawGround();
  ctx.save();
  ctx.translate(-cam.x, -cam.y);
  var all = [];
  for (var i = 0; i < trees.length; i++) all.push({ y: trees[i].y, f: drawTree, o: trees[i] });
  for (var j = 0; j < rocks.length; j++) all.push({ y: rocks[j].y, f: drawRock, o: rocks[j] });
  for (var k = 0; k < bushes.length; k++) all.push({ y: bushes[k].y, f: drawBush, o: bushes[k] });
  for (var w = 0; w < walls.length; w++) all.push({ y: walls[w].y, f: drawWall, o: walls[w] });
  for (var f = 0; f < fires.length; f++) all.push({ y: fires[f].y, f: drawFire, o: fires[f] });
  for (var e = 0; e < enemies.length; e++) all.push({ y: enemies[e].y, f: drawEnemy, o: enemies[e] });
  all.push({ y: player.y, f: drawPlayer, o: null });
  all.sort(function (a, b) { return a.y - b.y; });
  for (var n = 0; n < all.length; n++) all[n].f(all[n].o);
  drawParts();
  ctx.restore();
  drawNight();
  if (state === "playing" || state === "paused") drawHUD();
  if (state === "title") drawTitle();
  if (state === "paused") drawPaused();
  if (state === "over") drawGameOver();
  ctx.restore();
}
function frame(now) {
  var dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (state === "playing") update(dt);
  else if (state === "title" || state === "over") elapsed += dt;
  render();
  requestAnimationFrame(frame);
}
/* Debug / test handle (state for automated play-tests; getters so the
   arrays stay current across genWorld() re-creation on restart). */
window.EMBER = {
  state: function () { return state; },
  day: function () { return day; },
  isNight: function () { return isNight; },
  get player() { return player; },
  get enemies() { return enemies; },
  get fires() { return fires; },
  get walls() { return walls; },
  score: score
};
requestAnimationFrame(frame);
</script>
</body>
</html>`;

mkdirSync(outDir, { recursive: true });
writeFileSync(outFile, GAME_HTML, "utf8");
console.log("Wrote " + outFile + " (" + GAME_HTML.length + " bytes)");
