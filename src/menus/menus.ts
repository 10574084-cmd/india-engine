import { BUILTIN_SCRIPTS } from '../builtin/scripts';
import { Engine, State, ENGINE_NAME, ENGINE_VERSION } from '../engine/engine';
import { W, H } from '../engine/display';
import { getScore } from '../engine/save';
import { ChartEditor } from './charteditor';
import { installPack, uninstallPack } from '../engine/modstore';
import { PlayState } from '../game/playstate';
import { PORTED_MODS, PortedMod } from '../builtin/portedMods';
import { clearCharCache } from '../game/character';
import { stageForSong } from '../game/chart';

export interface SongEntry { song: string; mod: string; week: string; color: number; icon: string; diffs: string[]; weekName: string }

const rgb = (c: number) => '#' + (c & 0xffffff).toString(16).padStart(6, '0');
const keyLabel = (code: string) => ({
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
  Space: 'SPACE', Enter: 'ENTER', Escape: 'ESC', Backspace: 'BACKSPACE',
  Tab: 'TAB', ShiftLeft: 'LEFT SHIFT', ShiftRight: 'RIGHT SHIFT',
  ControlLeft: 'LEFT CTRL', ControlRight: 'RIGHT CTRL', AltLeft: 'LEFT ALT', AltRight: 'RIGHT ALT',
} as Record<string, string>)[code] ?? code.replace(/^Key/, '').replace(/^Digit/, '');

/** Lista canciones de weeks/*.json del juego base y de cada mod. */
export async function discoverSongs(e: Engine): Promise<SongEntry[]> {
  const out: SongEntry[] = [];
  const v = e.vfs;
  const scan = async (dir: string, mod: string) => {
    const order: string[] = [];
    try { if (v.has(`${dir}/weekList.txt`)) order.push(...(await v.text(`${dir}/weekList.txt`)).split(/\r?\n/).map(s => s.trim()).filter(Boolean)); } catch { /* */ }
    for (const f of v.listFiles(dir, '.json')) { const n = f.replace(/\.json$/i, ''); if (!order.includes(n)) order.push(n); }
    for (const wk of order) {
      const p = `${dir}/${wk}.json`;
      if (!v.has(p)) continue;
      try {
        const j = await v.json<any>(p);
        if (!j.songs || j.hideFreeplay) continue;
        if (j.requiresPref && !(e.prefs as any)[j.requiresPref]) continue; // semanas opcionales (p. ej. finales de Mod36)
        const diffs = String(j.difficulties || 'Easy, Normal, Hard').split(',').map((s: string) => s.trim()).filter(Boolean);
        for (const s of j.songs) {
          const c = s[2] ?? [146, 113, 253];
          out.push({ song: s[0], icon: s[1] ?? 'face', color: (c[0] << 16) | (c[1] << 8) | c[2], mod, week: wk, diffs: diffs.length ? diffs : ['Normal'], weekName: j.storyName ?? wk });
        }
      } catch (err) { console.warn('week inválida', p, err); }
    }
  };
  await scan('assets/shared/weeks', '');
  for (const m of [...v.mods].sort()) {
    if (v.disabled.has(m)) continue;
    await scan(`mods/${m}/weeks`, m);
    // mods sin weeks: canciones sueltas con chart en data/<cancion>/
    if (!out.some(s => s.mod === m)) {
      for (const d of v.listDirs(`mods/${m}/data`)) {
        if (v.listFiles(`mods/${m}/data/${d}`, '.json').some(f => /^[^/]+\.json$/i.test(f) && f.toLowerCase() !== 'events.json'))
          out.push({ song: d, icon: 'face', color: 0x9271fd, mod: m, week: '', diffs: ['Normal'], weekName: m });
      }
    }
  }
  return out;
}

export const diffSuffix = (d: string) => (d.toLowerCase() === 'normal' ? '' : '-' + d.toLowerCase().replace(/ /g, '-'));

type Screen = 'title' | 'main' | 'freeplay' | 'mods' | 'options' | 'controls' | 'credits';

export class MenuState implements State {
  screen: Screen = 'title';
  sel = 0;
  songs: SongEntry[] = [];
  diffIdx = 0;
  t = 0;
  msg = '';
  private optSel = 0;
  private controlsSel = 0;
  private controlCapture: string | null = null;
  /** filtro de Freeplay por mod ('' = todos) */
  filterMod = '';
  query = ''; searchFocus = false; modSel = 0;
  private bg = 0x9271fd;
  private bgCur = 0x2b2b4a;
  constructor(private e: Engine, start: Screen = 'title') { this.screen = start; }

  async init() {
    await this.e.assets.font('vcr', 'fonts/vcr.ttf');
    this.e.assets.currentMod = '';
    this.songs = await discoverSongs(this.e);
  }

  /** canciones visibles en Freeplay (según el mod elegido en "Mods") */
  get list(): SongEntry[] { return this.filterMod ? this.songs.filter(x => x.mod === this.filterMod) : this.songs; }

