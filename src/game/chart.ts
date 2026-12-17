import { Assets, formatSongPath } from '../engine/assets';

export interface SwagSection {
  sectionNotes: any[][]; sectionBeats: number; mustHitSection: boolean; gfSection: boolean;
  bpm: number; changeBPM: boolean; altAnim: boolean; lengthInSteps?: number;
}
export interface SwagSong {
  song: string; notes: SwagSection[]; events: any[]; bpm: number; needsVoices: boolean; speed: number;
  player1: string; player2: string; gfVersion: string; stage: string;
  gameOverChar?: string; gameOverSound?: string; gameOverLoop?: string; gameOverEnd?: string;
  disableNoteRGB?: boolean; arrowSkin?: string; splashSkin?: string; player3?: string;
  [k: string]: any;
}

/** Interpreta booleanos de charts raros: true/false, 1/0, "true"/"false". */
function toBool(v: any): boolean {
  if (typeof v === 'string') { const t = v.trim().toLowerCase(); return !(t === '' || t === 'false' || t === '0' || t === 'no'); }
  return !!v;
}

/** Resumen de un chart: cuántas notas caen de cada lado (para diagnosticar charts raros). */
export function chartStats(s: SwagSong) {
  let player = 0, opponent = 0, high = 0, sustains = 0;
  for (const sec of s.notes) for (const n of sec.sectionNotes) {
    if (n[1] < 0) continue;
    const must = n[1] > 3 ? !sec.mustHitSection : sec.mustHitSection;
    if (must) player++; else opponent++;
    if (n[1] > 7) high++;
    if (n[2] > 0) sustains++;
  }
  return { player, opponent, notesOver8: high, sustains, sections: s.notes.length };
}

/**
 * Algunos charts ponen TODAS las notas en el lado del jugador: en las secciones donde la cámara enfoca al oponente
 * (mustHitSection = false) las notas están en las columnas 4-7, que Psych interpreta como del jugador.
 * Si el chart casi no tiene notas de oponente, esas secciones se leen como del oponente (se intercambian las mitades).
 * Devuelve cuántas notas se movieron al oponente (0 = el chart no se tocó).
 */
export function fixMirroredSections(s: SwagSong): number {
  const st = chartStats(s), total = st.player + st.opponent;
  if (total < 60 || st.opponent / total >= 0.2) return 0;
  let inFalse = 0, hi = 0, moved = 0;
  for (const sec of s.notes) if (!sec.mustHitSection) for (const n of sec.sectionNotes) if (n[1] >= 0 && n[1] <= 7) { inFalse++; if (n[1] > 3) hi++; }
  // las secciones del oponente deben tener casi todas sus notas en las columnas 4-7 (el lado "jugador")
  if (inFalse < total * 0.25 || hi < inFalse * 0.8) return 0;
  for (const sec of s.notes) if (!sec.mustHitSection) for (const n of sec.sectionNotes) {
    if (n[1] < 0 || n[1] > 7) continue;
    if (n[1] > 3) moved++;
    n[1] = n[1] ^ 4;
  }
  return moved;
}

/**
 * Impossible Mode: vuelve el chart muy difícil añadiendo notas (siempre a partir de las que ya hay, así
 * la canción sigue el ritmo original): una nota extra a 1/8, streams a 1/16 y saltos (dos o tres flechas a la vez).
 * Las notas largas no se tocan y no se ponen notas dentro de un sustain. Determinista (misma canción = mismo chart).
 * Devuelve cuántas notas se añadieron.
 */
export function makeImpossible(s: SwagSong): number {
  let seed = 1234567; for (const ch of (s.song ?? 'x')) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  // BPM vigente en cada sección
  let bpm = s.bpm || 100, added = 0;
  // sustains ocupados por carril: [inicio, fin] por (grupo, carril)
  const held: Record<string, [number, number][]> = {};
  for (const sec of s.notes) for (const n of sec.sectionNotes) if (n[2] > 0 && n[1] >= 0 && n[1] <= 7) (held[String(n[1])] ??= []).push([n[0], n[0] + n[2]]);
  const busy = (col: number, t: number, tol: number) => (held[String(col)] ?? []).some(([a, b]) => t >= a - tol && t <= b + tol);
  for (const sec of s.notes) {
    if (sec.changeBPM && sec.bpm) bpm = sec.bpm;
    const step = 60000 / bpm / 4;
    const base = sec.sectionNotes.filter(n => n[1] >= 0 && n[1] <= 7 && !(n[2] > 0));
    if (!base.length) continue;
    const taken = new Set<string>(sec.sectionNotes.map(n => `${Math.round(n[0] / 5)}|${n[1]}`));
    const add = (t: number, col: number) => {
      const key = `${Math.round(t / 5)}|${col}`;
      if (taken.has(key) || busy(col, t, step * 0.5)) return false;
      taken.add(key); sec.sectionNotes.push([t, col, 0]); added++; return true;
    };
    for (const n of base) {
      const grp = n[1] > 3 ? 4 : 0, lane = n[1] - grp;
      const other = () => grp + ((lane + 1 + Math.floor(rnd() * 3)) % 4);
      const r = rnd();
      if (r < 0.85) add(n[0] + step * 2, other());                  // nota extra a 1/8
      if (r < 0.50) { add(n[0] + step, other()); add(n[0] + step * 3, other()); } // stream a 1/16
      if (rnd() < 0.40) add(n[0], other());                         // salto
      if (rnd() < 0.08) { add(n[0], other()); add(n[0], other()); } // triple
    }
    sec.sectionNotes.sort((a, b) => a[0] - b[0]);
  }
  return added;
}

