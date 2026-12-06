const screenCanvas = document.querySelector("#range");
const menuMusic = document.querySelector("#menu-music");
const music = document.querySelector("#range-music");
const endingMusic = document.querySelector("#ending-music");
const gameVolume = 0.18;
const menuVolume = 0.24;
const endingVolume = 0.48;
let musicFadeStart = null;
function fadeEnding() {
  const duration = endingMusic.duration;
  if (Number.isFinite(duration) && duration > 0) {
    const remaining = Math.max(0, duration-endingMusic.currentTime);
    endingMusic.volume = endingVolume*Math.min(1, endingMusic.currentTime/0.55, remaining/Math.min(3,duration/2));
  }
}
endingMusic.addEventListener("timeupdate", fadeEnding);
function animateEndingVolume() {
  fadeEnding();
  if (!endingMusic.paused && !endingMusic.ended) requestAnimationFrame(animateEndingVolume);
}
endingMusic.addEventListener("playing", animateEndingVolume);
const pistolSound = document.querySelector("#pistol-shot");
music.volume = gameVolume;
pistolSound.volume = 0.55;
const shotgunSound = document.querySelector("#shotgun-shot");
shotgunSound.volume = 0.5;
const sawSound = document.querySelector("#chainsaw-sound");
sawSound.volume = 0.43;
const sawIdle = document.querySelector("#chainsaw-idle");
const pickupSound = document.querySelector("#pickup-sound");
const doorSound = document.querySelector("#door-sound");
sawIdle.volume = 0.21;
pickupSound.volume = 0.48;
doorSound.volume = 0.42;
function playEffect(track) {
  track.currentTime = 0;
  track.play().catch(() => {});
}
function idleSaw() {
  if (hasSaw && !gameScreen.hidden && !document.hidden && sawSound.paused) {
    sawIdle.play().catch(() => {});
  }
}
sawSound.addEventListener("ended", idleSaw);
const hitSound = document.querySelector("#enemy-hit");
hitSound.volume = 0.4;
const announcements = [...document.querySelectorAll(".kill-announcement")];
let killCount = 0;
let currentAnnouncement;
let announcementUntil = 0;
const killTitles = ["FIRST BLOOD", "DOUBLE KILL", "TRIPLE KILL", "MEGA KILL", "MONSTER KILL", "KILLING SPREE"];
function announceKill(count) {
  killCount = count;
  const clip = announcements[count-1];
  if (!clip) return;
  if (currentAnnouncement) {
    currentAnnouncement.pause();
    currentAnnouncement.currentTime = 0;
  }
  currentAnnouncement = clip;
  announcementUntil = performance.now() + (Number.isFinite(clip.duration) && clip.duration > 0
    ? Math.max(1000, clip.duration*1000) : 1800);
  clip.volume = 0.65;
  clip.currentTime = 0;
  clip.play().catch(() => {});
}
function bindAudioToggle(selector, tracks) {
  const button = document.querySelector(selector);
  button.addEventListener("click", () => {
    const mute = !tracks[0].muted;
    for (const track of tracks) track.muted = mute;
    button.setAttribute("aria-pressed", String(!mute));
  });
}
bindAudioToggle("#toggle-music", [music, endingMusic, menuMusic]);
bindAudioToggle("#toggle-effects", [pistolSound, shotgunSound, hitSound, sawSound, sawIdle, pickupSound, doorSound, ...announcements]);

const fullscreenButton = document.querySelector("#toggle-fullscreen");
const gameShell = document.querySelector("#game-shell");
const fullscreenLabel = fullscreenButton.querySelector("span");
fullscreenButton.disabled = !document.fullscreenEnabled;
if (fullscreenButton.disabled) fullscreenButton.title = "Полный экран недоступен в этом браузере";
document.addEventListener("fullscreenchange", () => {
  fullscreenLabel.textContent = document.fullscreenElement === gameShell ? "Свернуть экран" : "Во весь экран";
});
fullscreenButton.addEventListener("click", async () => {
  try {
    if (document.fullscreenElement === gameShell) await document.exitFullscreen();
    else await gameShell.requestFullscreen();
  } catch {
    fullscreenButton.title = "Браузер не разрешил сменить режим экрана";
  }
});
const weaponLabel = document.querySelector("#weapon-label");
const ammoCount = document.querySelector("#ammo-count");
const pistol = { name:"Пистолет", capacity:7, loaded:7, reserve:60, reloadMs:950, cooldown:180, readyAt:0, sound:pistolSound };
const shotgun = { name:"Дробовик", capacity:6, loaded:6, reserve:20, reloadMs:1450, cooldown:680, readyAt:0, sound:shotgunSound };
let weapon = pistol;
let hasShotgun = false, hasSaw = false;
let reloadEnd = 0;

function showAmmo() {
  const status = reloadEnd ? " · Перезарядка…" :
    !weapon.loaded && !weapon.reserve ? " · Патроны кончились" : "";
  weaponLabel.textContent = weapon.name + status;
  ammoCount.textContent = weapon.loaded + " / " + weapon.reserve;
}
showAmmo();

function startReload() {
  if (hasSaw || reloadEnd || weapon.loaded === weapon.capacity || !weapon.reserve) return;
  reloadEnd = performance.now() + weapon.reloadMs;
  showAmmo();
}

function finishReload(now) {
  if (!reloadEnd || now < reloadEnd) return;
  const amount = Math.min(weapon.capacity - weapon.loaded, weapon.reserve);
  weapon.loaded += amount;
  weapon.reserve -= amount;
  reloadEnd = 0;
  showAmmo();
}

function equip(next) {
  if (hasSaw || weapon === next || (next === shotgun && !hasShotgun)) return;
  finishReload(performance.now());
  reloadEnd = 0;
  weapon = next;
  lastShot = -Infinity;
  showAmmo();
}

function startMusic() {
  if (music.paused && musicFadeStart === null) music.play().catch(() => {});
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    sawSound.pause();
    sawIdle.pause();
    music.pause();
    menuMusic.pause();
  } else {
    idleSaw();
    startMenuMusic();
  }
});
const pen = screenCanvas.getContext("2d");
const width = screenCanvas.width, height = screenCanvas.height;
const renderScale = width / 480;
const roomWidth = 12, roomDepth = 9, focal = 308 * renderScale;
const player = { x: 6, y: 12.5, angle: -Math.PI / 2 };
const keys = new Set(), marks = [];
const touchLayout = window.matchMedia("(any-pointer: coarse)");
let lastShot = -Infinity, walkPhase = 0;
let sway = 0, eyeHeight = 1.5;
pen.imageSmoothingEnabled = false;

