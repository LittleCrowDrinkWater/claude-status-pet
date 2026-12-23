import { Track } from './Track.js';

/**
 * Repeats the small movements of one activity with an uneven pause in between.
 * tracks are smooth numbers, switches jump between pictures, floats are things that hover beside the figure.
 */
export class ActivityLoop {
  constructor({ seconds, pause = [0, 0], tracks = {}, switches = {}, floats = {} }, random = Math.random) {
    this.random = random;
    this.seconds = seconds;
    this.pause = pause;
    this.tracks = ActivityLoop.read(tracks);
    this.switches = Object.entries(switches);
    this.floats = Object.entries(floats).map(([name, { parts, flap, seconds: own = seconds, delay = 0, ...channels }]) => ({ name, parts, flap, own, delay, tracks: ActivityLoop.read(channels) }));
    this.time = 0;
    this.left = seconds + this.wait();
    this.running = 0;
  }

  static read(tracks) {
    return Object.entries(tracks).map(([name, keys]) => [name, new Track(keys.map(([at, value]) => ({ at, value })))]);
  }

  wait() {
    return this.pause[0] + (this.pause[1] - this.pause[0]) * this.random();
  }

  step(seconds) {
    this.time += seconds;
    this.running += seconds;
    if (this.running >= this.left) {
      this.running = 0;
      this.left = this.seconds + this.wait();
    }
    const { running } = this;
    const channels = Object.fromEntries(this.tracks.map(([name, track]) => [name, track.at(running)]));
    const looks = Object.fromEntries(this.switches.map(([name, keys]) => [name, keys.filter(([at]) => at <= running).pop()?.[1] ?? '']));
    return { channels, looks, floats: this.floats.map((float) => this.hover(float)) };
  }

  /** A float with its own period keeps going while the hands pause. */
  hover({ name, parts, flap, own, delay, tracks }) {
    const time = own === this.seconds ? this.running : (this.time + delay) % own;
    const { x = 0, y = 0, scale = 1, turn = 0, opacity = 1 } = Object.fromEntries(tracks.map(([channel, track]) => [channel, track.at(time)]));
    const part = flap ? parts[Math.floor(this.time / flap) % parts.length] : parts[0];
    return { name, part, x, y, scale, turn, opacity };
  }
}
