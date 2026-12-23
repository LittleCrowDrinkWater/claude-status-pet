import { Track } from './Track.js';

const SWING_REACH = 60;
const ramp = (low, high, value) => Math.min(Math.max((value - low) / (high - low), 0), 1);

/** One movement: a smooth curve per channel from the pose it starts in to the pose it ends in. */
export class Clip {
  constructor(from, keys) {
    this.seconds = keys[keys.length - 1].at;
    this.tracks = Object.fromEntries(Object.keys(from).map((name) => [name, [{ at: 0, value: from[name] }, ...keys.map(({ at, channels }) => ({ at, value: channels[name] }))]]));
    const change = (name, i) => Math.abs(this.tracks[name][i].value - this.tracks[name][i - 1].value);
    for (const side of ['left', 'right']) {
      this.takeShortWay(`${side}.upper`, 0);
      this.takeShortWay(`${side}.fore`, side === 'left' ? -20 : 20);
      // A forearm that turns far swings towards the viewer, so it looks shorter halfway instead of sweeping like a windmill.
      this.bump(`${side}.foreReach`, (i) => SWING_REACH * ramp(45, 140, change(`${side}.fore`, i)));
      // A foot that changes its place is lifted for a moment instead of sliding over the floor.
      this.bump(`${side}.step`, (i) => Math.min(change(`${side}.swing`, i) * 2 + change(`${side}.foot`, i) * 0.4, 9));
    }
    // Moving the weight from one leg to the other sinks through both knees.
    this.bump('bodyY', (i) => ramp(4, 20, change('bodyX', i)) * 6);
    for (const name of Object.keys(this.tracks)) this.tracks[name] = new Track(this.tracks[name]);
  }

  /** The bias settles near half turns, where both ways are equally long: the forearm goes up past the chest. */
  takeShortWay(name, bias) {
    const keys = this.tracks[name];
    for (let i = 1; i < keys.length; i += 1) {
      keys[i].value -= 360 * Math.round((keys[i].value - keys[i - 1].value - bias) / 360);
    }
  }

  bump(name, height) {
    this.tracks[name] = this.tracks[name].flatMap((key, i, keys) => {
      const extra = i > 0 ? height(i) : 0;
      if (extra < 0.5) return [key];
      const before = keys[i - 1];
      return [{ at: (before.at + key.at) / 2, value: (before.value + key.value) / 2 + extra }, key];
    });
  }

  at(name, time) {
    return this.tracks[name].at(time);
  }
}