// Each two-metre wall panel is sampled one vertical strip at a time.
function makePanel() {
  const panel = document.createElement("canvas");
  panel.width = 96;
  panel.height = 144;
  const g = panel.getContext("2d");
  const metal = g.createLinearGradient(0, 0, 0, 144);
  metal.addColorStop(0, "#363c42");
  metal.addColorStop(0.35, "#716f67");
  metal.addColorStop(1, "#44494a");
  g.fillStyle = metal;
  g.fillRect(0, 0, 96, 144);
  for (let i = 0; i < 250; i++) {
    g.fillStyle = i % 2 ? "#ffffff0e" : "#10131616";
    g.fillRect(i * 43 % 96, i * 57 % 143, 1 + i % 6, 1);
  }
  g.fillStyle = "#272d31";
  g.fillRect(0, 0, 4, 144);
  g.fillRect(0, 124, 96, 20);
  g.fillRect(8, 10, 80, 10);
  g.fillStyle = "#f4d197";
  g.fillRect(13, 12, 70, 4);
  return panel;
}
const plainPanel = makePanel();
const stained = makePanel();
const stain = stained.getContext("2d");
for (let i=0; i<5; i++) {
  const y = 55+i*4;
  stain.fillStyle = i%2 ? "#682e2c" : "#53282a";
  for (let j=0; j<8-i; j++) stain.fillRect(22+j*4,y+j,5,3);
  stain.fillRect(25+i*5,y+2,2,8+(i*7)%13);
}
const shutter = makePanel();
const steel = shutter.getContext("2d");
steel.fillStyle = "#333d40";
steel.fillRect(0,0,96,144);
for (let y=6; y<140; y+=14) {
  steel.fillStyle = "#536365";
  steel.fillRect(4,y,88,9);
  steel.fillStyle = "#697574";
  steel.fillRect(4,y,88,1);
}
steel.fillStyle = "#c5954a";
steel.fillRect(5,48,5,43);
steel.fillRect(86,48,5,43);
steel.fillStyle = "#d5d9bb";
steel.font = "bold 18px monospace";
steel.fillText("01",35,80);
const lockedPanel = makePanel();
const lockPaint = lockedPanel.getContext("2d");
lockPaint.drawImage(shutter,0,0);
lockPaint.fillStyle = "#252e2d";
lockPaint.fillRect(23,56,50,31);
lockPaint.fillStyle = "#e3b751";
lockPaint.font = "bold 18px monospace";
lockPaint.fillText("02",36,78);
lockPaint.fillRect(34,90,8,7);
lockPaint.fillRect(42,92,17,3);
lockPaint.fillRect(55,94,4,4);

// Each segment is horizontal or vertical, with an interval along that axis.
const door = {vertical:false, at:roomDepth, from:5, to:7, material:"door"};
const exitDoor = {vertical:false, at:0, from:5, to:7, material:"door"};
const finalDoor = {vertical:false, at:-19, from:5, to:7, material:"door"};
const reward = {x:6, y:-24};
const shotgunPickup = {x:6,y:-10};
const grate = {vertical:false,at:-25,from:5,to:7,material:"grate"};
let cutAt = null, secretAt = null;
let arenaEntered = false, finalDoorOpening = false;
let unlocked = false;
function nearExit() {
  return Math.hypot(player.x-6, player.y-exitDoor.at) < 1.65;
}
const walls = [
  {vertical:false, at:0, from:0, to:5},
  {vertical:false, at:0, from:7, to:roomWidth},
  exitDoor,
  {vertical:true, at:5, from:-1.5, to:0},
  {vertical:true, at:7, from:-1.5, to:0},
  {vertical:false, at:-1.5, from:-4, to:5},
  {vertical:false, at:-1.5, from:7, to:16},
  {vertical:true, at:-4, from:-19, to:-1.5, material:"furnace"},
  {vertical:true, at:16, from:-19, to:-1.5, material:"furnace"},
  {vertical:false, at:-19, from:-4, to:5, material:"furnace"},
  {vertical:false, at:-19, from:7, to:16, material:"furnace"},
  finalDoor,
  {vertical:true, at:5, from:-27, to:-19},
  {vertical:true, at:7, from:-27, to:-19},
  grate,
  {vertical:false, at:-27, from:5, to:7, material:"light"},
  {vertical:true, at:0, from:0, to:4},
  {vertical:true, at:0, from:6, to:roomDepth},
  {vertical:true, at:-5, from:2, to:4},
  {vertical:true, at:-5, from:4, to:6, material:"secret"},
  {vertical:true, at:-5, from:6, to:8},
  {vertical:false, at:2, from:-5, to:0},
  {vertical:false, at:8, from:-5, to:0},
  {vertical:true, at:roomWidth, from:0, to:roomDepth},
  {vertical:false, at:roomDepth, from:0, to:5, material:"stain"},
  {vertical:false, at:roomDepth, from:7, to:roomWidth},
  {vertical:true, at:3, from:roomDepth, to:14, material:"stain"},
  {vertical:true, at:9, from:roomDepth, to:14},
  {vertical:false, at:14, from:3, to:9},
  door
];
let openingDoor = false;
// Pairs of furnace pillars flank the central aisle.
for (const x of [1,10]) {
  for (const y of [-8,-14]) {
    walls.push(
      {vertical:true,at:x,from:y,to:y+1,material:"furnace"},
      {vertical:true,at:x+1,from:y,to:y+1,material:"furnace"},
      {vertical:false,at:y,from:x,to:x+1,material:"furnace"},
      {vertical:false,at:y+1,from:x,to:x+1,material:"furnace"}
    );
  }
}
const furnacePanel = makePanel();
const vent = furnacePanel.getContext("2d");
vent.fillStyle = "#312b2c";
vent.fillRect(4,28,88,84);
for (let y=35;y<103;y+=9) {
  vent.fillStyle = y<62 ? "#a0442d" : "#df8240";
  vent.fillRect(9,y,78,3);
}
vent.fillStyle = "#44403c";
for (const x of [21,47,72]) vent.fillRect(x,28,4,84);
const finalPanel = makePanel();
const finalPaint = finalPanel.getContext("2d");
finalPaint.drawImage(shutter,0,0);
finalPaint.fillStyle = "#352d29";
finalPaint.fillRect(22,54,52,32);
finalPaint.font = "bold 18px monospace";
finalPaint.fillStyle = "#ffb56f";
finalPaint.fillText("03",35,78);
const wallDepth = new Float32Array(width);

