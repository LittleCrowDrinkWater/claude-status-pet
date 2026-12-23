const QUICK_START = 0.8;

/** Smooth curve through timed keys. It only comes to a stop where the value turns round or holds. */
export class Track {
  constructor(keys) {
    this.keys = keys;
    const slope = (i) => (keys[i + 1].value - keys[i].value) / (keys[i + 1].at - keys[i].at);
    this.tangents = keys.map((_, i) => {
      if (i === 0 || i === keys.length - 1) return 0;
      const before = slope(i - 1);
      const after = slope(i);
      return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
    });
  }

  at(time) {
    const { keys, tangents } = this;
    const next = keys.findIndex((key) => key.at > time);
    if (next === 0) return keys[0].value;
    if (next < 0) return keys[keys.length - 1].value;
    const from = keys[next - 1];
    const to = keys[next];
    const span = to.at - from.at;
    const even = (time - from.at) / span;
    // People set off quickly and take longer to arrive.
    const t = tangents[next - 1] === 0 && tangents[next] === 0 ? even ** QUICK_START : even;
    const rest = 1 - t;
    return (1 + 2 * t) * rest * rest * from.value + t * rest * rest * span * tangents[next - 1]
      + t * t * (3 - 2 * t) * to.value - t * t * rest * span * tangents[next];
  }
}
