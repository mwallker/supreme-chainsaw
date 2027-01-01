// @ts-check
// What a status is called, its colour and what it says about itself. What it does is in gameplay/rules.js; its look is in render/vfx/statuses.js.
// The ids are the keys, also listed as STATUS_ID in enums.js.

export const STATUS = {
  wet: { n: 'Wet', c: '#4aa3df', d: 'Lightning damage +50%. Frost will freeze. Immune to burning.' },
  burning: { n: 'Burning', c: '#ff7b29', d: 'Takes fire damage each turn.' },
  chilled: { n: 'Chilled', c: '#9fd8ff', d: '-1 AP per turn. More frost freezes.' },
  frozen: { n: 'Frozen', c: '#e0f6ff', d: 'Cannot act. Physical hits shatter for +50%.' },
  shocked: { n: 'Shocked', c: '#f5e663', d: 'More lightning stuns.' },
  stunned: { n: 'Stunned', c: '#ffe14d', d: 'Cannot act.' },
  poisoned: { n: 'Poisoned', c: '#7bd34a', d: 'Takes poison damage each turn.' },
  oiled: { n: 'Oiled', c: '#9a7a45', d: 'Movement halved. Fire flares up.' },
  resolute: { n: 'Resolute', c: '#d9c3a0', d: 'Just shook off a stun or freeze: immune to both for now.' },
  rooted: { n: 'Rooted', c: '#7cc35a', d: 'Cannot move. Fire frees you; frost makes you brittle.' },
  singed: { n: 'Singed', c: '#b5651d', d: 'Scorched by flames: the next fire hit does 50% more.' },
  static: { n: 'Static', c: '#e8e27a', d: 'Charge is building. At 3 stacks it discharges into everyone adjacent.' },
  slippery: { n: 'Slippery', c: '#bfe3ff', d: 'Chance to lose your footing as you move.' },
  blinded: { n: 'Blinded', c: '#8a8a8a', d: '-25 to hit.' },
  corroded: { n: 'Corroded', c: '#a3b84a', d: 'Armour eaten away (-1 per stack). Repair at a lit forge or rest at a campfire.' },
  mired: { n: 'Mired', c: '#8a6a3a', d: 'Movement halved. Mud smothers flames.' },
  nightsight: { n: 'Nightsight', c: '#b48cff', d: 'Sees in the dark: darkness counts as dim, dim as lit.' },
};