  /** mods del catálogo + mods cargados que no están en él, filtrados por la búsqueda */
  get modList(): { mod: PortedMod; installed: boolean }[] {
    const have = (m: PortedMod) => m.kind === 'skin' ? this.e.vfs.has(`skins/${m.id}/characters/bf.json`) : this.e.vfs.mods.has(m.id);
    const all = PORTED_MODS.map(m => ({ mod: m, installed: have(m) }));
    for (const id of [...this.e.vfs.mods].sort()) if (!PORTED_MODS.some(m => m.id === id)) all.push({ mod: { id, name: id, kind: 'mod', author: 'Cargado por ti', tags: ['cargado'], desc: 'Mod cargado desde la barra superior.' }, installed: true });
    const q = this.query.trim().toLowerCase();
    return q ? all.filter(({ mod: m }) => (m.name + ' ' + m.desc + ' ' + m.tags.join(' ') + ' ' + m.author).toLowerCase().includes(q)) : all;
  }
  /** descarga en curso desde el botón INSTALAR */
  private installing: { id: string; frac: number } | null = null;
  private delArm = 0;
  private async installMod(m: PortedMod) {
    if (!m.pack || this.installing) return;
    this.installing = { id: m.id, frac: 0 };
    try {
      await installPack(this.e, m.id, m.pack, f => { if (this.installing) this.installing.frac = f; });
      this.reload(); this.e.toast(`"${m.name}" instalado y guardado en tu navegador`, '#7fff7f', 4);
    } catch (err) { console.error(err); this.e.toast(`No se pudo instalar "${m.name}": ${(err as Error).message}`, '#ff7777', 8); }
    this.installing = null;
  }
  private async removeMod(i: number) {
    const e = this.modList[i]; if (!e || !e.mod.pack || !e.installed) return;
    if (this.t - this.delArm > 3) { this.delArm = this.t; this.e.toast(`Pulsa SUPR otra vez para desinstalar "${e.mod.name}"`, '#ffcc66', 3); return; }
    this.delArm = 0; await uninstallPack(this.e, e.mod.id); this.reload(); this.e.toast(`"${e.mod.name}" desinstalado`, '#ffcc66', 3);
  }
  private modActive(m: PortedMod) { return m.kind === 'skin' ? this.e.prefs.sserafimBf : !this.e.vfs.disabled.has(m.id); }
  /** activa/desactiva el mod seleccionado (interruptor) */
  private toggleMod(i: number) {
    const e = this.modList[i]; if (!e) return;
    if (!e.installed) { this.activateMod(i); return; }
    if (e.mod.kind === 'skin') { this.activateMod(i); return; }
    const on = this.e.vfs.disabled.has(e.mod.id);
    this.e.setModEnabled(e.mod.id, on); this.reload();
    this.e.toast(`${e.mod.name}: ${on ? 'ACTIVADO' : 'DESACTIVADO'}`, on ? '#7fff7f' : '#ff8f8f', 2.5);
  }
  private activateMod(i: number) {
    const e = this.modList[i]; if (!e) return;
    if (!e.installed) { if (e.mod.pack) void this.installMod(e.mod); else this.e.toast(`"${e.mod.name}" no está instalado en esta copia`, '#ffcc66', 4); return; }
    if (e.mod.kind !== 'skin' && this.e.vfs.disabled.has(e.mod.id)) { this.e.toast(`"${e.mod.name}" está desactivado: pulsa ESPACIO para activarlo`, '#ffcc66', 4); return; }
    if (e.mod.kind === 'skin') {
      const p = this.e.prefs; p.sserafimBf = !p.sserafimBf; this.e.assets.skinSserafim = p.sserafimBf;
      this.e.assets.clearVisualCaches(); clearCharCache(); this.e.savePrefs(); return;
    }
    this.filterMod = e.mod.id; this.screen = 'freeplay'; this.sel = 0; this.diffIdx = 0; this.e.input.setMouseVisible(false);
  }

  reload() { void discoverSongs(this.e).then(s => { this.songs = s; }); }

  private items(): string[] {
    switch (this.screen) {
      case 'main': return ['Freeplay', 'Mods', 'Options', 'Credits'];
      default: return [];
    }
  }

  private get controlRows(): { id: string; label: string }[] {
    return [
      { id: 'up', label: 'ARROW UP' },
      { id: 'down', label: 'ARROW DOWN' },
      { id: 'left', label: 'ARROW LEFT' },
      { id: 'right', label: 'ARROW RIGHT' },
      { id: 'hey', label: 'HEY!' },
      ...['6K 1 (izq)', '6K 2 (arriba)', '6K 3 (der)', '6K 4 (izq)', '6K 5 (abajo)', '6K 6 (der)'].map((label, i) => ({ id: 'k6' + i, label })),
    ];
  }

