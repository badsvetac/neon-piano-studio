import type { FxPresetId, InstrumentId } from '../types/audio';
import type { PlayMode } from '../types/gameplay';
import type { SongDifficulty } from '../types/music';
import type { KeyLabelMode } from '../types/visualizer';
import type { UILanguage } from '../store/usePianoStore';

export interface UIStrings {
  brandName: string;
  brandTag: string;

  // TopBar
  selectSong: string;
  noSongSelected: string;
  play: string;
  pause: string;
  restart: string;
  loop: string;
  slowedReverbBtn: string;
  soundFxBtn: string;
  visualizerBtn: string;
  songStudioBtn: string;
  creditsBtn: string;
  midiConnected: string;
  midiReady: string;
  midiUnsupported: string;

  // Modes
  modes: Record<PlayMode, { label: string; short: string; desc: string }>;

  // HUD
  score: string;
  streak: string;
  accuracy: string;
  notesProgress: string;
  waitingHint: string;
  fullEasyBanner: string;
  fullEasyWaiting: string;
  clickToUnlockAudio: string;
  synthReady: string;
  samplesLoading: string;
  samplesReady: string;
  samplesFallback: string;
  feedback: {
    perfect: string;
    good: string;
    forgiven: string;
    miss: string;
    magic: string;
  };
  easyToggles: {
    waitMode: string;
    forgive: string;
    simplify: string;
    rightHandOnly: string;
  };

  // Keyboard utility bar
  keys61: string;
  keys88: string;
  octave: string;
  labelsTitle: string;
  keyLabelModes: Record<KeyLabelMode, string>;
  sustain: string;
  sustainHoldHint: string;

  // Sound & FX Drawer
  soundDrawerTitle: string;
  soundDrawerSub: string;
  instrumentsHeading: string;
  presetsHeading: string;
  dspHeading: string;
  customPresetBadge: string;
  resetFx: string;
  statusLabels: {
    idle: string;
    loading: string;
    ready: string;
    fallback: string;
  };
  categoryLabels: {
    acoustic: string;
    electric: string;
    plucked: string;
    synth: string;
  };
  instruments: Record<InstrumentId, { name: string; desc: string }>;
  presets: Record<Exclude<FxPresetId, 'custom'>, { name: string; tagline: string }>;
  sliders: {
    tempoScale: string;
    pitchShift: string;
    detune: string;
    reverbWet: string;
    reverbDecay: string;
    delayWet: string;
    delayTime: string;
    delayFeedback: string;
    lowpassHz: string;
    warmth: string;
    vinylCrackle: string;
    chorusMix: string;
    releaseTime: string;
    masterVolume: string;
  };
  semitonesUnit: string;
  centsUnit: string;
  secondsUnit: string;

  // Visualizer Panel
  visualizerTitle: string;
  visualizerSub: string;
  visualStylesHeading: string;
  colorThemesHeading: string;
  visualSlidersHeading: string;
  visualTogglesHeading: string;
  resetVisuals: string;
  fallSpeed: string;
  fallSpeedFast: string;
  fallSpeedSlow: string;
  glowIntensity: string;
  particleDensity: string;
  toggles: {
    showParticles: string;
    showShockwaves: string;
    showLaserLine: string;
    showSpectrum: string;
    mirrorReflection: string;
    showNoteLabelsOnBars: string;
    showMeasureLines: string;
    showGuideBeams: string;
  };

  // Song Studio Modal
  songStudioTitle: string;
  songStudioSub: string;
  tabs: {
    library: string;
    upload: string;
    editor: string;
  };
  searchPlaceholder: string;
  allDifficulties: string;
  difficulties: Record<SongDifficulty, string>;
  sources: {
    builtin: string;
    'midi-upload': string;
    'notation-editor': string;
  };
  notesCount: string;
  playWatch: string;
  playEasy: string;
  playFullEasy: string;
  editInStudio: string;
  deleteSong: string;
  noSongsMatch: string;

  // MIDI Upload
  uploadDropTitle: string;
  uploadDropSub: string;
  uploadBrowseBtn: string;
  uploadSuccessTitle: string;
  uploadErrorTitle: string;
  uploadInvalidFile: string;
  uploadStartWatch: string;
  uploadStartEasy: string;
  uploadStartFullEasy: string;

