// What makes each species: its leaf, its colours by the season and the shapes it grows in. Plain data, taken from the owner's
// sheets in docs/trees. plan.js reads the shapes, painter.js the leaf and bark, and textures.js the colours.

/**
 * One half of a leaf, from its stalk (0) to its tip (1), as [across, along]. Each of its `lobes` is a curve [control, point, notch], and
 * `end` the control of the last curve to the tip. `long` is its length as a share of the spray it is painted on.
 */
const leaves = {
  alder:{lobes:[[.42,-.03,.5,.3,.42,.32],[.52,.42,.43,.58,.33,.57],[.35,.68,.25,.8,.17,.77]], end:[.1,.92], long:.38},
  birch:{lobes:[[.4,.0,.43,.27,.38,.29],[.44,.38,.4,.49,.34,.5],[.35,.6,.28,.7,.23,.7]], end:[.13,.86], long:.36},
  elm:{lobes:[[.3,-.02,.54,.4,.34,.39],[.42,.48,.41,.71,.22,.67]], end:[.2,.85], long:.42},
  pine:{lobes:[[.2,.0,.2,.42,.13,.46],[.17,.6,.12,.76,.06,.76]], end:[.04,.92], long:.29},
};
/**
 * Colours of leaves from their shade to the tips in the sun: [shade, mid, light, highlight]. `turned` is what some of them change to.
 * Summer is more olive than on the sheets, so that trees belong to the meadow of the style guide, but greener than late summer.
 */
const seasons = {
  alder:{
    spring:{title:'Spring', ramp:['#32502f','#64802f','#93a42c','#cbcb48']},
    summer:{title:'Summer', ramp:['#334530','#586a30','#83953b','#bcbd4b']},
    late:{title:'Late summer', ramp:['#3b4f2c','#66722c','#8f8f2e','#c2b23c'], turned:['#5e4c26','#93782a','#be982e','#dcb840'], share:.3},
    autumn:{title:'Autumn', ramp:['#6f4a28','#a97028','#dc992e','#f3c04c'], turned:['#5f5628','#93802c','#c6a232','#ecc651'], share:.35},
  },
  birch:{
    spring:{title:'Spring', ramp:['#3c5a30','#71892f','#a3ae30','#dbd450']},
    summer:{title:'Summer', ramp:['#384c32','#637334','#8f9f3e','#cbc951']},
    late:{title:'Late summer', ramp:['#43562d','#707a2d','#9c972f','#d0bf42'], turned:['#6b5526','#a3822a','#cea232','#e8c44a'], share:.35},
    autumn:{title:'Autumn', ramp:['#7a5426','#b07a28','#dc9b2e','#f5c250'], turned:['#6e602a','#a38c2e','#d0b03a','#efd260'], share:.3},
  },
  elm:{
    spring:{title:'Spring', ramp:['#2f4d30','#5f7c2d','#96a42a','#d2ce40']},
    summer:{title:'Summer', ramp:['#2f4633','#566a2f','#829239','#bebc46']},
    late:{title:'Early autumn', ramp:['#48522a','#7c782a','#ae9a2c','#dabf3c'], turned:['#614824','#9c7228','#cb962e','#e6ba44'], share:.4},
    autumn:{title:'Autumn', ramp:['#64402a','#9c5e2a','#d4842c','#f6b244'], turned:['#574a28','#8e722c','#c69632','#ecbe50'], share:.25},
  },
  pine:{
    spring:{title:'Emerald', ramp:['#27412f','#4a6330','#7d9134','#bfc146']},
    summer:{title:'Cool forest', ramp:['#253f38','#3a5843','#58794b','#8aa35c']},
    late:{title:'Sunlit', ramp:['#465426','#737526','#a79c26','#dfca34']},
    autumn:{title:'Autumnal', ramp:['#3f4a28','#66662c','#8f842a','#b99c30'], turned:['#65472a','#a06a28','#cc8430','#eca040'], share:.45},
  },
};
/** Plants and grass at the foot of every tree, whatever the season. They match the meadow of the showroom. */
export const GROUND = ['#2b2c15','#575324','#8a7832','#bd9c44'];

