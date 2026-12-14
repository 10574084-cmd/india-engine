import type { Engine } from '../engine/engine';
import { W, H } from '../engine/display';

/**
 * "Richard Takeover": un video con fondo verde (public/richard/richard.mp4) al que se le quita el verde en tiempo real
 * y se dibuja encima del juego mientras la canción está en pausa.
 */
export class RichardTakeover {
  done = false; failed = false;
  private video = document.createElement('video');
  private cv = document.createElement('canvas');
  private g: CanvasRenderingContext2D;
  private lastT = -1; private t = 0; private started = false; private ready = false;
  private url: string;
  // variación aleatoria en cada aparición
  private flip = Math.random() < 0.5; private sc = 0.75 + Math.random() * 0.6;
  private ox = (Math.random() - 0.5) * 360; private oy = (Math.random() - 0.5) * 120;
  private rot = (Math.random() - 0.5) * 0.25; private rate = 0.9 + Math.random() * 0.35;

  constructor(private e: Engine, url = './richard/richard.mp4') {
    this.url = url;
    this.cv.width = W; this.cv.height = H;
    this.g = this.cv.getContext('2d', { willReadFrequently: true })!;
    const v = this.video;
    v.playsInline = true; v.preload = 'auto'; v.volume = Math.min(1, Math.max(0, e.prefs.volume));
    v.addEventListener('ended', () => { this.done = true; });
    v.addEventListener('error', () => { this.failed = true; this.done = true; console.warn('[richard] no se pudo cargar el video'); });
    v.addEventListener('canplay', () => { this.ready = true; });
    v.src = url; v.playbackRate = this.rate;
    void v.play().then(() => { this.started = true; }).catch(() => {
      // algunos navegadores bloquean el audio sin gesto: se reintenta en silencio
      v.muted = true; void v.play().then(() => { this.started = true; }).catch(() => { this.failed = true; this.done = true; });
    });
  }

  update(dt: number) {
    this.t += dt;
    const v = this.video;
    if (!this.done && this.started && v.duration && v.currentTime >= v.duration - 0.04) this.done = true;
    if (this.t > 15 && !this.started) { this.failed = true; this.done = true; }
    if (!this.ready || v.readyState < 2 || v.currentTime === this.lastT) return;
    this.lastT = v.currentTime;
    this.key();
  }

  /** quita el verde: alpha según cuánto domina el canal G; "despill" para que el borde no quede verdoso */
  private key() {
    const g = this.g, w = W, h = H;
    g.drawImage(this.video, 0, 0, w, h);
    const img = g.getImageData(0, 0, w, h), d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], gr = d[i + 1], b = d[i + 2];
      const m = r > b ? r : b, diff = gr - m;
      if (diff > 24) {
        if (diff > 90) { d[i + 3] = 0; continue; }
        d[i + 3] = 255 - ((diff - 24) * 255) / 66 | 0;
        d[i + 1] = m;
      }
    }
    g.putImageData(img, 0, 0);
  }

  draw(ctx: CanvasRenderingContext2D) {
    if (!this.ready || this.lastT < 0) return;
    const a = Math.min(1, this.t / 0.25);
    ctx.save(); ctx.globalAlpha = a;
    ctx.translate(W / 2 + this.ox, H / 2 + this.oy); ctx.rotate(this.rot); ctx.scale(this.flip ? -this.sc : this.sc, this.sc);
    ctx.drawImage(this.cv, -W / 2, -H / 2, W, H); ctx.restore();
  }

  destroy() {
    try { this.video.pause(); this.video.removeAttribute('src'); this.video.load(); } catch { /* */ }
  }
}
