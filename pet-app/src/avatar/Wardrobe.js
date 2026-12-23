// Pieces that carry one of these keys are drawn only while the figure looks that way.
const DEFAULTS = { eyes: 'open', face: '', gaze: '', page: '' };
const LOOKS = Object.keys(DEFAULTS);

/** Tracks which item fills each slot and lists the pieces to draw, back to front. */
export class Wardrobe {
  constructor(catalogue) {
    this.catalogue = catalogue;
    this.worn = new Map();
  }

  /** Items sharing a slot replace each other; a dress may claim both top and bottom. */
  wear(itemId) {
    const { slots } = this.catalogue.items[itemId];
    for (const [slot, other] of this.worn) {
      if (slots.includes(slot)) this.takeOff(other);
    }
    for (const slot of slots) this.worn.set(slot, itemId);
  }

  takeOff(itemId) {
    for (const [slot, worn] of this.worn) {
      if (worn === itemId) this.worn.delete(slot);
    }
  }

  /** front tells per arm how far it has come over the hair, 0 to 1. Halfway it is drawn twice, solid behind and faint in front. */
  pieces({ front = {}, hands = [], floats = [], ...looks } = {}) {
    const { body, items, layers } = this.catalogue;
    const wornItems = [...new Set(this.worn.values())].map((id) => items[id]);
    const hidden = new Set(wornItems.flatMap((item) => item.hides ?? []));
    const alone = hands.some(({ alone: only, opacity }) => only && opacity === 1);
    // Where two activities overlap for a moment, both sets of hands are there.
    const shown = (piece) => (piece.hands ? Math.max(0, ...hands.map(({ name, opacity }) => (piece.hands.includes(name) ? opacity : 0))) : Number(!alone));
    const fits = (piece) => LOOKS.every((look) => piece[look] === undefined || [piece[look]].flat().includes(looks[look] ?? DEFAULTS[look]));
    const hovering = floats.map(({ name, part, opacity }) => ({ part, opacity, loose: true, layer: 'floating', binding: `float.${name}` }));
    return [...body, ...wornItems.flatMap((item) => item.pieces)]
      .filter((piece) => !hidden.has(piece.part) && fits(piece))
      .map((piece) => ({ ...piece, opacity: shown(piece) }))
      .concat(hovering)
      .filter(({ opacity }) => opacity > 0)
      .flatMap((piece) => {
        const layer = `${piece.layer}_front`;
        const opacity = layers.includes(layer) ? front[piece.binding] ?? 0 : 0;
        return [...(opacity < 1 ? [piece] : []), ...(opacity > 0 ? [{ ...piece, layer, opacity: opacity * piece.opacity }] : [])];
      })
      .sort((first, second) => layers.indexOf(first.layer) - layers.indexOf(second.layer));
  }
}