  // Note Editor
  editorTitleLabel: string;
  editorBpmLabel: string;
  editorStepsLabel: string;
  editorTemplatesLabel: string;
  editorRollHeading: string;
  editorRollHint: string;
  editorClearRoll: string;
  editorPushToText: string;
  editorLoadFromText: string;
  editorTextHeading: string;
  editorSyntaxGuide: string;
  editorParsedSummary: string;
  editorNoNotesWarn: string;
  editorSavePlay: string;
  editorSaveFullEasy: string;
  editorExportMidi: string;
  editorUntitled: string;

  // Credits Modal
  creditsTitle: string;
  creditsSub: string;
  shortcutsHeading: string;
  attributionsHeading: string;
  close: string;
  shortcuts: Array<{ keys: string; desc: string }>;
}

const TR: UIStrings = {
  brandName: 'NEON PIANO',
  brandTag: 'STUDIO',

  selectSong: 'Şarkı Seç',
  noSongSelected: 'Şarkı seçilmedi',
  play: 'Oynat',
  pause: 'Duraklat',
  restart: 'Başa Sar',
  loop: 'Döngü',
  slowedReverbBtn: 'Slowed + Reverb',
  soundFxBtn: 'Ses & Efekt',
  visualizerBtn: 'Görsel',
  songStudioBtn: 'Nota / Şarkı',
  creditsBtn: 'Bilgi & Kısayollar',
  midiConnected: 'MIDI Bağlı',
  midiReady: 'MIDI Hazır',
  midiUnsupported: 'MIDI Yok',

  modes: {
    free: {
      label: 'Serbest',
      short: 'Serbest',
      desc: 'Özgürce çal — tüm tuşlar ve efektler anında tepki verir',
    },
    watch: {
      label: 'İzle',
      short: 'İzle',
      desc: 'Şarkıyı görsel efektlerle izle ve dinle',
    },
    easy: {
      label: 'Easy',
      short: 'Easy',
      desc: 'Bekleme ve ±1 nota affetme ile kolay pratik modu',
    },
    'full-easy': {
      label: 'Full Easy',
      short: 'Full Easy',
      desc: 'Her Tuş Doğru! Hangi tuşa basarsan bas şarkıyı mükemmel çal',
    },
  },

  score: 'Puan',
  streak: 'Seri',
  accuracy: 'İsabet',
  notesProgress: 'Nota',
  waitingHint: 'Bekleniyor — Vurgulanan tuşa bas',
  fullEasyBanner: 'Full Easy Aktif — Klavyede veya piyanoda HERHANGİ bir tuşa bas!',
  fullEasyWaiting: 'Devam etmek için herhangi bir tuşa dokun',
  clickToUnlockAudio: 'Sesi açmak için herhangi bir tuşa bas',
  synthReady: 'Synth Hazır',
  samplesLoading: 'Örnekler yükleniyor',
  samplesReady: 'Örnekler Hazır',
  samplesFallback: 'Synth Modu',
  feedback: {
    perfect: 'Mükemmel!',
    good: 'İyi',
    forgiven: 'Affedildi ✨',
    miss: 'Kaçırıldı',
    magic: 'Her Tuş Doğru! ✨',
  },
  easyToggles: {
    waitMode: 'Bekle (Wait)',
    forgive: 'Hata Affet (±1)',
    simplify: 'Sadeleştir',
    rightHandOnly: 'Sadece Sağ El',
  },

  keys61: '61 Tuş',
  keys88: '88 Tuş',
  octave: 'Oktav',
  labelsTitle: 'Etiket',
  keyLabelModes: {
    notes: 'Nota',
    qwerty: 'Klavye',
    both: 'Tümü',
    'c-only': 'Sadece C',
    none: 'Gizle',
  },
  sustain: 'Sustain',
  sustainHoldHint: 'Space',

  soundDrawerTitle: 'Ses & DSP Efekt Stüdyosu',
  soundDrawerSub: '8 Piyano Enstrümanı • Canlı Slowed + Reverb Motoru',
  instrumentsHeading: 'Piyano Enstrümanları',
  presetsHeading: 'Hızlı Efekt Presetleri',
  dspHeading: 'Canlı DSP Mikseri',
  customPresetBadge: 'Özel Ayar',
  resetFx: 'Sıfırla',
  statusLabels: {
    idle: 'Hazır',
    loading: 'Yükleniyor',
    ready: 'Yüklendi',
    fallback: 'Synth',
  },
  categoryLabels: {
    acoustic: 'Akustik',
    electric: 'Elektrik',
    plucked: 'Telli / Çan',
    synth: 'Synth',
  },
  instruments: {
    'concert-grand': {
      name: 'Konser Kuyruklu',
      desc: 'Zengin Steinway karakterli doğal salon kuyruklu piyanosu.',
    },
    'felt-lofi': {
      name: 'Felt / Lo-Fi Piyano',
      desc: 'Yumuşak keçe çekici ve sıcak bas tonlu samimi duvar piyanosu.',
    },
    rhodes: {
      name: 'Elektrik Rhodes',
      desc: 'Neo-soul ve slowed ritimler için sıcak çan tınılı elektrik piyano.',
    },
    'bright-stage': {
      name: 'Parlak Sahne Piyanosu',
      desc: 'Yoğun reverb ve efektlerin içinden net sıyrılan parlak stüdyo tonu.',
    },
    'music-box': {
      name: 'Müzik Kutusu / Celesta',
      desc: 'Rüya gibi melodiler için 88 tuşlu kristal çan tınısı.',
    },
    harpsichord: {
      name: 'Klavsen (Harpsichord)',
      desc: 'Keskin atak ve berrak sönümlü barok telli klavye.',
    },
    'synth-cyber': {
      name: 'Synth / Cyber Piyano',
      desc: 'Sıfır gecikmeli, analog detune ve rezonanslı siber piyano.',
    },
    'dream-pad': {
      name: 'Dream Pad Piyano',
      desc: 'Oktav shimmer ambiyans katmanlı rüya gibi hibrit piyano.',
    },
  },
  presets: {
    concert: {
      name: 'Konser Salonu',
      tagline: 'Doğal hız, berrak akort ve dengeli salon akustiği',
    },
    'slowed-reverb': {
      name: 'Slowed + Reverb',
      tagline: '0.78x hipnotik yavaşlatma, -2 yarım ton ve derin yankı',
    },
    nightcore: {
      name: 'Nightcore',
      tagline: '1.25x enerjik hız, +3 yarım ton ve parlak hava',
    },
    'lofi-tape': {
      name: 'Lo-Fi Kaset',
      tagline: 'Sıcak teyp doygunluğu, alçak geçiren filtre ve vinil çıtırtı',
    },
    cathedral: {
      name: 'Katedral',
      tagline: 'Devasa taş kubbe yankısı ve uzun uzayan armonikler',
    },
    'neon-synthwave': {
      name: 'Neon Synthwave',
      tagline: 'Stereo chorus, ritmik echo ve 80ler parlak atmosferi',
    },
  },
  sliders: {
    tempoScale: 'Hız / Tempo',
    pitchShift: 'Pitch Kaydırma',
    detune: 'İnce Detune',
    reverbWet: 'Reverb Miktarı',
    reverbDecay: 'Reverb Odası (Decay)',
    delayWet: 'Echo / Delay Miktarı',
    delayTime: 'Echo Süresi',
    delayFeedback: 'Echo Geri Besleme',
    lowpassHz: 'Lo-Fi Filtre (Lowpass)',
    warmth: 'Sıcaklık (Warmth)',
    vinylCrackle: 'Vinil Çıtırtı',
    chorusMix: 'Stereo Chorus',
    releaseTime: 'Uzama (Release)',
    masterVolume: 'Ana Ses',
  },
  semitonesUnit: 'st',
  centsUnit: 'c',
  secondsUnit: 'sn',

  visualizerTitle: 'Görsel Stüdyo & Temalar',
  visualizerSub: '60fps Neon Partiküller • Ses Duyarlı FFT • 5 Görsel Stil',
  visualStylesHeading: 'Görsel Modu',
  colorThemesHeading: 'Renk Teması',
  visualSlidersHeading: 'Görsel Hassasiyet',
  visualTogglesHeading: 'Efekt Katmanları',
  resetVisuals: 'Varsayılana Dön',
  fallSpeed: 'Düşüş Hızı',
  fallSpeedFast: 'Hızlı',
  fallSpeedSlow: 'Yavaş',
  glowIntensity: 'Parlaklık (Bloom)',
  particleDensity: 'Partikül Yoğunluğu',
  toggles: {
    showParticles: 'Partiküller & Kıvılcımlar',
    showShockwaves: 'Vuruş Dalgaları (Shockwave)',
    showLaserLine: 'Lazer Vuruş Çizgisi',
    showSpectrum: 'Ses Spektrumu (FFT)',
    mirrorReflection: 'Tuş Yansımaları',
    showNoteLabelsOnBars: 'Nota İsimleri (Çubuklarda)',
    showMeasureLines: 'Ölçü Çizgileri',
    showGuideBeams: 'Rehber Işınları (Easy)',
  },

  songStudioTitle: 'Şarkı & Nota Stüdyosu',
  songStudioSub: 'Kütüphane • MIDI (.mid) Yükleme • Canlı Piyano Rulosu & Metin Editörü',
  tabs: {
    library: 'Kütüphane',
    upload: 'MIDI Yükle (.mid)',
    editor: 'Nota Editörü',
  },
  searchPlaceholder: 'Şarkı veya besteci ara...',
  allDifficulties: 'Tümü',
  difficulties: {
    beginner: 'Başlangıç',
    intermediate: 'Orta',
    advanced: 'İleri',
  },
  sources: {
    builtin: 'Stüdyo',
    'midi-upload': 'MIDI',
    'notation-editor': 'Editör',
  },
  notesCount: 'nota',
  playWatch: 'İzle',
  playEasy: 'Easy',
  playFullEasy: 'Full Easy',
  editInStudio: 'Düzenle',
  deleteSong: 'Sil',
  noSongsMatch: 'Aramaya uygun şarkı bulunamadı.',

  uploadDropTitle: 'MIDI (.mid) dosyanı buraya sürükle bırak',
  uploadDropSub: 'Çok kanallı piyano MIDI dosyaları otomatik sağ/sol el ayrımı ve pedal desteğiyle içe aktarılır.',
  uploadBrowseBtn: 'Dosya Seç (.mid / .midi)',
  uploadSuccessTitle: 'MIDI Başarıyla Yüklendi!',
  uploadErrorTitle: 'MIDI Dosyası Okunamadı',
  uploadInvalidFile: 'Lütfen geçerli bir .mid veya .midi dosyası seçin.',
  uploadStartWatch: 'İzle Modunda Başlat',
  uploadStartEasy: 'Easy Modda Pratik Yap',
  uploadStartFullEasy: 'Full Easy ile Hemen Çal',

  editorTitleLabel: 'Parça Adı',
  editorBpmLabel: 'BPM',
  editorStepsLabel: 'Adım',
  editorTemplatesLabel: 'Hazır Şablonlar',
  editorRollHeading: 'Etkileşimli Piyano Rulosu (C4 – B5)',
  editorRollHint: 'Hücrelere tıkla & sesi anında duy',
  editorClearRoll: 'Temizle',
  editorPushToText: 'Piyano Rulosundan Aktar',
  editorLoadFromText: 'Metinden Ruloya Yükle',
  editorTextHeading: 'Metin Nota Editörü',
  editorSyntaxGuide: 'Sözdizimi: C4 E4 G4 | [C4 E4 G4]/2 | R/1 (es) | RH: / LH: satırları | @bpm 100',
  editorParsedSummary: 'Ayrıştırılan',
  editorNoNotesWarn: 'Önizleme veya dışa aktarım için en az 1 geçerli nota ekleyin.',
  editorSavePlay: 'Önizle & Çal',
  editorSaveFullEasy: 'Full Easy ile Çal',
  editorExportMidi: 'MIDI (.mid) İndir',
  editorUntitled: 'Benim Bestem',

  creditsTitle: 'Kısayollar & Açık Kaynak Bilgisi',
  creditsSub: 'Neon Piano Studio — Klavye Kontrolleri ve Lisans Atıfları',
  shortcutsHeading: 'Klavye Kısayolları',
  attributionsHeading: 'Açık Kaynak & Ses Kütüphaneleri',
  close: 'Kapat',
  shortcuts: [
    { keys: 'Z – M & S D G H J', desc: 'Alt oktav beyaz ve siyah piyano tuşları (C3–B3)' },
    { keys: 'Q – ] & 2 3 5 6 7 9 0 =', desc: 'Üst oktav beyaz ve siyah piyano tuşları (C4–G5)' },
    { keys: 'Herhangi Bir Tuş', desc: 'Full Easy modunda sıradaki notayı/akoru mükemmel çalar' },
    { keys: 'Space', desc: 'Sustain pedalı (basılı tut)' },
    { keys: '← / →', desc: 'Klavye oktavını kaydır (-2 .. +2)' },
    { keys: 'Esc', desc: 'Açık panel veya pencereyi kapat' },
  ],
};

