const radians = (degrees) => (degrees * Math.PI) / 180;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const smoothstep = (low, high, value) => {
  const t = clamp((value - low) / (high - low), 0, 1);
  return t * t * (3 - 2 * t);
};
const unit = ([fromX, fromY], [toX, toY]) => {
  const length = Math.hypot(toX - fromX, toY - fromY);
  return [(toX - fromX) / length, (toY - fromY) / length];
};

/** One arm in the picture plane plus depth: a bone that points at the viewer is drawn shorter. */
export class ArmRig {
  constructor(side, chain, bend, build) {
    [this.shoulder, this.elbow, this.wrist] = chain;
    this.bend = bend;
    this.build = build;
    this.inward = side === 'left' ? 1 : -1;
    this.upperWay = unit(this.shoulder, this.elbow);
    this.foreWay = unit(this.elbow, this.wrist);
    this.restUpper = Math.atan2(this.upperWay[1], this.upperWay[0]);
    this.restFore = Math.atan2(this.foreWay[1], this.foreWay[0]);
    this.weights = new WeakMap();
  }

  /** Angles are absolute directions in degrees, inside the chest. */
  update(chest, { upper, fore, wrist, upperReach, foreReach }) {
    this.chest = chest;
    this.raise = smoothstep(-0.55, 0.9, -Math.sin(radians(upper)));
    this.upperTurn = radians(upper) - this.restUpper;
    this.foreTurn = radians(fore) - this.restFore;
    const bend = this.foreTurn - this.upperTurn;
    this.elbowBend = bend - 2 * Math.PI * Math.round(bend / (2 * Math.PI));
    this.wristBend = radians(wrist);
    this.upperLength = Math.cos(radians(clamp(upperReach, 0, 80)));
    this.foreLength = Math.cos(radians(clamp(foreReach, 0, 75)));
    this.handLength = 1 - (1 - this.foreLength) * 0.35;
    this.handSize = 1 + (1 - this.foreLength) * 0.12;
    this.shift = [this.inward * this.build.shoulderIn * this.raise, -this.build.shoulderRise * this.raise];
    const root = [this.shoulder[0] + this.shift[0], this.shoulder[1] + this.shift[1]];
    this.elbowAt = this.follow(root, this.shoulder, this.elbow, this.upperTurn, this.upperWay, this.upperLength);
    this.wristAt = this.follow(this.elbowAt, this.elbow, this.wrist, this.foreTurn, this.foreWay, this.foreLength);
  }

  follow(joint, restJoint, point, turn, way, length) {
    return this.swing(joint, point[0] - restJoint[0], point[1] - restJoint[1], turn, way, length, 1);
  }

  swing([jointX, jointY], x, y, turn, way, length, size) {
    const shrink = (x * way[0] + y * way[1]) * (length - 1);
    const flatX = (x + way[0] * shrink) * size;
    const flatY = (y + way[1] * shrink) * size;
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    return [jointX + cos * flatX - sin * flatY, jointY + sin * flatX + cos * flatY];
  }

  /** Near a joint the angle is blended, not the position, so a sharp bend stays round instead of pinching. */
  place(x, y, toFore, toHand) {
    if (toHand > 0) {
      const length = this.foreLength + (this.handLength - this.foreLength) * toHand;
      const size = 1 + (this.handSize - 1) * toHand;
      return this.chest.apply(...this.swing(this.wristAt, x - this.wrist[0], y - this.wrist[1], this.foreTurn + this.wristBend * toHand, this.foreWay, length, size));
    }
    const turn = this.upperTurn + this.elbowBend * toFore;
    const way = toFore < 0.5 ? this.upperWay : this.foreWay;
    const length = toFore < 0.5 ? this.upperLength + (1 - this.upperLength) * toFore * 2 : 1 + (this.foreLength - 1) * (toFore * 2 - 1);
    return this.chest.apply(...this.swing(this.elbowAt, x - this.elbow[0], y - this.elbow[1], turn, way, length, 1));
  }

  /** Share of the forearm and of the hand at a point of the arm at rest. */
  shares(x, y) {
    const { elbow, wrist, upperWay, foreWay, bend } = this;
    const pastElbow = ((x - elbow[0]) * (upperWay[0] + foreWay[0]) + (y - elbow[1]) * (upperWay[1] + foreWay[1])) / 2;
    const pastWrist = (x - wrist[0]) * foreWay[0] + (y - wrist[1]) * foreWay[1];
    return [smoothstep(-bend.elbow, bend.elbow, pastElbow), smoothstep(-bend.wrist, bend.wrist, pastWrist)];
  }

  deform(mesh) {
    const { rest, positions } = mesh;
    if (!this.weights.has(mesh)) {
      const weights = new Float32Array(rest.length);
      for (let i = 0; i < rest.length; i += 2) weights.set(this.shares(rest[i], rest[i + 1]), i);
      this.weights.set(mesh, weights);
    }
    const weights = this.weights.get(mesh);
    for (let i = 0; i < rest.length; i += 2) positions.set(this.place(rest[i], rest[i + 1], weights[i], weights[i + 1]), i);
  }
}