  private readonly perfKeys = ['perfNoSplash', 'perfNoRatings', 'perfHideOppNotes', 'perfHideGf', 'perfSimpleBg', 'perfStaticBg', 'perfNoSmoothing', 'perfFps30', 'perfNoFx', 'perfNoCamFx', 'perfNoSongScripts', 'perfSkipCutscenes'];
  private setPerfMode(on: boolean) {
    const p = this.e.prefs as any;
    for (const k of this.perfKeys) p[k] = on;
    p.renderQuality = on ? 'low' : 'auto'; this.e.resize();
  }
  private get options() {
    const p = this.e.prefs;
    return [
      { name: 'Downscroll', get: () => p.downScroll, set: () => { p.downScroll = !p.downScroll; } },
      { name: 'Middlescroll', get: () => p.middleScroll, set: () => { p.middleScroll = !p.middleScroll; } },
      { name: 'Ghost Tapping', get: () => p.ghostTapping, set: () => { p.ghostTapping = !p.ghostTapping; } },
      { name: 'Opponent Strums', get: () => p.opponentStrums, set: () => { p.opponentStrums = !p.opponentStrums; } },
      { name: 'Hide HUD', get: () => p.hideHud, set: () => { p.hideHud = !p.hideHud; } },
      { name: 'Camera Zooms', get: () => p.camZooms, set: () => { p.camZooms = !p.camZooms; } },
      { name: 'Low Quality', get: () => p.lowQuality, set: () => { p.lowQuality = !p.lowQuality; } },
      { name: 'Auto Resolution', toggle: true, desc: 'Si el juego va lento, baja sola la resolución interna para mantener los FPS (apágalo para la máxima nitidez).',
        get: () => (p.renderQuality ?? 'auto') === 'auto', set: () => { p.renderQuality = (p.renderQuality ?? 'auto') === 'auto' ? 'high' : 'auto'; this.e.resize(); } },
      { name: 'Modo Rendimiento - todo', toggle: true, desc: 'Activa de golpe todas las opciones de rendimiento de abajo y la resolución al 50 %. Vuelve a pulsarlo para desactivarlas.',
        get: () => this.perfKeys.every(k => !!(p as any)[k]) && p.renderQuality === 'low', set: () => this.setPerfMode(!(this.perfKeys.every(k => !!(p as any)[k]) && p.renderQuality === 'low')) },
      { name: 'Resolución baja 50%', toggle: true, desc: 'Dibuja a la mitad de resolución y la escala: el cambio que más FPS da en equipos lentos.',
        get: () => p.renderQuality === 'low', set: () => { p.renderQuality = p.renderQuality === 'low' ? 'auto' : 'low'; this.e.resize(); } },
      { name: 'Sin splashes de nota', toggle: true, desc: 'No dibuja los splashes al acertar notas Sick.', get: () => !!p.perfNoSplash, set: () => { p.perfNoSplash = !p.perfNoSplash; } },
      { name: 'Sin popups de rating/combo', toggle: true, desc: 'No crea los sprites de Sick/Good/combo (menos objetos por nota).', get: () => !!p.perfNoRatings, set: () => { p.perfNoRatings = !p.perfNoRatings; } },
      { name: 'Ocultar notas del oponente', toggle: true, desc: 'No dibuja las notas del oponente (siguen contando y suenan igual). Muy útil en charts con spam.', get: () => !!p.perfHideOppNotes, set: () => { p.perfHideOppNotes = !p.perfHideOppNotes; } },
      { name: 'Ocultar a GF', toggle: true, desc: 'No dibuja a Girlfriend.', get: () => !!p.perfHideGf, set: () => { p.perfHideGf = !p.perfHideGf; } },
      { name: 'Fondos simples', toggle: true, desc: 'Con fondos de muchas capas de pantalla completa, dibuja solo la de abajo y las dos de arriba.', get: () => !!p.perfSimpleBg, set: () => { p.perfSimpleBg = !p.perfSimpleBg; } },
      { name: 'Fondos estáticos', toggle: true, desc: 'No anima los sprites del fondo (menos trabajo por fotograma).', get: () => !!p.perfStaticBg, set: () => { p.perfStaticBg = !p.perfStaticBg; } },
      { name: 'Sin suavizado - antialiasing', toggle: true, desc: 'Dibuja las imágenes sin suavizar: más rápido, algo más pixelado.', get: () => !!p.perfNoSmoothing, set: () => { p.perfNoSmoothing = !p.perfNoSmoothing; } },
      { name: 'Limitar dibujo a 30 FPS', toggle: true, desc: 'La lógica sigue a tope, pero se dibuja un fotograma de cada dos: la mitad de trabajo gráfico.', get: () => !!p.perfFps30, set: () => { p.perfFps30 = !p.perfFps30; } },
      { name: 'Sin efectos/shaders de sprite', toggle: true, desc: 'Ignora los efectos de píxel por sprite que usan algunos mods (son muy costosos).', get: () => !!p.perfNoFx, set: () => { p.perfNoFx = !p.perfNoFx; } },
      { name: 'Sin sacudidas ni flashes de cámara', toggle: true, desc: 'No aplica camera shake ni flash.', get: () => !!p.perfNoCamFx, set: () => { p.perfNoCamFx = !p.perfNoCamFx; } },
      { name: 'Sin scripts de canción', toggle: true, desc: 'No carga los scripts Lua/HScript de la canción ni de eventos (el stage sí). Algunos mods dejarán de hacer sus efectos.', get: () => !!p.perfNoSongScripts, set: () => { p.perfNoSongScripts = !p.perfNoSongScripts; } },
      { name: 'Saltar cutscenes', toggle: true, desc: 'Entra directo a la canción, sin videos ni diálogos de inicio.', get: () => !!p.perfSkipCutscenes, set: () => { p.perfSkipCutscenes = !p.perfSkipCutscenes; } },
      { name: 'Botplay', get: () => p.botplay, set: () => { p.botplay = !p.botplay; } },
      { name: 'Freeplay Character Controls', toggle: true, desc: 'Flechas/WASD hacen cantar a BF sin notas; SPACE reproduce Hey! si existe.',
        get: () => p.freeplayCharacterControls, set: () => { p.freeplayCharacterControls = !p.freeplayCharacterControls; } },
      { name: 'Swap Sides', toggle: true, desc: 'Intercambia los lados: tú tocas las notas que normalmente son del oponente y él las tuyas.',
        get: () => !!p.swapSides, set: () => { p.swapSides = !p.swapSides; } },
      { name: 'Fix Mirrored Charts', toggle: true, desc: 'Si un chart pone casi todas las notas en tu lado, las secciones del oponente pasan a ser del oponente.',
        get: () => p.fixMirroredCharts !== false, set: () => { p.fixMirroredCharts = p.fixMirroredCharts === false; } },
      { name: 'Richard Takeover', toggle: true, desc: 'Cada segundo hay una probabilidad (3 %) de que Richard aparezca y baile, interrumpiendo la canción. Al terminar, sigue donde iba.',
        get: () => !!p.richardTakeover, set: () => { p.richardTakeover = !p.richardTakeover; } },
      { name: 'Ending for Mod36', toggle: true, desc: 'Añade a Freeplay las versiones Good Ending y Bad Ending de Song342 (requiere instalar Song342 en Mods).',
        get: () => !!p.mod36Endings, set: () => { p.mod36Endings = !p.mod36Endings; this.reload(); } },
      { name: 'Impossible Mode', toggle: true, desc: 'Todas las canciones con charts muy difíciles (muchas notas extra, streams y saltos) y screen shake aleatorio. Tiene su propio récord.',
        get: () => !!p.impossibleMode, set: () => { p.impossibleMode = !p.impossibleMode; } },
      { name: 'Double Notes', toggle: true, desc: 'Cada nota aparece junto con otra a la vez (dos flechas a la vez). Tiene su propio récord.',
        get: () => !!p.doubleNotes, set: () => { p.doubleNotes = !p.doubleNotes; } },
      { name: '6K Mode', toggle: true, desc: 'Todas las canciones con 6 flechas por lado (izq, arriba, der, izq, abajo, der). Las mismas notas, repartidas en 6 carriles; teclas en Controls (S D F J K L). Tiene su propio récord.',
        get: () => !!p.sixKey, set: () => { p.sixKey = !p.sixKey; } },
      { name: 'Chart Editor', toggle: true, desc: 'Pulsa 7 en Freeplay o durante una canción para abrir el chart editor.',
        get: () => !!p.chartEditor, set: () => { p.chartEditor = !p.chartEditor; } },
      { name: 'Controls', desc: 'Cambia las teclas de las cuatro direcciones y la animación Hey.', get: () => true, set: () => { this.screen = 'controls'; this.controlsSel = 0; this.controlCapture = null; } },
      { name: 'Practice Mode', get: () => p.practice, set: () => { p.practice = !p.practice; } },
      { name: 'Hitsound', get: () => p.hitsoundVolume > 0, set: () => { p.hitsoundVolume = p.hitsoundVolume > 0 ? 0 : 0.5; } },
      { name: 'Time Bar: ' + p.timeBarType, get: () => true, set: () => { const o = ['Time Left', 'Time Elapsed', 'Song Name', 'Disabled'] as const; p.timeBarType = o[(o.indexOf(p.timeBarType) + 1) % 4]; } },
      { name: 'Sserafim BF', toggle: true, desc: 'Skin de Boyfriend (Le Sserafim): BF, navidad, auto y oscuro.',
        get: () => !!p.sserafimBf, set: () => { p.sserafimBf = !p.sserafimBf; this.e.assets.skinSserafim = p.sserafimBf; this.e.assets.clearVisualCaches(); clearCharCache(); } },
      ...BUILTIN_SCRIPTS.map(b => ({ name: b.name, toggle: true, desc: b.desc, get: () => !!p.scripts[b.id], set: () => { p.scripts[b.id] = !p.scripts[b.id]; } })),
      { name: 'Note Offset: ' + p.noteOffset + 'ms  (←/→)', get: () => true, set: () => {} },
    ];
  }