const EN: UIStrings = {
  brandName: 'NEON PIANO',
  brandTag: 'STUDIO',

  selectSong: 'Select Song',
  noSongSelected: 'No song selected',
  play: 'Play',
  pause: 'Pause',
  restart: 'Restart',
  loop: 'Loop',
  slowedReverbBtn: 'Slowed + Reverb',
  soundFxBtn: 'Sound & FX',
  visualizerBtn: 'Visuals',
  songStudioBtn: 'Notes / Songs',
  creditsBtn: 'Info & Shortcuts',
  midiConnected: 'MIDI Connected',
  midiReady: 'MIDI Ready',
  midiUnsupported: 'No MIDI',

  modes: {
    free: {
      label: 'Free Play',
      short: 'Free',
      desc: 'Play freely with instant studio sound & live visual effects',
    },
    watch: {
      label: 'Watch',
      short: 'Watch',
      desc: 'Watch and listen to the performance with neon visuals',
    },
    easy: {
      label: 'Easy',
      short: 'Easy',
      desc: 'Forgiving practice mode with Wait Mode & ±1 semitone forgiveness',
    },
    'full-easy': {
      label: 'Full Easy',
      short: 'Full Easy',
      desc: 'Every Key Is Right! Press any key to perform the song flawlessly',
    },
  },

  score: 'Score',
  streak: 'Streak',
  accuracy: 'Accuracy',
  notesProgress: 'Notes',
  waitingHint: 'Waiting — Press highlighted key',
  fullEasyBanner: 'Full Easy Active — Press ANY key on your keyboard or piano!',
  fullEasyWaiting: 'Tap any key to advance the melody',
  clickToUnlockAudio: 'Press any key to unlock studio audio',
  synthReady: 'Synth Ready',
  samplesLoading: 'Loading samples',
  samplesReady: 'Samples Ready',
  samplesFallback: 'Synth Mode',
  feedback: {
    perfect: 'Perfect!',
    good: 'Good',
    forgiven: 'Forgiven ✨',
    miss: 'Miss',
    magic: 'Every Key Right! ✨',
  },
  easyToggles: {
    waitMode: 'Wait Mode',
    forgive: 'Forgive (±1)',
    simplify: 'Simplify',
    rightHandOnly: 'Right Hand Only',
  },

  keys61: '61 Keys',
  keys88: '88 Keys',
  octave: 'Octave',
  labelsTitle: 'Labels',
  keyLabelModes: {
    notes: 'Notes',
    qwerty: 'Keys',
    both: 'Both',
    'c-only': 'C Only',
    none: 'Hide',
  },
  sustain: 'Sustain',
  sustainHoldHint: 'Space',

  soundDrawerTitle: 'Sound & DSP Effects Studio',
  soundDrawerSub: '8 Piano Instruments • Live Slowed + Reverb Engine',
  instrumentsHeading: 'Piano Instruments',
  presetsHeading: 'Quick FX Presets',
  dspHeading: 'Live DSP Mixer',
  customPresetBadge: 'Custom',
  resetFx: 'Reset',
  statusLabels: {
    idle: 'Ready',
    loading: 'Loading',
    ready: 'Loaded',
    fallback: 'Synth',
  },
  categoryLabels: {
    acoustic: 'Acoustic',
    electric: 'Electric',
    plucked: 'Plucked / Bell',
    synth: 'Synth',
  },
  instruments: {
    'concert-grand': {
      name: 'Concert Grand',
      desc: 'Rich Steinway-style concert grand piano with natural hall dynamics.',
    },
    'felt-lofi': {
      name: 'Felt / Lo-Fi Upright',
      desc: 'Intimate muted felt upright with warm lows and soft hammer touch.',
    },
    rhodes: {
      name: 'Electric Rhodes',
      desc: 'Warm bell-tine electric piano ideal for neo-soul and slowed grooves.',
    },
    'bright-stage': {
      name: 'Bright Stage Piano',
      desc: 'Crisp, shimmering studio piano that cuts through lush effects.',
    },
    'music-box': {
      name: 'Music Box / Celesta',
      desc: 'Crystalline celesta chimes across all 88 keys for dreamy melodies.',
    },
    harpsichord: {
      name: 'Harpsichord',
      desc: 'Baroque plucked strings with articulated attack and crisp decay.',
    },
    'synth-cyber': {
      name: 'Synth / Cyber Piano',
      desc: 'Zero-latency detuned analog-style synth keys with resonant pluck.',
    },
    'dream-pad': {
      name: 'Dream Pad Piano',
      desc: 'Grand piano layered with a blooming octave-shimmer ambient pad.',
    },
  },
  presets: {
    concert: {
      name: 'Concert Hall',
      tagline: 'Natural tempo, pure tuning, and balanced acoustic room',
    },
    'slowed-reverb': {
      name: 'Slowed + Reverb',
      tagline: '0.78x hypnotic slow-down, -2 semitones & lush cavernous reverb',
    },
    nightcore: {
      name: 'Nightcore',
      tagline: '1.25x energetic tempo, +3 semitones & crisp bright shimmer',
    },
    'lofi-tape': {
      name: 'Lo-Fi Tape',
      tagline: 'Warm tape saturation, smooth lowpass filter & vinyl crackle',
    },
    cathedral: {
      name: 'Cathedral',
      tagline: 'Expansive stone-hall decay with ethereal sustained tails',
    },
    'neon-synthwave': {
      name: 'Neon Synthwave',
      tagline: 'Wide stereo chorus, rhythmic echo & 80s neon warmth',
    },
  },
  sliders: {
    tempoScale: 'Speed / Tempo',
    pitchShift: 'Pitch Shift',
    detune: 'Fine Detune',
    reverbWet: 'Reverb Mix',
    reverbDecay: 'Reverb Room (Decay)',
    delayWet: 'Echo / Delay Mix',
    delayTime: 'Echo Time',
    delayFeedback: 'Echo Feedback',
    lowpassHz: 'Lo-Fi Filter (Lowpass)',
    warmth: 'Warmth',
    vinylCrackle: 'Vinyl Crackle',
    chorusMix: 'Stereo Chorus',
    releaseTime: 'Release / Tail',
    masterVolume: 'Master Volume',
  },
  semitonesUnit: 'st',
  centsUnit: 'c',
  secondsUnit: 's',

  visualizerTitle: 'Visual Studio & Themes',
  visualizerSub: '60fps Neon Particles • Audio-Reactive FFT • 5 Visual Styles',
  visualStylesHeading: 'Visualizer Style',
  colorThemesHeading: 'Color Theme',
  visualSlidersHeading: 'Visual Tuning',
  visualTogglesHeading: 'Visual Layers',
  resetVisuals: 'Reset Defaults',
  fallSpeed: 'Fall Speed',
  fallSpeedFast: 'Fast',
  fallSpeedSlow: 'Slow',
  glowIntensity: 'Glow / Bloom',
  particleDensity: 'Particle Density',
  toggles: {
    showParticles: 'Particles & Embers',
    showShockwaves: 'Hit Shockwaves',
    showLaserLine: 'Laser Hit Line',
    showSpectrum: 'Audio Spectrum (FFT)',
    mirrorReflection: 'Key Reflections',
    showNoteLabelsOnBars: 'Note Names on Bars',
    showMeasureLines: 'Measure Grid Lines',
    showGuideBeams: 'Guide Beams (Easy)',
  },

  songStudioTitle: 'Song & Note Studio',
  songStudioSub: 'Library • MIDI (.mid) Upload • Interactive Piano Roll & Notation Editor',
  tabs: {
    library: 'Library',
    upload: 'Upload MIDI (.mid)',
    editor: 'Note Editor',
  },
  searchPlaceholder: 'Search song or composer...',
  allDifficulties: 'All',
  difficulties: {
    beginner: 'Beginner',
    intermediate: 'Intermediate',
    advanced: 'Advanced',
  },
  sources: {
    builtin: 'Studio',
    'midi-upload': 'MIDI',
    'notation-editor': 'Editor',
  },
  notesCount: 'notes',
  playWatch: 'Watch',
  playEasy: 'Easy',
  playFullEasy: 'Full Easy',
  editInStudio: 'Edit',
  deleteSong: 'Delete',
  noSongsMatch: 'No songs match your search.',

  uploadDropTitle: 'Drag & drop your MIDI (.mid) file here',
  uploadDropSub: 'Multi-track MIDI files are parsed with automatic hand-split, tempo map, and sustain pedal support.',
  uploadBrowseBtn: 'Choose File (.mid / .midi)',
  uploadSuccessTitle: 'MIDI Loaded Successfully!',
  uploadErrorTitle: 'Could Not Parse MIDI File',
  uploadInvalidFile: 'Please select a valid .mid or .midi file.',
  uploadStartWatch: 'Play in Watch Mode',
  uploadStartEasy: 'Practice in Easy Mode',
  uploadStartFullEasy: 'Play in Full Easy Mode',

  editorTitleLabel: 'Track Title',
  editorBpmLabel: 'BPM',
  editorStepsLabel: 'Steps',
  editorTemplatesLabel: 'Starter Templates',
  editorRollHeading: 'Interactive Piano Roll (C4 – B5)',
  editorRollHint: 'Click cells to toggle notes with live audio preview',
  editorClearRoll: 'Clear',
  editorPushToText: 'Sync Roll → Text',
  editorLoadFromText: 'Load Text → Roll',
  editorTextHeading: 'Text Notation Editor',
  editorSyntaxGuide: 'Syntax: C4 E4 G4 | [C4 E4 G4]/2 | R/1 (rest) | RH: / LH: lines | @bpm 100',
  editorParsedSummary: 'Parsed',
  editorNoNotesWarn: 'Add at least 1 valid note to preview or export.',
  editorSavePlay: 'Preview & Play',
  editorSaveFullEasy: 'Play Full Easy',
  editorExportMidi: 'Export MIDI (.mid)',
  editorUntitled: 'My Composition',

  creditsTitle: 'Shortcuts & Open-Source Credits',
  creditsSub: 'Neon Piano Studio — Keyboard Controls & Attributions',
  shortcutsHeading: 'Keyboard Shortcuts',
  attributionsHeading: 'Open-Source Libraries & Samples',
  close: 'Close',
  shortcuts: [
    { keys: 'Z – M & S D G H J', desc: 'Lower octave white & black piano keys (C3–B3)' },
    { keys: 'Q – ] & 2 3 5 6 7 9 0 =', desc: 'Upper octave white & black piano keys (C4–G5)' },
    { keys: 'Any Key', desc: 'Plays the next song note/chord flawlessly in Full Easy mode' },
    { keys: 'Space', desc: 'Hold sustain pedal' },
    { keys: '← / →', desc: 'Shift keyboard octave (-2 .. +2)' },
    { keys: 'Esc', desc: 'Close active drawer or modal' },
  ],
};

export function getStrings(lang: UILanguage): UIStrings {
  return lang === 'en' ? EN : TR;
}

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}
