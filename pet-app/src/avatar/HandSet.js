import { Affine } from './Affine.js';
import { ArmRig } from './ArmRig.js';
import { PlacedHand } from './PlacedHand.js';

/**
 * The arms of one activity and the things that move with them.
 * A hand rests on the desk, follows the chest, or grips a thing; the arm between it and the shoulder adapts.
 * A thing keeps its shape and turns around its grip: a book, or a raised arm that swings from the elbow.
 */
export class HandSet {
  constructor({ things = {}, ...sides }, bend, build) {
    this.things = Object.entries(things);
    this.placed = {};
    this.sides = Object.entries(sides).map(([side, { joints, on = 'desk', lift = 0, droop = 0 }]) => ({
      side, on, lift, droop, arm: new ArmRig(side, joints, bend, build), hand: new PlacedHand(joints),
    }));
  }

  /** chest and drawnChest say where the chest is now and where it was in the picture these arms come from. */
  update(chest, drawnChest, own) {
    const channel = (name) => own[name] ?? 0;
    this.chest = chest.then(drawnChest.inverse());
    for (const [name, { grip, follow = 1 }] of this.things) {
      const [x, y] = this.chest.apply(...grip);
      const shift = Affine.shift((x - grip[0]) * follow + channel(`${name}.x`), (y - grip[1]) * follow + channel(`${name}.y`));
      this.placed[name] = shift.then(Affine.around(grip, this.chest.angle * follow + channel(`${name}.turn`)));
    }
    const grounds = { desk: new Affine(), chest: this.chest, ...this.placed };
    for (const { side, on, lift, droop, arm, hand } of this.sides) {
      const raise = channel(`${side}.raise`);
      const [x, y] = grounds[on].apply(...hand.wrist);
      const place = [x + channel(`${side}.x`), y + channel(`${side}.y`) - lift * raise];
      arm.update(this.chest, hand.reach(this.chest, place, grounds[on].angle + droop * raise + channel(`${side}.turn`)));
    }
  }

  deform(mesh, binding) {
    const found = this.sides.find(({ side }) => binding === `arm_${side}`);
    if (found) {
      found.arm.deform(mesh);
      return;
    }
    const ground = this.placed[binding] ?? this.chest;
    const { rest, positions } = mesh;
    for (let i = 0; i < rest.length; i += 2) positions.set(ground.apply(rest[i], rest[i + 1]), i);
  }
}
