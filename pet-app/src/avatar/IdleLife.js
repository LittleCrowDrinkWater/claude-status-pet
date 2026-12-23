import { SecondOrder } from './SecondOrder.js';

const BLINK_SECONDS = 0.13;
const WAKING_SECONDS = 1.5;

/** Everything that moves while nothing happens: breath, balance, glances and blinks. */
export class IdleLife {
  constructor(random = Math.random) {
    this.random = random;
    this.time = 0;
    this.blinkAt = 1.5;
    this.nextGlance = 4;
    this.glancing = false;
    this.wanted = { turn: 0, nod: 0, headTilt: 0 };
    this.glance = { turn: new SecondOrder(1.7, 0.85), nod: new SecondOrder(1.6, 0.9), headTilt: new SecondOrder(1.1, 0.8) };
  }

  between(low, high) {
    return low + (high - low) * this.random();
  }

  /** People blink when they start to move or look elsewhere. */
  blinkSoon() {
    if (this.blinkAt > this.time + 0.1) this.blinkAt = this.time + 0.06;
  }

  lookElsewhere(busy) {
    this.glancing = !busy && !this.glancing;
    const side = this.random() < 0.5 ? -1 : 1;
    this.wanted = this.glancing
      ? { turn: side * this.between(0.22, 0.5), nod: this.between(-0.18, 0.22), headTilt: side * this.between(-1, 3) }
      : { turn: 0, nod: 0, headTilt: 0 };
    this.nextGlance = this.time + (this.glancing ? this.between(1, 2.4) : this.between(3, 7));
    if (!busy) this.blinkSoon();
  }

  step(seconds, busy) {
    this.time += seconds;
    if (this.time > this.nextGlance || (busy && this.glancing)) this.lookElsewhere(busy);
    if (this.time > this.blinkAt + BLINK_SECONDS) this.blinkAt = this.time + (this.random() < 0.15 ? 0.12 : this.between(2, 5.5));
    const { time, glance, wanted } = this;
    const phase = time * 1.85;
    // She starts out exactly as drawn and only then begins to sway.
    const awake = Math.min(time / WAKING_SECONDS, 1);
    // Unrelated periods keep the sway from looking like a loop.
    const sway = Math.sin(time * 0.9) * 0.7 + Math.sin(time * 0.53 + 1) * 0.3;
    return {
      // Breathing in is quicker than breathing out.
      breath: Math.sin(phase + 0.45 * Math.sin(phase)),
      blinking: time >= this.blinkAt,
      bodyX: awake * sway * 3.5,
      bodyTilt: awake * sway * 0.7,
      turn: glance.turn.step(wanted.turn, seconds) + awake * Math.sin(time * 0.37) * 0.05,
      nod: glance.nod.step(wanted.nod, seconds) + awake * Math.sin(time * 0.61 + 2) * 0.03,
      headTilt: glance.headTilt.step(wanted.headTilt, seconds) + awake * Math.sin(time * 0.9 - 0.9) * 1.1,
    };
  }
}
