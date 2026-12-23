const SAMPLES = 31;
const LONGEST_STEP = 0.1;

/** Draws on every n-th screen refresh, so each frame stays on screen equally long, and sleeps through the refreshes in between. */
export class FrameClock {
  constructor(draw) {
    this.draw = draw;
    this.rate = 60;
    this.refresh = 1000 / 60;
    this.running = false;
    this.next = (now) => this.tick(now);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.gaps = [];
    this.drawn = this.previous = performance.now();
    requestAnimationFrame(this.next);
  }

  stop() {
    this.running = false;
    clearTimeout(this.sleep);
  }

  tick(now) {
    if (!this.running) return;
    const measuring = this.gaps.length < SAMPLES;
    if (measuring) this.measure(now - this.previous);
    this.previous = now;
    const skip = Math.max(1, Math.round(1000 / this.rate / this.refresh));
    if (now - this.drawn > (skip - 0.5) * this.refresh) {
      this.draw(Math.min((now - this.drawn) / 1000, LONGEST_STEP));
      this.drawn = now;
    }
    // Asking for every refresh of a 120 Hz screen costs more than the drawing itself. Waking up half a refresh early hits the wanted one.
    const wait = this.drawn + (skip - 0.5) * this.refresh - performance.now();
    if (measuring || skip === 1 || wait < 4) requestAnimationFrame(this.next);
    else this.sleep = setTimeout(() => requestAnimationFrame(this.next), wait);
  }

  /** The median ignores the odd late refresh. */
  measure(gap) {
    if (gap <= 0) return;
    this.gaps.push(gap);
    if (this.gaps.length === SAMPLES) this.refresh = [...this.gaps].sort((a, b) => a - b)[SAMPLES >> 1];
  }
}
