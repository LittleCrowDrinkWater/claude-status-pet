/** 2D affine transform, stored as x' = a*x + c*y + e, y' = b*x + d*y + f. */
export class Affine {
  constructor(a = 1, b = 0, c = 0, d = 1, e = 0, f = 0) {
    Object.assign(this, { a, b, c, d, e, f });
  }

  static around([x, y], degrees, scale = 1) {
    const radians = (degrees * Math.PI) / 180;
    const cos = Math.cos(radians) * scale;
    const sin = Math.sin(radians) * scale;
    return new Affine(cos, sin, -sin, cos, x - cos * x + sin * y, y - sin * x - cos * y);
  }

  static shift(x, y) {
    return new Affine(1, 0, 0, 1, x, y);
  }

  then(inner) {
    return new Affine(
      this.a * inner.a + this.c * inner.b,
      this.b * inner.a + this.d * inner.b,
      this.a * inner.c + this.c * inner.d,
      this.b * inner.c + this.d * inner.d,
      this.a * inner.e + this.c * inner.f + this.e,
      this.b * inner.e + this.d * inner.f + this.f,
    );
  }

  /** Only meant for moves and turns without scaling. */
  inverse() {
    const { a, b, c, d, e, f } = this;
    const size = a * d - b * c;
    return new Affine(d / size, -b / size, -c / size, a / size, (c * f - d * e) / size, (b * e - a * f) / size);
  }

  get angle() {
    return (Math.atan2(this.b, this.a) * 180) / Math.PI;
  }

  apply(x, y) {
    return [this.a * x + this.c * y + this.e, this.b * x + this.d * y + this.f];
  }
}
