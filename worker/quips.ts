// What Coach Chonk says after a weigh-in. Loving, never mean.

const LOSS = [
  'The scale just filed a missing persons report. 🕵️',
  'Somewhere, a salad is very proud of you. 🥗',
  'Gravity is losing its grip on you. 🪐',
  'Your jeans called. They want to hang out more. 👖',
  'Fat cells: evicted. Landlord energy. 🏠',
  'That was not a number, that was a statement. 📉',
  'The fridge light is dimmer today. Coincidence? 💡',
  'Down we go, like the price of nothing ever. 🎢',
  'Scale says: "who are you and what did you do with the old you?" 🤨',
  'Shrinking responsibly. 🐢✨',
  'You are officially less chonk, more champ. 🏆',
  'The couch noticed. The couch misses you. 🛋️',
];

const GAIN = [
  'Water weight. Definitely water weight. 💧',
  'Muscle is heavier, everyone knows that. 💪 (wink)',
  'A tactical retreat before the next attack. 🛡️',
  'The scale is clearly miscalibrated. We believe you. 🤝',
  'Even rockets go down before they go up. Wait, no. Anyway! 🚀',
  'Bulking season was not announced but we respect it. 🍝',
  'Tomorrow is a new scale-day. 🌅',
  'Plot twist: you are storing energy for winter. 🐻',
  'The pizza had a family. You carried them for a bit. 🍕',
  'A minor bump in a legendary road trip. 🛣️',
];

const SAME = [
  'Perfectly stable. Like a well-built shelf. 📚',
  'Holding the line like a pro. 🧘',
  'Zero change: the scale is stunned into silence. 😶',
  'Plateau? More like a scenic overlook. 🏔️',
  'Consistency is also a superpower. 🦸',
];

const FIRST = [
  'First weigh-in! The journey of a thousand steps starts on a scale. 👣',
  'Welcome to the arena. The scale has been warned. ⚔️',
  'Day one. Future you is already high-fiving you. 🙌',
  'Baseline locked. Let the shrinkening begin. 🔒',
];

const pick = (list: string[]) => list[Math.floor(Math.random() * list.length)];

export function quipFor(deltaKg: number | null): string {
  if (deltaKg === null) return pick(FIRST);
  if (deltaKg <= -0.05) return pick(LOSS);
  if (deltaKg >= 0.05) return pick(GAIN);
  return pick(SAME);
}
