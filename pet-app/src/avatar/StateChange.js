const HANDS_AFTER = 0.16;
const FADE = 0.13;

/**
 * Carries the hands from one activity to the next: the new ones fade in over the old ones, then the old ones go.
 * An activity drawn as one whole picture (alone) covers everything else and fades by itself.
 */
export class StateChange {
  constructor(states, first = Object.keys(states)[0]) {
    this.states = states;
    this.state = first;
    this.face = this.state;
    this.before = null;
    this.since = Infinity;
    this.after = 0;
  }

  get arrived() {
    return this.since > this.after + 2 * FADE;
  }

  /** Returns false when there is nothing to change. */
  start(state, after = undefined) {
    if (state === this.state) return false;
    // Called again halfway, whichever hands are more visible are the ones to leave from.
    if (this.since > this.after + FADE) this.before = this.state;
    this.state = state;
    this.since = 0;
    this.after = after ?? this.states[state].after ?? (this.states[this.before]?.alone ? 0 : HANDS_AFTER);
    return true;
  }

  /** The expression changes behind closed eyelids, where nobody sees it jump. */
  step(seconds, blinking) {
    this.since += seconds;
    if (blinking || this.since > this.after + FADE) this.face = this.state;
    const into = (from) => Math.min(Math.max((this.since - from) / FADE, 0), 1);
    const now = { state: this.state, opacity: into(this.after) };
    if (this.arrived || !this.before) return [{ ...now, opacity: 1 }];
    if (this.states[this.before].alone) return [{ ...now, opacity: 1 }, { state: this.before, opacity: 1 - now.opacity }].filter(({ opacity }) => opacity > 0);
    return [{ state: this.before, opacity: 1 - into(this.after + FADE) }, now].filter(({ opacity }) => opacity > 0);
  }
}
