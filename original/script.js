/* =====================================================================
   SOFTWARE ENGINEERING WRAPPED - script.js
   1. DATA & SETTINGS   <- change your numbers here and every slide updates itself
   2. STATS             totals worked out from DATA (you don't need to touch this)
   3. BUILD             fills the slides with your data
   4. SCROLLING         side dots, keyboard, reveal animations, count-ups
   5. QUIZ
   6. COURSE CARDS      and the hidden code underneath them
   7. RECEIPT & SHARING
   8. SOUND & FEEDBACK  sound effects, vibrations and confetti
   9. BACKGROUND        the grid on top of the slides
   ===================================================================== */

/* ---------- 1. DATA & SETTINGS ---------- */
const DATA = {
  year: "2026", // in quotes so it shows as 2026, not 2,026
  subject: "Software Engineering",
  degree: "BSc Software Engineering",
  faculty: "Faculty of Engineering",
  school: "Canadian Institute of Technology",
  city: "Tirana, Albania",
  link: "https://claude.ai/artifact/8eo7AAjXCmMQBN25jdc7ht", // the link the Copy link button copies
  secret: "good luck", // the hidden message under the course cards, shown in binary
  absences: 3, // missed sessions, one hour each

  // grade = your midterm exam grade (%). seminar + lab = your hours in class for that course.
  // The seminar/lab split below is a placeholder (half and half): change it to your real hours.
  courses: [
    { name: "Calculus I", field: "Mathematics", grade: 97, seminar: 16, lab: 16,
      about: "Limits, derivatives and integrals mastered. Your strongest analytical performance of the semester so far." },
    { name: "AI Fundamentals in Business", field: "Artificial intelligence", grade: 95, seminar: 14, lab: 14,
      about: "Applied machine learning workflows, automation strategy and real-world business decision models." },
    { name: "Computer Applications", field: "Computing", grade: 92, seminar: 13, lab: 13,
      about: "Hands-on software labs, productivity tools and technical problem-solving exercises." },
    { name: "Introduction to Economics", field: "Economics", grade: 89, seminar: 12, lab: 12,
      about: "Micro and macroeconomic principles connecting market dynamics to modern tech industries." },
    { name: "Academic Reading and Writing", field: "Communication", grade: 86, seminar: 12, lab: 12,
      about: "Research structure, clear technical documentation and formal academic argument." },
  ],
};

// Switch features on and off here
const SETTINGS = {
  sound: true,      // sound effects (the button in the top left, or the M key, switches them off)
  haptics: true,    // small vibrations on phones that support them
  background: true, // the grid on top of the slides
};

/* ---------- 2. STATS ---------- */
const sum = (list, key) => list.reduce((total, item) => total + item[key], 0);
DATA.courses.forEach((course) => (course.hours = course.seminar + course.lab)); // total hours per course
const ranked = [...DATA.courses].sort((a, b) => b.grade - a.grade); // best midterm grade first
const hours = sum(DATA.courses, "hours");

const STATS = {
  ...DATA,
  top: ranked[0],
  hours,
  rate: (hours / (hours + DATA.absences)) * 100, // percentage of hours attended
  average: sum(DATA.courses, "grade") / DATA.courses.length,
};

/* Small helpers */
const $ = (css, root = document) => root.querySelector(css);         // find one element
const $$ = (css, root = document) => [...root.querySelectorAll(css)]; // find all matching elements
const get = (path) => path.split(".").reduce((obj, key) => obj[key], STATS); // "top.name" -> value
const fmt = (value, decimals = Number.isInteger(value) ? 0 : 1) => typeof value === "number"
  ? value.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
  : value; // 1340 -> "1,340", 97.81 -> "97.8"
const shuffle = (list) => list.map((item) => [Math.random(), item]).sort((a, b) => a[0] - b[0]).map((pair) => pair[1]);
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ---------- 3. BUILD ---------- */
document.title = `${DATA.subject} Wrapped ${DATA.year}`;
$$("[data-bind]").forEach((el) => (el.textContent = fmt(get(el.dataset.bind))));

// Attendance grid: one square per hour, with the missed hours spread out evenly
const sessions = hours + DATA.absences;
const missed = Array.from({ length: DATA.absences }, (_, k) => Math.round(((k + 1) * sessions) / (DATA.absences + 1)));
$("#grid").innerHTML = Array.from({ length: sessions }, (_, i) =>
  `<i class="${missed.includes(i) ? "miss" : ""}" style="--i: ${i}"></i>`).join("");

