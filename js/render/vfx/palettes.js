// One palette for each biome: its ground, its grass and its trees. Change a biome here and everything that grows there changes
// together. Plain data without imports, so workers and tests can read it.
//
// Ramps run from the shade to the tips in the sun: [shade, mid, light, highlight]. `grass`, `foot`, `leaves` and `needles` are the
// colours seen on the screen by day, and so is `bark`: paint.js works out the paint for them. Colours of the `ground`, `rock`, `petals`
// and `dusting` are the paint itself, and are lit afterwards.

/**
 * - `ground` is a meadow when it has `turf`: worn `soil` below it, and `blades` that tint the painted grass. Other ground is `land`,
 *   `sand` with its `crest`, or `coal` under `dust`, each from dark to light.
 * - `grass` dyes tufts, herbs and reeds, and `foot` what grows at the foot of a tree.
 * - `leaves` and `needles` are the crowns in the biome's own `season`. Some leaves have changed to `turned`, as many as `share`. Species
 *   and other seasons differ from them by their usual distance, times `vary`.
 * - `rock` tints loose stones and cliffs. `cliff` is the rock of steep ground, from its `shade` to its `light` with patches of `vein`: how wide and
 *   high a `block` is in metres, how far their faces `tilt`, how much the layers (`bands`) differ, and [colour, amount] of what lies on a `ledge`.
 * - `bark` is [colour, how much of it covers the wood], and `dusting` what lies on top of leaves and wood, in the same form: snow, ash.
 * - `crown` is how much of its leaves a tree has kept: [leafy trees, pines]. Below 1 its bare branches show, and below .5 only loose
 *   sprays hang on, of leaves as large as `leaf`. `char` is how charred its wood is, and `moss` how much grows on its roots.
 */
