/* =====================================================================
   SEMESTER WRAPPED - sound.js  (Agent 6)
   Every sound effect is made in code with the Web Audio API, so the app
   ships no audio files at all (smaller, faster, nothing to license).

   Usage (CONTRACT §9):
     import { sound } from "./sound.js";
     sound.play("tick", 0.5);   // name, then any extra arguments
     sound.toggle();            // the sound button and the M key do this
     sound.enabled              // true / false

   Sounds: page, whoosh, card, tick, tap, pop, right, wrong, print,
           drumroll, fanfare, song

   Browser autoplay rule: sound may only start after a real tap, click or
   key press (scrolling does not count). Until then the sound button pulses
   and says "Tap for sound". This file wires the #sound button itself.
   ===================================================================== */

const STORAGE_KEY = "sw-sound"; // remembers "off" if you muted it last time

// Is sound switched on? (Remembered between visits; a private window just starts with "on".)
let soundOn = true;
try { soundOn = localStorage.getItem(STORAGE_KEY) !== "off"; } catch { /* storage blocked: keep the default */ }

let audio = null;        // the Web Audio engine, created on the first tap
let noise = null;        // 2 seconds of random crackle: raw material for whooshes, drums and cymbals
const lastPlayed = {};   // when each sound last played, so the same sound can't pile up
let button = null;       // the sound button (#sound), once attached
let label = null;        // the text inside it

/* ---------- Starting the engine (autoplay rules) ---------- */
function startSound() {
  // userActivation.isActive = "the user is interacting right now", which is what browsers require
  const allowed = !navigator.userActivation || navigator.userActivation.isActive;
  if (!soundOn || !allowed) return;
  try {
    if (!audio) {
      const Engine = window.AudioContext || window.webkitAudioContext;
      if (!Engine) return; // very old browser: stay silent, never crash
      audio = new Engine();
      audio.onstatechange = showSoundSetting; // update the button as soon as sound is really running
    }
    if (audio.state === "suspended") audio.resume();
  } catch { /* some browsers throw if audio hardware is missing: just stay silent */ }
  showSoundSetting();
}
["keydown", "mousedown", "pointerup", "touchend"].forEach((type) =>
  addEventListener(type, startSound, { passive: true }));

const canPlay = () => soundOn && audio && audio.state === "running";

/* ---------- Building blocks ---------- */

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

// The crackle buffer is made once and reused by every noisy sound
function getNoise() {
  if (!noise) {
    noise = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  }
  return noise;
}

