const STROKE_SECONDS = 0.27;
const TOP_AT = 0.55;

/** Lifts two hands in an uneven typing rhythm: bursts of alternating keystrokes with pauses to think. */
export class TypingHands {
  constructor(random = Math.random) {
    this.random = random;
    this.time = 0;
    this.nextStroke = 0.4;
    this.left = 8;
    this.side = 'right';
    this.strokes = { left: null, right: null };
  }

  between(low, high) {
    return low + (high - low) * this.random();
  }

  startStroke() {
    if (this.random() < 0.8) this.side = this.side === 'left' ? 'right' : 'left';
    const running = this.strokes[this.side];
    if (running && this.time < running.at + STROKE_SECONDS) this.side = this.side === 'left' ? 'right' : 'left';
    this.strokes[this.side] = { at: this.time, height: this.between(0.5, 1) };
    this.left -= 1;
    this.nextStroke = this.time + this.between(0.15, 0.24);
    if (this.left > 0) return;
    this.left = Math.round(this.between(6, 16));
    this.nextStroke = this.time + STROKE_SECONDS + this.between(0.5, 1.6);
  }

  /** The hand rises slower than it strikes. */
  raise(side) {
    const stroke = this.strokes[side];
    const share = stroke ? (this.time - stroke.at) / STROKE_SECONDS : 1;
    if (share >= 1) return 0;
    const phase = share < TOP_AT ? share / TOP_AT / 2 : 0.5 + (share - TOP_AT) / (1 - TOP_AT) / 2;
    return stroke.height * Math.sin(phase * Math.PI) ** 2;
  }

  step(seconds, paused) {
    this.time += seconds;
    if (paused) this.nextStroke = Math.max(this.nextStroke, this.time + 0.3);
    if (this.time >= this.nextStroke) this.startStroke();
    return { left: this.raise('left'), right: this.raise('right') };
  }
}