function canStand(x,y) {
  return walls.every(wall => {
    if (wall.from >= wall.to) return true;
    const along = wall.vertical ? y : x;
    const normal = (wall.vertical ? x : y)-wall.at;
    const gap = Math.max(0,wall.from-along,along-wall.to);
    return normal*normal+gap*gap >= 0.22**2;
  });
}

const demonColors = {
  d:"#33242e", g:"#885044", y:"#ffcf64", k:"#51313a",
  o:"#bd644a", t:"#dc8660", h:"#d3aa84"
};
const demonBody = [
  "      h  h      ",
  "     htooth     ",
  "     gykoyg     ",
  "    dgkhhkgd    ",
  "  hggotkkotgg   ",
  " hgotttootttog  ",
  " gookgtyytggoog ",
  " go  gtooog  go ",
  "dg   kgtogk  kog",
  "hg   gkkog    gh",
  "h    oggkg     h",
  "    kog  gok    ",
];
function makeSprite(rows, colors = demonColors) {
  const sprite = document.createElement("canvas");
  sprite.width = Math.max(...rows.map(row => row.length));
  sprite.height = rows.length;
  const brush = sprite.getContext("2d");
  rows.forEach((row,y) => [...row].forEach((pixel,x) => {
    if (pixel !== " ") {
      brush.fillStyle = colors[pixel];
      brush.fillRect(x,y,1,1);
    }
  }));
  return {sprite,rows};
}
const demonFrames = [
  ["    kog  ggo    ","    gg   kog    ","   ggo    kk    ","  hhhg          "],
  ["     gog  ogk   ","     gok   gg   ","     kk    ogg  ","           ghhh "]
].map(legs => makeSprite([...demonBody,...legs]));
const corpse = makeSprite([
  "   h                 ",
  "    hg          kgh  ",
  "    dogg  gooooggg   ",
  "  hgookgoottogkdh    ",
  "   kkkgorrgkoooggh   ",
  " ddrrrkddkrddggddddd ",
  "  rrbbrrrrbrrr  rr   ",
  "    rr   rr          ",
], {...demonColors, r:"#70232c", b:"#943339"});
const woundedFrames = demonFrames.map(({rows}) => makeSprite(rows.map((row,y) =>
  y === 6 || y === 7 ? row.slice(0,7)+"rr"+row.slice(9) : row
), {...demonColors,r:"#a02f36"}));
const demons = [
  { center:4, y:3.2, phase:0 },
  { center:7.8, y:1.9, phase:1.2 },
  { center:8.7, y:5.1, phase:3 }
].map(demon => ({...demon, x:demon.center+Math.sin(demon.phase), hp:2, pose:0, flashUntil:0}));
const demonWidth = 1.15, demonHeight = 1.85;
const shotgunFrame = makeSprite([
  "          ghhhhhhhhhhhhh",
  "    kkkkkggggggggggggggg",
  "  bbbkkkkoooook         ",
  " bbb   kk               ",
  "bbb                     "
], {g:"#56626a",h:"#bbc1ba",k:"#303235",o:"#b98251",b:"#765035"});
const arenaDemons = [[1,-4],[11,-5],[4,-9],[13,-11],[-1,-15],[8,-16]].map(([center,y],i) =>
  ({center,y,phase:i,x:center+Math.sin(i),hp:2,pose:0,flashUntil:0,arena:true}));
demons.push(...arenaDemons);
const initialDemons = demons.map(demon => ({...demon}));
function enterArena() {
  arenaEntered = true;
  if (arenaDemons.some(demon=>demon.hp===0)) return;
  killCount = 0;
  announcementUntil = 0;
  currentAnnouncement?.pause();
}
function nearFinalDoor() {
  return Math.hypot(player.x-6, player.y-finalDoor.at)<1.9;
}
const sawFrame = makeSprite([
  "    kkkkk                ",
  "   kk   kk      h h h h  ",
  "   koooook   hhhhhhhhhhh ",
  " kkoyyyookkkhgggggggggggh",
  " kkoykyooookhhhhhhhhhhhh ",
  "  koooookkk   h h h h h  ",
  "   kkkkk                 "
], {k:"#342c28",o:"#b8582d",y:"#ffbf5d",h:"#cfcdc1",g:"#677276"});
const roomKey = {x:-3.7, y:5, collected:false};
const drum = makeSprite([
  " dggggd ","gttttttg","goggggog","goggggog","gttttttg","gooyyoog",
  "goykkyog","gooyyoog","gttttttg","goggggog"," dkkkkd "
], {d:"#24282c",g:"#4e5750",t:"#929887",o:"#637064",k:"#383835",y:"#d9ad56"});
const beacon = makeSprite([
  "  kk  "," kyyk "," kyyk "," kotk "," kkkk ","  gg  ","  gg  ","  gg  "," gggg ","kkkkkk"
], {k:"#343636",y:"#ffe19a",o:"#e58945",t:"#bb5b38",g:"#757d77"});
const props = [
  {x:3.6,y:10,frame:drum}, {x:4.4,y:9.8,frame:drum},
  {x:0.45,y:3.7,frame:beacon}, {x:11.2,y:6.8,frame:drum},
  {x:-4.5,y:4.6,frame:beacon}, {x:-4.3,y:7.3,frame:drum}
];
const keyFrame = makeSprite([
  " gggg           ",
  "gghhgg          ",
  "gh  hghhhhhhhhh ",
  "gg  ggggggggggg ",
  " gggg     gg gg ",
], {g:"#b78136", h:"#ffe19a"});

function demonViews() {
  const c = Math.cos(player.angle), s = Math.sin(player.angle);
  return demons.map(demon => {
    const dx = demon.x-player.x, dy = demon.y-player.y;
    return {demon, depth:dx*c+dy*s, side:dy*c-dx*s};
  }).filter(view => view.depth > 0.06).sort((a,b) => a.depth-b.depth);
}