  keyDown(code: string, ev?: KeyboardEvent) {
    const inp = this.e.input;
    const acts = inp.actionOf(code);
    const up = acts.includes('uiUp'), down = acts.includes('uiDown'), left = acts.includes('uiLeft'), right = acts.includes('uiRight');
    const ok = acts.includes('accept'), back = acts.includes('back');
    void this.e.audio.resume();
    if (this.screen === 'title') { if (ok) { this.screen = 'main'; this.sel = 0; } return; }
    if (this.screen === 'main') {
      const n = this.items().length;
      if (up) this.sel = (this.sel + n - 1) % n;
      if (down) this.sel = (this.sel + 1) % n;
      if (back) this.screen = 'title';
      if (ok) { this.screen = (['freeplay', 'mods', 'options', 'credits'] as Screen[])[this.sel]; this.filterMod = ''; this.modSel = 0; this.query = ''; this.searchFocus = false; this.e.input.setMouseVisible(this.screen === 'mods'); this.sel = 0; this.optSel = 0; this.diffIdx = 0; }
      return;
    }
    if (this.screen === 'mods') { this.modsKey(code, ev, { up, down, ok, back }); return; }
    if (this.screen === 'freeplay') {
      const n = this.list.length;
      if (back) { if (this.filterMod) { this.filterMod = ''; this.screen = 'mods'; this.sel = 0; this.e.input.setMouseVisible(true); } else { this.screen = 'main'; this.sel = 0; } return; }
      if (!n) return;
      if (up) { this.sel = (this.sel + n - 1) % n; this.diffIdx = 0; }
      if (down) { this.sel = (this.sel + 1) % n; this.diffIdx = 0; }
      const s = this.list[this.sel];
      if (left) this.diffIdx = (this.diffIdx + s.diffs.length - 1) % s.diffs.length;
      if (right) this.diffIdx = (this.diffIdx + 1) % s.diffs.length;
      if (ok) void this.play(s);
      if (code === 'Digit7' || code === 'Numpad7') { if (this.e.prefs.chartEditor) this.openEditor(s); else this.e.toast('Activa "Chart Editor" en Options para usarlo', '#ffcc66', 4); }
      return;
    }
    if (this.screen === 'controls') {
      if (this.controlCapture) {
        if (code === 'Escape') { this.controlCapture = null; return; }
        const row = this.controlRows.find(r => r.id === this.controlCapture);
        const prefs = this.e.prefs;
        if (row?.id === 'hey') {
          prefs.freeplayHeyKey = code;
        } else if (row) {
          // solo se cambian las teclas de juego (left/down/up/right); las del menú (uiLeft…) no se tocan
          for (const id of (row.id.startsWith('k6') ? ['k60', 'k61', 'k62', 'k63', 'k64', 'k65'] : ['up', 'down', 'left', 'right'])) {
            if (id === row.id) continue;
            prefs.keys[id] = (prefs.keys[id] ?? []).filter(k => k !== code);
          }
          prefs.keys[row.id] = [code];
        }
        this.e.savePrefs();
        this.controlCapture = null;
        return;
      }
      if (back || code === 'Escape') {
        this.screen = 'options';
        this.optSel = this.options.findIndex(o => o.name === 'Controls');
        return;
      }
      const n = this.controlRows.length;
      if (up) this.controlsSel = (this.controlsSel + n - 1) % n;
      if (down) this.controlsSel = (this.controlsSel + 1) % n;
      if (ok) this.controlCapture = this.controlRows[this.controlsSel].id;
      return;
    }
    if (this.screen === 'options') {
      const o = this.options, n = o.length;
      if (up) this.optSel = (this.optSel + n - 1) % n;
      if (down) this.optSel = (this.optSel + 1) % n;
      if (ok) { const selected = o[this.optSel]; selected.set(); this.e.savePrefs(); if (selected.name === 'Controls') return; }
      if (this.optSel === n - 1) {
        if (left) { this.e.prefs.noteOffset -= 5; this.e.savePrefs(); }
        if (right) { this.e.prefs.noteOffset += 5; this.e.savePrefs(); }
      }
      if (back) { this.screen = 'main'; this.sel = 2; }
      return;
    }
    if (this.screen === 'credits' && back) { this.screen = 'main'; this.sel = 3; }
  }

