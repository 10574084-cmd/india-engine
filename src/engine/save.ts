/** Preferencias y puntuaciones, guardadas en localStorage (con tolerancia a que no exista). */
export interface Prefs {
  downScroll: boolean; middleScroll: boolean; opponentStrums: boolean; ghostTapping: boolean;
  noteOffset: number; ratingOffset: number;
  sickWindow: number; goodWindow: number; badWindow: number;
  hideHud: boolean; timeBarType: 'Time Left' | 'Time Elapsed' | 'Song Name' | 'Disabled';
  camZooms: boolean; scoreZoom: boolean; healthBarAlpha: number; antialiasing: boolean; lowQuality: boolean;
  hitsoundVolume: number; volume: number; flashing: boolean; comboStacking: boolean; botplay: boolean;
  scrollSpeed: number; practice: boolean; healthGain: number; healthLoss: number;
  scripts: Record<string, boolean>;
  sserafimBf: boolean;
  /** mods del menú "Mods" que el jugador desactivó */
  disabledMods: string[];
  /** corrige charts que ponen todas las notas (incluidas las del oponente) en tu lado */
  fixMirroredCharts: boolean;
  /** intercambia los lados: tus teclas tocan las notas del oponente y viceversa */
  swapSides: boolean;
  /** calidad de render: auto baja la resolución interna si va lento */
  renderQuality: 'auto' | 'high' | 'medium' | 'low';
  /** Richard Takeover: el personaje aparece al azar y baila interrumpiendo la canción */
  richardTakeover: boolean;
  perfNoSplash: boolean;
  perfNoRatings: boolean;
  perfHideOppNotes: boolean;
  perfHideGf: boolean;
  perfSimpleBg: boolean;
  perfStaticBg: boolean;
  perfNoSmoothing: boolean;
  perfFps30: boolean;
  perfNoFx: boolean;
  perfNoCamFx: boolean;
  perfNoSongScripts: boolean;
  perfSkipCutscenes: boolean;

  freeplayCharacterControls: boolean;
  freeplayHeyKey: string;
  /** permite abrir el chart editor con 7 (Freeplay y durante la canción) */
  chartEditor: boolean;
  /** muestra en Freeplay las canciones de final (Good/Bad Ending) de Song342 (Mod36) */
  mod36Endings: boolean;
  /** charts muy difíciles (notas extra) y screen shake aleatorio en todas las canciones */
  impossibleMode: boolean;
  /** cada nota aparece con otra a la vez */
  doubleNotes: boolean;
  /** modo 6K: 6 flechas por lado en todas las canciones */
  sixKey: boolean;
  keys: Record<string, string[]>;
}

export const defaultPrefs = (): Prefs => ({
  downScroll: false, middleScroll: false, opponentStrums: true, ghostTapping: true,
  noteOffset: 0, ratingOffset: 0, sickWindow: 45, goodWindow: 90, badWindow: 135,
  hideHud: false, timeBarType: 'Time Left', camZooms: true, scoreZoom: true, healthBarAlpha: 1,
  antialiasing: true, lowQuality: false, hitsoundVolume: 0, volume: 1, flashing: true, comboStacking: true, botplay: false,
  scrollSpeed: 0, practice: false, healthGain: 1, healthLoss: 1, scripts: {}, sserafimBf: false, disabledMods: [], fixMirroredCharts: true, swapSides: false, renderQuality: 'auto', richardTakeover: false, perfNoSplash: false, perfNoRatings: false, perfHideOppNotes: false, perfHideGf: false, perfSimpleBg: false, perfStaticBg: false, perfNoSmoothing: false, perfFps30: false, perfNoFx: false, perfNoCamFx: false, perfNoSongScripts: false, perfSkipCutscenes: false,
  freeplayCharacterControls: false, freeplayHeyKey: 'Space', chartEditor: false, mod36Endings: false, impossibleMode: false, doubleNotes: false, sixKey: false,
  keys: {
    left: ['KeyA', 'ArrowLeft'], down: ['KeyS', 'ArrowDown'], up: ['KeyW', 'ArrowUp'], right: ['KeyD', 'ArrowRight'],
    k60: ['KeyS'], k61: ['KeyD'], k62: ['KeyF'], k63: ['KeyJ'], k64: ['KeyK'], k65: ['KeyL'],
    accept: ['Enter', 'Space'], back: ['Escape', 'Backspace'], pause: ['Enter', 'Escape'], reset: ['KeyR'],
    uiLeft: ['KeyA', 'ArrowLeft'], uiDown: ['KeyS', 'ArrowDown'], uiUp: ['KeyW', 'ArrowUp'], uiRight: ['KeyD', 'ArrowRight'],
  },
});

const PK = 'india.prefs.v1', SK = 'india.scores.v1';
const get = (k: string): any => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
const set = (k: string, v: any) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin almacenamiento */ } };

export function loadPrefs(): Prefs {
  const d = defaultPrefs(), s = get(PK);
  if (!s) return d;
  const keys = { ...d.keys, ...(s.keys ?? {}) };
  // las teclas del menú (ui*) ya no se pueden cambiar: restaura las guardadas por el bug antiguo
  for (const k of Object.keys(d.keys)) if (k.startsWith('ui')) keys[k] = d.keys[k];
  return { ...d, ...s, keys, scripts: { ...(s.scripts ?? {}) } };
}
export const savePrefs = (p: Prefs) => set(PK, p);

export interface ScoreEntry { score: number; rating: number; misses: number }
export function getScore(id: string): ScoreEntry | null { return (get(SK) ?? {})[id] ?? null; }
export function saveScore(id: string, e: ScoreEntry) {
  const all = get(SK) ?? {};
  if (!all[id] || all[id].score < e.score) { all[id] = e; set(SK, all); }
}
/** datos persistentes de mods (initSaveData/getDataFromSave de Lua) */
export const modSave = {
  load(name: string): Record<string, any> { return (get('india.mod.' + name) ?? {}); },
  store(name: string, data: Record<string, any>) { set('india.mod.' + name, data); },
};
