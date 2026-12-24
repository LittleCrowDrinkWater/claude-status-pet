import { AvatarModel } from './AvatarModel.js';
import { MotionPlayer } from './MotionPlayer.js';
import { Wardrobe } from './Wardrobe.js';

// Side of a mesh cell in picture pixels. On the desktop the picture is shown at less than half its size, so 40 is about 18 screen pixels.
const COARSE = 40;
// Elbows bend sharply, so arm parts need a finer mesh than hair or skirts.
const FINE = 14;

/** One drawn pose of the character, standing or seated: its parts, clothes and movements. */
export class PoseFigure {
  constructor(id, { rig, wardrobe, motions, parts, wear }, { states, emotes, view }) {
    Object.assign(this, { id, rig, script: motions, parts, states, emotes, view });
    this.wardrobe = new Wardrobe(wardrobe);
    for (const item of wear) this.wardrobe.wear(item);
    this.bending = new Set([...wardrobe.body, ...Object.values(wardrobe.items).flatMap((item) => item.pieces)]
      .filter(({ binding }) => binding.startsWith('arm_')).map(({ part }) => part));
  }

  upload(renderer, sheet) {
    this.batch = renderer.batch(sheet);
    for (const [name, part] of Object.entries(this.parts)) this.batch.add(name, part, this.bending.has(name) ? FINE : COARSE);
  }

  /** Appears at rest in a state of the pet, as in the picture drawn for it. */
  begin(state) {
    this.player = new MotionPlayer(this.rig, this.script, Math.random, this.states[state]);
    this.model = new AvatarModel(this.rig);
  }

  enter(state) {
    this.player.enter(this.states[state]);
  }

  hurryTo(state) {
    this.player.hurryTo(this.states[state]);
  }

  /** False when this pose has no movement for the emote. */
  emote(name, seconds) {
    const own = this.emotes[name];
    if (!own) return false;
    if (this.script.states[own]) this.player.enter(own, seconds);
    else this.player.play(own);
    return true;
  }

  draw(renderer, seconds) {
    this.model.update(this.player.step(seconds), seconds);
    const { eyes, hands, face, gaze, page, floats } = this.model.pose;
    renderer.draw(this.batch, this.wardrobe.pieces({ front: this.model.front, eyes, hands, face, gaze, page, floats }), this.model, this.view);
  }
}
