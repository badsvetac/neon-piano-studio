# Neon Piano Studio

Interactive web piano studio featuring **8 selectable piano voices** with zero-network Web Audio synth fallback, a live **Slowed + Reverb** DSP effects engine, **5 YouTube-style neon Canvas visualizers × 6 color themes**, forgiving **Easy Mode** & **Full Easy (Any-Key Magic Piano)** modes, **Web MIDI** hardware keyboard support, and an in-browser **MIDI / Piano Roll / Text Notation Song Studio**.

---

## Features

- **Playable 61 & 88-Key Piano**: Mouse click & drag glissando, multi-touch pointer support, 2.5-octave DAW-standard PC keyboard layout, Spacebar sustain pedal, octave shifting (`-2` to `+2`), and hot-plug **Web MIDI API** hardware keyboard input.
- **8 Piano Voices + Instant Offline Synth Fallback**:
  - `Concert Grand`, `Felt / Lo-Fi Upright`, `Electric Rhodes`, `Bright Stage Piano`, `Music Box / Celesta`, `Harpsichord`, `Synth / Cyber Piano`, and `Dream Pad Piano`.
  - Uses `smplr` with browser `CacheStorage` sample caching and an instant 32-voice polyphonic Web Audio synthesizer fallback so notes always play with zero latency even if sample CDNs are slow or offline.
- **Live Sound FX & Slowed + Reverb Studio**:
  - One-click **Slowed + Reverb** toggle (`0.78x` tempo, `-2` semitones pitch shift, lush procedural stereo convolution reverb, warm low-pass filter, subtle vinyl crackle) plus 5 more presets: `Concert`, `Nightcore`, `Lo-Fi Tape`, `Cathedral`, and `Neon Synthwave`.
  - 14 real-time smoothed DSP sliders: Tempo/Speed, Pitch Shift, Fine Detune, Reverb Mix & Room Decay (click-free A/B convolver crossfade), Stereo Ping-Pong Delay (Mix / Time / Feedback), Lo-Fi Low-Pass Filter, Tape Warmth, Procedural Vinyl Crackle, Stereo Chorus, Release/Sustain, and Master Volume.
- **5 YouTube-Caliber Neon Visualizers × 6 Themes**:
  - Styles: `Neon Waterfall`, `Saber Pulse`, `Aurora Ribbons`, `Starburst Galaxies`, and `Minimal Concert`.
  - Themes: `Rousseau Neon`, `Ember Fire`, `Aurora Borealis`, `Cyberpunk Laser`, `Starlight Kassia`, and `Lo-Fi Midnight`.
  - DPR-scaled 60fps HTML5 Canvas 2D renderer with pixel-aligned falling notes, additive glow bloom, object-pooled sparks/embers/shockwaves, laser hit-line, audio-reactive FFT spectrum, Easy Mode guide beams, and live upward-rising neon trails in Free Play.
- **4 Play Modes**:
  - **Free Play (`Serbest`)**: Play freely with live upward-rising neon ribbons and sparks.
  - **Watch (`İzle`)**: Auto-play falling-note showcase with sustain pedal automation and live play-along.
  - **Easy Mode**: Guided, forgiving practice featuring Wait Mode (pauses at the hit-line with luminous guide beams), generous timing window, adjacent semitone (`±1`) & octave forgiveness, chord simplification, and optional right-hand-only auto-accompaniment.
  - **Full Easy (`Her Tuş Doğru` / Magic Piano)**: Press **any** key on your keyboard or piano — every press triggers the exact next musical note or chord in the song, illuminates the true keys, advances the waterfall in sync with your tapping rhythm, and scores Perfect!
