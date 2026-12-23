// Asking the system for the position is dear for something done all day, so a mouse at rest or far away is asked about rarely.
const MOVING_POLL_MS = 100;
const RESTING_POLL_MS = 600;
const BORED_AFTER_MS = 5000;

/**
 * Turns the position of the mouse on the whole screen into a direction to look in. The page itself hears of the mouse only above the small window.
 * She looks at a cursor that moves near her and minds her own business when it stays still or goes elsewhere.
 */
export class CursorWatcher {
  /** readOffset resolves to where the cursor is seen from her face; at distance 1 she no longer notices it. */
  constructor(readOffset, onLook) {
    Object.assign(this, { readOffset, onLook, x: 0, y: 0, movedAt: -Infinity });
    this.timer = null;
  }

  start() {
    if (!this.timer) this.poll();
  }

  stop() {
    clearTimeout(this.timer);
    this.timer = null;
  }

  async poll() {
    // Set before the wait, so that a stop during it is noticed.
    const turn = this.timer = setTimeout(() => {}, 0);
    let wait = RESTING_POLL_MS;
    try {
      const { x, y } = await this.readOffset();
      const now = performance.now();
      const distance = Math.hypot(x, y);
      if (x !== this.x || y !== this.y) {
        Object.assign(this, { x, y, movedAt: now });
        if (distance < 1.2) wait = MOVING_POLL_MS;
      }
      // Full attention up close, fading out towards the edge of what she notices.
      const interest = now - this.movedAt > BORED_AFTER_MS ? 0 : Math.min(Math.max((1 - distance) * 2.5, 0), 1);
      const limit = (value) => Math.max(-1, Math.min(1, value * 2)) * interest;
      if (this.timer === turn) this.onLook(limit(x), limit(y));
    } catch { /* the window is closing */ }
    if (this.timer === turn) this.timer = setTimeout(() => this.poll(), wait);
  }
}