function ray(dx, dy) {
  let nearest = Infinity, surface, along;
  for (const wall of walls) {
    const direction = wall.vertical ? dx : dy;
    if (!direction || wall.from >= wall.to) continue;
    const distance = (wall.at-(wall.vertical ? player.x : player.y))/direction;
    if (distance <= 0 || distance >= nearest) continue;
    const u = wall.vertical ? player.y+dy*distance : player.x+dx*distance;
    if (u < wall.from-1e-8 || u > wall.to+1e-8) continue;
    nearest = distance;
    surface = wall;
    along = u;
  }
  return {depth:nearest,wall:surface,along};
}

function shoot() {
  const now = performance.now();
  if (hasSaw) {
    sawIdle.pause();
    playEffect(sawSound);
    const hit = ray(Math.cos(player.angle),Math.sin(player.angle));
    if (cutAt === null && hit.wall === grate && hit.depth < 1.65 && Math.abs(hit.along-6)<0.6) cutAt = now;
    return;
  }
  finishReload(now);
  if (reloadEnd || !weapon.loaded || now < weapon.readyAt) return;
  weapon.loaded--;
  weapon.readyAt = now + weapon.cooldown;
  lastShot = now;
  weapon.sound.currentTime = 0;
  weapon.sound.play().catch(() => {});
  const pellets = weapon === shotgun ? 7 : 1;
  const targets = demonViews().filter(view => view.demon.hp > 0);
  let landedHit = false;
  for (let i=0; i<pellets; i++) {
    const yaw = i ? (Math.random()-0.5)*0.14 : 0;
    const slope = i ? (Math.random()-0.5)*0.09 : 0;
    const angle = player.angle + yaw;
    const hit = ray(Math.cos(angle), Math.sin(angle));
    const target = targets.find(({demon,depth,side}) => {
      if (depth >= hit.depth*Math.cos(yaw)) return false;
      const x = Math.floor(16*(0.5+(depth*Math.tan(yaw)-side)/demonWidth));
      const y = Math.floor(16*(1-(eyeHeight+slope*depth/Math.cos(yaw))/demonHeight));
      return Boolean(demonColors[demonFrames[demon.pose].rows[y]?.[x]]);
    });
    if (target) {
      landedHit = true;
      if (target.demon.hp > 0 && --target.demon.hp === 0 && (target.demon.arena || !arenaEntered)) {
        const defeated = demons.filter(d => d.arena === target.demon.arena && d.hp === 0);
        announceKill(defeated.length);
        if (target.demon.arena && defeated.length === arenaDemons.length) musicFadeStart = now;
      }
      target.demon.flashUntil = now+120;
    } else if (hit.wall.material === "secret" && secretAt === null &&
        Math.abs(hit.along-5)<0.18 && Math.abs(eyeHeight+slope*hit.depth-1.5)<0.2) {
      secretAt = now;
    } else {
      marks.push({ ...hit, height: eyeHeight + slope*hit.depth });
    }
  }
  if (landedHit) {
    hitSound.currentTime = 0;
    hitSound.play().catch(() => {});
  }
  if (marks.length > 64) marks.splice(0, marks.length-64);
  showAmmo();
}

// First-person view: the bar points into the room, with the motor and grip up close.
const heldSaw = makeSprite([
  "        kk",
  "       kssk",
  "       ksak",
  "       ksask",
  "        ksakk",
  "        ksask",
  "        ksaask",
  "         ksask",
  "         ksaask",
  "         ksaaskk",
  "          ksaask",
  "          ksaaskk",
  "       kkkkkssask",
  "      kllllkkssask",
  "     klk   klkkask",
  "     klk   klkksskk",
  "    kggk  kkloooookk",
  "   kgttgkkkoohhhhhoock",
  "   kgttgkkoohhhooooocck",
  "  kggtgkkooohhoocccoccck",
  "  kgggkkcooohhooookkkkock",
  " kggggkccooohhooookllkock",
  " kgggkcccooohooocckkkkock",
  "kgggkccccocccccccccccocck",
  "gggkccckkkkkkccccccckggggk",
  "ggkccckllllllkccccckgtttggk",
  "gkccccckkkkkkcccccckgttggggk",
  "kcccccccccccccccccckgggggggk"
], {k:"#252629",s:"#81898b",a:"#dce1ce",l:"#656d68",o:"#b85825",h:"#ee9a48",c:"#793d29",g:"#583f35",t:"#a98163"});

