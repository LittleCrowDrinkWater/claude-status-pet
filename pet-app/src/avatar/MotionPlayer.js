import { ActivityLoop } from './ActivityLoop.js';
import { Clip } from './Clip.js';
import { IdleLife } from './IdleLife.js';
import { PoseReader } from './PoseReader.js';
import { SecondOrder } from './SecondOrder.js';
import { StateChange } from './StateChange.js';
import { TypingHands } from './TypingHands.js';

// Per channel: speed of response in Hz, damping (below 1 it overshoots a little), delay after the hips start to move.
const WEIGHT = {
  bodyX: [2.4, 0.85, 0], bodyY: [3.2, 0.6, 0], bodyTilt: [2.2, 0.8, 0.03], skirtLift: [2.2, 0.7, 0.1],
  headTilt: [2.3, 0.7, 0.06], turn: [2.4, 0.8, 0], nod: [3.2, 0.75, 0],
  upper: [3, 0.85, 0.03], fore: [2.9, 0.74, 0.07], wrist: [2.6, 0.55, 0.1], upperReach: [3, 1, 0.03], foreReach: [2.9, 1, 0.07],
  swing: [2.6, 0.9, 0.14], foot: [2.6, 0.9, 0.14], step: [4, 1, 0.14],
};
const RIGHT_ARM_DELAY = 0.05;
const LONGEST_DELAY = 0.2;
const STANCE_SPREAD = 2.2;
const HAND_DRAG = 0.045;
const LANDING_KICK = 4.5;
const STEP = 1 / 120;
const clamp = (value, limit) => Math.min(limit, Math.max(-limit, value));

/** Plays motions written purely as bone angles, so every motion works with every outfit. */
export class MotionPlayer {
  /** first is the state she is already in, so nothing has to move there. */
  constructor(rig, { stances, motions, states }, random = Math.random, first = undefined) {
    this.reader = new PoseReader(rig);
    this.motions = motions;
    this.random = random;
    this.stances = Object.fromEntries(Object.entries(stances).map(([name, pose]) => [name, this.reader.read(pose)]));
    this.stance = states?.[first]?.stance ?? Object.keys(stances)[0];
    this.time = 0;
    this.settled = 0;
    this.nextShift = 7;
    this.look = { x: 0, y: 0 };
    this.gaze = { x: new SecondOrder(1.6, 0.85), y: new SecondOrder(1.6, 0.85), body: new SecondOrder(0.8, 0.9) };
    this.idle = new IdleLife(random);
    this.states = states;
    this.change = states && new StateChange(states, first);
    this.emoteLeft = 0;
    if (states) {
      this.activity = this.change.state;
      this.startActivity();
    }
    this.target = { ...this.stances[this.stance] };
    this.joints = Object.entries(this.target).map(([name, value]) => {
      const [frequency, damping, delay] = WEIGHT[name.split('.').pop()];
      const late = /^right\.(upper|fore|wrist)/.test(name) ? RIGHT_ARM_DELAY : 0;
      return { name, delay: delay + late, body: new SecondOrder(frequency, damping, value) };
    });
    this.byName = Object.fromEntries(this.joints.map(({ name, body }) => [name, body]));
    this.clip = null;
    this.hops = [];
    this.eyes = [];
  }

  /** True while something is happening that deserves the full frame rate. */
  get lively() {
    return Boolean(this.clip) || this.emoteLeft > 0 || this.time < this.settled || Math.abs(this.gaze.x.velocity) + Math.abs(this.gaze.y.velocity) > 0.15;
  }

  /** True once a state drawn as one whole picture has settled. */
  get asleep() {
    return Boolean(this.states?.[this.change.state].alone) && this.change.arrived;
  }

  /** Starts from wherever the joints are heading now, so one movement can take over from another at any moment. */
  begin(keys, { hops = [], eyes = [], spread = 1 } = {}) {
    this.clip = new Clip(this.target, keys);
    this.started = this.time;
    this.hops = hops;
    this.eyes = eyes;
    this.spread = spread;
    this.idle.blinkSoon();
  }

  /** Moves to another standing pose, hips first and hands last; motions return to whichever pose is current. */
  stand(name) {
    this.stance = name;
    this.begin([{ at: 0.95, channels: this.stances[name] }], { spread: STANCE_SPREAD });
  }

  /** An emote, which lasts a few seconds, plays over the current activity and then gives way to it again. */
  enter(name, seconds = this.states[name].seconds) {
    if (seconds) this.emoteLeft = seconds;
    else this.activity = name;
    if (seconds || !this.emoteLeft) this.goTo(name);
  }

  hurryTo(name) {
    this.emoteLeft = 0;
    this.activity = name;
    this.goTo(name, 0);
  }

  /** The body leans there first, then the hands change. */
  goTo(name, handsAfter = undefined) {
    if (!this.change.start(name, handsAfter)) return;
    this.stand(this.states[name].stance);
    this.startActivity();
  }

  startActivity() {
    const { typing, loop } = this.states[this.change.state];
    this.typing = typing ? new TypingHands(this.random) : null;
    this.loop = loop ? new ActivityLoop(loop, this.random) : null;
  }