  private modsKey(code: string, ev: KeyboardEvent | undefined, a: { up: boolean; down: boolean; ok: boolean; back: boolean }) {
    const n = this.modList.length;
    if (code === 'Escape') { if (this.searchFocus) { this.searchFocus = false; return; } this.screen = 'main'; this.sel = 1; this.e.input.setMouseVisible(false); return; }
    if (this.searchFocus) {
      if (code === 'Enter') { this.searchFocus = false; return; }
      if (code === 'Backspace') { this.query = this.query.slice(0, -1); this.modSel = 0; return; }
      if (code === 'ArrowUp') { this.modSel = (this.modSel + n - 1) % Math.max(1, n); return; }
      if (code === 'ArrowDown') { this.modSel = (this.modSel + 1) % Math.max(1, n); return; }
      if (ev && ev.key.length === 1 && !ev.ctrlKey && !ev.metaKey && this.query.length < 30) { this.query += ev.key; this.modSel = 0; }
      return;
    }
    if (code === 'Slash' || code === 'Tab' || (ev && ev.ctrlKey && code === 'KeyF')) { ev?.preventDefault(); this.searchFocus = true; return; }
    if (!n) return;
    if (a.up) this.modSel = (this.modSel + n - 1) % n;
    if (a.down) this.modSel = (this.modSel + 1) % n;
    if (code === 'Delete' || code === 'Backspace') { void this.removeMod(this.modSel); return; }
    if (code === 'Space' || code === 'KeyE') { ev?.preventDefault(); this.toggleMod(this.modSel); return; }
    if (a.ok) this.activateMod(this.modSel);
  }

