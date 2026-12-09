import type { Engine, State } from '../engine/engine';
import type { Track } from '../engine/audio';
import { formatSongPath } from '../engine/assets';
import { W, H } from '../engine/display';
import { loadChart, SwagSong } from '../game/chart';

export interface ChartEditorOpts {
  song: string; diffName: string; diffSuffix: string; mod: string;
  /** al salir (Esc) */
  onExit: () => void;
  /** al pulsar Enter: probar la canción con el chart editado */
  onPlay?: () => void;
}

interface Sec { start: number; startStep: number; stepMs: number; steps: number }

const COLORS = ['#c24b99', '#00ffff', '#12fa05', '#f9393f'];
const COLS = 8, CW = 48, PX = 28, X0 = Math.round(W / 2 - (COLS * CW) / 2);

/**
 * Chart editor básico: ver, añadir/quitar notas, alargar sustains, cambiar mustHit y descargar el JSON.
 * (No edita eventos ni notetypes: eso se conserva tal cual del chart original.)
 */
export class ChartEditor implements State {
  song!: SwagSong;
  private inst: Track | null = null; private voices: Track | null = null; private voices2: Track | null = null;
  private pos = 0; private playing = false; private length = 0;
  private secs: Sec[] = [];
  private dirty = false;
  private wheel = (ev: WheelEvent) => { ev.preventDefault(); this.scrollSteps(Math.sign(ev.deltaY) * (ev.shiftKey ? 16 : 2)); };
  private ctxMenu = (ev: Event) => ev.preventDefault();
  private loadedOk = false;

  constructor(private e: Engine, private opts: ChartEditorOpts) {}

  async init() {
    const e = this.e, a = e.assets;
    a.currentMod = this.opts.mod;
    const song = await loadChart(a, this.opts.song, this.opts.diffSuffix);
    if (!song) throw new Error(`No se encontró el chart de "${this.opts.song}" (${this.opts.diffName})`);
    this.song = song;
    if (!song.notes.length) song.notes.push({ sectionNotes: [], sectionBeats: 4, mustHitSection: true, gfSection: false, bpm: song.bpm, changeBPM: false, altAnim: false });
    this.computeSections();
    const sf = formatSongPath(song.song || this.opts.song);
    const inst = await a.songFile(sf, 'Inst');
    if (inst) { this.inst = e.audio.track(inst); this.length = inst.duration * 1000; }
    if (song.needsVoices) {
      const v = await a.songFile(sf, 'Voices-Player') ?? await a.songFile(sf, 'Voices'); if (v) this.voices = e.audio.track(v);
      const o = await a.songFile(sf, 'Voices-Opponent'); if (o) this.voices2 = e.audio.track(o);
    }
    e.input.setMouseVisible(true);
    window.addEventListener('wheel', this.wheel, { passive: false });
    this.e.canvas.addEventListener('contextmenu', this.ctxMenu);
    this.loadedOk = true;
  }

  private computeSections() {
    let bpm = this.song.bpm, t = 0, st = 0;
    this.secs = this.song.notes.map(s => {
      if (s.changeBPM && s.bpm > 0) bpm = s.bpm;
      const steps = Math.max(1, Math.round((s.sectionBeats ?? 4) * 4)), stepMs = 15000 / bpm;
      const sec = { start: t, startStep: st, stepMs, steps };
      t += steps * stepMs; st += steps;
      return sec;
    });
  }
  private get totalSteps() { const l = this.secs[this.secs.length - 1]; return l.startStep + l.steps; }
  private secIndexAtTime(t: number) {
    for (let i = this.secs.length - 1; i >= 0; i--) if (t >= this.secs[i].start) return i;
    return 0;
  }
  private timeToStep(t: number) {
    const s = this.secs[this.secIndexAtTime(t)]; return s.startStep + (t - s.start) / s.stepMs;
  }
  private stepToTime(step: number) {
    let i = this.secs.length - 1;
    while (i > 0 && step < this.secs[i].startStep) i--;
    const s = this.secs[i]; return s.start + (step - s.startStep) * s.stepMs;
  }
  private get curStep() { return this.timeToStep(this.pos); }

  private scrollSteps(n: number) {
    if (this.playing) this.setPlaying(false);
    const st = Math.max(0, Math.min(this.totalSteps - 1, Math.round(this.curStep) + n));
    this.pos = this.stepToTime(st);
  }

  private setPlaying(p: boolean) {
    if (p === this.playing) return;
    this.playing = p;
    const tracks = [this.inst, this.voices, this.voices2];
    if (p) for (const t of tracks) t?.play(Math.max(0, this.pos) / 1000);
    else for (const t of tracks) t?.stop();
  }

