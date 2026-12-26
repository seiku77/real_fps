// Frames a second on a screen: the player's choice and what the display can show. A headset has its own clock, see vr.js.
export class Rate {
  constructor(note) { this.note = note; this.want = 0; this.hz = 0; this.due = 0; this.seen = null; }
  /** 60, 90, 120 or 'auto': as fast as the display goes */
  set(v) { this.want = +v || 0; this.due = 0; this.seen = this.want ? [] : null; this.say(); }
  /** false: leave this refresh of the display out */
  open(ms) {
    if (!this.want) return true; if (this.seen) return this.measure(ms); if (this.want > this.hz * .97) return true;
    if (ms < this.due - 1) return false; const T = 1000 / this.want; this.due = this.due + T > ms ? this.due + T : ms + T; return true;
  }
  /** a few refreshes with nothing drawn show the display's own speed; with a picture to draw a slow machine would look like a slow display */
  measure(ms) {
    const s = this.seen; s.push(ms); if (s.length < 25) return false; const d = s.slice(5).map((t, i) => t - s[i + 4]).sort((a, b) => a - b).slice(5, -5);
    this.hz = 1000 * d.length / d.reduce((a, b) => a + b, 0); this.seen = null; this.say(); return true;
  }
  /** what to aim at, 0 without a choice */
  get goal() { return this.want && this.hz ? Math.min(this.want, this.hz) : 0; }
  say() { const n = this.note, low = this.want && this.hz && this.want > this.hz * 1.03; if (n) { n.hidden = !low; if (low) n.textContent = `この画面は約${Math.round(this.hz)}fpsまでです。${this.want}fpsで表示するには、画面のリフレッシュレートを上げてください。`; } }
}