  openEditor(s: SongEntry) {
    const diff = s.diffs[this.diffIdx % s.diffs.length];
    openChartEditor(this.e, s.song, diff, s.mod);
  }

  async play(s: SongEntry) {
    const diff = s.diffs[this.diffIdx % s.diffs.length];
    const e = this.e;
    const start = (retry = false) => {
      void e.switchState(() => new PlayState(e, {
        song: s.song, diffName: diff, diffSuffix: diffSuffix(diff), mod: s.mod, seenCutscene: retry,
        onChartEditor: () => openChartEditor(e, s.song, diff, s.mod),
        onExit: () => { void e.switchState(() => new MenuState(e, 'freeplay')); },
        onRestart: () => start(true),
      })).catch(err => { console.error(err); e.toast('No se pudo iniciar: ' + err.message, '#ff7777', 8); e.switchState(new MenuState(e, 'freeplay')); });
    };
    start();
  }

  update(dt: number) {
    this.t += dt;
    if (this.screen === 'mods') { const inp = this.e.input; if (inp.mouseJustPressed(0)) this.modsClick(inp.mouseX, inp.mouseY); }
    if (this.screen === 'freeplay' && this.list[this.sel]) this.bg = this.list[this.sel].color;
    else this.bg = 0x2b2b4a;
    const lerp = (a: number, b: number) => { const f = 1 - Math.exp(-dt * 5); const c = (s: number) => Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * f); return (c(16) << 16) | (c(8) << 8) | c(0); };
    this.bgCur = lerp(this.bgCur, this.bg);
  }

  private modsClick(mx: number, my: number) {
    if (mx > 280 && mx < 1000 && my > 90 && my < 150) { this.searchFocus = true; return; }
    this.searchFocus = false;
    const first = Math.max(0, Math.min(Math.max(0, this.modList.length - 5), this.modSel - 2));
    const k = Math.floor((my - 180) / 96);
    if (mx > 240 && mx < 1040 && k >= 0 && k < 5 && first + k < this.modList.length) { this.modSel = first + k; if (mx > 900 && this.modList[this.modSel]?.installed) this.toggleMod(this.modSel); else this.activateMod(this.modSel); }
  }

  private text(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, align: CanvasTextAlign = 'left', alpha = 1, color = '#fff') {
    ctx.save(); ctx.globalAlpha = alpha; ctx.font = `${size}px "vcr", monospace`; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(3, size / 6); ctx.strokeStyle = '#000'; ctx.strokeText(s, x, y); ctx.fillStyle = color; ctx.fillText(s, x, y); ctx.restore();
  }

  render(ctx: CanvasRenderingContext2D) {
    ctx.fillStyle = rgb(this.bgCur); ctx.fillRect(0, 0, W, H);
    // patrón suave
    ctx.save(); ctx.globalAlpha = 0.08; ctx.fillStyle = '#fff';
    for (let i = 0; i < 14; i++) { const x = ((i * 137 + this.t * 20) % (W + 200)) - 100; ctx.beginPath(); ctx.arc(x, 120 + (i * 53) % 520, 60 + (i % 4) * 20, 0, 7); ctx.fill(); }
    ctx.restore();
    const has = this.e.vfs.hasBase;
    if (this.screen === 'title') {
      const bump = 1 + Math.sin(this.t * 4) * 0.015;
      ctx.save(); ctx.translate(W / 2, 250); ctx.scale(bump, bump);
      this.text(ctx, 'INDIA', 0, -40, 130, 'center'); this.text(ctx, 'ENGINE', 0, 70, 130, 'center'); ctx.restore();
      this.text(ctx, 'Press ENTER to start', W / 2, 560, 36, 'center', 0.6 + 0.4 * Math.sin(this.t * 4));
      this.text(ctx, `v${ENGINE_VERSION}`, 14, H - 20, 18);
      if (!has) this.text(ctx, 'Sin assets base: usa "Cargar assets base (.zip)" arriba', W / 2, 640, 20, 'center', 1, '#ffcc66');
      return;
    }
    if (this.screen === 'main') {
      this.items().forEach((it, i) => this.text(ctx, it, W / 2, 250 + i * 90, 64, 'center', i === this.sel ? 1 : 0.5));
      this.text(ctx, `${ENGINE_NAME} v${ENGINE_VERSION}`, 12, H - 22, 18);
      return;
    }
    if (this.screen === 'freeplay') {
      if (!this.list.length) {
        this.text(ctx, 'No hay canciones.', W / 2, 300, 40, 'center');
        this.text(ctx, 'Carga los assets base o agrega un mod (.zip) desde la barra superior.', W / 2, 360, 22, 'center');
        return;
      }
      const n = this.list.length;
      for (let k = -4; k <= 4; k++) {
        const i = (((this.sel + k) % n) + n) % n; if (n < 2 * 4 + 1 && Math.abs(k) > Math.floor(n / 2)) continue;
        const s = this.list[i];
        this.text(ctx, s.song, 120 + Math.abs(k) * 22, 360 + k * 70, 48, 'left', k === 0 ? 1 : 0.45);
        if (s.mod) this.text(ctx, s.mod, 120 + Math.abs(k) * 22, 360 + k * 70 + 26, 16, 'left', k === 0 ? 0.8 : 0.3, '#ccc');
      }
      const s = this.list[this.sel], d = s.diffs[this.diffIdx % s.diffs.length];
      ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(W - 420, 20, 400, 120);
      const sc = getScore(`${s.mod}|${s.song.toLowerCase().replace(/ /g, '-')}|${d}`);
      this.text(ctx, `Best: ${sc ? sc.score : 0}`, W - 400, 50, 28);
      this.text(ctx, `< ${d.toUpperCase()} >`, W - 400, 95, 28);
      this.text(ctx, `Stage: ${stageForSong({ song: s.song } as any)}`.replace(/^Stage: .*/, s.mod ? `Mod: ${s.mod}` : 'Base game'), W - 400, 125, 16, 'left', 0.7);
      this.text(ctx, 'ENTER: jugar   ESC: volver', W / 2, H - 24, 18, 'center', 0.7);
      return;
    }
    if (this.screen === 'mods') {
      this.text(ctx, 'MODS', W / 2, 50, 56, 'center');
      ctx.save(); ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(280, 90, 720, 60);
      ctx.strokeStyle = this.searchFocus ? '#7fe3ff' : 'rgba(255,255,255,.5)'; ctx.lineWidth = 3; ctx.strokeRect(280, 90, 720, 60);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(318, 118, 12, 0, 7); ctx.moveTo(327, 127); ctx.lineTo(340, 140); ctx.stroke(); ctx.restore();
      const caret = this.searchFocus && Math.floor(this.t * 2) % 2 === 0 ? '|' : '';
      this.text(ctx, this.query ? this.query + caret : (this.searchFocus ? caret : 'Escribe para buscar un mod…  (/ o clic)'), 360, 121, 26, 'left', this.query || this.searchFocus ? 1 : 0.45);
      const list = this.modList, VIS = 5;
      if (!list.length) this.text(ctx, 'Ningún mod coincide con la búsqueda.', W / 2, 330, 30, 'center', 0.8);
      const first = Math.max(0, Math.min(Math.max(0, list.length - VIS), this.modSel - 2));
      list.slice(first, first + VIS).forEach(({ mod: m, installed }, k) => {
        const i = first + k, y = 180 + k * 96, sel = i === this.modSel;
        ctx.save(); ctx.globalAlpha = sel ? 0.75 : 0.4; ctx.fillStyle = '#000'; ctx.fillRect(240, y, 800, 86); ctx.restore();
        if (sel) { ctx.save(); ctx.strokeStyle = '#7fe3ff'; ctx.lineWidth = 3; ctx.strokeRect(240, y, 800, 86); ctx.restore(); }
        const al = sel ? 1 : 0.65;
        this.text(ctx, m.name, 262, y + 24, 32, 'left', al);
        const on = this.modActive(m);
        if (!installed && m.pack) {
          const ins = this.installing?.id === m.id;
          ctx.save(); ctx.globalAlpha = al; ctx.fillStyle = '#2a5fb8'; ctx.fillRect(840, y + 10, 176, 30);
          if (ins) { ctx.fillStyle = '#4fc36a'; ctx.fillRect(840, y + 10, 176 * (this.installing!.frac || 0.03), 30); }
          ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.strokeRect(840, y + 10, 176, 30); ctx.restore();
          this.text(ctx, ins ? `DESCARGANDO ${Math.round((this.installing!.frac || 0) * 100)}%` : `INSTALAR (${m.sizeMB ?? '?'} MB)`, 928, y + 25, 17, 'center', al);
        } else if (!installed) this.text(ctx, 'NO INSTALADO', 1020, y + 24, 20, 'right', al, '#ff8f8f');
        else {
          // interruptor ON/OFF
          ctx.save(); ctx.globalAlpha = al; ctx.fillStyle = on ? '#2e8b3d' : '#555'; ctx.fillRect(930, y + 12, 86, 26);
          ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.strokeRect(930, y + 12, 86, 26);
          ctx.fillStyle = '#fff'; ctx.fillRect(on ? 984 : 934, y + 15, 28, 20); ctx.restore();
          this.text(ctx, on ? 'ACTIVADO' : 'DESACTIVADO', 920, y + 25, 18, 'right', al, on ? '#7fff7f' : '#ff8f8f');
        }
        this.text(ctx, (m.kind === 'skin' ? 'Skin' : 'Mod') + ' · ' + m.author + (m.pack && installed && sel ? '  ·  SUPR: desinstalar' : ''), 262, y + 52, 16, 'left', al * 0.8, '#ccc');
        this.text(ctx, m.desc.length > 88 ? m.desc.slice(0, 86) + '…' : m.desc, 262, y + 72, 15, 'left', al * 0.8);
      });
      if (first > 0) this.text(ctx, '▲', W / 2, 170, 18, 'center', 0.6);
      if (first + VIS < list.length) this.text(ctx, '▼', W / 2, 180 + VIS * 96, 18, 'center', 0.6);
      this.text(ctx, '/ buscar  ↑↓ elegir  ENTER: abrir / instalar  ESPACIO o clic al interruptor: activar/desactivar  ESC: volver', W / 2, H - 24, 18, 'center', 0.7);
      return;
    }
    if (this.screen === 'options') {
      this.text(ctx, 'OPTIONS', W / 2, 60, 56, 'center');
      const all = this.options as any[], VIS = 12;
      const first = Math.max(0, Math.min(all.length - VIS, this.optSel - 6));
      all.slice(first, first + VIS).forEach((o, k) => {
        const i = first + k, y = 125 + k * 42;
        const on = o.get();
        this.text(ctx, o.name, 330, y, 28, 'left', i === this.optSel ? 1 : 0.5);
        if (o.name !== 'Controls' && !/:|\(/.test(o.name)) this.text(ctx, on ? 'ON' : 'OFF', 900, y, 28, 'left', i === this.optSel ? 1 : 0.5, on ? '#7fff7f' : '#ff8f8f');
        if (o.desc && i === this.optSel) this.text(ctx, o.desc, W / 2, H - 30, 18, 'center', 0.7);
      });
      if (first > 0) this.text(ctx, '▲', W / 2, 100, 20, 'center', 0.6);
      if (first + VIS < all.length) this.text(ctx, '▼', W / 2, 125 + VIS * 42, 20, 'center', 0.6);
      return;
    }
    if (this.screen === 'controls') {
      this.text(ctx, 'CONTROLS', W / 2, 70, 56, 'center');
      const rows = this.controlRows, VISC = 8;
      const firstC = Math.max(0, Math.min(rows.length - VISC, this.controlsSel - 4));
      if (firstC > 0) this.text(ctx, '▲', W / 2, 118, 20, 'center', 0.6);
      if (firstC + VISC < rows.length) this.text(ctx, '▼', W / 2, H - 78, 20, 'center', 0.6);
      rows.slice(firstC, firstC + VISC).forEach((row, k) => {
        const i = firstC + k, y = 160 + k * 62;
        const selected = i === this.controlsSel;
        if (selected) {
          ctx.save(); ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(250, y - 26, 780, 52);
          ctx.strokeStyle = this.controlCapture === row.id ? '#ffcc66' : '#7fe3ff';
          ctx.lineWidth = 3; ctx.strokeRect(250, y - 26, 780, 52); ctx.restore();
        }
        const assigned = row.id === 'hey'
          ? [this.e.prefs.freeplayHeyKey || 'Space']
          : (this.e.prefs.keys[row.id] ?? []);
        const shown = this.controlCapture === row.id
          ? 'PRESS A KEY...'
          : (assigned.length ? assigned.map(keyLabel).join(' / ') : 'UNBOUND');
        this.text(ctx, row.label + ' =', 300, y, 27, 'left', selected ? 1 : 0.55);
        this.text(ctx, shown, 850, y, 27, 'center', selected ? 1 : 0.65, this.controlCapture === row.id ? '#ffcc66' : '#fff');
      });
      this.text(ctx, 'ENTER: CHANGE KEY   ·   ESC: BACK', W / 2, H - 45, 20, 'center', 0.75);
      return;
    }
    if (this.screen === 'credits') {
      this.text(ctx, 'CREDITS', W / 2, 90, 56, 'center');
      const lines = [
        `${ENGINE_NAME}`,
        'Motor de Friday Night Funkin\' para navegador con soporte de mods.',
        '',
        'Charts, personajes, stages y API Lua compatibles',
        'con los mods de la generación 0.7.x.',
        'Ver NOTICE.md para los créditos y licencias completos.',
      ];
      lines.forEach((l, i) => this.text(ctx, l, W / 2, 200 + i * 44, 26, 'center', 0.9));
    }
  }

  destroy() {}
}