function drawWeapon(kick, now) {
  if (hasSaw) {
    const cutting = cutAt !== null && now-cutAt<540;
    const zoom = Math.max(1, Math.round(3*renderScale));
    const vibration = !sawSound.paused || cutting ? Math.round(Math.sin(now/13)) : 0;
    const x = Math.round(width/2 - 12*zoom + Math.sin(walkPhase)*2*sway) + vibration;
    const y = height-heldSaw.sprite.height*zoom+2 + Math.round(sway*Math.cos(walkPhase)*2);
    pen.drawImage(heldSaw.sprite,x,y,heldSaw.sprite.width*zoom,heldSaw.sprite.height*zoom);
    if (cutting) {
      pen.fillStyle = "#ffcf72";
      for (let i=0;i<10;i++) {
        const distance = ((now-cutAt+i*19)%120)/5;
        pen.fillRect(width/2+Math.cos(i*2)*distance,height/2+Math.sin(i*2)*distance,2,1);
      }
    }
    return;
  }
  pen.save();
  const dip = reloadEnd ? 38*Math.sin(Math.PI*(reloadEnd-now)/weapon.reloadMs) : 0;
  pen.translate(width / 2 + Math.sin(walkPhase)*2*sway, height + (kick*8+dip)*renderScale);
  pen.scale(renderScale, renderScale);
  function shape(color, points) {
    pen.fillStyle = color;
    pen.beginPath();
    points.forEach(([x,y], i) => i ? pen.lineTo(x,y) : pen.moveTo(x,y));
    pen.closePath();
    pen.fill();
  }
  if (kick > 0.62) {
    shape("#ffac46", [[-5,-65],[-16,-85],[-4,-81],[0,-103],[6,-80],[16,-87],[6,-65]]);
    shape("#fff2bd", [[-4,-67],[0,-89],[5,-68]]);
  }
  if (weapon === shotgun) {
    // The wooden fore-end wraps around the single barrel.
    shape("#79503a", [[-12,-48],[11,-48],[20,-20],[16,-13],[-17,-13],[-21,-21]]);
    pen.fillStyle = "#412f28";
    for (let y=-42; y<=-24; y+=5) pen.fillRect(-14,y,28,2);
    shape("#252b2e", [[-11,-24],[-6,-63],[-3,-69],[2,-70],[6,-66],[11,-24]]);
    shape("#515c60", [[-8,-28],[-5,-62],[-2,-67],[1,-67],[4,-30]]);
    shape("#909491", [[-5,-60],[-2,-66],[0,-66],[-2,-48],[-4,-37],[-6,-37]]);
    pen.fillStyle = "#e0ab66";
    pen.fillRect(-1,-72,2,4);
    shape("#353b3c", [[-11,-32],[8,-33],[16,-23],[20,0],[-20,0],[-16,-24]]);
    shape("#667073", [[-11,-30],[6,-31],[9,-26],[-13,-24]]);
    shape("#242728", [[-13,-21],[13,-22],[17,-3],[10,-5],[6,-16],[-13,-15]]);
    pen.fillStyle = "#b69971";
    pen.fillRect(7,-20,5,2);
    shape("#9b755a", [[-40,0],[-29,-21],[-19,-35],[-13,-36],[-11,-32],[-18,-23],[-16,-14],[-22,0]]);
  } else {
    shape("#443932", [[-32,0],[-21,-23],[-10,-31],[13,-27],[33,0]]);
    shape("#95775c", [[-20,-21],[-10,-33],[10,-31],[19,-22],[14,-14],[-9,-12]]);
    shape("#25292a", [[-12,-39],[-8,-62],[-4,-68],[5,-68],[9,-61],[13,-41],[10,-20],[-10,-20]]);
    shape("#626e70", [[-10,-42],[-6,-62],[-2,-65],[4,-65],[7,-58],[8,-42]]);
    shape("#a3a99f", [[-9,-42],[-5,-60],[-3,-61],[-5,-43]]);
    shape("#464d4c", [[-10,-40],[10,-40],[8,-25],[-8,-25]]);
    pen.fillStyle = "#25292a";
    pen.fillRect(-8,-44,4,5);
    pen.fillRect(4,-44,4,5);
    pen.fillStyle = "#cbab75";
    pen.fillRect(-1,-69,2,4);
  }
  pen.restore();
}

const daylight = makePanel();
const sky = daylight.getContext("2d");
sky.fillStyle = "#bcd6cc";
sky.fillRect(0,0,96,144);
sky.fillStyle = "#f3e8b3";
sky.fillRect(54,22,17,17);
for (let x=0;x<96;x+=3) {
  const y = Math.round(88+7*Math.sin(x/12));
  sky.fillStyle = "#7e9581";
  sky.fillRect(x,y,3,144-y);
}
const bars = document.createElement("canvas");
bars.width=96; bars.height=144;
const iron=bars.getContext("2d");
iron.fillStyle="#333838";
for (let x=2;x<96;x+=12) iron.fillRect(x,0,5,144);
for (const y of [20,105]) iron.fillRect(0,y,96,6);
for (let x=0;x<96;x+=8) {
  iron.strokeStyle="#bca87c";
  iron.strokeRect(x,68+Math.round(Math.sin(x/96*Math.PI)*4),10,5);
}
const gratePanel = makePanel();
const photoPanel = makePanel();
const photoBase = makePanel();
const back = photoBase.getContext("2d");
back.fillStyle = "#e3d8bb";
back.fillRect(19,35,58,71);
const photo = new Image();
photo.onload = () => {
  back.drawImage(photo,22,38,52,65);
};
photo.src = document.querySelector(".game-view").dataset.johnny;
function drawPanels(now) {
  const g = gratePanel.getContext("2d");
  g.drawImage(daylight,0,0);
  const fall = cutAt === null ? 0 : Math.min(1,(now-cutAt)/540);
  g.drawImage(bars,0,Math.round(144*fall*fall));
  const p = photoPanel.getContext("2d");
  p.drawImage(photoBase,0,0);
  const drop = secretAt === null ? 0 : Math.min(1,(now-secretAt)/470);
  const offset = Math.round(121*drop*drop);
  p.fillStyle="#343b39";
  p.fillRect(12,39+offset,73,83);
  p.fillStyle="#67706a";
  p.fillRect(14,41+offset,69,2);
  p.fillStyle="#d7a964";
  p.fillRect(45,69+offset,7,7);
  p.fillStyle="#4a4234";
  p.fillRect(46,72+offset,5,1);
}

