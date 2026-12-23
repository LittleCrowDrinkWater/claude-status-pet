const degrees = (radians) => (radians * 180) / Math.PI;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const wrap = (angle) => angle - 360 * Math.round(angle / 360);

/** Finds the arm angles that bring a hand to a given place, whatever the chest does meanwhile. */
export class PlacedHand {
  constructor([shoulder, elbow, wrist]) {
    Object.assign(this, { shoulder, wrist });
    this.upperLength = Math.hypot(elbow[0] - shoulder[0], elbow[1] - shoulder[1]);
    this.foreLength = Math.hypot(wrist[0] - elbow[0], wrist[1] - elbow[1]);
    this.restFore = degrees(Math.atan2(wrist[1] - elbow[1], wrist[0] - elbow[0]));
    const side = (wrist[0] - shoulder[0]) * (elbow[1] - shoulder[1]) - (wrist[1] - shoulder[1]) * (elbow[0] - shoulder[0]);
    this.elbowSide = Math.sign(side);
  }

  /** The place and the turn of the hand are given in the picture, not relative to the chest. */
  reach(chest, place, turn) {
    const { shoulder, upperLength, foreLength } = this;
    const [x, y] = chest.inverse().apply(...place);
    const [dx, dy] = [x - shoulder[0], y - shoulder[1]];
    const distance = clamp(Math.hypot(dx, dy), Math.abs(upperLength - foreLength) + 1, upperLength + foreLength - 1);
    const corner = Math.acos(clamp((upperLength ** 2 + distance ** 2 - foreLength ** 2) / (2 * upperLength * distance), -1, 1));
    const upper = Math.atan2(dy, dx) + this.elbowSide * corner;
    const elbowX = shoulder[0] + upperLength * Math.cos(upper);
    const elbowY = shoulder[1] + upperLength * Math.sin(upper);
    const fore = degrees(Math.atan2(y - elbowY, x - elbowX));
    return { upper: degrees(upper), fore, wrist: wrap(turn - chest.angle - (fore - this.restFore)), upperReach: 0, foreReach: 0 };
  }
}