  update(dt: number) {
    void dt;
    if (this.playing && this.inst) {
      this.pos = this.inst.time * 1000;
      if (!this.inst.playing || this.pos >= this.length) this.setPlaying(false);
    }
    const inp = this.e.input;
    if (inp.mouseJustPressed(0)) this.click(false);
    if (inp.mouseJustPressed(2)) this.click(true);
  }

  private cell(): { col: number; step: number } | null {
    const inp = this.e.input;
    const col = Math.floor((inp.mouseX - X0) / CW);
    if (col < 0 || col >= COLS) return null;
    const step = Math.floor(this.curStep + (inp.mouseY - H / 2) / PX);
    if (step < 0 || step >= this.totalSteps) return null;
    return { col, step };
  }

  private noteAt(col: number, step: number): { sec: number; idx: number } | null {
    const t0 = this.stepToTime(step), t1 = this.stepToTime(step + 1);
    for (let i = 0; i < this.song.notes.length; i++) {
      const arr = this.song.notes[i].sectionNotes;
      for (let j = 0; j < arr.length; j++) {
        const n = arr[j];
        if (n[1] === col && n[0] >= t0 - 1 && n[0] < t1 - 1) return { sec: i, idx: j };
      }
    }
    return null;
  }

  private click(right: boolean) {
    const c = this.cell(); if (!c) return;
    const hit = this.noteAt(c.col, c.step);
    const sec = this.secs[this.secIndexAtTimeStep(c.step)];
    if (right) {
      if (!hit) return;
      const n = this.song.notes[hit.sec].sectionNotes[hit.idx];
      const add = this.e.input.rawDown('ShiftLeft') ? -1 : 1;
      n[2] = Math.max(0, Math.round((Number(n[2]) || 0) + add * sec.stepMs));
      if (n[2] < sec.stepMs * 0.5) n[2] = 0;
      this.dirty = true; return;
    }
    if (hit) this.song.notes[hit.sec].sectionNotes.splice(hit.idx, 1);
    else this.song.notes[this.secIndexAtTimeStep(c.step)].sectionNotes.push([Math.round(this.stepToTime(c.step)), c.col, 0]);
    this.dirty = true;
  }
  private secIndexAtTimeStep(step: number) {
    for (let i = this.secs.length - 1; i >= 0; i--) if (step >= this.secs[i].startStep) return i;
    return 0;
  }

