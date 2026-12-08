/**
 * Clases/estáticos extra de HScript (Psych 1.0 + Flixel + Haxe) que los mods usan con frecuencia.
 * Lo que no se puede emular en el navegador (ventanas, sistema de archivos real) queda como stub inofensivo.
 */
import { Sprite, TextObj, Camera } from '../engine/display';
import { Character } from '../game/character';
import { TypeText } from '../engine/typetext';
import type { HxRuntime } from './runtime';

const KEYS: Record<string, string> = {};
for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') KEYS[c] = c;
['ZERO', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE'].forEach(n => { KEYS[n] = n; });
for (let i = 1; i <= 12; i++) KEYS['F' + i] = 'F' + i;
for (const n of ['SPACE', 'ENTER', 'ESCAPE', 'BACKSPACE', 'TAB', 'SHIFT', 'CONTROL', 'ALT', 'LEFT', 'RIGHT', 'UP', 'DOWN', 'HOME', 'END', 'PAGEUP', 'PAGEDOWN', 'INSERT', 'DELETE', 'CAPSLOCK', 'COMMA', 'PERIOD', 'SLASH', 'MINUS', 'PLUS', 'SEMICOLON', 'QUOTE'])
  KEYS[n] = n;
for (let i = 0; i <= 9; i++) KEYS['NUMPAD' + ['ZERO', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE'][i]] = 'NUMPAD' + i;

const LS = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const LSset = (k: string, v: string | null) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } };

export function buildExtraClasses(rt: HxRuntime): Record<string, any> {
  const ps = () => rt.ps, e = () => rt.e, host = () => rt.host as any;
  const api = (n: string) => host().apiFns.get(n);
  const warned = new Set<string>();
  const warnOnce = (k: string) => { if (!warned.has(k)) { warned.add(k); console.warn('[HScript] no soportado en el navegador:', k); } };

  const FlxTimer = {
    wait: (t: number, cb: () => void) => { const h = rt.construct('FlxTimer', []).value; h.start(t, cb, 1); return h; },
    globalManager: { clear() {}, completeAll() {} },
  };
  const FlxSort = {
    ASCENDING: -1, DESCENDING: 1,
    byValues: (order: number, a: number, b: number) => a < b ? order : a > b ? -order : 0,
    byY: (order: number, a: any, b: any) => a.y < b.y ? order : a.y > b.y ? -order : 0,
  };
  const FlxStringUtil = {
    formatTime: (sec: number, hundredths = false) => { const m = Math.floor(sec / 60), s = Math.floor(sec % 60); let r = `${m}:${s < 10 ? '0' : ''}${s}`; if (hundredths) r += '.' + String(Math.floor((sec % 1) * 100)).padStart(2, '0'); return r; },
    formatBytes: (b: number, d = 1) => { const u = ['B', 'KB', 'MB', 'GB']; let i = 0; while (b >= 1024 && i < 3) { b /= 1024; i++; } return b.toFixed(d) + ' ' + u[i]; },
    toTitleCase: (s: string) => String(s).replace(/\b\w/g, c => c.toUpperCase()),
    isNullOrEmpty: (s: any) => s == null || String(s).length === 0,
  };
  const FlxKey = { ...KEYS, fromString: (s: string) => KEYS[String(s).toUpperCase()] ?? 'NONE', toStringMap: KEYS, NONE: 'NONE', ANY: 'ANY' };
  const FlxVelocity = {
    distanceBetween: (a: any, b: any) => Math.hypot((a.x ?? 0) - (b.x ?? 0), (a.y ?? 0) - (b.y ?? 0)),
    distanceToPoint: (a: any, p: any) => Math.hypot((a.x ?? 0) - p.x, (a.y ?? 0) - p.y),
    angleBetween: (a: any, b: any) => Math.atan2((b.y ?? 0) - (a.y ?? 0), (b.x ?? 0) - (a.x ?? 0)) * 180 / Math.PI,
    moveTowardsPoint: (o: any, p: any, speed = 60) => { const ang = Math.atan2(p.y - o.y, p.x - o.x); o.velocity = o.velocity ?? { x: 0, y: 0 }; o.velocity.x = Math.cos(ang) * speed; o.velocity.y = Math.sin(ang) * speed; },
    moveTowardsObject: (o: any, t: any, speed = 60) => FlxVelocity.moveTowardsPoint(o, t, speed),
  };
  const FlxArrayUtil = {
    setLength: (a: any[], n: number) => { a.length = n; return a; }, clearArray: (a: any[]) => { a.length = 0; return a; },
    swapAndPop: (a: any[], i: number) => { a[i] = a[a.length - 1]; a.pop(); return a; }, equals: (a: any[], b: any[]) => a.length === b.length && a.every((x, i) => x === b[i]),
    flatten2DArray: (a: any[][]) => a.flat(), contains: (a: any[], x: any) => a.includes(x),
  };
  const FlxDestroyUtil = { destroy: (o: any) => { o?.destroy?.(); return null; }, put: (_o: any) => null, destroyArray: (a: any[]) => { a?.forEach(o => o?.destroy?.()); return null; } };
  const FlxCollision = { pixelPerfectCheck: (a: any, b: any) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height };
  const FlxGradient = { createGradientFlxSprite: (w: number, h: number, colors: number[]) => new Sprite(0, 0).makeGraphic(Math.max(1, w), Math.max(1, h), (colors?.[0] ?? 0xffffffff) >>> 0) };
  const FlxAssets = { FONT_DEFAULT: 'Nokia Cellphone FC Small', FONT_DEBUGGER: 'Monsterrat' };

  // --- haxe.Timer
  class HxTimerClass {
    private id: any;
    run: () => void = () => {};
    constructor(ms: number) { this.id = setInterval(() => this.run(), ms); }
    stop() { clearInterval(this.id); }
    static delay(f: () => void, ms: number) { const t = new HxTimerClass(ms); t.run = () => { t.stop(); f(); }; return t; }
    static stamp() { return performance.now() / 1000; }
  }

  // --- sys.io.File / FileSystem (lectura del VFS cargado; escritura en localStorage)
  const stored = (p: string) => LS('india_file:' + p);
  const File = {
    getContent: (p: string) => stored(p) ?? (e().assets as any).peekText?.(p) ?? '',
    saveContent: (p: string, c: string) => { LSset('india_file:' + p, String(c)); },
    getBytes: (_p: string) => null, saveBytes: (_p: string, _b: any) => {}, copy: (a: string, b: string) => { LSset('india_file:' + b, stored(a)); },
  };
  const FileSystem = {
    exists: (p: string) => stored(p) !== null || e().assets.exists(p.replace(/^(mods\/[^/]+\/|assets\/(shared\/)?)/i, '')),
    isDirectory: (p: string) => !/\.[a-z0-9]+$/i.test(p),
    readDirectory: (d: string) => { const r: string[] = []; const dir = d.replace(/^(mods\/[^/]+\/|assets\/(shared\/)?)/i, '').replace(/\/$/, ''); for (const f of e().assets.listAll(dir)) r.push(f.name); return r; },
    createDirectory: (_p: string) => {}, deleteFile: (p: string) => { LSset('india_file:' + p, null); }, deleteDirectory: (_p: string) => {},
    absolutePath: (p: string) => p, fullPath: (p: string) => p,
  };

  // --- Controls (teclas del juego) con los nombres de Psych
  const keyOf = (n: string) => ({ NOTE_LEFT: 'note_left', NOTE_DOWN: 'note_down', NOTE_UP: 'note_up', NOTE_RIGHT: 'note_right', UI_LEFT: 'ui_left', UI_DOWN: 'ui_down', UI_UP: 'ui_up', UI_RIGHT: 'ui_right', ACCEPT: 'accept', BACK: 'back', PAUSE: 'pause', RESET: 'reset' } as Record<string, string>)[n];
  const controlsInstance: any = new Proxy({}, {
    get: (_t, k) => {
      const m = /^([A-Z_]+?)(_P|_R)?$/.exec(String(k)); if (!m) return undefined;
      const name = keyOf(m[1]); if (!name) return undefined;
      const fn = api(m[2] === '_P' ? 'keyJustPressed' : m[2] === '_R' ? 'keyReleased' : 'keyPressed'); return fn ? !!fn(name) : false;
    },
  });
  const Controls = { instance: controlsInstance, get justPressed() { return controlsInstance; } };

  // --- datos de juego
  const Highscore = {
    getScore: (_s: string, _d?: number) => 0, getRating: (_s: string, _d?: number) => 0, saveScore: () => {}, saveWeekScore: () => {}, getWeekScore: () => 0,
    floorDecimal: (v: number, d: number) => Math.floor(v * 10 ** d) / 10 ** d, formatSong: (s: string, d: number) => s + '-' + d,
  };
  const Difficulty = {
    defaultList: ['Easy', 'Normal', 'Hard'], list: ['Easy', 'Normal', 'Hard'], defaultDifficulty: 'Normal',
    getString: (_i?: number) => String((ps() as any).opts?.difficulty ?? (ps() as any).difficultyName ?? 'Normal'), getFilePath: (_i?: number) => '', resetList: () => {}, copyFrom: () => {},
  };
  const Rating = { loadDefault: () => [] as any[] };
  const Mods = {
    get currentModDirectory() { return e().assets.currentMod; }, set currentModDirectory(_v: string) { /* fijado por la canción */ },
    getGlobalMods: () => [] as string[], parseList: () => ({ enabled: [], all: [] }), updatedOnState: false, getPack: () => null,
  };
  const Achievements = { unlock: (_n: string) => {}, isUnlocked: (_n: string) => false, getAchievementIndex: (_n: string) => -1, achievements: {}, achievementsUnlocked: [], loadAchievements: () => {}, addAchievement: () => {} };
  const Countdown = { THREE: 0, TWO: 1, ONE: 2, GO: 3, START: 4 };
  const CustomSubstate = {
    get name() { return (host() as any).customSubstateName ?? ''; }, get instance() { return (host() as any).customSubstate ?? null; },
    openCustomSubstate: (n: string, pause = false) => api('openCustomSubstate')?.(n, pause), closeCustomSubstate: () => api('closeCustomSubstate')?.(),
    insertToCustomSubstate: (t: string, pos?: number) => api('insertToCustomSubstate')?.(t, pos),
  };
  const MusicBeatState = { getState: () => ps(), instance: ps(), switchState: (_s: any) => warnOnce('MusicBeatState.switchState'), skipNextTransIn: false, skipNextTransOut: false };
  const Main = { fpsVar: { visible: false, text: '' }, instance: null };
  const FlxState = class { }, FlxSubState = class { close() { } };

  // --- constantes tipo enum
  const TextAlign = { LEFT: 'left', CENTER: 'center', RIGHT: 'right', JUSTIFY: 'left' };
  const FlxBarFillDirection = { LEFT_TO_RIGHT: 0, RIGHT_TO_LEFT: 1, TOP_TO_BOTTOM: 2, BOTTOM_TO_TOP: 3, HORIZONTAL_INSIDE_OUT: 4, HORIZONTAL_OUTSIDE_IN: 5, VERTICAL_INSIDE_OUT: 6, VERTICAL_OUTSIDE_IN: 7 };
  const FlxTweenType = { PERSIST: 1, LOOPING: 2, PINGPONG: 4, ONESHOT: 8, BACKWARD: 16 };

  // --- geometría
  class Rect {
    constructor(public x = 0, public y = 0, public width = 0, public height = 0) { }
    get left() { return this.x; } get right() { return this.x + this.width; } get top() { return this.y; } get bottom() { return this.y + this.height; }
    set(x = 0, y = 0, w = 0, h = 0) { this.x = x; this.y = y; this.width = w; this.height = h; return this; }
    containsPoint(p: any) { return p.x >= this.x && p.x < this.right && p.y >= this.y && p.y < this.bottom; }
    overlaps(r: any) { return r.right > this.x && r.x < this.right && r.bottom > this.y && r.y < this.bottom; }
    put() { } clone() { return new Rect(this.x, this.y, this.width, this.height); }
    static get(x = 0, y = 0, w = 0, h = 0) { return new Rect(x, y, w, h); }
  }

  return {
    FlxTimer, FlxSort, FlxStringUtil, FlxKey, FlxVelocity, FlxArrayUtil, FlxDestroyUtil, FlxCollision, FlxGradient, FlxAssets, Timer: HxTimerClass,
    File, FileSystem, Controls, Highscore, Difficulty, Rating, Mods, Achievements, Countdown, CustomSubstate, MusicBeatState, Main, FlxState, FlxSubState,
    TextAlign, FlxBarFillDirection, FlxTweenType, FlxRect: Rect, Rectangle: Rect,
  };
}

/** `new X(...)` de clases extra. */
export function constructExtra(rt: HxRuntime, c: string, args: any[]): { found: boolean; value?: any } {
  const ps = rt.ps, assets = rt.e.assets;
  const found = (value: any) => ({ found: true, value });
  switch (c) {
    case 'Character': return found(new Character(Number(args[0] ?? 0), Number(args[1] ?? 0), String(args[2] ?? 'bf'), !!args[3], assets));
    case 'Alphabet': { // texto grande tipo menú
      const t = new TextObj(Number(args[0] ?? 0), Number(args[1] ?? 0), 0, String(args[2] ?? ''), 48); t.camera = 'game'; (t as any).bold = !!args[3]; return found(t);
    }
    case 'FlxTypeText': { const t = new TypeText(Number(args[0] ?? 0), Number(args[1] ?? 0), Number(args[2] ?? 0), String(args[3] ?? ''), Number(args[4] ?? 8) * 2); t.camera = 'game'; return found(t); }
    case 'FlxCamera': case 'PsychCamera': { const cam = new Camera('hx' + Math.random().toString(36).slice(2, 7)); return found(cam); }
    case 'FlxSave': {
      let key = '';
      const o: any = { data: {}, bind: (name: string, _p?: string) => { key = 'india_save:' + name; try { o.data = JSON.parse(LS(key) ?? '{}') ?? {}; } catch { o.data = {}; } return true; },
        flush: () => { if (key) LSset(key, JSON.stringify(o.data)); return true; }, erase: () => { o.data = {}; if (key) LSset(key, null); return true; }, close: () => { o.flush(); }, destroy: () => { } };
      return found(o);
    }
    case 'StringMap': case 'IntMap': case 'ObjectMap': case 'EnumValueMap': return rt.construct('Map', args).found ? rt.construct('Map', args) : found(new (rt.classes.Map)());
    case 'Point': case 'FlxPoint': return found(new (rt.classes.FlxPoint)(Number(args[0] ?? 0), Number(args[1] ?? 0)));
    case 'FlxBackdrop': case 'FlxTrail': case 'FlxBar': case 'FlxVideoSprite': case 'FlxVideo': case 'FlxWaveEffect': case 'FlxShakeEffect': case 'FlxAnimate': {
      const s = new Sprite(0, 0); s.camera = 'game';
      if (c === 'FlxBackdrop' && args[0] && typeof args[0] === 'object' && args[0].img) s.loadGraphic(args[0].img);
      (s as any).createFilledBar = () => { }; (s as any).createGradientBar = () => { }; (s as any).percent = 100; (s as any).play = () => { }; (s as any).load = () => { };
      console.warn('[HScript] ' + c + ' se emula de forma limitada');
      return found(s);
    }
    case 'ColorTransform': case 'Matrix': return found({ });
  }
  void ps;
  return { found: false };
}