/** Arranca una canción directamente (útil para pruebas y accesos directos). */
export function startSong(e: Engine, song: string, diffName = 'Hard', mod = '', stage = '') {
  const start = (retry = false) => {
    void e.switchState(() => new PlayState(e, {
      song, diffName, diffSuffix: diffSuffix(diffName), mod, stage: stage || undefined, seenCutscene: retry,
      onChartEditor: () => openChartEditor(e, song, diffName, mod),
      onExit: () => { void e.switchState(() => new MenuState(e, 'freeplay')); },
      onRestart: () => start(true),
    }));
  };
  start();
}

/** Abre el chart editor de una canción; Esc vuelve a Freeplay y Enter la prueba con el chart editado (descárgalo con Ctrl+S). */
export function openChartEditor(e: Engine, song: string, diffName: string, mod: string) {
  void e.switchState(() => new ChartEditor(e, {
    song, diffName, diffSuffix: diffSuffix(diffName), mod,
    onExit: () => { void e.switchState(() => new MenuState(e, 'freeplay')); },
    onPlay: () => startSong(e, song, diffName, mod),
  })).catch(err => { console.error(err); e.toast('No se pudo abrir el chart editor: ' + err.message, '#ff7777', 8); void e.switchState(() => new MenuState(e, 'freeplay')); });
}