function draw(now) {
  drawPanels(now);
  const mid = height / 2;
  const forwardX = Math.cos(player.angle), forwardY = Math.sin(player.angle);
  pen.fillStyle = "#262b31";
  pen.fillRect(0,0,width,mid);
  pen.fillStyle = "#4c4943";
  pen.fillRect(0,mid,width,mid);
  // Floor grid projected from world coordinates so it stays put when turning.
  for (let row = mid + 1; row < height; row += 2) {
    const depth = focal * eyeHeight / (row - mid);
    if (depth > 16) continue;
    pen.fillStyle = "#383936";
    for (let x = 0; x < width; x += 2) {
      const offset = (x - width / 2) * depth / focal;
      const wx = player.x + forwardX * depth - forwardY * offset;
      const wy = player.y + forwardY * depth + forwardX * offset;
      if (Math.abs(wx-Math.round(wx)) < 0.014 || Math.abs(wy-Math.round(wy)) < 0.014) pen.fillRect(x,row,2,2);
    }
  }
  const kick = Math.max(0, 1 - (now - lastShot) / 135);
  for (let x = 0; x < width; x++) {
    const offset = (x - width / 2) / focal;
    const hit = ray(forwardX - forwardY * offset, forwardY + forwardX * offset);
    const h = focal * 3 / hit.depth;
    const top = mid - focal * (3 - eyeHeight) / hit.depth;
    wallDepth[x] = hit.depth;
    const material = hit.wall.material;
    let panel = plainPanel;
    if (material === "door") panel = hit.wall === exitDoor ? lockedPanel : shutter;
    if (hit.wall === finalDoor) panel = finalPanel;
    if (material === "furnace") panel = furnacePanel;
    if (material === "stain") panel = stained;
    if (material === "light") panel = daylight;
    if (material === "grate") panel = gratePanel;
    if (material === "secret") panel = photoPanel;
    const u = hit.along - (material === "door" || material === "grate" || material === "light" ? hit.wall.from : 0);
    let column = ((Math.floor(u*48)%96)+96)%96;
    if (material === "secret") column = 95-column;
    pen.drawImage(panel,column,0,1,144,x,top,1,h);
    pen.fillStyle = "rgba(10,14,19," + Math.min(0.53, hit.depth * 0.029 + Number(hit.wall.vertical)*0.1) + ")";
    pen.fillRect(x,top,1,h);
  }
  for (const mark of marks) {
    if ((mark.wall === grate && cutAt !== null) || (mark.wall.material === "secret" && secretAt !== null) ||
        (mark.wall === door && openingDoor) || (mark.wall === exitDoor && unlocked) ||
        (mark.wall === finalDoor && finalDoorOpening)) continue;
    const wx = (mark.wall.vertical ? mark.wall.at : mark.along) - player.x;
    const wy = (mark.wall.vertical ? mark.along : mark.wall.at) - player.y;
    const depth = wx*forwardX + wy*forwardY;
    if (depth <= 0.01) continue;
    const x = width/2 + focal * (wy*forwardX - wx*forwardY) / depth;
    if (x < 0 || x >= width || depth > wallDepth[Math.floor(x)]+0.02) continue;
    const size = Math.max(1, focal*0.035/depth);
    pen.fillStyle = "#251e19";
    const y = mid + focal * (eyeHeight-mark.height) / depth;
    pen.fillRect(x-size/2,y-size/2,size,size);
  }
  const sprites = demonViews().map(({demon,depth,side}) => {
    const fallen = demon.hp === 0;
    const poses = demon.hp === 1 ? woundedFrames : demonFrames;
    return {depth,side,frame:fallen ? corpse : poses[demon.pose],
      spriteWidth:fallen ? 1.55 : demonWidth, spriteHeight:fallen ? 0.36 : demonHeight,
      flash:!fallen && demon.flashUntil > now};
  });
  function addPickup(item,frame,spriteWidth,spriteHeight) {
    const dx = item.x-player.x, dy = item.y-player.y;
    const depth = dx*forwardX+dy*forwardY;
    if (depth > 0.06) sprites.push({depth,side:dy*forwardX-dx*forwardY,
      frame,spriteWidth,spriteHeight});
  }
  if (!roomKey.collected) addPickup(roomKey,keyFrame,0.95,0.3);
  for (const prop of props) addPickup(prop, prop.frame, prop.frame===drum ? 0.68 : 0.4, 1);
  if (unlocked && !hasShotgun) addPickup(shotgunPickup,shotgunFrame,1.5,0.34);
  if (finalDoorOpening && !hasSaw) addPickup(reward,sawFrame,1.35,0.49);
  for (const {depth,side,frame,spriteWidth,spriteHeight,flash} of sprites.sort((a,b)=>b.depth-a.depth)) {
    const scale = focal/depth;
    const x = width/2+(side-spriteWidth/2)*scale;
    const y = mid+(eyeHeight-spriteHeight)*scale;
    if (flash) pen.filter = "brightness(1.9)";
    const projectedWidth = spriteWidth*scale;
    for (let col=Math.max(0,Math.ceil(x-0.5)); col<Math.min(width,x+projectedWidth-0.5); col++) {
      if (depth >= wallDepth[col]) continue;
      const source = Math.floor((col+0.5-x)*frame.sprite.width/projectedWidth);
      pen.drawImage(frame.sprite,source,0,1,frame.sprite.height,col,y,1,spriteHeight*scale);
    }
    pen.filter = "none";
  }
  pen.fillStyle = "#f0e2c6";
  pen.fillRect(width/2-3,mid,2,1);
  pen.fillRect(width/2+2,mid,2,1);
  pen.fillRect(width/2,mid-3,1,2);
  pen.fillRect(width/2,mid+2,1,2);
  drawWeapon(kick,now);
  drawHud(now);
}

function drawHud(now) {
  pen.save();
  pen.font = "bold 8px monospace";
  const label = hasSaw ? "Бензопила" : weapon.name;
  const boxWidth = 64;
  const top = touchLayout.matches ? 4 : height-29;
  pen.fillStyle = "#191917";
  pen.fillRect(4,top,boxWidth,25);
  pen.fillStyle = "#bd915c";
  pen.fillRect(4,top,2,25);
  pen.fillStyle = "#e7d5b9";
  pen.fillText(label,9,top+9);
  pen.fillStyle = "#ffda8b";
  pen.font = "bold 12px monospace";
  pen.fillText(hasSaw ? "∞" : ammoCount.textContent,9,top+22);
  if (reloadEnd) {
    const progress = 1 - (reloadEnd-now)/weapon.reloadMs;
    const head = Math.floor(progress*16)%8;
    for (let i=0; i<8; i++) {
      const angle = i*Math.PI/4;
      const trail = (head-i+8)%8;
      pen.fillStyle = trail === 0 ? "#fff0bc" : trail < 3 ? "#d29e61" : "#604f40";
      pen.fillRect(59+Math.round(4*Math.sin(angle)),top+12-Math.round(4*Math.cos(angle)),2,2);
    }
  }
  const blockedExit = nearFinalDoor() && arenaDemons.some(demon=>demon.hp>0);
  if (roomKey.collected && !unlocked) {
    pen.drawImage(keyFrame.sprite,width-40,touchLayout.matches ? 6 : height-18,32,10);
  }
  if ((hasSaw && cutAt === null) || blockedExit || (!unlocked && !roomKey.collected && nearExit())) {
    const keyLabel = hasSaw ? "Распилите цепь" : blockedExit ? "Избавьтесь от врагов" : "Требуется ключ";
    pen.font = "bold 10px monospace";
    const size = Math.ceil(pen.measureText(keyLabel).width)+10;
    const y = height/2+13;
    pen.fillStyle = "#191917";
    pen.fillRect(Math.floor((width-size)/2),y,size,14);
    pen.fillStyle = "#ffda8b";
    pen.textAlign = "center";
    pen.fillText(keyLabel,width/2,y+10);
  }
  if (now < announcementUntil) {
    pen.textAlign = "center";
    pen.font = "bold 15px monospace";
    const title = killTitles[killCount-1];
    const y = Math.round(height*0.23);
    pen.fillStyle = "#382023";
    pen.fillText(title,width/2+1,y+2);
    pen.fillStyle = "#ffd18a";
    pen.fillText(title,width/2,y);
  }
  pen.restore();
}

