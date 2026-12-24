import { Affine } from './Affine.js';
import { ArmRig } from './ArmRig.js';
import { HandSet } from './HandSet.js';
import { HangingChain } from './HangingChain.js';
import { SecondOrder } from './SecondOrder.js';

const STEP = 1 / 120;
const FADE_SECONDS = 0.12;
const PENDANT_SWING = 1.1;
const SIDES = ['left', 'right'];
// In head radii: where the turn starts to fade and where nothing of it is left.
const HEAD_EDGE = [1.05, 1.9];
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const smoothstep = (low, high, value) => {
  const t = clamp((value - low) / (high - low), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Turns pose channels into vertex positions. Knows bones and body shape, never which garment it moves. */
export class AvatarModel {
  constructor(rig) {
    this.rig = rig;
    this.arms = Object.fromEntries(SIDES.map((side) => [side, new ArmRig(side, rig.joints[`arm_${side}`], rig.bend, rig.build)]));
    this.hands = Object.fromEntries(Object.entries(rig.hands ?? {}).map(([name, set]) => [name, new HandSet(set, rig.bend, rig.build)]));
    this.front = { arm_left: 0, arm_right: 0 };
    this.wantsFront = { arm_left: 0, arm_right: 0 };
    this.chains = Object.fromEntries(Object.entries(rig.hanging).map(([name, { roots, ...feel }]) => [
      name, roots.map((root, i) => ({ root, chain: new HangingChain({ ...feel, frequency: feel.frequency * (1 + 0.07 * ((i * 2) % 3)) }), seed: i * 1.7 })),
    ]));
    this.pendants = Object.fromEntries(Object.entries(rig.pendants ?? {}).map(([name, { root, reach = 0, on }]) => [name, { root, reach, on, lag: new SecondOrder(1.9, 0.16), angle: 0 }]));
    this.ahoge = { angle: new SecondOrder(2.3, 0.3), x: new SecondOrder(2.3, 0.3), y: new SecondOrder(2.8, 0.35) };
  }

  update(pose, seconds) {
    const { joints, build } = this.rig;
    // Distances in the motion file are written for a figure as large as the first one.
    this.pose = { ...pose, bodyX: pose.bodyX * build.travel, bodyY: pose.bodyY * build.travel, lift: pose.lift * build.travel };
    pose = this.pose;
    const { breath } = pose;
    this.body = this.bodyIn(pose);
    this.chest = this.chestOn(this.body, pose).then(Affine.shift(0, -2.8 * breath));
    this.turning = this.turnOf(pose);
    this.head = this.chest.then(Affine.around(joints.neck, pose.headTilt)).then(Affine.shift(0, -0.8 * breath));
    for (const side of SIDES) {
      const channel = (name) => pose[`${side}.${name}`];
      const free = { upper: channel('upper'), fore: channel('fore'), wrist: channel('wrist'), upperReach: channel('upperReach'), foreReach: channel('foreReach') };
      this.arms[side].update(this.chest, free);
      this.fadeArm(side, seconds);
    }
    for (const { name, stance } of pose.hands ?? []) {
      const drawn = { bodyX: stance.bodyX * build.travel, bodyY: stance.bodyY * build.travel, bodyTilt: stance.bodyTilt, lift: 0 };
      this.hands[name].update(this.chest, this.chestOn(this.bodyIn(drawn), drawn), pose);
    }
    this.floats = Object.fromEntries((pose.floats ?? []).map((float) => [float.name, float]));
    const steps = Math.max(1, Math.round(seconds / STEP));
    for (let i = 1; i <= steps; i += 1) this.swing(pose, seconds / steps, i / steps);
    this.anchors = this.nextAnchors;
  }

  bodyIn({ bodyX, bodyY, bodyTilt, lift }) {
    return Affine.shift(bodyX, bodyY + lift).then(Affine.around(this.rig.joints.hip, bodyTilt));
  }

  /** The shoulders lean against the hips, the way a standing person keeps balance; someone leaning over a desk bends as a whole. */
  chestOn(body, { bodyTilt }) {
    return body.then(Affine.around(this.rig.joints.waist, bodyTilt * (this.rig.build.counterLean ?? -1.7)));
  }

  /** A hand that comes up fades in over the hair; a sudden change of drawing order would be visible as a jump. */
  fadeArm(side, seconds) {
    const name = `arm_${side}`;
    const [, height] = this.arms[side].wristAt;
    const { up, down } = this.rig.armInFront;
    if (height < up) this.wantsFront[name] = 1;
    if (height > down) this.wantsFront[name] = 0;
    this.front[name] += clamp(this.wantsFront[name] - this.front[name], -seconds / FADE_SECONDS, seconds / FADE_SECONDS);
  }

  /** Hair and cloth are pulled along by the point they hang from, so any movement of the body reaches them by itself. */
  swing(pose, seconds, share) {
    this.nextAnchors = this.findAnchors();
    if (!this.anchors) this.hangStill(pose);
    const previous = this.anchors ?? this.nextAnchors;
    const at = (name, i, axis) => previous[name][i][axis] + (this.nextAnchors[name][i][axis] - previous[name][i][axis]) * share;
    for (const [name, group] of Object.entries(this.chains)) {
      const { breeze } = this.rig.hanging[name];
      group.forEach(({ chain, seed }, i) => {
        const wind = (along) => breeze * (Math.sin(pose.time * 1.25 - along * 2.6 + seed) + 0.4 * Math.sin(pose.time * 2.7 - along * 4 + seed * 2));
        chain.step(at(name, i, 0), at(name, i, 1), wind, seconds);
      });
    }
    for (const [name, pendant] of Object.entries(this.pendants)) {
      const hook = at(name, 0, 0);
      if (pendant.reach) pendant.angle = clamp((hook - pendant.lag.step(hook, seconds)) * PENDANT_SWING, -pendant.reach, pendant.reach);
    }
    const [tipX, tipY] = [at('crown', 0, 0), at('crown', 0, 1)];
    const lean = pose.headTilt - pose.bodyTilt * 0.7;
    this.ahogeBend = (this.ahoge.angle.step(lean, seconds) - lean) * 0.9
      + (this.ahoge.x.step(tipX, seconds) - tipX) * 0.28 + (this.ahoge.y.step(tipY, seconds) - tipY) * 0.22 + Math.sin(pose.time * 1.7) * 2;
  }

  /** The first pose is a picture at rest: hair must not swing into it from somewhere else. */
  hangStill(pose) {
    for (const [name, group] of Object.entries(this.chains)) group.forEach(({ chain }, i) => chain.rest(...this.nextAnchors[name][i]));
    for (const [name, { lag }] of Object.entries(this.pendants)) [[lag.value]] = this.nextAnchors[name];
    [this.ahoge.x.value, this.ahoge.y.value] = this.nextAnchors.crown[0];
    this.ahoge.angle.value = pose.headTilt - pose.bodyTilt * 0.7;
  }

  findAnchors() {
    const moved = ([x, y], place) => {
      const [toX, toY] = place.call(this, x, y);
      return [toX - x, toY - y];
    };
    const groups = Object.entries(this.chains).map(([name, group]) => [name, group.map(({ root }) => moved(root, this[`root_${name}`]))]);
    const hooks = Object.entries(this.pendants).map(([name, pendant]) => [name, [moved(pendant.root, () => this.hookOf(pendant))]]);
    return { ...Object.fromEntries(groups), ...Object.fromEntries(hooks), crown: [moved(this.rig.head.ahoge.root, this.place_head)] };
  }

  root_hair(x, y) {
    return this.head.apply(...this.turnHead(x, y, -0.55));
  }

  root_lock(x, y) {
    return this.head.apply(...this.turnHead(x, y, 0.9));
  }

  root_skirt(x, y) {
    return this.place_torso(x, y);
  }

  /** Displacement of something hanging at a height, blended between the chains left and right of it. */
  hang(name, x, share) {
    const group = this.chains[name];
    // Hair that reaches the floor lies there: its ends stay behind when the head goes somewhere else.
    const held = (this.rig.hanging[name].onFloor ?? 0) * clamp(share, 0, 1);
    const at = (i) => {
      const [shiftX, shiftY] = group[i].chain.at(share);
      const [rootX, rootY] = this.anchors[name][i];
      return [shiftX - rootX * held, shiftY - rootY * held];
    };
    let next = group.findIndex(({ root }) => root[0] > x);
    if (next === 0) return at(0);
    if (next < 0) return at(group.length - 1);
    const [fromX, fromY] = at(next - 1);
    const [toX, toY] = at(next);
    const t = smoothstep(group[next - 1].root[0], group[next].root[0], x);
    return [fromX + (toX - fromX) * t, fromY + (toY - fromY) * t];
  }

  /** Near its root a hanging part moves rigidly with what it is attached to; further down it only follows its chain. */
  drape(name, x, y, [rigidX, rigidY], top, bottom, looseFrom) {
    const share = (y - top) / (bottom - top);
    if (share <= 0) return [rigidX, rigidY];
    const [shiftX, shiftY] = this.hang(name, x, share);
    const free = smoothstep(0, looseFrom, share);
    return [rigidX + (x + shiftX - rigidX) * free, rigidY + (y + shiftY - rigidY) * free];
  }

  deform(mesh, binding) {
    const [set, piece] = binding.split('.');
    if (set === 'float') {
      this.hover(mesh, this.floats[piece]);
      return;
    }
    if (set === 'pendant') {
      this.dangle(mesh, this.pendants[piece]);
      return;
    }
    if (piece) {
      this.hands[set].deform(mesh, piece);
      return;
    }
    if (binding.startsWith('arm_')) {
      this.arms[binding.slice(4)].deform(mesh);
      return;
    }
    const { rest, positions } = mesh;
    const place = this[`place_${binding}`] ?? this.placeLeg(binding.slice(4));
    for (let i = 0; i < rest.length; i += 2) {
      const [x, y] = place.call(this, rest[i], rest[i + 1]);
      positions[i] = x;
      positions[i + 1] = y;
    }
  }

  /** Floating things turn and grow around their own middle, wherever they were in the picture. */
  hover({ rest, positions }, { x, y, scale, turn }) {
    const last = rest.length - 2;
    const middle = [(rest[0] + rest[last]) / 2, (rest[1] + rest[last + 1]) / 2];
    const place = Affine.shift(x - middle[0], y - middle[1]).then(Affine.around(middle, turn, scale));
    for (let i = 0; i < rest.length; i += 2) positions.set(place.apply(rest[i], rest[i + 1]), i);
  }

  /** Where the hook of an ornament is now: on the head, or on another ornament that carries it. */
  hookOf({ root, on }) {
    return on ? this.placeOrnament(this.pendants[on]).apply(...root) : this.place_headwear(...root);
  }

  /** An ornament keeps its shape. With a reach it hangs straight down and swings when the head moves, without one it sits fast on the head. */
  placeOrnament(ornament) {
    const { root, reach, angle } = ornament;
    const [hookX, hookY] = this.hookOf(ornament);
    return Affine.shift(hookX - root[0], hookY - root[1]).then(Affine.around(root, reach ? angle : this.head.angle));
  }

  dangle({ rest, positions }, ornament) {
    const place = this.placeOrnament(ornament);
    for (let i = 0; i < rest.length; i += 2) positions.set(place.apply(rest[i], rest[i + 1]), i);
  }

  /** Asleep the whole picture rises and sinks with the breath, more towards the top, while desk and seat stay still. */
  place_sleeper(x, y) {
    const { still, moving, rise } = this.rig.sleeper;
    const share = 1 - smoothstep(moving, still, y);
    return [x + (x - this.rig.joints.hip[0]) * 0.004 * this.pose.breath * share, y - rise * (this.pose.breath + 1) * share];
  }

  /** The hip follows the body while the sole stays planted, so shifting weight never slides the feet. */
  placeLeg(side) {
    const [hip, ankle] = this.rig.joints[`leg_${side}`];
    const leg = Affine.around(hip, this.pose[`${side}.swing`]);
    const foot = leg.then(Affine.around(ankle, this.pose[`${side}.foot`]));
    const sole = this.rig.joints.sole[1];
    const { ankleBlend } = this.rig.build;
    const raised = this.pose.lift - this.pose[`${side}.step`];
    return (x, y) => {
      const atFoot = smoothstep(ankle[1] - ankleBlend, ankle[1] + ankleBlend, y);
      const [legX, legY] = leg.apply(x, y);
      const [footX, footY] = foot.apply(x, y);
      const restX = legX + (footX - legX) * atFoot;
      const restY = legY + (footY - legY) * atFoot;
      const follow = 1 - smoothstep(hip[1], sole, y);
      const [movedX, movedY] = this.body.apply(restX, restY);
      return [restX + (movedX - restX) * follow, restY + raised + (movedY - restY - raised) * follow];
    };
  }

  place_torso(x, y) {
    const { joints: { hip, neck }, build } = this.rig;
    const lift = 1 - smoothstep(neck[1] + build.chestFrom, hip[1], y);
    // The chest is a barrel: when it turns, its middle moves and its outline stays.
    const across = clamp((x - neck[0]) / build.chestHalfWidth, -1, 1);
    let fromX = x + this.pose.bodyTurn * build.chestTurn * Math.sqrt(1 - across * across) + across * this.pose.breath * 0.9 * lift;
    let fromY = y;
    for (const { shoulder, shift } of Object.values(this.arms)) {
      const near = Math.exp(-((x - shoulder[0]) ** 2 + (y - shoulder[1]) ** 2) / (2 * build.shoulderReach ** 2));
      fromX += shift[0] * near;
      fromY += shift[1] * near;
    }
    const [bodyX, bodyY] = this.body.apply(fromX, fromY);
    const [chestX, chestY] = this.chest.apply(fromX, fromY);
    const movedX = bodyX + (chestX - bodyX) * lift;
    const movedY = bodyY + (chestY - bodyY) * lift;
    if (!build.seat) return [movedX, movedY];
    // A seated figure sways from the waist up; whatever rests on the seat or the desk stays put.
    const free = 1 - smoothstep(build.seat[0], build.seat[1], y);
    return [x + (movedX - x) * free, y + (movedY - y) * free];
  }

  place_fixed(x, y) {
    return [x, y];
  }

  place_skirt(x, y) {
    const { joints: { waist, hem }, build } = this.rig;
    const [movedX, movedY] = this.drape('skirt', x, y, this.place_torso(x, y), waist[1], hem[1], 0.8);
    const free = smoothstep(waist[1], hem[1], y);
    const across = clamp((x - waist[0]) / build.skirtHalfWidth, -1, 1);
    const lifted = this.pose.skirtLift * across * across * free;
    return [movedX + lifted * build.skirtSpread * Math.sign(across), movedY - lifted * build.skirtRaise];
  }

  /** Everything about the turn that is the same for all points; the points are by far the most work of a frame. */
  turnOf({ turn, nod }) {
    const { center: [centerX, centerY], radius: [radiusX, radiusY], tilt = 0 } = this.rig.head;
    // A head drawn tilted turns around its own axis, not around the vertical of the picture.
    const lean = (tilt * Math.PI) / 180;
    const yaw = turn * 0.2;
    const pitch = nod * 0.14;
    return {
      centerX, centerY, radiusX, radiusY, cos: Math.cos(lean), sin: Math.sin(lean),
      cosYaw: Math.cos(yaw), sinYaw: Math.sin(yaw), cosPitch: Math.cos(pitch), sinPitch: Math.sin(pitch),
    };
  }

  /** Treats the head as a ball: the front turns towards the pointer while the back hair turns away. */
  turnHead(x, y, front) {
    const { centerX, centerY, radiusX, radiusY, cos, sin, cosYaw, sinYaw, cosPitch, sinPitch } = this.turning;
    const nx = ((x - centerX) * cos + (y - centerY) * sin) / radiusX;
    const ny = ((y - centerY) * cos - (x - centerX) * sin) / radiusY;
    const away = Math.sqrt(nx * nx + ny * ny);
    if (away >= HEAD_EDGE[1]) return [x, y];
    const depth = front * Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny * 0.45));
    const inside = 1 - smoothstep(HEAD_EDGE[0], HEAD_EDGE[1], away);
    const across = (nx * (cosYaw - 1) + depth * sinYaw) * radiusX * inside;
    const along = (ny * (cosPitch - 1) + depth * sinPitch) * radiusY * inside;
    return [x + across * cos - along * sin, y + across * sin + along * cos];
  }

  place_head(x, y) {
    return this.head.apply(...this.turnHead(x, y, 1));
  }

  place_hair_front(x, y) {
    const { ahoge } = this.rig.head;
    const onCrown = y < ahoge.root[1];
    // The ahoge rides on the crown as one stiff piece; turning it like the face would flatten the curl.
    const crownX = onCrown ? ahoge.root[0] : x;
    const crownY = Math.max(y, ahoge.root[1]);
    const [turnedX, turnedY] = this.turnHead(crownX, crownY, 1.1);
    const loose = smoothstep(ahoge.root[1], ahoge.root[1] - ahoge.stiffFrom, y);
    const [bentX, bentY] = Affine.around(ahoge.root, clamp(this.ahogeBend, -16, 16) * loose).apply(turnedX + x - crownX, turnedY + y - crownY);
    if (!onCrown || !ahoge.loopEnd) return this.head.apply(bentX, bentY);
    // The far end of a looped ahoge lies on the hair and has to stay there.
    const free = smoothstep(ahoge.loopEnd[0], ahoge.loopEnd[1], x);
    const [heldX, heldY] = this.turnHead(x, y, 1.1);
    return this.head.apply(heldX + (bentX - heldX) * free, heldY + (bentY - heldY) * free);
  }

  place_headwear(x, y) {
    return this.head.apply(...this.turnHead(x, y, 1.1));
  }

  place_hair_side(x, y) {
    const { top, bottom } = this.rig.head.lock;
    return this.drape('lock', x, y, this.head.apply(...this.turnHead(x, y, 0.9)), top, bottom, 0.7);
  }

  place_hair_back(x, y) {
    const { top, bottom } = this.rig.head.hair;
    return this.drape('hair', x, y, this.head.apply(...this.turnHead(x, y, -0.55)), top, bottom, 0.45);
  }
}