/**
 * Double Notes: cada nota aparece con otra a la vez (en otra flecha del mismo lado). Si ya había un acorde de dos o más,
 * se deja igual; no se ponen notas dentro de un sustain. Determinista. Devuelve cuántas notas se añadieron.
 */
export function makeDoubleNotes(s: SwagSong): number {
  let seed = 7654321; for (const ch of (s.song ?? 'x')) seed = (seed * 33 + ch.charCodeAt(0)) >>> 0;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const held: Record<string, [number, number][]> = {};
  for (const sec of s.notes) for (const n of sec.sectionNotes) if (n[2] > 0 && n[1] >= 0 && n[1] <= 7) (held[String(n[1])] ??= []).push([n[0], n[0] + n[2]]);
  const busy = (col: number, t: number) => (held[String(col)] ?? []).some(([a, b]) => t >= a - 40 && t <= b + 40);
  let added = 0;
  for (const sec of s.notes) {
    const orig = sec.sectionNotes.filter(n => n[1] >= 0 && n[1] <= 7);
    const at = new Map<string, number[]>();                       // tiempo+grupo -> columnas usadas
    for (const n of orig) { const k = `${Math.round(n[0] / 5)}|${n[1] > 3 ? 4 : 0}`; (at.get(k) ?? at.set(k, []).get(k)!).push(n[1]); }
    for (const [k, cols] of at) {
      if (cols.length >= 2) continue;
      const grp = k.endsWith('|4') ? 4 : 0, t = orig.find(n => `${Math.round(n[0] / 5)}|${n[1] > 3 ? 4 : 0}` === k)![0];
      const free = [0, 1, 2, 3].map(l => grp + l).filter(c => !cols.includes(c) && !busy(c, t));
      if (!free.length) continue;
      sec.sectionNotes.push([t, free[Math.floor(rnd() * free.length)], 0]); added++;
    }
    sec.sectionNotes.sort((a, b) => a[0] - b[0]);
  }
  return added;
}

/** Carga data/<cancion>/<cancion>[-dif].json con las mismas reglas que Song.hx (incluye charts viejos). */
export async function loadChart(assets: Assets, songFolder: string, difficultySuffix: string, fileName?: string): Promise<SwagSong | null> {
  const folder = formatSongPath(songFolder);
  const base = formatSongPath(fileName ?? songFolder);
  const raw = await assets.json<any>(`data/${folder}/${base}${difficultySuffix}.json`)
    ?? await assets.json<any>(`data/${folder}/${base}.json`);
  if (!raw) return null;
  const s: SwagSong = raw.song && typeof raw.song === 'object' ? raw.song : raw;
  if (!s.notes) return null;
  if (s.gfVersion == null) { s.gfVersion = s.player3 ?? ''; }
  s.player1 ??= 'bf'; s.player2 ??= 'dad'; s.speed ??= 1; s.needsVoices ??= true;
  s.bpm ??= 100;
  let bad = 0;
  for (const sec of s.notes) {
    sec.sectionNotes = Array.isArray(sec.sectionNotes) ? sec.sectionNotes : [];
    sec.sectionBeats = Number(sec.sectionBeats ?? (sec.lengthInSteps ? sec.lengthInSteps / 4 : 4)) || 4;
    sec.mustHitSection = toBool(sec.mustHitSection);
    sec.gfSection = toBool(sec.gfSection);
    sec.altAnim = toBool(sec.altAnim);
    sec.changeBPM = toBool(sec.changeBPM);
    // notas: tiempo y dirección siempre numéricos (algunos charts los guardan como texto)
    sec.sectionNotes = sec.sectionNotes.filter(n => {
      if (!Array.isArray(n)) { bad++; return false; }
      n[0] = Number(n[0]); n[1] = Number(n[1]);
      if (n[2] !== undefined && typeof n[2] !== 'string') n[2] = Number(n[2]) || 0;
      else if (typeof n[2] === 'string' && n[2] !== '' && !isNaN(Number(n[2]))) n[2] = Number(n[2]);
      if (isNaN(n[0]) || isNaN(n[1])) { bad++; return false; }
      return true;
    });
  }
  if (bad) console.warn(`[chart] ${bad} notas inválidas ignoradas en ${folder}`);
  if (!s.events) {
    s.events = [];
    for (const sec of s.notes) {
      for (let i = sec.sectionNotes.length - 1; i >= 0; i--) {
        const n = sec.sectionNotes[i];
        if (n[1] < 0) { s.events.push([n[0], [[n[2], n[3], n[4]]]]); sec.sectionNotes.splice(i, 1); }
      }
    }
  }
  // events.json aparte (editor de charts de Psych)
  const ev = await assets.json<any>(`data/${folder}/events.json`);
  const evl = ev?.song?.events ?? ev?.events;
  if (Array.isArray(evl)) s.events = s.events.concat(evl);
  s.events.sort((a, b) => a[0] - b[0]);
  return s;
}

export function stageForSong(song: SwagSong): string {
  if (song.stage) return song.stage;
  switch ((song.song ?? '').toLowerCase().replace(/ /g, '-')) {
    case 'spookeez': case 'south': case 'monster': return 'spooky';
    case 'pico': case 'blammed': case 'philly': case 'philly-nice': return 'philly';
    case 'milf': case 'satin-panties': case 'high': return 'limo';
    case 'cocoa': case 'eggnog': return 'mall';
    case 'winter-horrorland': return 'mallEvil';
    case 'senpai': case 'roses': return 'school';
    case 'thorns': return 'schoolEvil';
    case 'ugh': case 'guns': case 'stress': return 'tank';
    default: return 'stage';
  }
}