const controls = ["KeyW","KeyS","KeyA","KeyD","ArrowLeft","ArrowRight","Space","KeyR","Digit1","Digit2"];
screenCanvas.addEventListener("keydown", event => {
  if (event.code === "ArrowUp" || event.code === "ArrowDown") {
    event.preventDefault(); // Keep the focused game in view.
    return;
  }
  if (!controls.includes(event.code)) return;
  event.preventDefault();
  keys.add(event.code);
  startMusic();
  if (event.code === "Space" && !event.repeat) shoot();
  if (event.code === "KeyR" && !event.repeat) startReload();
  if (event.code === "Digit1") equip(pistol);
  if (event.code === "Digit2") equip(shotgun);
});
window.addEventListener("keyup", event => keys.delete(event.code));
const stick = document.querySelector("#stick");
const knob = stick.querySelector("span");
const fireButton = document.querySelector("#touch-fire");
const switchButton = document.querySelector("#touch-switch");
let stickId = null, lookId = null, lookX = 0;
let strafe = 0, forward = 0;
function centerStick() {
  stickId = null;
  stick.hidden = true;
  strafe = forward = 0;
  knob.style.transform = "";
}
function release() { keys.clear(); centerStick(); lookId = null; }
window.addEventListener("blur", release);
window.addEventListener("resize", release);
screenCanvas.addEventListener("blur", () => keys.clear());
document.addEventListener("visibilitychange", release);
function captureGameMouse(event) {
  const isMouse = event.pointerType === "mouse" ||
    (event.pointerType === undefined && event.detail > 0 && window.matchMedia("(pointer: fine)").matches);
  if (isMouse && !document.pointerLockElement) screenCanvas.requestPointerLock?.()?.catch(() => {});
}