- **Song Studio (Built-in Classics, `.mid` Upload, Piano Roll & Text Notation)**:
  - **8 Built-in Two-Hand Songs**: *Für Elise*, *Moonlight Sonata (1st Mvt)*, *Gymnopédie No. 1*, *Canon in D*, *Prelude in C Major (BWV 846)*, *Nocturne Op. 9 No. 2 (Excerpt)*, *Midnight Neon Drift* (Slowed + Reverb showcase), and *Ode to Joy (Starter)*.
  - **MIDI Import & Export**: Drag-and-drop `.mid` / `.midi` upload with automatic left/right hand splitting and CC64 sustain parsing, plus binary `.mid` export of your own compositions.
  - **Interactive Piano Roll & Text Notation Editor**: Click cells on a live-preview mini piano roll or compose directly in readable text notation (e.g. `@bpm 110`, `C4 E4 G4 [C4 E4 G4]/2 R/1`, `RH:` / `LH:` tracks).
- **Bilingual UI**: Instant Turkish (`TR`) and English (`EN`) language switcher.

---

## Quick Start

### Prerequisites
- Node.js `>= 20` and npm

### Run Locally
```bash
git clone https://github.com/badsvetac/neon-piano-studio.git
cd neon-piano-studio
npm install
npm run dev
```
Open `http://localhost:5173` in a modern browser (Chrome / Edge / Firefox / Safari). Web MIDI hardware keyboard support is available in Chromium-based browsers over `localhost` or HTTPS.

### Production Build & Typecheck
```bash
npm run typecheck
npm run build
npm run preview
```

---

## Keyboard Shortcuts

| Key(s) | Action |
|---|---|
| `Z X C V B N M` | Lower octave white keys (`C3`–`B3` at octave `0`) |
| `S D G H J` | Lower octave black keys (`C#3`–`A#3`) |
| `Q W E R T Y U I O P [ ]` | Upper octave white keys (`C4`–`G5`) |
| `2 3 5 6 7 9 0 =` | Upper octave black keys (`C#4`–`F#5`) |
| `Space` | Hold Sustain Pedal (CC64) |
| Any letter/number key (in **Full Easy**) | Plays the next true note/chord in the active song |
| `Esc` | Close active drawer or modal |

---

## Tech Stack & Architecture

- **Frontend**: React 19, TypeScript, Vite 6, Tailwind CSS v4, Zustand, Lucide Icons
- **Audio / DSP (`src/audio/`)**: Native Web Audio API master FX chain + `smplr` sampler + 32-voice polyphonic synth fallback
- **Visualizer (`src/visualizer/`)**: Pure HTML5 Canvas 2D with offscreen cached glow sprites, object-pooled particles, and zero-re-render 60fps `realtimeBus` bridge
- **MIDI / Notation / Gameplay (`src/engine/`, `src/songs/`)**: `@tonejs/midi`, bidirectional text notation parser, Web MIDI manager, tempo-scaled gameplay engine, and built-in repertoire
- **UI Studio (`src/components/`, `src/i18n/`)**: Responsive viewport-locked studio stage, pixel-aligned interactive piano keyboard, FX & Visualizer drawers, and 3-tab Song Studio modal

---

## Credits & Third-Party Licenses

This project is released under the **MIT License** (see [LICENSE](./LICENSE)) and builds on or draws inspiration from the following open-source libraries and audio assets:

| Project / Asset | License | Role |
|---|---|---|
| [Tonejs/Midi](https://github.com/Tonejs/Midi) (`@tonejs/midi`) | MIT | `.mid` / `.midi` binary parsing and export |
| [danigb/smplr](https://github.com/danigb/smplr) (`smplr`) | MIT | Web Audio sample playback engine |
| [kosua20/MIDIVisualizer](https://github.com/kosua20/MIDIVisualizer) | MIT | Architectural & shader inspiration for layered neon notes, impact halos, rising embers, and hit-line glow |
| [SplendidGrandPiano](https://github.com/smpldsnds/sfzinstruments-splendid-grand-piano) | Public Domain | Acoustic grand & felt piano sample bank |
| [FluidR3_GM / midi-js-soundfonts](https://github.com/gleitz/midi-js-soundfonts) | CC BY 3.0 | Electric Rhodes, Bright Stage, Celesta, and Harpsichord soundfont voices |
| [Lucide](https://lucide.dev/) (`lucide-react`) | ISC | Studio UI iconography |
| [Zustand](https://github.com/pmndrs/zustand) | MIT | Lightweight state management |