/**
 * The shapes of the sheets. Leafy trees are given by the layers of their crown: [height, pads, distance from the trunk, size of
 * the pads]; heights are shares of `high`, and the others are metres. `lean` is how far the top stands from the foot, `bend` how
 * crooked the trunk is, `thick` its radius, and `stems` how many there are. A pine is given by `tiers` of boughs from `from` up,
 * as `wide` as that, or by `plates`: layers in the same form, for a crown with gaps.
 */
const leafy = {
  tall:{title:'Tall and narrow', high:6.8, thick:.17, bend:.32, lean:.25, layers:[[.49,2,.72,.52],[.6,2,.78,.6],[.72,3,.68,.62],[.85,2,.42,.62],[.96,1,0,.6]]},
  broad:{title:'Broad and rounded', high:6, thick:.33, bend:.46, lean:.3, fork:.27, layers:[[.6,5,1.85,.74],[.74,4,1.35,.84],[.87,3,.8,.82],[.98,1,0,.76]]},
  leaning:{title:'Leaning', high:5.2, thick:.25, bend:.3, lean:2, fork:.36, layers:[[.56,2,1.2,.62],[.69,3,1.25,.78],[.83,4,1.05,.84],[.97,1,0,.82]]},
  multi:{title:'Many stems', high:6, thick:.2, bend:.24, lean:.1, stems:4, spread:1.05, layers:[[.56,4,1.6,.66],[.69,4,1.3,.76],[.83,3,.88,.78],[.96,2,.4,.72]]},
  open:{title:'Open and irregular', high:6.2, thick:.25, bend:.5, lean:.6, fork:.36, layers:[[.44,2,1.5,.58],[.6,3,1.5,.7],[.77,3,1.05,.76],[.95,2,.42,.74]]},
  aged:{title:'Twisted and aged', high:5.3, thick:.37, bend:.9, lean:.35, roots:1.4, fork:.36, layers:[[.56,2,1.6,.56],[.7,4,1.4,.76],[.86,3,.85,.8],[.98,1,0,.76]]},
  young:{title:'Compact and young', high:3.7, thick:.15, bend:.16, lean:.08, layers:[[.37,4,.85,.62],[.55,4,.85,.74],[.77,3,.5,.7],[.95,1,0,.64]]},
};
const evergreen = {
  tall:{title:'Tall and slender', high:7.2, thick:.17, bend:.06, lean:.05, from:.28, tiers:8, wide:1.6},
  broad:{title:'Broad and heavy', high:6.5, thick:.28, bend:.05, lean:.05, from:.36, tiers:6, wide:2.3, roots:1.2},
  leaning:{title:'Leaning in the wind', high:5.8, thick:.24, bend:.34, lean:1.7, from:.37, tiers:6, wide:1.9, blown:.45, roots:1.2},
  open:{title:'Open and sparse', high:7, thick:.17, bend:.12, lean:.15, from:.8, tiers:4, wide:.92, plates:[[.4,2,1.1,.74],[.54,3,1,.8],[.68,3,.78,.78]]},
  aged:{title:'Rugged and aged', high:5.8, thick:.36, bend:.8, lean:.3, from:.8, tiers:4, wide:1.15, roots:1.6, plates:[[.5,3,1.5,.86],[.66,4,1.2,.95]]},
  young:{title:'Young and compact', high:3.9, thick:.13, bend:.04, lean:.03, from:.23, tiers:6, wide:1.4},
};
const some = (from,ids) => Object.fromEntries(ids.map(id=>[id,from[id]]));
/** `fruit` is what hangs in the crown, and `droop` how far the pads hang down at the rim. */
export const species = {
  alder:{title:'Alder', leaf:leaves.alder, seasons:seasons.alder, shapes:some(leafy,['tall','multi','leaning','broad','open','young']), droop:.5, roots:.8, slim:.9, fruit:['catkin','cone']},
  birch:{title:'Birch', leaf:leaves.birch, seasons:seasons.birch, shapes:some(leafy,['tall','multi','leaning','broad','open','aged','young']), droop:.72, roots:.85, slim:.85, fruit:['catkin','catkin']},
  elm:{title:'Elm', leaf:leaves.elm, seasons:seasons.elm, shapes:some(leafy,['tall','broad','aged','multi','open','young']), droop:.42, roots:1.35, slim:1.15, fruit:['samara','samara']},
  pine:{title:'Pine', evergreen:true, leaf:leaves.pine, seasons:seasons.pine, shapes:evergreen, droop:.3, roots:1.1, slim:1, fruit:['pinecone','pinecone']},
};