// A whoosh, like air rushing past something fast: crackle goes through a filter
// that sweeps from one pitch to another, while the volume swells and fades away
function whoosh(from, to, seconds, volume = 0.2) {
  if (!canPlay()) return;
  const start = audio.currentTime;
  const source = audio.createBufferSource();
  const filter = audio.createBiquadFilter();
  const gain = audio.createGain();
  source.buffer = getNoise();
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

// One short burst of filtered crackle: a snare hit (bandpass) or a cymbal (highpass)
function noiseHit(delay, seconds, frequency, volume, type = "bandpass") {
  if (!canPlay()) return;
  const start = audio.currentTime + delay;
  const source = audio.createBufferSource();
  const filter = audio.createBiquadFilter();
  const gain = audio.createGain();
  source.buffer = getNoise();
  filter.type = type;
  filter.frequency.value = frequency;
  gain.gain.setValueAtTime(volume, start);
  gain.gain.exponentialRampToValueAtTime(0.001, start + seconds);
  source.connect(filter).connect(gain).connect(audio.destination);
  source.start(start, Math.random() * 0.5); // start somewhere random in the crackle, so hits differ
  source.stop(start + seconds);
}

// A brassy note for the fanfare: a buzzy sawtooth softened by a filter, with a quick attack
function brass(frequency, delay, seconds, volume = 0.07) {
  if (!canPlay()) return;
  const start = audio.currentTime + delay;
  const oscillator = audio.createOscillator();
  const filter = audio.createBiquadFilter();
  const gain = audio.createGain();
  oscillator.type = "sawtooth";
  oscillator.frequency.value = frequency;
  filter.type = "lowpass";
  filter.frequency.value = 2600;
  gain.gain.setValueAtTime(0.001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.025);       // fast "blat" at the start
  gain.gain.setValueAtTime(volume, start + seconds * 0.6);            // hold...
  gain.gain.exponentialRampToValueAtTime(0.001, start + seconds);     // ...and let go
  oscillator.connect(filter).connect(gain).connect(audio.destination);
  oscillator.start(start);
  oscillator.stop(start + seconds);
}

// Plays a sound, unless the same one already played less than `gap` milliseconds ago
function once(name, gap, play) {
  const now = performance.now();
  if (now - (lastPlayed[name] || 0) < gap) return;
  lastPlayed[name] = now;
  play();
}

/* ---------- Your grade song ---------- */
const SONG_STEP = 0.3; // seconds per note
const SCALE = [262, 294, 330, 392, 440, 523, 587, 659, 784, 880]; // C major pentatonic, two octaves
function songNotes(grades) {
  const list = (Array.isArray(grades) ? grades : []).filter((g) => Number.isFinite(g)).slice(0, 15);
  const safe = list.length ? list : [70, 80, 90];
  // 50 or below -> lowest note, 100 -> highest note
  return safe.map((g) => SCALE[Math.max(0, Math.min(SCALE.length - 1, Math.round(((g - 50) / 50) * (SCALE.length - 1))))]);
}
// How long the song lasts (the story uses this for the progress bar)
export function songSeconds(grades) {
  return songNotes(grades).length * 2 * SONG_STEP + 0.3;
}

/* ---------- The sounds ---------- */
const SOUNDS = {
  // Moving between slides: a whoosh that rises when you go down and falls when you go up
  page: (direction = 1) => once("page", 150, () => whoosh(direction > 0 ? 350 : 1800, direction > 0 ? 1800 : 350, 0.4)),
  // A general-purpose whoosh (same idea as "page", usable anywhere)
  whoosh: (direction = 1) => once("whoosh", 120, () => whoosh(direction > 0 ? 500 : 2200, direction > 0 ? 2200 : 500, 0.3, 0.18)),
  // Throwing a course card: a quick, bright flick
  card: () => whoosh(2600, 500, 0.25, 0.28),
  // Counting up: a tiny click whose pitch climbs as the number grows (progress goes 0 -> 1)
  tick: (progress = 0) => once("tick", 35, () => tone(700 + progress * 900, 700 + progress * 900, 0.015, "square", 0.04)),
  tap: () => tone(520, 880, 0.08),
  // Something appears: a soft rising bubble
  pop: () => tone(300, 900, 0.09, "triangle", 0.16),
  right: () => { tone(660, 660, 0.16); tone(990, 990, 0.3, "sine", 0.12, 0.12); }, // two notes, one after the other
  wrong: () => tone(190, 120, 0.3, "square", 0.05),
  print: () => { for (let i = 0; i < 18; i++) tone(1500, 1200, 0.03, "square", 0.02, 0.3 + i * 0.1); }, // 18 clicks, like the receipt
  // Persona reveal: a snare roll that gets louder, then a cymbal crash and a low boom.
  // `seconds` is how long the roll lasts; story.js reveals the persona at exactly that moment.
  drumroll: (seconds = 1.6) => once("drumroll", 500, () => {
    const hits = Math.round(seconds / 0.045);
    for (let i = 0; i < hits; i++) {
      const loudness = i / hits; // 0 at the start, almost 1 at the end: a crescendo
      noiseHit(i * 0.045 + (i % 2 ? 0.006 : 0), 0.05, 1800, 0.04 + loudness * 0.18);
    }
    noiseHit(seconds, 1.4, 6000, 0.22, "highpass"); // cymbal
    tone(140, 45, 0.5, "sine", 0.35, seconds);       // boom
  }),
  // Award opened: a short "ta-da-da-DAAA" on brass, C E G C
  fanfare: () => once("fanfare", 300, () => {
    [[523, 0, 0.14], [659, 0.13, 0.14], [784, 0.26, 0.14], [1047, 0.4, 0.6]].forEach(([frequency, delay, length]) => {
      brass(frequency, delay, length);
      brass(frequency * 1.005, delay, length, 0.035); // a second, slightly detuned voice makes it sound fuller
    });
  }),
  // Your semester song, made from YOUR grades: each course is one note, a higher grade is a
  // higher note. Notes come from a pentatonic scale so any mix of grades sounds nice together.
  // The tune is generated here, so it is 100% original (no real song is used).
  // grades: array of 0–100. Plays the melody twice (second time one octave up).
  song: (grades = []) => {
    const notes = songNotes(grades);
    once("song", songSeconds(grades) * 1000, () => {
      notes.forEach((frequency, i) => {
        tone(frequency, frequency, 0.26, "square", 0.035, i * SONG_STEP);                                       // first time
        tone(frequency * 2, frequency * 2, 0.26, "square", 0.025, (i + notes.length) * SONG_STEP);             // one octave up
      });
      for (let t = 0; t < notes.length * 2; t += 2) tone(131, 131, SONG_STEP * 2, "triangle", 0.08, t * SONG_STEP); // soft bass
    });
  },
};

// Never let a sound problem break the story: unknown names and audio errors are ignored
function play(name, ...args) {
  const make = SOUNDS[name];
  if (!make || !canPlay()) return;
  try { make(...args); } catch { /* ignore */ }
}

/* ---------- The sound button ---------- */
// The CSS swaps the icon: waves coming out when sound is on, a line through the speaker when it's off.
function showSoundSetting() {
  if (!button) return;
  const waiting = soundOn && !canPlay(); // switched on, but the browser is still waiting for a first tap
  button.setAttribute("aria-pressed", String(soundOn));
  button.classList.toggle("waiting", waiting);
  if (label) label.textContent = !soundOn ? "Sound off" : waiting ? "Tap for sound" : "Sound on";
}

function toggle() {
  if (soundOn && !canPlay()) return startSound(); // the first tap just lets the waiting sound start
  soundOn = !soundOn;
  try { localStorage.setItem(STORAGE_KEY, soundOn ? "on" : "off"); } catch { /* ignore */ }
  startSound();
  showSoundSetting();
  play("tap");
}

// The speaker icon, in case the page's button is empty (static markup, no user data)
const ICON = `<svg viewBox="0 0 24 24" aria-hidden="true">
  <path class="speaker" d="M3 9h4l5-4v14l-5-4H3z"/>
  <path class="waves" d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9.5 9.5 0 0 1 0 13"/>
  <path class="slash-gap" d="M20 3L3 21"/>
  <path class="slash" d="M20 3L3 21"/>
</svg>`;

// Connects a button to the sound setting. Safe to call more than once.
function attachButton(el) {
  if (!el || el === button) return;
  button = el;
  button.classList.add("sound");
  if (!button.querySelector("svg")) button.insertAdjacentHTML("afterbegin", ICON);
  label = button.querySelector("#sound-label, .sound-label");
  if (!label) {
    label = document.createElement("span");
    label.className = "sound-label";
    button.append(label);
  }
  // If the button was still waiting when you pressed it, that press only lets sound start
  // (the browser needed that tap); it should not also switch the sound off again.
  let wasWaiting = false;
  ["pointerdown", "keydown"].forEach((type) =>
    button.addEventListener(type, () => (wasWaiting = button.classList.contains("waiting"))));
  button.addEventListener("click", () => {
    if (wasWaiting) return (wasWaiting = false);
    toggle();
  });
  showSoundSetting();
}

// The M key switches sound on or off anywhere in the app, except while typing in a field
addEventListener("keydown", (e) => {
  if (e.key !== "m" && e.key !== "M") return;
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
  if (e.target instanceof Element && e.target.closest("input, textarea, select, [contenteditable]")) return;
  toggle();
});

// The page's button (index.html: button#sound inside the phone). Modules run after the HTML is parsed.
attachButton(document.getElementById("sound"));

export const sound = {
  play,
  toggle,
  attachButton,
  get enabled() { return soundOn; },
  set enabled(value) { if (Boolean(value) !== soundOn) toggle(); },
  get ready() { return Boolean(canPlay()); }, // true once the browser actually lets us make noise
};