  /** What the current activity adds to the pose: hands, things, expression and small movements. */
  busy(seconds, blinking) {
    if (this.emoteLeft > 0) {
      this.emoteLeft = Math.max(this.emoteLeft - seconds, 0);
      if (!this.emoteLeft) this.goTo(this.activity);
    }
    const hands = this.change.step(seconds, blinking).map(({ state, opacity }) => {
      const { hands: name, stance, alone } = this.states[state];
      return { name, opacity, alone, stance: this.stances[stance] };
    });
    const { face, gaze } = this.states[this.change.face];
    const raise = this.typing?.step(seconds, Boolean(this.clip));
    const { channels = {}, looks = {}, floats = [] } = this.change.arrived ? this.loop?.step(seconds) ?? {} : {};
    return { hands, face, gaze, ...looks, floats, channels: { ...channels, ...(raise && { 'left.raise': raise.left, 'right.raise': raise.right }) } };
  }

  play(name) {
    const { frames, hops } = this.motions[name];
    const stance = this.stances[this.stance];
    this.begin(
      frames.map((frame) => ({ at: frame.at, channels: this.reader.read(frame, stance) })),
      { hops, eyes: frames.map(({ at, eyes = 'open' }) => ({ at, eyes })) },
    );
  }

  /** Height of a jump follows gravity, so it is not smoothed like the joints. */
  liftAt(elapsed) {
    return this.hops.reduce((lift, { at, seconds, height }) => {
      const share = (elapsed - at) / seconds;
      return share > 0 && share < 1 ? lift - 4 * height * share * (1 - share) : lift;
    }, 0);
  }

  land(before, elapsed) {
    for (const { at, seconds, height } of this.hops) {
      if (before < at + seconds && elapsed >= at + seconds) this.byName.bodyY.velocity += height * LANDING_KICK;
    }
  }

  advance(seconds) {
    const before = this.time - this.started;
    this.time += seconds;
    const elapsed = this.time - this.started;
    if (this.clip) this.land(before, elapsed);
    for (const { name, delay, body } of this.joints) {
      if (this.clip) this.target[name] = this.clip.at(name, elapsed - delay * this.spread);
      body.step(this.target[name], seconds);
    }
    this.gaze.x.step(this.look.x, seconds);
    this.gaze.y.step(this.look.y, seconds);
    this.gaze.body.step(this.gaze.x.value + this.byName.turn.value, seconds);
    if (this.clip && elapsed > this.clip.seconds + LONGEST_DELAY * this.spread) {
      this.clip = null;
      this.settled = this.time + 0.8;
      this.nextShift = this.time + 6 + this.random() * 5;
    }
  }

  step(seconds) {
    if (!this.states && !this.clip && this.time > this.nextShift) {
      const others = Object.keys(this.stances).filter((name) => name !== this.stance);
      if (others.length) this.stand(others[Math.floor(this.random() * others.length)]);
    }
    const steps = Math.max(1, Math.round(seconds / STEP));
    for (let i = 0; i < steps; i += 1) this.advance(seconds / steps);
    const { gaze } = this;
    const idle = this.idle.step(seconds, Boolean(this.clip));
    const elapsed = this.clip ? this.time - this.started : Infinity;
    const eyes = this.clip && this.eyes.length ? this.eyes.filter(({ at }) => at <= elapsed).pop()?.eyes : this.states?.[this.change.state].eyes;
    const pose = Object.fromEntries(this.joints.map(({ name, body }) => [name, body.value]));
    for (const side of ['left', 'right']) {
      // The hand trails behind a moving forearm.
      pose[`${side}.wrist`] += clamp(this.byName[`${side}.fore`].velocity * -HAND_DRAG, 24);
      pose[`${side}.upper`] += (side === 'left' ? 1 : -1) * idle.breath * 0.9;
    }
    if (this.states) {
      const { channels, ...busy } = this.busy(seconds, idle.blinking);
      Object.assign(pose, busy);
      for (const [name, value] of Object.entries(channels)) pose[name] = (pose[name] ?? 0) + value;
    }
    return Object.assign(pose, {
      time: this.time,
      breath: idle.breath,
      lift: this.clip ? this.liftAt(elapsed) : 0,
      eyes: eyes === 'closed' || idle.blinking ? 'closed' : 'open',
      turn: pose.turn + gaze.x.value + idle.turn,
      nod: pose.nod + gaze.y.value + idle.nod,
      headTilt: pose.headTilt + gaze.x.value * 2.5 + idle.headTilt,
      // The shoulders follow the head, later and less.
      bodyTurn: gaze.body.value + idle.turn * 0.4,
      bodyX: pose.bodyX + gaze.body.value * 3 + idle.bodyX,
      bodyTilt: pose.bodyTilt + gaze.body.value * 0.6 + idle.bodyTilt,
    });
  }

  /** A frozen pose written like the ones in the motion file. */
  still(pose) {
    const state = this.states?.[pose.state ?? Object.keys(this.states)[0]];
    const busy = state && { hands: [{ name: state.hands, opacity: 1, alone: state.alone, stance: this.reader.neutral }], face: state.face, page: pose.page, gaze: pose.gaze };
    return { time: 0, breath: 0, lift: 0, bodyTurn: 0, eyes: 'open', ...busy, ...this.reader.read(pose) };
  }
}
