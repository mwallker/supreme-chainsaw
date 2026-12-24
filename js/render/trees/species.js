// What makes each species: its leaf, its colours by the season and the shapes it grows in. Plain data, taken from the owner's
// sheets in docs/trees. plan.js reads the shapes, painter.js the leaf and bark, and textures.js the colours.

/**
 * A leaf from its stalk (0) to its tip (1): `wide` is its width as a share of its length, `at` where it is widest, `teeth` on
 * each side and how `deep` they are, `long` its length as a share of the spray it is painted on.
 */
const leaves = {
  alder:{wide:.78, at:.46, point:.95, teeth:5, deep:.1, long:.48},
  birch:{wide:.76, at:.36, point:1.05, teeth:4, deep:.15, long:.41},
  elm:{wide:.7, at:.42, point:.95, teeth:3, deep:.26, long:.46},
  pine:{wide:.36, at:.4, point:1.1, teeth:3, deep:.34, long:.4},
};
/** Colours of leaves from their shade to the tips in the sun: [shade, mid, light, highlight]. `turned` is what some of them change to. */
const seasons = {
  alder:{
    spring:{title:'Spring', ramp:['#32502f','#64802f','#93a42c','#cbcb48']},
    summer:{title:'Summer', ramp:['#2a4a38','#47703a','#6d933c','#a2b848']},
    late:{title:'Late summer', ramp:['#3b4f2c','#66722c','#8f8f2e','#c2b23c'], turned:['#5e4c26','#93782a','#be982e','#dcb840'], share:.3},
    autumn:{title:'Autumn', ramp:['#6f4a28','#a97028','#dc992e','#f3c04c'], turned:['#5f5628','#93802c','#c6a232','#ecc651'], share:.35},
  },
  birch:{
    spring:{title:'Spring', ramp:['#3c5a30','#71892f','#a3ae30','#dbd450']},
    summer:{title:'Summer', ramp:['#2e543c','#4d7a3e','#759c3e','#b2c44c']},
    late:{title:'Late summer', ramp:['#43562d','#707a2d','#9c972f','#d0bf42'], turned:['#6b5526','#a3822a','#cea232','#e8c44a'], share:.35},
    autumn:{title:'Autumn', ramp:['#7a5426','#b07a28','#dc9b2e','#f5c250'], turned:['#6e602a','#a38c2e','#d0b03a','#efd260'], share:.3},
  },
  elm:{
    spring:{title:'Spring', ramp:['#2f4d30','#5f7c2d','#96a42a','#d2ce40']},
    summer:{title:'Summer', ramp:['#25463a','#426a3b','#688e38','#a4b83a']},
    late:{title:'Early autumn', ramp:['#48522a','#7c782a','#ae9a2c','#dabf3c'], turned:['#614824','#9c7228','#cb962e','#e6ba44'], share:.4},
    autumn:{title:'Autumn', ramp:['#64402a','#9c5e2a','#d4842c','#f6b244'], turned:['#574a28','#8e722c','#c69632','#ecbe50'], share:.25},
  },
  pine:{
    spring:{title:'Emerald', ramp:['#1f4030','#3e642e','#74902c','#bfc43a']},
    summer:{title:'Cool forest', ramp:['#23453f','#36604e','#4e8658','#7ab36c']},
    late:{title:'Sunlit', ramp:['#465426','#737526','#a79c26','#dfca34']},
    autumn:{title:'Autumnal', ramp:['#3f4a28','#66662c','#8f842a','#b99c30'], turned:['#65472a','#a06a28','#cc8430','#eca040'], share:.45},
  },
};
/** Plants at the foot of every tree, whatever the season. */
export const GROUND = ['#3c4f2a','#64762c','#8d9632','#b6b144'];

/**
 * The shapes of the sheets. Leafy trees are given by the layers of their crown: [height, pads, distance from the trunk, size of
 * the pads]; heights are shares of `high`, and the others are metres. `lean` is how far the top stands from the foot, `bend` how
 * crooked the trunk is, `thick` its radius, and `stems` how many there are. A pine is given by `tiers` of boughs from `from` up,
 * as `wide` as that, or by `plates`: layers in the same form, for a crown with gaps.
 */
