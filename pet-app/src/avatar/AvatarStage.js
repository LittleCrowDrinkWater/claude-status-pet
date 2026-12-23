import { AvatarRenderer } from './AvatarRenderer.js';
import { FrameClock } from './FrameClock.js';
import { PoseFigure } from './PoseFigure.js';

const LIVELY_RATE = 60;
const QUIET_RATE = 30;
// Asleep there is only slow breathing
const SLEEPING_RATE = 15;

/** Draws a layered character on a canvas laid over the place where the pet shows its pictures. */
export class AvatarStage {
  /** Resolves to null where WebGL 2 is missing. loadText and loadImage read a file of the character pack, loadImage as an ImageBitmap. */
  static async create(config, loadText, loadImage) {
    const canvas = document.createElement('canvas');
    canvas.id = 'avatar-canvas';
    if (!canvas.getContext('webgl2', AvatarRenderer.CONTEXT)) return null;
    const stage = new AvatarStage(canvas, config);
    await Promise.all(Object.entries(config.poses).map(async ([id, pose]) => {
      const [text, sheet] = await Promise.all([loadText(`${pose.file}.json`), loadImage(`${pose.file}.webp`)]);
      stage.addPose(id, JSON.parse(text), sheet, pose);
      sheet.close();
    }));
    return stage;
  }

  constructor(canvas, { picture, view }) {
    this.canvas = canvas;
    // Hair and jumps reach beyond the pictures, so the canvas is larger than they are.
    const [left, top, width, height] = view.map((length) => `${(length / picture) * 100}%`);
    Object.assign(canvas.style, { left, top, width, height });
    this.view = view;
    this.figures = {};
    this.figure = null;
    this.clock = new FrameClock((seconds) => this.draw(seconds));
    // A driver reset or a wake-up from sleep can take the graphics memory away for good.
    this.onLost = null;
    this.lost = () => { this.stop(); this.onLost?.(); };
    canvas.addEventListener('webglcontextlost', this.lost);
    this.sizes = new ResizeObserver(([entry]) => this.resize(entry.devicePixelContentBoxSize[0]));
    this.sizes.observe(canvas, { box: 'device-pixel-content-box' });
  }

  addPose(id, data, sheet, pose) {
    this.renderer ??= new AvatarRenderer(this.canvas, this.view, data.rig.edge);
    this.figures[id] = new PoseFigure(id, data, pose);
    this.figures[id].upload(this.renderer, sheet);
  }

  resize({ inlineSize: width, blockSize: height }) {
    if (!width || (width === this.canvas.width && height === this.canvas.height)) return;
    this.renderer?.resize(width, height);
    // Resizing clears the canvas; without this it would stay empty until the next frame.
    if (this.figure) this.draw(0);
  }

  figureFor(state) {
    return Object.values(this.figures).find(({ states }) => states[state]) ?? null;
  }

  /** True when the state is drawn in the pose that is on the canvas now. */
  isInPose(state) {
    return this.figure !== null && this.figureFor(state) === this.figure;
  }

  /** Shows the state at rest, without any movement leading there. */
  begin(state) {
    this.figure = this.figureFor(state);
    this.figure.begin(state);
    this.look(0, 0);
    this.draw(0);
    this.clock.start();
  }

  enter(state) {
    this.figure.enter(state);
  }

  /** Like enter, but done within the time a desk takes to slide in; it ends a playing emote. */
  hurryTo(state) {
    this.figure.hurryTo(state);
  }

  emote(name, seconds) {
    return this.figure.emote(name, seconds);
  }

  /** Where the eyes go, -1 to 1 on both axes. */
  look(x, y) {
    if (this.figure) this.figure.player.look = { x, y };
  }

  stop() {
    this.clock.stop();
  }

  draw(seconds) {
    this.figure.draw(this.renderer, seconds);
    const { lively, asleep } = this.figure.player;
    this.clock.rate = lively ? LIVELY_RATE : asleep ? SLEEPING_RATE : QUIET_RATE;
  }

  dispose() {
    this.stop();
    this.canvas.removeEventListener('webglcontextlost', this.lost);
    this.sizes.disconnect();
    this.canvas.remove();
    this.canvas.getContext('webgl2').getExtension('WEBGL_lose_context')?.loseContext();
  }
}
