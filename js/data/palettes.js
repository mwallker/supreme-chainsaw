// One palette for each biome: its ground, its grass and its trees. Change a biome here and everything that grows there changes
// together. Plain data, so workers and tests can read it.
//
// Ramps run from the shade to the tips in the sun: [shade, mid, light, highlight]. `grass`, `foot`, `leaves` and `needles` are the
// colours seen on the screen by day, and so is `bark`: paint.js works out the paint for them. Colours of the `ground`, `rock`, `petals`
// and `dusting` are the paint itself, and are lit afterwards.

import { SEASON } from './enums.js';

/**
 * - `ground` is a meadow when it has `turf`: worn `soil` below it, and `blades` that tint the painted grass. Other ground is `land`,
 *   `sand` with its `crest`, `coal` under `dust`, or dead `soil` that a `crust` of corruption eats into, each from dark to light.
 * - `patches` is how dark the darker swathes that are painted on the ground are, 1 without it. On grass and snow they would be taken for shade.
 * - `grass` dyes tufts, herbs and reeds, and `foot` what grows at the foot of a tree.
 * - `grasses` are the kinds that only this biome has, see grasses.js. The `leaf` of each is `grass`, dyed with [colour, how much], and as light
 *   as that, or as large a part of it as a third number says. Its `ear`, if it has one, runs from [shade, light].
 * - `leaves` and `needles` are the crowns in the biome's own `season`. Some leaves have changed to `turned`, as many as `share`. Species
 *   and other seasons differ from them by their usual distance, times `vary`.
 * - `bush` is the colour on the screen of the plain bushes of the campaign. Without it they keep a green of their own.
 * - `glow` is the light of what is corrupted: veins, crystals and the rift (see void.js), and also of the ears of its grasses, as far as `shine` says.
 * - `air` is the mood of the light: the colour of the `sky` and the distance, the `sun` and the light from above (`fill`) as [colour, how strong they
 *   still are], and how near the `haze` comes, as a part of the usual distance. Without it the light only follows the time of day and the weather.
 *   `deep` ground lies under solid rock: neither the time of day nor the weather reaches it.
 * - `grade` corrects the colours of the finished picture (paint-filter.js): a tint for its `shade` and one for its `light` as [colour, how much], how
 *   full its `colour` is and how strong the `contrast`, both 1 for as it was. Without it the picture stays as it was drawn.
 * - `cave` is what only caverns have: the `stone` of what the water has built, from shade to light, the `gems` that shine, and the light that falls in
 *   through the ceiling (`beam`). How far the sun reaches elsewhere is `gloom`.
 *   `drip` is dripstone, from shade to light, and `lime` what water left on it.
 * - `rock` tints loose stones and cliffs. `cliff` is the rock of steep ground, from its `shade` to its `light` with patches of `vein`: how wide and
 *   high a `block` is in metres, how far their faces `tilt`, how much the layers (`bands`) differ, and [colour, amount] of what lies on a `ledge`.
 * - `bark` is [colour, how much of it covers the wood], and `dusting` what lies on top of leaves and wood, in the same form: snow, ash.
 * - `crown` is how much of its leaves a tree has kept: [leafy trees, pines]. Below 1 its bare branches show, and below .5 only loose
 *   sprays hang on, of leaves as large as `leaf`. `char` is how charred its wood is, and `moss` how much grows on its roots.
 */