  keyDown(code: string, ev: KeyboardEvent) {
    if (code === 'Escape') { this.opts.onExit(); return; }
    if (code === 'Space') { this.setPlaying(!this.playing); return; }
    if (code === 'Enter') { if (this.opts.onPlay) { this.opts.onPlay(); } return; }
    if (code === 'ArrowUp' || code === 'KeyW') this.scrollSteps(-(ev.shiftKey ? 16 : 1));
    else if (code === 'ArrowDown' || code === 'KeyS' && !ev.ctrlKey) this.scrollSteps(ev.shiftKey ? 16 : 1);
    else if (code === 'ArrowLeft' || code === 'KeyA') this.goSection(-1);
    else if (code === 'ArrowRight' || code === 'KeyD') this.goSection(1);
    else if (code === 'KeyM') {
      const s = this.song.notes[this.secIndexAtTime(this.pos)]; s.mustHitSection = !s.mustHitSection; this.dirty = true;
    } else if (code === 'KeyS' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); this.save(); }
    else if (code === 'KeyG') { const s = this.song.notes[this.secIndexAtTime(this.pos)]; s.gfSection = !s.gfSection; this.dirty = true; }
  }
  private goSection(d: number) {
    if (this.playing) this.setPlaying(false);
    const i = Math.max(0, Math.min(this.secs.length - 1, this.secIndexAtTime(this.pos + 1) + d));
    this.pos = this.secs[i].start;
  }

  /** Descarga el chart como JSON (formato Psych: { song: {...} }). */
  save() {
    const out = JSON.stringify({ song: this.song }, null, 2);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([out], { type: 'application/json' }));
    a.download = `${formatSongPath(this.song.song || this.opts.song)}${this.opts.diffSuffix}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    this.dirty = false;
    this.e.toast(`Chart descargado: ${a.download}. Cópialo a data/${formatSongPath(this.opts.song)}/ de tu mod.`, '#7fff7f', 6);
  }

  render(ctx: CanvasRenderingContext2D) {
    ctx.fillStyle = '#1a1a24'; ctx.fillRect(0, 0, W, H);
    if (!this.loadedOk) return;
    const cs = this.curStep, top = Math.floor(cs - H / 2 / PX) - 1, bot = Math.ceil(cs + H / 2 / PX) + 1;
    const yOf = (st: number) => H / 2 + (st - cs) * PX;
    // rejilla
    for (let st = Math.max(0, top); st <= Math.min(this.totalSteps, bot); st++) {
      const y = yOf(st);
      ctx.fillStyle = st % 2 ? '#26263a' : '#2e2e46'; ctx.fillRect(X0, y, COLS * CW, PX);
    }
    for (let c = 0; c <= COLS; c++) { ctx.fillStyle = c === 4 ? '#fff' : '#555'; ctx.fillRect(X0 + c * CW - (c === 4 ? 1 : 0), 0, c === 4 ? 3 : 1, H); }
    this.secs.forEach((s, i) => {
      if (s.startStep > bot || s.startStep + s.steps < top) return;
      const y = yOf(s.startStep);
      ctx.fillStyle = '#ffffff'; ctx.fillRect(X0, y - 1, COLS * CW, 2);
      ctx.fillStyle = '#aaa'; ctx.font = '14px "vcr", monospace'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      ctx.fillText(`Sección ${i}${this.song.notes[i].mustHitSection ? '' : ' (oponente)'}`, X0 + COLS * CW + 10, y + 2);
    });
    // notas
    this.song.notes.forEach((sec, i) => {
      const s = this.secs[i];
      if (s.startStep > bot || s.startStep + s.steps < top) return;
      for (const n of sec.sectionNotes) {
        const col = n[1]; if (col < 0 || col >= COLS) continue;
        const st = this.timeToStep(n[0]), y = yOf(st), x = X0 + col * CW;
        const sus = Number(n[2]) || 0;
        if (sus > 0) { ctx.fillStyle = COLORS[col % 4]; ctx.globalAlpha = 0.6; ctx.fillRect(x + CW / 2 - 6, y + PX / 2, 12, sus / s.stepMs * PX); ctx.globalAlpha = 1; }
        ctx.fillStyle = COLORS[col % 4]; ctx.fillRect(x + 3, y + 2, CW - 6, PX - 4);
        ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.strokeRect(x + 3, y + 2, CW - 6, PX - 4);
      }
    });
    // línea de reproducción
    ctx.fillStyle = '#ff4466'; ctx.fillRect(X0 - 20, H / 2 - 1, COLS * CW + 40, 3);
    // casilla bajo el ratón
    const c = this.cell();
    if (c) { ctx.strokeStyle = '#ffff66'; ctx.lineWidth = 2; ctx.strokeRect(X0 + c.col * CW, yOf(c.step), CW, PX); }
    // cabecera e info
    const sec = this.song.notes[this.secIndexAtTime(this.pos)];
    ctx.textBaseline = 'top'; ctx.textAlign = 'left'; ctx.font = '22px "vcr", monospace'; ctx.fillStyle = '#fff';
    ctx.fillText(`${this.song.song} - ${this.opts.diffName}${this.dirty ? '  *' : ''}`, 20, 16);
    ctx.font = '16px "vcr", monospace'; ctx.fillStyle = '#ccc';
    const who = sec.mustHitSection ? ['Jugador (BF)', 'Oponente'] : ['Oponente', 'Jugador (BF)'];
    ctx.textAlign = 'center'; ctx.fillText(who[0], X0 + 2 * CW, 4); ctx.fillText(who[1], X0 + 6 * CW, 4);
    ctx.textAlign = 'left';
    const lines = [
      `Tiempo: ${(this.pos / 1000).toFixed(2)}s  Paso: ${Math.floor(cs)}  BPM: ${(15000 / this.secs[this.secIndexAtTime(this.pos)].stepMs).toFixed(1)}`,
      `Velocidad: ${this.song.speed}  ${this.playing ? '▶ reproduciendo' : '⏸ pausado'}`,
      '',
      'Clic izq: poner/quitar nota',
      'Clic der: alargar sustain (Shift: acortar)',
      'Espacio: reproducir / pausar',
      '↑/↓ o rueda: mover (Shift: 16 pasos)',
      '←/→: sección anterior / siguiente',
      'M: mustHit de la sección   G: gfSection',
      'Ctrl+S: descargar chart (.json)',
      'Enter: probar canción   Esc: salir',
    ];
    lines.forEach((l, i) => ctx.fillText(l, 20, 60 + i * 22));
    // barra de progreso
    ctx.fillStyle = '#333'; ctx.fillRect(0, H - 8, W, 8);
    ctx.fillStyle = '#7fe3ff'; ctx.fillRect(0, H - 8, W * Math.min(1, this.pos / Math.max(1, this.length || this.secs[this.secs.length - 1].start)), 8);
  }

  destroy() {
    this.setPlaying(false);
    for (const t of [this.inst, this.voices, this.voices2]) t?.destroy();
    window.removeEventListener('wheel', this.wheel);
    this.e.canvas.removeEventListener('contextmenu', this.ctxMenu);
    this.e.input.setMouseVisible(false);
  }
}
