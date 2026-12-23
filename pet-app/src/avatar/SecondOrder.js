/** Follows a target with inertia: the lag, overshoot and settling that give a joint weight. */
export class SecondOrder {
  constructor(frequency, damping, value = 0) {
    this.drag = damping / (Math.PI * frequency);
    this.mass = 1 / (2 * Math.PI * frequency) ** 2;
    this.value = value;
    this.velocity = 0;
  }

  step(target, seconds) {
    // Long frames would make a stiff joint explode, so its mass is raised just enough to stay stable.
    const mass = Math.max(this.mass, (seconds * seconds + seconds * this.drag) / 2, seconds * this.drag);
    this.value += seconds * this.velocity;
    this.velocity += (seconds * (target - this.value - this.drag * this.velocity)) / mass;
    return this.value;
  }
}