// Quiz: every course is an option, in a random order
$("#quiz").innerHTML = shuffle(DATA.courses).map((course) => `<button><span>${course.name}</span></button>`).join("");

// Where your hours went: one card per course, stacked like a deck
$("#cards").innerHTML = DATA.courses.map((course, i) => `
  <article class="card" data-i="${i}">
    <p class="count">${i + 1} of ${DATA.courses.length}: ${course.field}</p>
    <h3>${course.name}</h3>
    <p class="stats"><b>${course.grade}%</b> on the midterm exam</p>
    <p class="stats"><b>${course.hours} hours</b> between seminars and labs</p>
    <p class="about">${course.about}</p>
  </article>`).join("");

// The hidden code under the deck: every letter of DATA.secret written as 8 bits (its number in binary).
// For example "g" is letter number 103, which is 01100111 in binary.
const secretBytes = [...DATA.secret].map((letter) => letter.charCodeAt(0).toString(2).padStart(8, "0"));
const secretHTML = secretBytes.map((byte) => `<span>${byte}</span>`).join("");
$("#cards").insertAdjacentHTML("afterbegin", `<div class="secret" id="secret">${secretHTML}</div>`);

// Receipt lines
$("#receipt-courses").innerHTML = "<li><b>Midterm exam grades</b></li>" + ranked.map((course, i) =>
  `<li><span>${i + 1} ${course.name}</span><span>${course.grade}%</span></li>`).join("");
const receiptStats = {
  "Hours in class": STATS.hours,
  Attendance: `${fmt(STATS.rate)}%`,
  "Average midterm": `${fmt(STATS.average)}%`,
};
$("#receipt-stats").innerHTML = Object.entries(receiptStats).map(([label, value]) => `<dt>${label}</dt><dd>${value}</dd>`).join("");

// Receipt barcode: worked out from your own numbers, so every recap gets a different one
const digits = `${DATA.year}${hours}${ranked.map((course) => course.grade).join("")}`.split("").map(Number);
let barX = 0;
const barStops = digits.map((digit, i) => {
  const bar = 1 + (digit % 4);       // a black bar 1 to 4 pixels wide...
  const gap = 1 + ((digit + i) % 3); // ...then a white gap 1 to 3 pixels wide
  const stops = `#000 ${barX}px ${barX + bar}px, #0000 ${barX + bar}px ${barX + bar + gap}px`;
  barX += bar + gap;
  return stops;
});
$("#barcode").style.background = `repeating-linear-gradient(90deg, ${barStops.join(", ")})`;

/* ---------- 4. SCROLLING ---------- */
const story = $("#story");
const slides = $$(".slide");
let current = 0;
let previous = -1; // the slide you were on before, to know which way you swiped

// One side dot per slide
$("#dots").innerHTML = slides.map((_, i) => `<button data-i="${i}" aria-label="Slide ${i + 1}"></button>`).join("");

// Number the pieces of each slide, so they can slide in one after another
slides.forEach((slide) => [...slide.children].forEach((child, i) => child.style.setProperty("--i", i)));

const goTo = (index) => {
  const slide = slides[Math.max(0, Math.min(index, slides.length - 1))];
  slide.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth" });
};

// What a screen reader says when you reach a slide, for example "Slide 2 of 5: hours in class"
function announce(slide) {
  const title = slide.getAttribute("aria-label") || slide.querySelector("h1, h2, h3").textContent;
  $("#announce").textContent = `Slide ${current + 1} of ${slides.length}: ${title}`;
}

// When a slide is mostly on screen: reveal it, update the dots and start what happens on it
const slideWatcher = new IntersectionObserver((entries) => {
  entries.forEach((entry) => {
    if (!entry.isIntersecting) return;
    const slide = entry.target;
    current = slides.indexOf(slide);
    if (previous !== -1 && current !== previous) {
      play("page", current > previous ? 1 : -1); // a whoosh in the direction you swiped
      buzz(8);
    }
    previous = current;
    slides.forEach((s, i) => s.classList.toggle("active", i === current));
    $$("#dots button").forEach((dot, i) => dot.setAttribute("aria-current", i === current));
    $$("[data-count]", slide).forEach(countUp);
    announce(slide);
    if (slide.contains($("#cards"))) arriveAtDeck();
    if (slide.classList.contains("finale")) play("print");
  });
}, { root: story, threshold: 0.6 });
slides.forEach((slide) => slideWatcher.observe(slide));

