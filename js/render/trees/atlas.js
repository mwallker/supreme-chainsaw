// Where every painted piece lies on the sheet of a species, in pixels. All species share this layout. The first row of the
// sheet is v = 0. Pieces of leaves hang from the middle of their upper edge; herbs and tufts of grass stand on their lower one.
import { TREE_REGION } from '../enums.js';

export const WIDE = 2048, HIGH = 1024;
const MARGIN = 8; // clear around leaves, repeated around bark, so that mipmaps do not mix two pieces

const third = 1024/3;
export const BARK = {long:2.8, round:1.36}; // metres of a trunk that its bark covers, up and round
/** What the pieces of a species are, by the kind of its leaves. */
export const layout = {bark:{x:1024+MARGIN, y:0, w:512-2*MARGIN, h:HIGH}, mass:{x:1536, y:0, w:512, h:256}};
for (let i=0;i<8;i++) layout[TREE_REGION.SPRAY+i] = {x:(i%3)*third+MARGIN, y:Math.floor(i/3)*third+MARGIN, w:third-2*MARGIN, h:third-2*MARGIN};
for (let i=0;i<4;i++) layout[TREE_REGION.LEAF+i] = {x:(2+(i%2)/2)*third+4, y:(2+(i>>1)/2)*third+4, w:third/2-8, h:third/2-8}; // in the place of a ninth spray
for (let i=0;i<8;i++) layout[TREE_REGION.BOUGH+i] = {x:(i%4)*256+MARGIN, y:(i>>2)*256+MARGIN, w:256-2*MARGIN, h:256-2*MARGIN}; // one for each of bough.js
for (let i=0;i<4;i++) layout[TREE_REGION.NEEDLES+i] = {x:MARGIN, y:512+i*128+MARGIN, w:1024-2*MARGIN, h:128-2*MARGIN, flat:true}; // these lie on their side, with their root at the left
for (let i=0;i<2;i++) layout[TREE_REGION.HERB+i] = {x:1536+i*256+MARGIN, y:256+MARGIN, w:256-2*MARGIN, h:256-2*MARGIN};
layout.stone = {x:1536+MARGIN, y:768+MARGIN, w:192-2*MARGIN, h:256-2*MARGIN};
for (let i=0;i<2;i++) layout[TREE_REGION.TUFT+i] = {x:1728+i*160+MARGIN, y:768+MARGIN, w:160-2*MARGIN, h:256-2*MARGIN};
for (let i=0;i<4;i++) layout[TREE_REGION.FRUIT+i] = {x:1536+i*128+MARGIN, y:512+MARGIN, w:128-2*MARGIN, h:256-2*MARGIN};
export const SPRAYS = 6, LOOSE = 2, LEAVES = 4, TWIGS = 4; // full sprays, then loose ones for the rim
/** A single leaf on its piece: where its stalk is, and how long it is there. */
export const LEAF_TOP = .1, LEAF_LONG = .82;

/** Texture coordinates in a piece: `u` to the right and `v` down, 0 to 1. */
export const at = (id,u,v) => { const {x,y,w,h,flat} = layout[id]; return flat ? [(x+v*w)/WIDE,(y+u*h)/HIGH] : [(x+u*w)/WIDE,(y+v*h)/HIGH]; };
