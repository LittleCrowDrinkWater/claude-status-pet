/** Hair or cloth hanging from a moving point. Each link chases the one above, so a movement runs down it as a wave. */
export class HangingChain {
  constructor({ links, frequency, damping, bounce }) {
    this.links = links;
    this.pull = (2 * Math.PI * frequency) ** 2;
    this.drag = 4 * Math.PI * frequency * damping;
    this.bouncePull = (2 * Math.PI * bounce) ** 2;
    this.bounceDrag = 4 * Math.PI * bounce * 0.55;
    this.x = new Float64Array(links + 1);
    this.y = new Float64Array(links + 1);
    this.vx = new Float64Array(links + 1);
    this.vy = new Float64Array(links + 1);
  }

  /** Hangs still from the given point. */
  rest(anchorX, anchorY) {
    this.x.fill(anchorX);
    this.y.fill(anchorY);
  }

  step(anchorX, anchorY, wind, seconds) {
    this.x[0] = anchorX;
    this.y[0] = anchorY;
    for (let i = 1; i <= this.links; i += 1) {
      this.vx[i] += ((this.x[i - 1] + wind(i / this.links) - this.x[i]) * this.pull - this.vx[i] * this.drag) * seconds;
      this.vy[i] += ((this.y[i - 1] - this.y[i]) * this.bouncePull - this.vy[i] * this.bounceDrag) * seconds;
      this.x[i] += this.vx[i] * seconds;
      this.y[i] += this.vy[i] * seconds;
    }
  }

  /** Displacement at a share of the length, 0 at the root and 1 at the tip. */
  at(share) {
    const position = Math.min(share, 1) * this.links;
    const index = Math.min(Math.floor(position), this.links - 1);
    const t = position - index;
    return [this.curve(this.x, index, t), this.curve(this.y, index, t)];
  }

  curve(values, index, t) {
    const from = values[index];
    const to = values[index + 1];
    const before = values[Math.max(index - 1, 0)];
    const after = values[Math.min(index + 2, this.links)];
    const leave = (to - before) / 2;
    const arrive = (after - from) / 2;
    return from + t * (leave + t * (3 * (to - from) - 2 * leave - arrive + t * (2 * (from - to) + leave + arrive)));
  }
}
