const { Engine, Bodies, World } = Matter;

let engine, world;
let physicsBodies = [];

let ripples = [];

let poemLines = [];
let nextIndex = 0;
let fetchingPoem = false;
let poemCount = 0;
let currentPoemIndex = -1;

let currentAudio = null;
let nextAudioBlob = null;
let nextAudioFor = -1;
let audioUnlocked = false;

const PALETTE = [
  { box: [16, 22, 20], stroke: [80, 98, 94], text: [165, 195, 188] }, // 1 gray-green
  { box: [28, 20, 16], stroke: [122, 90, 75], text: [210, 175, 158] }, // 2 brown/taupe
  { box: [12, 32, 42], stroke: [58, 158, 192], text: [158, 222, 245] }, // 3 steel blue
  { box: [22, 24, 16], stroke: [101, 107, 82], text: [190, 200, 165] }, // 4 olive
  { box: [12, 20, 28], stroke: [50, 85, 115], text: [140, 185, 220] }, // 5 dark navy
  { box: [10, 30, 42], stroke: [58, 160, 197], text: [152, 220, 248] }, // 6 medium blue
  { box: [28, 22, 18], stroke: [125, 96, 80], text: [215, 185, 168] }, // 7 warm brown
  { box: [14, 18, 26], stroke: [55, 70, 95], text: [155, 170, 200] }, // 8 charcoal
  { box: [30, 30, 28], stroke: [176, 173, 165], text: [228, 226, 220] }, // 9 silver
  { box: [8, 28, 36], stroke: [30, 104, 128], text: [120, 200, 228] }, // 10 teal
];

const FONT_SIZE = 20;
const BOX_H = 36;
const BOX_PAD = 28;

function setup() {
  createCanvas(windowWidth, windowHeight).parent(document.body);
  textFont("Georgia");
  textSize(FONT_SIZE);

  engine = Engine.create();
  engine.gravity.y = 1.8;
  world = engine.world;
  addWalls();

  fetchPoem();
}

function addWalls() {
  World.add(world, [
    Bodies.rectangle(width / 2, height + 25, width * 2, 50, { isStatic: true }),
    Bodies.rectangle(-25, height / 2, 50, height * 2, { isStatic: true }),
    Bodies.rectangle(width + 25, height / 2, 50, height * 2, {
      isStatic: true,
    }),
  ]);
}

async function fetchPoemLines() {
  const prompt =
    "Write a melancholic English poem with EXACTLY 8 lines. " +
    'Number every line like this: "1. ", "2. ", ... "8. ". ' +
    "Each line must be a short phrase under 8 words. " +
    "Write all 8 numbered lines. Do not stop early. " +
    "Output only the 8 numbered lines, nothing else.";

  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch("/api/gemini-chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: prompt }),
    });
    const data = await res.json();
    const lines = data.text
      .trim()
      .split("\n")
      .map((l) => l.replace(/^\d+[\.\)]\s*/, "").trim())
      .filter((l) => l.length > 0);
    if (lines.length >= 8) return lines;
  }
  return [];
}

async function fetchPoem() {
  if (fetchingPoem) return;
  fetchingPoem = true;

  const myIndex = poemCount++;
  const color = PALETTE[myIndex % PALETTE.length];

  if (poemLines.length === 0) setStatus("generating poem…");

  const newLines = await fetchPoemLines();
  if (newLines.length === 0) {
    fetchingPoem = false;
    return;
  }

  poemLines.push(
    ...newLines.map((text) => ({ text, color, poemIndex: myIndex })),
  );
  fetchingPoem = false;
  setStatus("click to drop a line");

  fetch("/api/sfx", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      prompt:
        newLines.slice(0, 2).join(", ") +
        ", soft ambient drone, melancholic atmosphere, quiet and slow",
    }),
  })
    .then((r) => (r.ok ? r.blob() : null))
    .then((blob) => {
      if (!blob) return;
      nextAudioBlob = blob;
      nextAudioFor = myIndex;
      if (audioUnlocked && currentPoemIndex === myIndex) swapAudio();
    });
}