const leafy = {
  tall:{title:'Tall and narrow', high:6.8, thick:.15, bend:.16, lean:.15, layers:[[.49,2,.72,.52],[.6,2,.78,.6],[.72,3,.68,.62],[.85,2,.42,.62],[.96,1,0,.6]]},
  broad:{title:'Broad and rounded', high:6, thick:.27, bend:.14, lean:.1, fork:.3, layers:[[.6,5,1.85,.74],[.74,4,1.35,.84],[.87,3,.8,.82],[.98,1,0,.76]]},
  leaning:{title:'Leaning', high:5.2, thick:.22, bend:.3, lean:2, fork:.34, layers:[[.56,2,1.2,.62],[.69,3,1.25,.78],[.83,4,1.05,.84],[.97,1,0,.82]]},
  multi:{title:'Many stems', high:6, thick:.15, bend:.14, lean:.1, stems:4, spread:1.05, layers:[[.56,4,1.6,.66],[.69,4,1.3,.76],[.83,3,.88,.78],[.96,2,.4,.72]]},
  open:{title:'Open and irregular', high:6.2, thick:.21, bend:.42, lean:.5, layers:[[.44,2,1.5,.58],[.6,3,1.5,.7],[.77,3,1.05,.76],[.95,2,.42,.74]]},
  aged:{title:'Twisted and aged', high:5.3, thick:.34, bend:.85, lean:.35, roots:1.5, fork:.34, layers:[[.56,2,1.6,.56],[.7,4,1.4,.76],[.86,3,.85,.8],[.98,1,0,.76]]},
  young:{title:'Compact and young', high:3.7, thick:.14, bend:.1, lean:.05, layers:[[.37,4,.85,.62],[.55,4,.85,.74],[.77,3,.5,.7],[.95,1,0,.64]]},
};
const evergreen = {
  tall:{title:'Tall and slender', high:7.2, thick:.17, bend:.06, lean:.05, from:.24, tiers:10, wide:1.6},
  broad:{title:'Broad and heavy', high:6.5, thick:.28, bend:.05, lean:.05, from:.27, tiers:7, wide:2.25, roots:1.2},
  leaning:{title:'Leaning in the wind', high:5.8, thick:.24, bend:.34, lean:1.7, from:.33, tiers:7, wide:1.9, blown:.45, roots:1.2},
  open:{title:'Open and sparse', high:7, thick:.17, bend:.12, lean:.15, from:.8, tiers:4, wide:.92, plates:[[.4,2,1.1,.74],[.54,3,1,.8],[.68,3,.78,.78]]},
  aged:{title:'Rugged and aged', high:5.8, thick:.36, bend:.8, lean:.3, from:.8, tiers:4, wide:1.15, roots:1.6, plates:[[.5,3,1.5,.86],[.66,4,1.2,.95]]},
  young:{title:'Young and compact', high:3.9, thick:.13, bend:.04, lean:.03, from:.18, tiers:7, wide:1.42},
};
const some = (from,ids) => Object.fromEntries(ids.map(id=>[id,from[id]]));
/** `fruit` is what hangs in the crown, and `droop` how far the pads hang down at the rim. */
export const species = {
  alder:{title:'Alder', leaf:leaves.alder, seasons:seasons.alder, shapes:some(leafy,['tall','multi','leaning','broad','open','young']), droop:.5, roots:.8, slim:.9, fruit:['catkin','cone']},
  birch:{title:'Birch', leaf:leaves.birch, seasons:seasons.birch, shapes:some(leafy,['tall','multi','leaning','broad','open','aged','young']), droop:.72, roots:.85, slim:.85, fruit:['catkin','catkin']},
  elm:{title:'Elm', leaf:leaves.elm, seasons:seasons.elm, shapes:some(leafy,['tall','broad','aged','multi','open','young']), droop:.42, roots:1.35, slim:1.15, fruit:['samara','samara']},
  pine:{title:'Pine', evergreen:true, leaf:leaves.pine, seasons:seasons.pine, shapes:evergreen, droop:.3, roots:1.1, slim:1, fruit:['pinecone','pinecone']},
};
