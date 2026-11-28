/**
 * Lectores de formatos de stage ajenos a Psych, convertidos al formato Psych 1.0 (`objects` + posiciones):
 *  - V-Slice / FNF 0.5+ (`data/stages/<n>.json` con `props` y `characters`)
 *  - Codename Engine (`stages/<n>.xml`, `data/stages/<n>.xml`, con <sprite>, <solid>, <boyfriend>…)
 *  - Psych antiguo y variantes (cámara/personajes con nombres alternativos)
 */
import type { StageFile } from './stage';

const num = (v: any, d = 0) => { const n = parseFloat(String(v)); return isNaN(n) ? d : n; };
const pair = (v: any, d: number): [number, number] => Array.isArray(v) ? [num(v[0], d), num(v[1] ?? v[0], d)]
  : typeof v === 'string' && v.includes(',') ? [num(v.split(',')[0], d), num(v.split(',')[1], d)] : typeof v === 'number' ? [v, v] : [d, d];
const stripNs = (p: string) => String(p).replace(/^[a-z_]+:/i, '').replace(/^images\//i, '').replace(/\.(png|xml|json)$/i, '');

export function isVSlice(j: any) { return j && Array.isArray(j.props) && (j.characters || j.cameraZoom !== undefined || j.version); }

export function fromVSlice(j: any): Partial<StageFile> {
  const items: { z: number; o: any }[] = [];
  let i = 0;
  for (const p of j.props ?? []) {
    const path = String(p.assetPath ?? '');
    const o: any = { name: p.name, x: num(p.position?.[0]), y: num(p.position?.[1]), scroll: pair(p.scroll, 1), alpha: p.alpha ?? 1, flipX: !!p.flipX, flipY: !!p.flipY, angle: p.angle ?? 0 };
    if (path.startsWith('#')) {   // rectángulo de color
      o.type = 'square'; o.color = path.slice(1); o.scale = pair(p.scale, 1);
    } else {
      o.image = stripNs(path);
      o.antialiasing = !p.isPixel;
      const sc = pair(p.scale, 1); o.scale = sc;
      const an = Array.isArray(p.animations) ? p.animations : [];
      if (an.length) {
        o.type = 'animatedsprite';
        o.animations = an.map((a: any) => ({ anim: a.name, name: a.prefix ?? a.name, fps: a.frameRate ?? 24, loop: !!a.looped, indices: a.frameIndices ?? [], offsets: a.offsets ?? [0, 0] }));
        o.firstAnimation = p.startingAnimation ?? an[0].name;
      } else o.type = 'sprite';
      if (p.blend) o.blend = p.blend;
    }
    items.push({ z: num(p.zIndex, i), o }); i++;
  }
  const chars = j.characters ?? {};
  const ch = (k: string) => chars[k] ?? chars[k === 'dad' ? 'opponent' : k === 'bf' ? 'boyfriend' : k === 'gf' ? 'girlfriend' : k];
  const place: Record<string, any> = { bf: ch('bf') ?? ch('boyfriend'), dad: ch('dad') ?? ch('opponent'), gf: ch('gf') ?? ch('girlfriend') };
  const typeOf: Record<string, string> = { bf: 'boyfriend', dad: 'opponent', gf: 'gf' };
  for (const k of Object.keys(place)) if (place[k]) items.push({ z: num(place[k].zIndex, 0), o: { type: typeOf[k] } });
  items.sort((a, b) => a.z - b.z);
  const pos = (c: any, d: number[]) => c?.position ? [num(c.position[0]), num(c.position[1])] : d;
  const cam = (c: any) => c?.cameraOffsets ? [num(c.cameraOffsets[0]), num(c.cameraOffsets[1])] : [0, 0];
  return {
    directory: j.directory ?? '', defaultZoom: num(j.cameraZoom, 0.9), isPixelStage: !!j.isPixelStage,
    boyfriend: pos(place.bf, [770, 100]), opponent: pos(place.dad, [100, 100]), girlfriend: pos(place.gf, [400, 130]),
    camera_boyfriend: cam(place.bf), camera_opponent: cam(place.dad), camera_girlfriend: cam(place.gf),
    camera_speed: 1, objects: items.map(x => x.o), anchor: 'feet',
  } as any;
}

/** Codename Engine: <stage zoom="0.9" folder="stages/x/">. */
export function fromCodenameXml(text: string, name: string): Partial<StageFile> | null {
  let doc: Document;
  try { doc = new DOMParser().parseFromString(text.replace(/^﻿/, ''), 'text/xml'); } catch { return null; }
  const root = doc.documentElement;
  if (!root || root.nodeName === 'parsererror' || doc.getElementsByTagName('parsererror').length) return null;
  const folder = (root.getAttribute('folder') ?? `stages/${name}/`).replace(/^images\//i, '').replace(/\/?$/, '/');
  const objs: any[] = [];
  const out: any = { directory: '', defaultZoom: num(root.getAttribute('zoom'), 0.9), objects: objs, anchor: 'feet', camera_speed: 1,
    boyfriend: [770, 100], opponent: [100, 100], girlfriend: [400, 130], camera_boyfriend: [0, 0], camera_opponent: [0, 0], camera_girlfriend: [0, 0] };
  const charKey: Record<string, string> = { boyfriend: 'boyfriend', bf: 'boyfriend', player: 'boyfriend', dad: 'opponent', opponent: 'opponent', girlfriend: 'girlfriend', gf: 'girlfriend' };
  const mark: Record<string, string> = { boyfriend: 'boyfriend', opponent: 'opponent', girlfriend: 'gf' };
  for (const el of Array.from(root.children)) {
    const tag = el.nodeName.toLowerCase(), g = (a: string) => el.getAttribute(a);
    if (tag === 'sprite' || tag === 'solid' || tag === 'box') {
      const o: any = { name: g('name') ?? undefined, x: num(g('x')), y: num(g('y')), scroll: pair(g('scroll') ?? [num(g('scrollx'), 1), num(g('scrolly'), 1)], 1),
        alpha: num(g('alpha'), 1), angle: num(g('angle')), flipX: g('flipx') === 'true', flipY: g('flipy') === 'true', antialiasing: g('antialiasing') !== 'false' };
      if (tag === 'solid' || tag === 'box') { o.type = 'square'; o.color = (g('color') ?? 'FFFFFF').replace('#', ''); o.scale = [num(g('width'), 100), num(g('height'), 100)]; }
      else {
        const spr = g('sprite') ?? g('name') ?? '';
        o.image = folder + spr.replace(/\.png$/i, '');
        const sc = g('scale'); o.scale = sc ? pair(sc, 1) : [num(g('scalex'), 1), num(g('scaley'), 1)];
        const anims = Array.from(el.children).filter(c => c.nodeName.toLowerCase() === 'anim');
        if (anims.length) {
          o.type = 'animatedsprite';
          o.animations = anims.map(a => {
            const ind = (a.getAttribute('indices') ?? '').trim();
            const indices = ind ? ind.split(',').flatMap(s => { const m = /^(\d+)\.\.(\d+)$/.exec(s.trim()); if (m) { const r: number[] = []; for (let i = +m[1]; i <= +m[2]; i++) r.push(i); return r; } return [num(s)]; }) : [];
            return { anim: a.getAttribute('name'), name: a.getAttribute('anim') ?? a.getAttribute('name'), fps: num(a.getAttribute('fps'), 24), loop: a.getAttribute('loop') === 'true', indices, offsets: pair(`${a.getAttribute('x') ?? 0},${a.getAttribute('y') ?? 0}`, 0) };
          });
          o.firstAnimation = o.animations[0].anim;
        } else o.type = 'sprite';
      }
      objs.push(o);
    } else if (charKey[tag] || (tag === 'char' && charKey[(g('name') ?? '').toLowerCase()])) {
      const k = charKey[tag === 'char' ? (g('name') ?? '').toLowerCase() : tag];
      const x = num(g('x')), y = num(g('y'));
      const posKey = k === 'boyfriend' ? 'boyfriend' : k === 'opponent' ? 'opponent' : 'girlfriend';
      out[posKey] = [x, y];
      const camKey = 'camera_' + posKey; out[camKey] = [num(g('camxoffset') ?? g('camx')), num(g('camyoffset') ?? g('camy'))];
      objs.push({ type: mark[k] });
    }
  }
  return out;
}

/** Nombres alternativos de stages del juego base en otros motores. */
export const STAGE_ALIASES: Record<string, string> = {
  halloween: 'spooky', 'spooky-mansion': 'spooky', spookyhouse: 'spooky', 'philly-city': 'philly', 'philly-train': 'philly', 'limo-ride': 'limo', 'limo-city': 'limo',
  christmas: 'mall', mallxmas: 'mall', 'mall-xmas': 'mall', 'mall-evil': 'mallEvil', 'evil-mall': 'mallEvil', 'school-evil': 'schoolEvil', 'evil-school': 'schoolEvil',
  'school-pixel': 'school', 'pixel-school': 'school', 'tank-stage': 'tank', warzone: 'tank', 'main-stage': 'stage', mainstage: 'stage', 'week1': 'stage', 'default': 'stage',
};