export const palettes = {
  greenwood:{
    ground:{soil:['#66543f','#94795a'], turf:['#434a2a','#7d7c3e'], blades:['#a6d69a','#e9e795']}, patches:.4,
    grass:['#2f3b20','#5a652d','#8d8e3f','#c6b85e'], foot:['#29321c','#505a29','#83843b','#bbab55'],
    grasses:{
      timothy:{leaf:['#6f8436',.35], ear:['#6c6a3c','#dcd09a']}, quaking:{leaf:['#8a8a45',.3], ear:['#6b4a37','#d8b184']},
      fescue:{leaf:['#6d9284',.6]}, cocksfoot:{leaf:['#5d7a45',.4], ear:['#6b6440','#d6cb98']},
    },
    leaves:['#2f4027','#53632d','#7d873b','#b4b055'], needles:['#293d2d','#425636','#677542','#9b9b56'],
    turned:['#4a4626','#746b2e','#9c8b39','#c4ad50'], share:.04, vary:.8, season:SEASON.SUMMER,
    cliff:{shade:'#55505c', light:'#9c9082', vein:'#9b7f5b', ledge:['#7b8440',.85]},
    rock:'#ffffff', petals:'#ffffff', bark:['#7a6248',.0], dusting:['#ffffff',0], crown:[1,1], leaf:1, char:0, moss:1,
    grade:{shade:['#6a6c8c',.25], light:['#ffecc4',.2], colour:1.04, contrast:1},
  },
  marsh:{
    ground:{land:['#34372c','#7a7b4c']}, patches:.4,
    grass:['#232e20','#434f2b','#6c7038','#9c9650'], foot:['#20281b','#3d4628','#626436','#8c8649'],
    grasses:{
      cattail:{leaf:['#6f8048',.4], ear:['#2c1a10','#8a5a34']}, reed:{leaf:['#8c8a4e',.45], ear:['#4c3a30','#b59a7a']},
      sedge:{leaf:['#97923e',.55], ear:['#2f2519','#7d6440']}, rush:{leaf:['#3f6a50',.55], ear:['#4a3420','#a07a4a']},
    },
    leaves:['#28382b','#445332','#6a713c','#989550'], needles:['#233630','#384d3a','#566745','#838756'],
    turned:['#46412a','#6b6234','#8d7e40','#ad9a54'], share:.12, vary:.55, season:SEASON.SUMMER,
    cliff:{shade:'#5a5a64', light:'#a9a596', vein:'#8d8763', ledge:['#6f7540',.9]},
    rock:'#bdbcc7', petals:'#b5ce9e', bark:['#6a6858',.35], dusting:['#ffffff',0], crown:[.88,1], leaf:1, char:0, moss:1,
  },
  barrow:{
    ground:{land:['#7991ac','#e4e9e9']}, patches:.4,
    grass:['#524a4c','#857a74','#b3a899','#e8e3da'], foot:['#4b4446','#7c716c','#aa9f92','#e3ddd4'],
    grasses:{
      cottongrass:{leaf:['#a5805a',.6], ear:['#aab3b8','#f8f7f0']}, snowtussock:{leaf:['#b08a5a',.7,.85], ear:['#b4c4d2','#f6fafc']},
      matgrass:{leaf:['#a5836c',.7], ear:['#4e4640','#a59888']}, hairgrass:{leaf:['#85808f',.6,.85], ear:['#54505f','#b9b6c4']},
    },
    leaves:['#3c4f55','#627672','#91a09a','#d8e0de'], needles:['#263f33','#3c5a42','#5f7a58','#a3b596'],
    bush:'#7f9176',
    turned:['#33463a','#50664a','#74855f','#b0b896'], share:.2, vary:.25, season:SEASON.SUMMER,
    cliff:{shade:'#83868e', light:'#c6c5c5', vein:'#a9a6a8', ledge:['#f2f7fa',.95]},
    rock:'#bccae4', petals:'#adb8d0', bark:['#8a8d96',.45], dusting:['#e6ecf0',.9], crown:[0,1], leaf:1, char:0, moss:0,
    grade:{shade:['#587092',.35], light:['#dfebf7',.5], colour:.85, contrast:1.02},
  },
  ashlands:{
    ground:{coal:['#26222a','#453e3c'], dust:'#5c5553'},
    grass:['#2c2422','#4f4038','#77604e','#a38a70'], foot:['#2a2220','#4a3b34','#6d5748','#957c64'],
    grasses:{
      stubble:{leaf:['#4a4244',.8,.5]}, wiregrass:{leaf:['#96603c',.7]},
      smokegrass:{leaf:['#857c74',.6], ear:['#6a625e','#d2c8be']}, bloodgrass:{leaf:['#9a3d30',.85,.8]},
    },
    leaves:['#35291b','#61492a','#8e6f3e','#bb9b5c'], needles:['#33281d','#594430','#80664a','#a88a62'],
    bush:'#777a55',
    turned:['#33251d','#5b4030','#80603f','#a98358'], share:.45, vary:.06, season:SEASON.LATE,
    cliff:{shade:'#787080', light:'#b5aaa3', vein:'#a18374', block:[.42,1.9], tilt:.5, ledge:['#5c5553',.8], fire:[5.5,1.5,.30]},
    rock:'#8e8390', petals:'#986548', bark:['#5a4a40',.6], dusting:['#5c5553',.5], crown:[.13,.1], leaf:.55, char:.42, moss:0,
  },
  dunes:{
    ground:{sand:['#7e5a44','#a67d5e'], crest:['#e5ae70','#fdda9d']},
    grass:['#64452c','#956c45','#c09562','#e6c690'], foot:['#5e412a','#8d6641','#b68d5d','#ddbd88'],
    grasses:{
      marram:{leaf:['#c98d50',.8], ear:['#8c6238','#eccb94']}, feathergrass:{leaf:['#c98c50',.6], ear:['#b09c7a','#fbf3dc']},
      spinifex:{leaf:['#bd8a3c',.7]}, lymegrass:{leaf:['#b4907c',.85], ear:['#94704a','#ecd2a0']},
    },
    leaves:['#54432e','#7a6545','#a18962','#cbb489'], needles:['#4f4330','#716246','#958461','#bfad84'],
    bush:'#97965a',
    turned:['#573c29','#80593a','#a67c55','#cda97c'], share:.5, vary:.08, season:SEASON.LATE,
    cliff:{shade:'#94796a', light:'#d9bd99', vein:'#cc9d72', block:[1.7,.42], tilt:.4, bands:.42, ledge:['#e5b57c',.8]},
    rock:'#ffddaa', petals:'#ffbc76', bark:['#d8c2a2',.75], dusting:['#e5ae70',.3], crown:[.22,.2], leaf:.75, char:0, moss:0,
  },
  void:{
    ground:{soil:['#332e38','#736977'], crust:['#140d1a','#3a2747']},
    grass:['#2c1a33','#573762','#8a5f98','#c39ad0'], foot:['#27182e','#4c3056','#7a5487','#b08abd'],
    grasses:{
      grasper:{leaf:['#7a2f86',.85]}, nightbarb:{leaf:['#a05a9a',.7,1.05]},
      gloombell:{leaf:['#6a4590',.6,.85], ear:['#5b2ba8','#d9b4ff']}, wraithgrass:{leaf:['#83739a',.7], ear:['#6d5a96','#cfc2ea']},
    },
    leaves:['#231a30','#43305a','#6b4c8c','#a184c4'], needles:['#201a2c','#3b2f4e','#5d4b78','#8f7bb0'],
    bush:'#57466c',
    turned:['#2c1636','#552a66','#87469c','#bd82cc'], share:.35, vary:.05, season:SEASON.LATE,
    cliff:{shade:'#5f4a50', light:'#ab8f90', vein:'#80588a', block:[.5,1.7], tilt:.72, ledge:['#241a33',.75], fire:[3.0,1.1,4.6]},
    rock:'#9299cc', petals:'#a98ad0', bark:['#2f2838',.8], dusting:['#2d1f42',.45], crown:[.05,.06], leaf:.5, char:.6, moss:0,
    glow:'#9c38ff', shine:.5,
    air:{sky:'#1c1329', sun:['#d2c6ff',.82], fill:['#8f7cd0',1.25], haze:.8},
    grade:{shade:['#6e4650',.3], light:['#e2dcd6',.5], colour:.68, contrast:1},
  },
  caverns:{
    ground:{silt:['#62574b','#94836e'], damp:['#565252','#9a948c']},
    grass:['#2b3230','#4b5650','#768279','#a9b3a6'], foot:['#262c2b','#434d48','#69746c','#98a295'],
    grasses:{},
    leaves:['#26302f','#42524c','#6b7c70','#a0ae9c'], needles:['#202b2c','#374842','#5a6d60','#8c9d8a'],
    bush:'#6f7d72',
    turned:['#33302c','#575049','#857a6b','#b5a994'], share:.4, vary:.08, season:SEASON.LATE,
    cliff:{shade:'#4b505e', light:'#a19c98', vein:'#8c7565', block:[1.15,1.25], tilt:.6, bands:.2, ledge:['#6d6a68',.35]},
    rock:'#c6cbd8', petals:'#b9c4c6', bark:['#5c5a58',.6], dusting:['#8f8a84',.2], crown:[.1,.08], leaf:.5, char:.1, moss:0,
    cave:{stone:['#4a4648','#cbb9a2'], gems:['#43868f','#855a8c','#b07c40'], drip:['#514b4e','#b5a796'], lime:'#e6dac4', beam:'#fff0d6', gloom:.07},
    air:{sky:'#05070b', sun:['#ffecd0',1.1], fill:['#a9b0c4',.42], haze:1.1, deep:true},
  },
  city:{
    ground:{land:['#454030','#8d8658']},
    grass:['#343820','#5f6130','#8f8842','#c4ae62'], foot:['#2f321d','#56572b','#827a3b','#b49d57'],
    grasses:{
      wallbarley:{leaf:['#7f8a44',.4], ear:['#7a7338','#e2d596']}, ryegrass:{leaf:['#5c7c3c',.45], ear:['#6d7a3c','#c9ca84']},
      crabgrass:{leaf:['#7c6a48',.45], ear:['#6e4348','#c08a88']}, meadowgrass:{leaf:['#6f8f45',.5], ear:['#7d8458','#d6d3a6']},
    },
    leaves:['#3a4329','#5f6334','#878446','#b8a95f'], needles:['#313e2e','#4a5537','#6e7044','#9b9459'],
    turned:['#50472b','#7d6e37','#a18b48','#c5ae62'], share:.07, vary:.7, season:SEASON.SUMMER,
    cliff:{shade:'#55505c', light:'#a49a8a', vein:'#a3875f', ledge:['#7b8440',.6]},
    rock:'#eee7db', petals:'#d9cf96', bark:['#7a6248',0], dusting:['#ffffff',0], crown:[1,1], leaf:1, char:0, moss:.7,
  },
};

const parts = hex => [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
const hex = c => '#'+c.map(v=>Math.round(Math.max(0,Math.min(255,v))).toString(16).padStart(2,'0')).join('');
const mix = (a,b,t) => a.map((v,i)=>v+(b[i]-v)*t), light = c => .3*c[0]+.59*c[1]+.11*c[2];
/** The ramps of a kind of grass that only one biome has, as {leaf, ear}. `ear` is null if it has none. */
export function grassColours({grass,grasses},id) {
  const {leaf:[dye,share,lit = 1],ear} = grasses[id], to = parts(dye);
  return {leaf:grass.map(c=>{ const own = parts(c); return hex(mix(own,to.map(v=>v*light(own)/light(to)),share).map(v=>v*lit)); }),
    ear:ear ? [0,.33,.67,1].map(t=>hex(mix(...ear.map(parts),t))) : null};
}
/**
 * The colours of a tree in a biome, as {ramp, turned, share}. `own` is its species as in blueprints/tree-species.js, and `common` the species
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