$("#dots").addEventListener("click", (e) => e.target.dataset.i && goTo(Number(e.target.dataset.i)));
$("#start").addEventListener("click", () => goTo(1));
$("#replay").addEventListener("click", () => goTo(0));

// Keyboard: up/down move between slides, Home/End jump to the first/last,
// left/right throw a course card, M switches the sound on or off
document.addEventListener("keydown", (e) => {
  const step = { ArrowDown: 1, PageDown: 1, ArrowUp: -1, PageUp: -1 }[e.key];
  if (step) {
    e.preventDefault();
    goTo(current + step);
  } else if (e.key === "Home" || e.key === "End") {
    e.preventDefault();
    goTo(e.key === "Home" ? 0 : slides.length - 1);
  } else if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && slides[current].contains($("#cards"))) {
    swipeCard(e.key === "ArrowRight" ? 1 : -1);
  } else if (e.key === "m" || e.key === "M") {
    toggleSound();
  }
});

// Counts a number up from 0 to its value in STATS, ticking like a counter as it goes
function countUp(el) {
  const end = get(el.dataset.count);
  const decimals = Number.isInteger(end) ? 0 : 1;
  const start = performance.now();
  let clicks = 0;
  const tick = (now) => {
    const progress = reduceMotion ? 1 : Math.min((now - start) / 1400, 1);
    const eased = 1 - (1 - progress) ** 3; // fast at first, then slows down
    el.textContent = fmt(end * eased, decimals);
    if (Math.floor(eased * 30) > clicks) { // 30 clicks along the way, close together at first, then further apart
      clicks = Math.floor(eased * 30);
      play("tick", eased);
    }
    if (progress < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/* ---------- 5. QUIZ ---------- */
// Mark the answers, show the top grade, and celebrate if you guessed right
$("#quiz").addEventListener("click", (e) => {
  const pick = e.target.closest("button");
  if (!pick) return;
  const top = STATS.top;
  const isRight = pick.textContent === top.name;
  $$("#quiz button").forEach((b) => {
    b.disabled = true;
    b.classList.toggle("right", b.textContent === top.name);
  });
  pick.classList.toggle("wrong", !isRight);

  const result = $("#quiz-result");
  result.textContent = `♞︎ ${top.name}: ${top.grade}%`; // a black chess knight, then the top course and its grade
  result.classList.add("answer");

  if (isRight) {
    confetti(pick);
    play("right");
    buzz(40);
  } else {
    play("wrong");
    buzz([30, 60, 30]);
  }
});

/* ---------- 6. COURSE CARDS ---------- */
// Drag the top card in any direction and let go to throw it away.
// Once every card is gone they never come back: the hidden code underneath stays instead.
const cards = $$(".card");
let topCard = 0;       // which card is on top of the deck
let drag = null;       // the card you're dragging right now
let deckDone = false;  // true once every card has been swiped away

function layoutCards() {
  cards.forEach((card, i) => {
    const depth = i - topCard; // 0 = on top, 1 = just behind it, ... (behind = higher up and to the right)
    card.style.zIndex = cards.length - i;
    card.classList.toggle("on", depth === 0);
    card.classList.toggle("gone", depth < 0);
    if (depth >= 0) card.style.transform = `translate(${depth * 10}px, ${depth * -14}px) scale(${1 - depth * 0.03})`;
  });
}

function swipeCard(x, y = 0) {
  if (topCard >= cards.length) return;
  const card = cards[topCard];
  play("card");
  buzz(15);
  const length = Math.hypot(x, y) || 1; // throw it far away in the direction you dragged
  card.style.transform = `translate(${(x / length) * 600}px, ${(y / length) * 600}px) rotate(${(x / length) * 18}deg)`;
  topCard++;
  layoutCards();
  if (topCard === cards.length) finishDeck();
}

// Every time you arrive on this slide: a fresh deck, unless you already found the hidden code
function arriveAtDeck() {
  if (deckDone) return; // the cards stay gone and the code stays uncovered
  topCard = 0;
  layoutCards();
  showSwipeHint();
}

// The last card is gone: the hidden code underneath is uncovered, quietly, and the story moves straight on.
// Only people curious about the binary scroll back up to look at it; it stays exactly where it is.
function finishDeck() {
  deckDone = true;
  $("#cards").classList.add("done");
  $("#deck-note").style.visibility = "hidden"; // the swipe tip isn't needed any more (it keeps its space, so nothing jumps)
  setTimeout(() => goTo(current + 1), 450); // as soon as the last card has flown off
}

// The top card wiggles once when you arrive, to show that it can be swiped
function showSwipeHint() {
  const deck = $("#cards");
  deck.classList.remove("hint");
  void deck.offsetWidth; // makes the browser notice the class was removed, so the wiggle can play again
  deck.classList.add("hint");
}
$("#cards").addEventListener("animationend", () => $("#cards").classList.remove("hint"));

$("#cards").addEventListener("pointerdown", (e) => {
  const card = e.target.closest(".card.on");
  if (!card) return;
  $("#cards").classList.remove("hint"); // stop the wiggle as soon as you grab the card
  drag = { card, startX: e.clientX, startY: e.clientY, x: 0, y: 0 };
  card.setPointerCapture(e.pointerId);
  card.style.transition = "none"; // follow the finger exactly while dragging
});

$("#cards").addEventListener("pointermove", (e) => {
  if (!drag) return;
  drag.x = e.clientX - drag.startX;
  drag.y = e.clientY - drag.startY;
  drag.card.style.transform = `translate(${drag.x}px, ${drag.y}px) rotate(${drag.x / 18}deg)`;
});

const endDrag = () => {
  if (!drag) return;
  const { card, x, y } = drag;
  drag = null;
  card.style.transition = "";
  if (Math.hypot(x, y) > 70) swipeCard(x, y);
  else layoutCards(); // not far enough, so it snaps back
};
$("#cards").addEventListener("pointerup", endDrag);
$("#cards").addEventListener("pointercancel", endDrag);
layoutCards();

/* ---------- 7. RECEIPT & SHARING ---------- */
// Copy link: copies the link to your Wrapped so you can paste it anywhere
$("#share").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(DATA.link);
    $("#share").textContent = "Link copied";
    buzz(20);
  } catch {
    $("#share").textContent = "Couldn't copy the link";
  }
  setTimeout(() => ($("#share").textContent = "Copy link"), 2500);
});