export const palettes = {
  greenwood:{
    ground:{soil:['#66543f','#94795a'], turf:['#434a2a','#7d7c3e'], blades:['#a6d69a','#e9e795']},
    grass:['#2f3b20','#5a652d','#8d8e3f','#c6b85e'], foot:['#29321c','#505a29','#83843b','#bbab55'],
    leaves:['#2f4027','#53632d','#7d873b','#b4b055'], needles:['#293d2d','#425636','#677542','#9b9b56'],
    turned:['#4a4626','#746b2e','#9c8b39','#c4ad50'], share:.04, vary:.8, season:'summer',
    cliff:{shade:'#55505c', light:'#9c9082', vein:'#9b7f5b', ledge:['#7b8440',.85]},
    rock:'#ffffff', petals:'#ffffff', bark:['#7a6248',.0], dusting:['#ffffff',0], crown:[1,1], leaf:1, char:0, moss:1,
  },
  marsh:{
    ground:{land:['#34372c','#7a7b4c']},
    grass:['#232e20','#434f2b','#6c7038','#9c9650'], foot:['#20281b','#3d4628','#626436','#8c8649'],
    leaves:['#28382b','#445332','#6a713c','#989550'], needles:['#233630','#384d3a','#566745','#838756'],
    turned:['#46412a','#6b6234','#8d7e40','#ad9a54'], share:.12, vary:.55, season:'summer',
    cliff:{shade:'#5a5a64', light:'#a9a596', vein:'#8d8763', ledge:['#6f7540',.9]},
    rock:'#bdbcc7', petals:'#b5ce9e', bark:['#6a6858',.35], dusting:['#ffffff',0], crown:[.88,1], leaf:1, char:0, moss:1,
  },
  barrow:{
    ground:{land:['#7991ac','#e4e9e9']},
    grass:['#4a5a5c','#76857c','#a5aea0','#dfe4dc'], foot:['#445355','#6e7d76','#9da89c','#dde3dd'],
    leaves:['#3c4f55','#627672','#91a09a','#d8e0de'], needles:['#263f33','#3c5a42','#5f7a58','#a3b596'],
    turned:['#33463a','#50664a','#74855f','#b0b896'], share:.2, vary:.25, season:'summer',
    cliff:{shade:'#83868e', light:'#c6c5c5', vein:'#a9a6a8', ledge:['#f2f7fa',.95]},
    rock:'#bccae4', petals:'#adb8d0', bark:['#8a8d96',.45], dusting:['#e6ecf0',.9], crown:[0,1], leaf:1, char:0, moss:0,
  },
  ashlands:{
    ground:{coal:['#26222a','#453e3c'], dust:'#5c5553'},
    grass:['#2c2422','#4f4038','#77604e','#a38a70'], foot:['#2a2220','#4a3b34','#6d5748','#957c64'],
    leaves:['#35291b','#61492a','#8e6f3e','#bb9b5c'], needles:['#33281d','#594430','#80664a','#a88a62'],
    turned:['#33251d','#5b4030','#80603f','#a98358'], share:.45, vary:.06, season:'late',
    cliff:{shade:'#787080', light:'#b5aaa3', vein:'#a18374', block:[.42,1.9], tilt:.5, ledge:['#5c5553',.8]},
    rock:'#8e8390', petals:'#986548', bark:['#5a4a40',.6], dusting:['#5c5553',.5], crown:[.13,.1], leaf:.55, char:.42, moss:0,
  },
  dunes:{
    ground:{sand:['#7e5a44','#a67d5e'], crest:['#e5ae70','#fdda9d']},
    grass:['#5a452e','#836948','#ad9164','#d8bf90'], foot:['#55412b','#7c6343','#a5895e','#d0b788'],
    leaves:['#54432e','#7a6545','#a18962','#cbb489'], needles:['#4f4330','#716246','#958461','#bfad84'],
    turned:['#573c29','#80593a','#a67c55','#cda97c'], share:.5, vary:.08, season:'late',
    cliff:{shade:'#94796a', light:'#d9bd99', vein:'#cc9d72', block:[1.7,.42], tilt:.4, bands:.42, ledge:['#e5b57c',.8]},
    rock:'#ffddaa', petals:'#ffbc76', bark:['#d8c2a2',.75], dusting:['#e5ae70',.3], crown:[.22,.2], leaf:.75, char:0, moss:0,
  },
  city:{
    ground:{land:['#454030','#8d8658']},
    grass:['#343820','#5f6130','#8f8842','#c4ae62'], foot:['#2f321d','#56572b','#827a3b','#b49d57'],
    leaves:['#3a4329','#5f6334','#878446','#b8a95f'], needles:['#313e2e','#4a5537','#6e7044','#9b9459'],
    turned:['#50472b','#7d6e37','#a18b48','#c5ae62'], share:.07, vary:.7, season:'summer',
    cliff:{shade:'#55505c', light:'#a49a8a', vein:'#a3875f', ledge:['#7b8440',.6]},
    rock:'#eee7db', petals:'#d9cf96', bark:['#7a6248',0], dusting:['#ffffff',0], crown:[1,1], leaf:1, char:0, moss:.7,
  },
};

const parts = hex => [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
const hex = c => '#'+c.map(v=>Math.round(Math.max(0,Math.min(255,v))).toString(16).padStart(2,'0')).join('');
/**
 * The colours of a tree in a biome, as {ramp, turned, share}. `own` is its species as in trees/species.js, and `common` the species
 * that the ramp of the biome stands for. Without a palette a tree has the colours of its sheet.
 */
export function crownColours(own,season,palette,common = own) {
  const {ramp,turned,share=0} = own.seasons[season];
  if (!palette) return {ramp, turned:turned || ramp, share};
  const {vary} = palette, usual = common.seasons[palette.season].ramp;
  /** `base`, moved as far as `to` lies from `from`, times `vary`. */
  const moved = (base,to,from)=>base.map((c,i)=>{ const a = parts(to[i]), b = parts(from[i]); return hex(parts(c).map((v,k)=>v+(a[k]-b[k])*vary)); });
  const mine = moved(own.evergreen ? palette.needles : palette.leaves,ramp,usual), home = season===palette.season;
  // Needles do not turn yellow one by one, as leaves do, unless the whole tree dries out.
  if (own.evergreen && !turned && palette.leaf===1) return {ramp:mine, turned:mine, share:0};
  return {ramp:mine, turned:home || !turned ? palette.turned : moved(mine,turned,ramp), share:home ? palette.share : palette.share+(share-palette.share)*vary};
}