screenCanvas.addEventListener("pointerdown", event => {
  if (event.button !== 0 || event.pointerType === "touch") return;
  screenCanvas.focus({preventScroll:true});
  startMusic();
  shoot();
  captureGameMouse(event);
});
document.addEventListener("mousemove", event => {
  if (document.pointerLockElement === screenCanvas) player.angle += event.movementX * 0.0025;
});
function moveStick(event) {
  if (event.pointerId !== stickId) return;
  const box = stick.getBoundingClientRect();
  const radius = box.width * 0.30;
  const x = (event.clientX - box.left - box.width/2) / radius;
  const y = (event.clientY - box.top - box.height/2) / radius;
  const length = Math.max(1, Math.hypot(x,y));
  strafe = x / length;
  forward = -y / length;
  knob.style.transform = `translate(${strafe*radius}px, ${-forward*radius}px)`;
}
function placeStick(event, x, y) {
  if (stickId !== null) return;
  stickId = event.pointerId;
  stick.style.left = x + "px";
  stick.style.top = y + "px";
  stick.hidden = false;
  screenCanvas.setPointerCapture(stickId);
}
screenCanvas.addEventListener("pointermove", moveStick);
for (const surface of [screenCanvas, fireButton]) {
  surface.addEventListener("pointerdown", event => {
    if (surface === screenCanvas) {
      if (event.pointerType !== "touch") return;
      const box = surface.getBoundingClientRect();
      const x = event.clientX - box.left;
      if (x < box.width/2) {
        placeStick(event, x, event.clientY-box.top);
        return;
      }
    } else {
      if (event.button !== 0) return;
      startMusic();
      shoot();
    }
    if (lookId !== null) return;
    lookId = event.pointerId;
    lookX = event.clientX;
    surface.setPointerCapture(lookId);
  });
  surface.addEventListener("pointermove", event => {
    if (event.pointerId !== lookId) return;
    player.angle += (event.clientX-lookX) * Math.PI / (screenCanvas.clientWidth * 0.65);
    lookX = event.clientX;
  });
}
for (const surface of [screenCanvas, fireButton]) {
  for (const type of ["pointerup","pointercancel","lostpointercapture"]) {
    surface.addEventListener(type, event => {
      if (event.pointerId === stickId) centerStick();
      if (event.pointerId === lookId) lookId = null;
    });
  }
}
document.querySelector("#touch-reload").addEventListener("click", startReload);
switchButton.addEventListener("click", () => equip(weapon === pistol ? shotgun : pistol));
fireButton.addEventListener("click", event => { if (event.detail === 0) shoot(); });
let previous = performance.now();
const resultScreen = document.querySelector("#demo-ending");
const gameScreen = document.querySelector("#game");
const menuScreen = document.querySelector("#title-screen");
const gameView = document.querySelector(".game-view");
function pickup(flashClass) {
  playEffect(pickupSound);
  gameView.classList.remove("key-flash", "weapon-flash");
  void gameView.offsetWidth; // Restart the glow even for consecutive weapon pickups.
  gameView.classList.add(flashClass);
}
function endGame(won) {
  release();
  sawSound.pause();
  sawIdle.pause();
  if (document.pointerLockElement === screenCanvas) document.exitPointerLock();
  music.pause();
  if (won) {
    endingMusic.currentTime = 0;
    endingMusic.volume = 0;
    endingMusic.play().catch(() => {});
  }
  gameScreen.hidden = true;
  resultScreen.dataset.result = won ? "win" : "loss";
  document.querySelector("#secret-paw").hidden = !won || secretAt === null;
  resultScreen.hidden = false;
  document.querySelector("#ending-title").focus({preventScroll:true});
}
function frame(now) {
  if (musicFadeStart !== null) {
    music.volume = gameVolume*Math.max(0,1-(now-musicFadeStart)/2200);
    if (music.volume === 0 && !music.paused) music.pause();
  }
  if (pistol.loaded+pistol.reserve+(hasShotgun ? shotgun.loaded+shotgun.reserve : 0) === 0 && musicFadeStart === null) {
    endGame(false);
    return;
  }
  finishReload(now);
  if (!hasSaw && weapon.loaded === 0 && weapon.reserve > 0 && !reloadEnd) startReload();
  const dt = Math.min(0.05, (now-previous)/1000);
  previous = now;
  for (const demon of demons) {
    if (demon.hp <= 0) continue;
    demon.phase += dt*0.85;
    demon.x = demon.center+Math.sin(demon.phase);
    demon.pose = Math.floor(demon.phase*5)%2;
  }
  player.angle += (keys.has("ArrowRight") - keys.has("ArrowLeft")) * dt * 2;
  const f = keys.has("KeyW") - keys.has("KeyS") + forward;
  const s = keys.has("KeyD") - keys.has("KeyA") + strafe;
  const length = Math.hypot(f,s);
  const oldX = player.x, oldY = player.y;
  if (!openingDoor && Math.abs(player.x-6)<1.1 && Math.abs(player.y-roomDepth)<1.2) {
    openingDoor = true;
    playEffect(doorSound);
  }
  if (openingDoor) door.from = Math.min(door.to,door.from+dt*2.7);
  if (!unlocked && roomKey.collected && nearExit()) {
    unlocked = true;
    playEffect(doorSound);
    document.querySelector("#inventory-key").hidden = true;
  }
  if (unlocked) exitDoor.from = Math.min(exitDoor.to,exitDoor.from+dt*2.7);
  if (length) {
    const distance = dt * 5.4 / Math.max(1,length);
    const x = player.x + distance*(f*Math.cos(player.angle)-s*Math.sin(player.angle));
    const y = player.y + distance*(f*Math.sin(player.angle)+s*Math.cos(player.angle));
    if (canStand(x,player.y)) player.x = x;
    if (canStand(player.x,y)) player.y = y;
  }
  const travel = Math.hypot(player.x-oldX, player.y-oldY);
  if (!arenaEntered && player.y < -1.5) enterArena();
  if (!finalDoorOpening && nearFinalDoor() && arenaEntered && arenaDemons.every(demon=>demon.hp===0)) {
    finalDoorOpening = true;
    playEffect(doorSound);
  }
  if (finalDoorOpening) finalDoor.from = Math.min(finalDoor.to,finalDoor.from+dt*2.7);
  if (!hasShotgun && unlocked && Math.hypot(player.x-shotgunPickup.x,player.y-shotgunPickup.y)<0.8) {
    hasShotgun = true;
    pickup("weapon-flash");
    switchButton.hidden = false;
    equip(shotgun);
  }
  if (!hasSaw && finalDoorOpening && Math.hypot(player.x-reward.x,player.y-reward.y)<0.75) {
    hasSaw = true;
    switchButton.hidden = true;
    pickup("weapon-flash");
    idleSaw();
    reloadEnd = 0;
    weaponLabel.textContent = "Бензопила";
    ammoCount.textContent = "∞";
  }
  if (cutAt !== null && now-cutAt >= 540) grate.from = grate.to;
  const sunlight = hasSaw && grate.from === grate.to ? Math.max(0, Math.min(1, grate.at+0.25-player.y)) : 0;
  if (sunlight >= 1) {
    endGame(true);
    return;
  }
  if (!roomKey.collected && Math.hypot(player.x-roomKey.x,player.y-roomKey.y)<0.65) {
    roomKey.collected = true;
    pickup("key-flash");
    document.querySelector("#inventory-key").hidden = false;
  }
  walkPhase += travel * 1.65;
  const targetSway = travel > 0.00001 ? 1 : 0;
  sway += (targetSway - sway) * (1 - Math.exp(-14 * dt));
  eyeHeight = 1.5 + 0.025 * sway * Math.sin(2 * walkPhase);
  draw(now);
  if (sunlight > 0) {
    pen.fillStyle = `rgba(255,255,255,${sunlight})`;
    pen.fillRect(0,0,width,height);
  }
  requestAnimationFrame(frame);
}
function beginGame(event) {
  menuMusic.pause();
  menuMusic.currentTime = 0;
  resetRun();
  menuScreen.hidden = true;
  resultScreen.hidden = true;
  gameScreen.hidden = false;
  screenCanvas.focus({preventScroll:true});
  captureGameMouse(event);
  startMusic();
  previous = performance.now();
  requestAnimationFrame(frame);
}
document.querySelector("#start-game").addEventListener("click", beginGame);
document.querySelector("#restart-game").addEventListener("click", beginGame);
document.querySelector("#return-menu").addEventListener("click", () => {
  endingMusic.pause();
  currentAnnouncement?.pause();
  resultScreen.hidden = true;
  menuScreen.hidden = false;
  startMenuMusic();
  document.querySelector("#start-game").focus({preventScroll:true});
});
function startMenuMusic() {
  if (menuScreen.hidden || document.hidden || menuMusic.muted || !menuMusic.paused) return;
  menuMusic.volume = 0.001;
  menuMusic.play().catch(() => {});
}
let menuFadeFrame;
menuMusic.addEventListener("playing", () => {
  cancelAnimationFrame(menuFadeFrame);
  const start = performance.now();
  function fade(now) {
    if (menuMusic.paused || menuScreen.hidden) return;
    const progress = Math.min(1, (now-start)/650);
    menuMusic.volume = menuVolume*progress;
    if (progress < 1) menuFadeFrame = requestAnimationFrame(fade);
  }
  menuFadeFrame = requestAnimationFrame(fade);
});
// Retry from a menu gesture on browsers that block audible autoplay.
document.addEventListener("click", startMenuMusic);
document.addEventListener("keydown", startMenuMusic);
window.addEventListener("pageshow", startMenuMusic);
startMenuMusic();
function resetRun() {
  endingMusic.pause();
  musicFadeStart = null;
  music.volume = gameVolume;
  gameView.classList.remove("key-flash", "weapon-flash");
  music.currentTime = 0;
  currentAnnouncement?.pause();
  killCount = 0;
  announcementUntil = 0;
  Object.assign(player,{x:6,y:12.5,angle:-Math.PI/2});
  demons.forEach((d,i)=>Object.assign(d,initialDemons[i]));
  for (const gate of [door,exitDoor,finalDoor,grate]) gate.from = 5;
  cutAt = secretAt = null;
  hasShotgun = hasSaw = false;
  switchButton.hidden = true;
  arenaEntered = finalDoorOpening = openingDoor = unlocked = roomKey.collected = false;
  document.querySelector("#inventory-key").hidden = true;
  weapon = pistol;
  Object.assign(pistol,{loaded:pistol.capacity,reserve:60,readyAt:0});
  Object.assign(shotgun,{loaded:shotgun.capacity,reserve:20,readyAt:0});
  marks.length = 0;
  reloadEnd = walkPhase = sway = 0;
  eyeHeight = 1.5;
  lastShot = -Infinity;
  release();
  showAmmo();
}