/* ---------- 8. SOUND & FEEDBACK ---------- */
// Small vibrations on phones that support them (most Android phones; iPhones ignore this).
// Phones only allow them after you've touched the page once.
function buzz(pattern) {
  const touchedYet = !navigator.userActivation || navigator.userActivation.hasBeenActive;
  if (SETTINGS.haptics && navigator.vibrate && touchedYet) navigator.vibrate(pattern);
}

// Sound effects, made in code with the Web Audio API, so no sound files are needed.
// Browsers only allow sound after your first tap, click or key press (scrolling doesn't count),
// so the sound engine starts then. Until that moment the sound button says "Tap for sound".
let audio = null;
let noise = null;       // half a second of random crackle, the raw material for whoosh sounds
const lastPlayed = {};  // when each sound last played, so the same sound can't pile up

function startSound() {
  const allowed = !navigator.userActivation || navigator.userActivation.isActive;
  if (!SETTINGS.sound || !allowed) return;
  if (!audio) {
    audio = new (window.AudioContext || window.webkitAudioContext)();
    audio.onstatechange = showSoundSetting; // update the button as soon as the sound is really running
  }
  if (audio.state === "suspended") audio.resume();
  showSoundSetting();
}
["keydown", "mousedown", "pointerup", "touchend"].forEach((type) => addEventListener(type, startSound, { passive: true }));

const canPlay = () => SETTINGS.sound && audio && audio.state === "running";

// A beep that slides from one pitch to another and fades out
function tone(from, to, seconds, wave = "sine", volume = 0.12, delay = 0) {
  if (!canPlay()) return;
  const start = audio.currentTime + delay;
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  oscillator.type = wave;
  oscillator.frequency.setValueAtTime(from, start);
  oscillator.frequency.exponentialRampToValueAtTime(to, start + seconds);
  gain.gain.setValueAtTime(volume, start);
  gain.gain.exponentialRampToValueAtTime(0.001, start + seconds);
  oscillator.connect(gain).connect(audio.destination);
  oscillator.start(start);
  oscillator.stop(start + seconds);
}

