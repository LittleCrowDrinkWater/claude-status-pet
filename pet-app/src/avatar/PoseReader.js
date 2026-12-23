const PLAIN = ['bodyX', 'bodyY', 'bodyTilt', 'headTilt', 'turn', 'nod', 'skirtLift'];
const SIDES = ['left', 'right'];
const direction = ([fromX, fromY], [toX, toY]) => (Math.atan2(toY - fromY, toX - fromX) * 180) / Math.PI;

/**
 * Turns a pose written as joint angles into one number per channel.
 * Arms become absolute directions, because people aim a hand at a place instead of turning one joint after another.
 */
export class PoseReader {
  constructor(rig) {
    this.rest = Object.fromEntries(SIDES.map((side) => {
      const [shoulder, elbow, wrist] = rig.joints[`arm_${side}`];
      return [side, { upper: direction(shoulder, elbow), fore: direction(elbow, wrist) }];
    }));
    const still = Object.fromEntries([...PLAIN, ...SIDES.map((side) => `${side}.step`)].map((name) => [name, 0]));
    this.neutral = this.read({ arm_left: [0, 0, 0], arm_right: [0, 0, 0], leg_left: [0, 0], leg_right: [0, 0] }, still);
  }

  /** Channels the pose does not mention keep the value they have in base. */
  read(pose, base = this.neutral) {
    const channels = { ...base };
    for (const name of PLAIN) if (name in pose) channels[name] = pose[name];
    for (const side of SIDES) {
      const arm = pose[`arm_${side}`];
      const leg = pose[`leg_${side}`];
      if (arm) {
        const [shoulder, elbow, wrist, upperReach = 0, foreReach = 0] = arm;
        const { upper, fore } = this.rest[side];
        Object.assign(channels, {
          [`${side}.upper`]: upper + shoulder,
          [`${side}.fore`]: fore + shoulder + elbow,
          [`${side}.wrist`]: wrist,
          [`${side}.upperReach`]: upperReach,
          [`${side}.foreReach`]: foreReach,
        });
      }
      if (leg) Object.assign(channels, { [`${side}.swing`]: leg[0], [`${side}.foot`]: leg[1] });
    }
    return channels;
  }
}