function swapAudio() {
  if (!nextAudioBlob) return;
  if (currentAudio) {
    currentAudio.pause();
    currentAudio = null;
  }
  currentAudio = new Audio(URL.createObjectURL(nextAudioBlob));
  currentAudio.loop = true;
  currentAudio.volume = 0.4;
  currentAudio.play().catch(() => {});
  nextAudioBlob = null;
  nextAudioFor = -1;
}

function mousePressed() {
  if (poemLines.length === 0 || nextIndex >= poemLines.length) return;

  const line = poemLines[nextIndex++];

  if (line.poemIndex !== currentPoemIndex) {
    currentPoemIndex = line.poemIndex;
    if (audioUnlocked) swapAudio();
  }

  if (!audioUnlocked) {
    audioUnlocked = true;
    swapAudio();
  }

  textSize(FONT_SIZE);
  const bw = textWidth(line.text) + BOX_PAD;
  const spawnX = constrain(mouseX, bw / 2 + 2, width - bw / 2 - 2);

  const body = Bodies.rectangle(spawnX, -BOX_H, bw, BOX_H, {
    restitution: 0.05,
    friction: 0.55,
    frictionAir: 0.012,
    frictionStatic: 0.5,
  });
  body._text = line.text;
  body._color = line.color;
  body._w = bw;
  body._h = BOX_H;
  World.add(world, body);
  physicsBodies.push(body);

  spawnDecorations(mouseX, mouseY);
  ripples.push({ x: mouseX, y: mouseY, r: 8, alpha: 160 });

  if (poemLines.length - nextIndex < 8 && !fetchingPoem) fetchPoem();
}

function spawnDecorations(x, y) {
  const count = floor(random(2, 5));
  for (let i = 0; i < count; i++) {
    const c = PALETTE[floor(random(PALETTE.length))];
    const size = random(8, 26);
    const sx = constrain(x + random(-55, 55), size + 2, width - size - 2);
    const sy = y + random(-30, 20);
    const opts = { restitution: 0.28, friction: 0.4, frictionAir: 0.009 };

    let body;
    const type = floor(random(3));

    if (type === 0) {
      body = Bodies.circle(sx, sy, size, opts);
      body._shape = "circle";
    } else if (type === 1) {
      const sides = floor(random(3, 8));
      body = Bodies.polygon(sx, sy, sides, size, opts);
      body._shape = "poly";
    } else {
      const dw = random(12, 38),
        dh = random(10, 26);
      body = Bodies.rectangle(sx, sy, dw, dh, opts);
      body._shape = "rect";
      body._dw = dw;
      body._dh = dh;
    }

    body._color = c;
    body._isDecor = true;
    World.add(world, body);
    physicsBodies.push(body);
  }
}

function draw() {
  background(10, 10, 20);
  Engine.update(engine, 1000 / 60);

  textAlign(CENTER, CENTER);
  textSize(FONT_SIZE);

  noFill();
  strokeWeight(1.5);
  for (let i = ripples.length - 1; i >= 0; i--) {
    const rp = ripples[i];
    stroke(255, 255, 255, rp.alpha);
    circle(rp.x, rp.y, rp.r * 2);
    rp.r += 3.5;
    rp.alpha -= 14;
    if (rp.alpha <= 0) ripples.splice(i, 1);
  }

  for (const body of physicsBodies) {
    const { x, y } = body.position;
    const c = body._color;

    if (body._isDecor) {
      fill(...c.box);
      stroke(...c.stroke);
      strokeWeight(1);
      if (body._shape === "circle") {
        circle(x, y, body.circleRadius * 2);
      } else {
        beginShape();
        for (const v of body.vertices) vertex(v.x, v.y);
        endShape(CLOSE);
      }
    } else {
      push();
      translate(x, y);
      rotate(body.angle);
      fill(...c.box);
      stroke(...c.stroke);
      strokeWeight(1);
      rectMode(CENTER);
      rect(0, 0, body._w, body._h, 4);
      noStroke();
      fill(...c.text);
      text(body._text, 0, 1);
      pop();
    }
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function setStatus(msg) {
  document.getElementById("status").textContent = msg;
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
}