// A whoosh, like air rushing past something that moves fast: random crackle goes through a filter
// that sweeps from one pitch to another, while the volume swells up and fades away again
function whoosh(from, to, seconds, volume = 0.2) {
  if (!canPlay()) return;
  if (!noise) {
    noise = audio.createBuffer(1, audio.sampleRate / 2, audio.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  }
  const start = audio.currentTime;
  const source = audio.createBufferSource();
  const filter = audio.createBiquadFilter();
  const gain = audio.createGain();
  source.buffer = noise;
  filter.type = "bandpass";
  filter.Q.value = 1.5;
  filter.frequency.setValueAtTime(from, start);
  filter.frequency.exponentialRampToValueAtTime(to, start + seconds);
  gain.gain.setValueAtTime(0.001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + seconds * 0.35); // swell up...
  gain.gain.exponentialRampToValueAtTime(0.001, start + seconds);        // ...and fade away
  source.connect(filter).connect(gain).connect(audio.destination);
  source.start(start);
  source.stop(start + seconds);
}

// Plays a sound, unless the same one already played less than `gap` milliseconds ago
function once(name, gap, sound) {
  const now = performance.now();
  if (now - (lastPlayed[name] || 0) < gap) return;
  lastPlayed[name] = now;
  sound();
}

const SOUNDS = {
  // Moving between slides: a whoosh that rises when you go down and falls when you go up
  page: (direction) => once("page", 150, () => whoosh(direction > 0 ? 350 : 1800, direction > 0 ? 1800 : 350, 0.4)),
  // Throwing a course card: a quick, bright flick
  card: () => whoosh(2600, 500, 0.25, 0.28),
  // Counting up: a tiny click whose pitch climbs as the number grows
  tick: (progress) => once("tick", 35, () => tone(700 + progress * 900, 700 + progress * 900, 0.015, "square", 0.04)),
  tap: () => tone(520, 880, 0.08),
  right: () => { tone(660, 660, 0.16); tone(990, 990, 0.3, "sine", 0.12, 0.12); }, // two notes, one after the other
  wrong: () => tone(190, 120, 0.3, "square", 0.05),
  print: () => { for (let i = 0; i < 18; i++) tone(1500, 1200, 0.03, "square", 0.02, 0.3 + i * 0.1); }, // 18 clicks, like the receipt
};
const play = (name, ...args) => SOUNDS[name](...args);

// The sound button in the top left corner (the M key does the same).
// The CSS swaps the icon: waves coming out when sound is on, a line through the speaker when it's off.
function showSoundSetting() {
  const waiting = SETTINGS.sound && !canPlay(); // switched on, but the browser is still waiting for a first tap
  $("#sound").setAttribute("aria-pressed", SETTINGS.sound);
  $("#sound").classList.toggle("waiting", waiting);
  $("#sound-label").textContent = !SETTINGS.sound ? "Sound off" : waiting ? "Tap for sound" : "Sound on";
}
function toggleSound() {
  if (SETTINGS.sound && !canPlay()) return startSound(); // the first tap just lets the waiting sound start
  SETTINGS.sound = !SETTINGS.sound;
  startSound();
  showSoundSetting();
  play("tap");
}
let wasWaiting = false; // was the button still waiting for a first tap when you pressed it?
["pointerdown", "keydown"].forEach((type) =>
  $("#sound").addEventListener(type, () => (wasWaiting = $("#sound").classList.contains("waiting"))));
$("#sound").addEventListener("click", () => {
  if (wasWaiting) return (wasWaiting = false); // that press only let the waiting sound start
  toggleSound();
});
showSoundSetting();

// Confetti for a right answer: black and white pieces fly up from the button, then fall
function confetti(from) {
  if (reduceMotion) return;
  const box = from.getBoundingClientRect();
  for (let i = 0; i < 36; i++) {
    const piece = document.createElement("i");
    piece.className = "confetti";
    piece.style.cssText = `left: ${box.left + box.width / 2}px; top: ${box.top}px;
      --x: ${(Math.random() - 0.5) * 320}px; --y: ${-60 - Math.random() * 240}px; --r: ${Math.random() * 900}deg;
      background: ${i % 3 ? "var(--white)" : "var(--black)"}`;
    piece.addEventListener("animationend", () => piece.remove());
    document.body.append(piece);
  }
}

/* ---------- 9. BACKGROUND ---------- */
// A contribution grid (like GitHub's) drawn on a canvas on top of the slides.
// It stays calm and doesn't react to touches: now and then a random square lights up, like a new commit.
// The squares take their colours from the slide underneath: black and white on red, white and red on black.
const phone = $("#phone");
const canvas = $("#bg");
const ctx = canvas.getContext("2d");
const CELL = 26; // size of one square in pixels
const COLORS = { // resting colour, how see-through it is at rest, and its lit-up colour ("red, green, blue")
  red: { rest: "0, 0, 0", restAlpha: 0.12, lit: "255, 255, 255" },
  black: { rest: "255, 255, 255", restAlpha: 0.08, lit: "228, 30, 32" },
};
const slideColors = slides.map((slide) => (slide.classList.contains("red") ? "red" : "black"));
let squares = [];
let width = 0;
let height = 0;

// Build the grid to fit the phone (and again whenever the phone changes size)
function resize() {
  width = phone.clientWidth;
  height = phone.clientHeight;
  const ratio = Math.min(devicePixelRatio || 1, 2); // extra pixels keep it sharp on phone screens
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  squares = [];
  for (let y = CELL / 2; y < height + CELL / 2; y += CELL) {
    for (let x = CELL / 2; x < width + CELL / 2; x += CELL) squares.push({ x, y, glow: 0 });
  }
  if (reduceMotion) draw();
}

// Areas the grid stays out of, so the cards, the hidden code, the receipt and the logo stay clean
function solidAreas() {
  const box = phone.getBoundingClientRect();
  return $$(".card:not(.gone), .cards.done .secret, .receipt, .cover .logo")
    .map((el) => el.getBoundingClientRect())
    .filter((r) => r.bottom > box.top && r.top < box.bottom) // only the ones on screen right now
    .map((r) => ({
      left: r.left - box.left - 4,
      top: r.top - box.top - 4,
      right: r.right - box.left + 4,
      bottom: r.bottom - box.top + 4,
    }));
}

function draw() {
  if (!height) return requestAnimationFrame(draw);

  // Which slide is under each part of the phone? The top part belongs to one slide, the rest to the next.
  const scroll = story.scrollTop;
  const first = Math.min(Math.floor(scroll / height), slides.length - 1);
  const split = (first + 1) * height - scroll; // where the next slide starts on screen
  const colorsAt = (y) => COLORS[slideColors[Math.min(y < split ? first : first + 1, slides.length - 1)]];
  const solid = solidAreas();

  // Now and then a random square lights up, like a new commit
  if (!reduceMotion && Math.random() < 0.25) squares[Math.floor(Math.random() * squares.length)].glow = 0.8;

  ctx.clearRect(0, 0, width, height);
  for (const s of squares) {
    s.glow *= 0.94; // lit squares slowly fade back
    if (solid.some((a) => s.x > a.left && s.x < a.right && s.y > a.top && s.y < a.bottom)) continue;
    const colors = colorsAt(s.y);
    const size = 3 + s.glow * (CELL - 12); // a lit square grows, then shrinks back as it fades
    ctx.fillStyle = s.glow > 0.12
      ? `rgba(${colors.lit}, ${0.15 + s.glow * 0.45})`
      : `rgba(${colors.rest}, ${colors.restAlpha})`;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(s.x - size / 2, s.y - size / 2, size, size, size * 0.25);
    else ctx.rect(s.x - size / 2, s.y - size / 2, size, size); // for older browsers
    ctx.fill();
  }
  if (!reduceMotion) requestAnimationFrame(draw);
}

// With animations switched off, the grid is only redrawn when you scroll to another slide
story.addEventListener("scroll", () => reduceMotion && draw(), { passive: true });

// Start the background
if (SETTINGS.background) {
  resize();
  new ResizeObserver(resize).observe(phone); // rebuild the grid whenever the phone changes size
  if (!reduceMotion) requestAnimationFrame(draw);
} else {
  canvas.hidden = true;
}
