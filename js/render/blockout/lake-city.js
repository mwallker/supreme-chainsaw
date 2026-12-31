// A blockout of a vista: four travellers on a cliff look over a lake at a white city. Only basic shapes in flat colors, to settle where things stand.
//
// Everything is placed by where it is in the reference picture (1672 × 941 pixels) and how far away it is, in metres; `spot` turns that into a
// place in the world. The camera stands EYE metres above the lake and looks along -z, its horizon at HORIZON.
import * as THREE from 'three';
import { mulberry32 } from '../../rng.js';
import { METRES } from '../../data/scale.js';
import { named } from '../named.js';

export const PICTURE = {width: 1672, height: 941};
/** The row of the horizon, the distance of the picture plane in pixels (a view 40° high), and the eye above the lake in metres. */
const HORIZON = 385, FOCAL = 1293, EYE = 30;
const SKY = 0x6fb1ea, HAZE = 0xb9d8ef;
const C = {
  water: 0x3f8fb5, stone: 0xe9e6df, shade: 0xcfd0d2, roof: 0x7d8fb8, gate: 0x5673a8, leaf: 0x6f9a3e, dark: 0x4a7436, cypress: 0x35603a,
  grass: 0x7da043, rock: 0xa09d92, bark: 0x5b4632, far: 0x7fa3a0, cloud: 0xffffff, wood: 0x7a5536, cloth: 0xf0e2c0, skin: 0xd9a884,
  steel: 0xaab4c0, blue: 0x2c44a0, fur: 0x6b5138, ginger: 0xb4562a, green: 0x3f6b35, robe: 0x4a443f, gold: 0xd59a35, blond: 0xeadcae, iris: 0xd9dcf8, night: 0x26345c,
};

/** Metres that `px` pixels of the picture cover at a distance. */
const span = (px, away) => px*away/FOCAL;
/** The place seen at a pixel of the picture, `away` metres off. */
const spot = (px, py, away) => new THREE.Vector3(span(px-PICTURE.width/2, away), EYE+span(HORIZON-py, away), -away);
/** How far off the lake is at a row of the picture. */
const lakeAt = py => EYE*FOCAL/(py-HORIZON);

const SHAPES = {
  box: () => new THREE.BoxGeometry(1, 1, 1),
  disc: () => new THREE.CylinderGeometry(.5, .5, 1, 64),
  tube: () => new THREE.CylinderGeometry(.5, .5, 1, 16),
  cone: () => new THREE.ConeGeometry(.5, 1, 12),
  roof: () => new THREE.ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI/4), // a pyramid on a square of 1 × 1
  hill: () => new THREE.CylinderGeometry(.42, .5, 1, 32),
  ball: () => new THREE.SphereGeometry(.5, 12, 8),
  arch: () => new THREE.TorusGeometry(.5, .07, 6, 12, Math.PI),
};

/** Collects shapes in metres, and makes one mesh of each kind. */
class Blocks {
  /** @type {Record<string, {matrix: THREE.Matrix4, color: THREE.Color}[]>} */
  kinds = Object.fromEntries(Object.keys(SHAPES).map(kind => [kind, []]));
  /** A shape around its middle. `turn` holds the angles about x, y and z. */
  add(kind, color, at, size, turn = [0, 0, 0]) {
    const matrix = new THREE.Matrix4().compose(at, new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(...size));
    this.kinds[kind].push({matrix, color: new THREE.Color(color)});
  }
  /** A shape that stands on `at`. */
  stand(kind, color, at, size, turn) { this.add(kind, color, at.clone().setY(at.y+size[1]/2), size, turn); }
  /** A rod from one place to another. */
  rod(color, a, b, thick, kind = 'tube') {
    const along = b.clone().sub(a), matrix = new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(.5),
      new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.clone().normalize()), new THREE.Vector3(thick, along.length(), thick));
    this.kinds[kind].push({matrix, color: new THREE.Color(color)});
  }
  meshes(material) {
    return Object.entries(this.kinds).filter(([, list]) => list.length).map(([kind, list]) => {
      const mesh = new THREE.InstancedMesh(SHAPES[kind](), material, list.length);
      list.forEach(({matrix, color}, i) => { mesh.setMatrixAt(i, matrix); mesh.setColorAt(i, color); });
      mesh.name = named('Blockout', kind);
      mesh.computeBoundingSphere();
      return mesh;
    });
  }
}

function tree(b, foot, height, wide, color, random) {
  b.stand('tube', C.bark, foot, [height*.07, height*.6, height*.07]);
  for (let i = 0; i < 4; i++) {
    const a = i*1.7+random()*2, out = i ? wide*.24 : 0;
    b.add('ball', color, foot.clone().add(new THREE.Vector3(Math.cos(a)*out, height*(i ? .55+random()*.2 : .72), Math.sin(a)*out)), [wide*.7, height*.52, wide*.7]);
  }
}

function backdrop(b, random) {
  // The far shore, on both sides of the city.
  for (let x = -900; x < 2600; x += 90) b.add('ball', C.far, spot(x, 399, 2600), [span(190, 2600), span(34+random()*8, 2600), 160]);
  // Clouds: middle and width in the picture.
  for (const [x, y, wide] of [[490, 245, 230], [340, 305, 170], [1000, 115, 280], [700, 25, 200], [1500, 150, 190], [1640, 250, 190], [660, 130, 110], [1010, 242, 130],
    [1480, 45, 130], [710, 215, 120], [510, 125, 120], [200, 280, 150], [1640, 125, 110]])
    for (let i = 0; i < 6; i++) {
      const t = (i+.5)/6-.5, tall = wide*(.34-Math.abs(t)*.42)*(.8+random()*.4);
      b.add('ball', C.cloud, spot(x+t*wide*.85, y-tall*.25, 3200), [span(wide*.32, 3200), span(tall, 3200), 150]);
    }
  for (const [x, y, wide] of [[797, 115, 48], [710, 167, 20], [1026, 196, 24]]) for (const side of [-1, 1])
    b.add('box', C.night, spot(x+side*wide*.22, y-wide*.1, 60), [span(wide*.5, 60), .12, .7], [0, side*.35, side*.45]);
}

/** The low quay around the city, and the height of each of its three levels, which are all equal. In metres. */
const QUAY = 4, LEVEL = 31;
/** Left and right end in the picture, height of the top above the lake, color of the wall: the quay, the lower town, the upper town, the hill of the cathedral. */
const STEPS = [[590, 1645, QUAY, C.shade], [632, 1510, QUAY+LEVEL, C.stone], [805, 1435, QUAY+2*LEVEL, C.stone], [1030, 1390, QUAY+3*LEVEL, C.stone]];
/** The road of the bridge, and the tip of the great spire, in metres above the lake. */
const ROAD = 24, SPIRE = 190;
const CITY = 620; // how far off the middle of the city is

function city(b, random) {
  const steps = STEPS.map(([left, right, top, color]) => {
    const middle = spot((left+right)/2, HORIZON, CITY);
    return {wide: 2*CITY*Math.sin(Math.atan((right-left)/2/FOCAL)), color, x: middle.x, z: middle.z, top}; // a round step, seen from left to right
  });
  /** How far off the near edge of a step is at a column of the picture. */
  const edge = (step, px) => {
    const k = (px-PICTURE.width/2)/FOCAL, a = k*k+1, half = k*step.x-step.z, c = step.x**2+step.z**2-(step.wide/2)**2;
    return (half-Math.sqrt(Math.max(0, half*half-a*c)))/a;
  };
  /** A place on a step, `share` of the way from its middle to its edge. */
  const on = (step, angle, share) => new THREE.Vector3(step.x+Math.sin(angle)*step.wide/2*share, step.top, step.z+Math.cos(angle)*step.wide/2*share);
  steps.forEach((step, n) => {
    const low = n ? steps[n-1].top : -4, next = steps[n+1];
    b.stand('disc', step.color, new THREE.Vector3(step.x, low, step.z), [step.wide, step.top-low, step.wide]);
    b.stand('disc', C.grass, new THREE.Vector3(step.x, step.top, step.z), [step.wide*.97, .4, step.wide*.97]);
    const inside = angle => { // where the next step begins, as a share of this one; they are not around the same middle
      for (let s = 1; s > 0; s -= .03) {
        const p = on(step, angle, s);
        if (((p.x-next.x)/next.wide*2)**2+((p.z-next.z)/next.wide*2)**2 < 1) return s;
      }
      return 0;
    };
    // Rows from the edge inwards. The houses get higher towards the back, so that every row shows from below. The cathedral keeps the middle of the top.
    for (const [row, share] of (!n ? [.5] : next ? [.88, .6, .3] : [.88]).entries()) {
      const count = Math.round(step.wide*(1-row*.15)/(n ? 10 : 22));
      for (let i = 0; i < count; i++) {
        const angle = (i+random()*.4+row*.5)/count*Math.PI*2, from = next ? inside(angle) : 0, at = on(step, angle, from+(1-from)*share), pick = random();
        if ((1-from)*step.wide < 12) continue;
        if (pick < .22) tree(b, at, 10+random()*5+row*4, 11+random()*4, random() < .5 ? C.leaf : C.dark, random);
        else if (pick < .34) b.stand('cone', C.cypress, at, [4, 15+random()*7+row*4, 4]);
        else if (n) {
          const w = 8+random()*4, h = 6+random()*3+row*6, turn = [0, (random()-.5)*.5, 0];
          b.stand('box', C.stone, at, [w, h, 8], turn);
          b.stand('roof', C.roof, at.clone().setY(at.y+h), [w*1.1, 6, 9], turn);
        }
      }
    }
    if (n) for (let i = 0; i < 14; i++) { // towers along the edge
      const at = on(step, (i+.5)/14*Math.PI*2, .99).setY(low);
      b.stand('box', C.stone, at, [8, step.top-low+4, 8]);
    }
  });

  // Single towers that shape the outline: middle, top of the spire and width in the picture, and the step they stand on.
  for (const [x, top, wide, n] of [[650, 312, 13, 1], [742, 300, 10, 1], [826, 215, 14, 2], [925, 232, 11, 2], [1048, 122, 14, 3], [1128, 140, 11, 3], [1372, 138, 13, 3], [1418, 222, 12, 2], [1492, 302, 13, 1], [1618, 395, 12, 0]]) {
    const step = steps[n], away = edge(step, x)+5, foot = spot(x, 0, away).setY(step.top), tall = spot(x, top, away).y-foot.y, w = span(wide, away);
    b.stand('box', C.stone, foot, [w, tall*.62, w]);
    b.stand('cone', C.shade, foot.clone().setY(foot.y+tall*.62), [w, tall*.38, w]);
  }

  // The gate in the town wall, and awnings on the quay before it.
  const gateAway = edge(steps[1], 1182)-3, gate = spot(1182, 0, gateAway).setY(steps[0].top);
  b.stand('box', C.stone, gate, [span(110, gateAway), LEVEL+4, 12]);
  b.stand('box', C.gate, gate.clone().setZ(gate.z+4), [span(32, gateAway), 13, 6]);
  b.add('ball', C.gate, gate.clone().add(new THREE.Vector3(0, 13, 4)), [span(32, gateAway), 11, 6]);
  for (const [x, y, wide] of [[838, 480, 44], [1130, 480, 40], [1268, 480, 60], [1372, 480, 70]]) {
    const away = edge(steps[0], x)-4, at = spot(x, y, away).setY(0);
    b.stand('box', C.shade, at.clone().setZ(at.z-24), [span(wide*1.7, away), 4, 62]);
    b.stand('roof', C.cloth, at.clone().setY(5), [span(wide, away), 4, 9]);
  }

  // The cathedral: nave, front, the great spire with its pinnacles, and the ray above it.
  const top = steps.at(-1), away = CITY-10, base = x => spot(x, 0, away).setY(top.top), up = y => (262-y)/(262-100)*(SPIRE-top.top), w = px => span(px, away);
  b.stand('box', C.stone, base(1262), [w(92), up(236), 34]);
  b.stand('box', C.stone, base(1205), [w(70), up(236), 22]);
  b.stand('box', C.stone, base(1325), [w(60), up(275), 24]);
  b.stand('box', C.stone, base(1260), [w(40), up(186), 22]);
  b.stand('cone', C.shade, base(1260).setY(top.top+up(186)), [w(38), up(100)-up(186), w(38)]);
  b.stand('box', C.gate, base(1274).setZ(base(0).z+18), [w(20), up(255), 4]);
  for (const [x, y] of [[1168, 198], [1230, 172], [1291, 176], [1308, 230], [1212, 208]]) {
    const at = base(x).setZ(base(0).z+18);
    b.stand('box', C.stone, at, [w(9), up(y)*.72, w(9)]);
    b.stand('cone', C.shade, at.clone().setY(at.y+up(y)*.72), [w(10), up(y)*.28, w(10)]);
  }

  // The sailing boat, and small ones at the quays.
  const boat = spot(1425, 493, lakeAt(493)).setY(0), px = span(1, -boat.z);
  b.stand('box', C.wood, boat, [52*px, 7*px, 5]);
  b.stand('tube', C.wood, boat, [1, 56*px, 1]);
  b.stand('roof', C.cloth, boat.clone().add(new THREE.Vector3(9*px, 9*px, 0)), [22*px, 44*px, 1]);
  b.stand('roof', C.cloth, boat.clone().add(new THREE.Vector3(-10*px, 9*px, 0)), [16*px, 34*px, 1]);
  for (const [x, y] of [[880, 492], [962, 496], [1200, 500]]) b.stand('box', C.wood, spot(x, y, lakeAt(y)).setY(0), [18, 2, 4]);
}

function bridge(b, random) {
  // Straight and level, from the wood on the near shore to the wall of the lower town, with eight equal arches.
  const from = new THREE.Vector3(-207, 0, -301), to = new THREE.Vector3(-70, 0, -546), count = 8;
  const way = to.clone().sub(from), long = way.length()/count, turn = [0, Math.atan2(-way.z, way.x), 0], pier = 8, thick = 2, broad = 18; // metres across the road
  const side = new THREE.Vector3(-way.z, 0, way.x).normalize();
  b.add('box', C.stone, from.clone().add(to).multiplyScalar(.5).setY(ROAD-1.5), [way.length()+4, 3, broad], turn);
  for (let i = 0; i <= count; i++) {
    const foot = from.clone().addScaledVector(way, i/count).setY(-3);
    b.stand('box', C.stone, foot, [pier, ROAD+3, broad-1], turn);
    b.stand('box', C.shade, foot, [pier+3, 5.5, broad+2], turn);
    if (i < 5) for (const s of [-1, 1]) b.add('ball', C.leaf, foot.clone().addScaledVector(side, s*broad/2).setY(ROAD-3), [9, 9, 3], turn);
    if (i === count) break;
    const wide = long-pier+thick; // the ends of the arch go into the piers
    b.add('arch', C.shade, from.clone().addScaledVector(way, (i+.5)/count).setY(ROAD-3-wide*.57), [wide, wide, (broad-1.6)/.14], turn);
  }
  b.stand('box', C.stone, to.clone().setY(QUAY), [16, LEVEL+4, broad+8], turn); // the gate that it leads to
  b.add('box', C.gate, to.clone().addScaledVector(way, -8.2/way.length()).setY(ROAD+4.5), [1, 9, broad*.6], turn);
  b.add('ball', C.grass, from.clone().setY(LAND-3), [78, (ROAD-LAND+2)*2, 74]); // the rise on the shore where it begins
  // Islets: middle, waterline and width in the picture, and the trees on them.
  for (const [x, y, wide, trees, tall] of [[565, 528, 185, 4, 48], [735, 518, 132, 3, 30], [565, 660, 200, 5, 36], [700, 638, 160, 4, 24], [793, 627, 44, 1, 12], [682, 470, 60, 2, 42]]) {
    const away = lakeAt(y), w = span(wide, away), at = spot(x, y, away).setY(0);
    b.add('ball', C.rock, at, [w, span(26, away), w*.45]);
    b.add('ball', C.grass, at.clone().setY(span(5, away)), [w*.85, span(24, away), w*.36]);
    for (let i = 0; i < trees; i++) tree(b, at.clone().add(new THREE.Vector3(((i+.5)/trees-.5)*w*.65, span(8, away), (random()-.5)*w*.12)), span(tall*(.7+random()*.4), away), span(tall*1.1, away), i%2 ? C.leaf : C.dark, random);
  }
}

/** Height of the near shore above the lake, and its outline from above (x, z) in metres. It is one piece, from the bridge to the cliff of the viewer. */
const LAND = 5;
const SHORE = [[-900, -470], [-420, -420], [-260, -375], [-185, -345], [-155, -310], [-132, -270], [-95, -232], [-88, -205], [-60, -186], [-49, -169], [-56, -154], [-54, -139], [-76, -124],
  [-92, -100], [-72, -66], [-30, -40], [22, -34], [46, 0], [60, 70], [-900, 90]];

function shoreShape() {
  const line = new THREE.CatmullRomCurve3(SHORE.map(([x, z]) => new THREE.Vector3(x, -z, 0)), true, 'centripetal').getPoints(90);
  const shape = new THREE.Shape(line.slice(0, -1).map(p => new THREE.Vector2(p.x, p.y)));
  return new THREE.ExtrudeGeometry(shape, {depth: 2, bevelThickness: LAND-2, bevelSize: 3, bevelOffset: -3, bevelSegments: 1}).rotateX(-Math.PI/2);
}

function leftShore(b, random) {
  // The wood on it: foot and top in the picture, distance.
  for (const [x, foot, top, away] of [[-60, 560, 300, 175], [20, 570, 335, 165], [85, 560, 345, 180], [130, 565, 440, 175], [180, 575, 470, 170], [235, 585, 495, 165], [290, 590, 505, 160],
    [215, 555, 465, 195], [40, 620, 480, 145], [100, 630, 520, 140], [-30, 640, 470, 135], [160, 630, 560, 145], [60, 670, 590, 125], [-10, 680, 580, 118]]) {
    const at = spot(x, foot, away), h = span(foot-top, away);
    if (at.y < LAND+1) at.y = LAND-.3;
    else b.add('ball', C.grass, at.clone().setY(LAND-.5), [30, (at.y-LAND+.8)*2, 24]);
    tree(b, at, h, h*.75, x%4 ? C.dark : C.leaf, random);
  }
  for (const [x, y, wide] of [[172, 660, 65], [205, 672, 30], [335, 596, 45], [385, 612, 70], [430, 616, 40], [265, 640, 60], [458, 616, 24]]) {
    const away = lakeAt(y+8);
    b.add('ball', C.rock, spot(x, y, away), [span(wide, away), span(wide*.5, away), span(wide*.7, away)]);
  }
}

const GROUND = EYE-2.55;

function foreground(b, random) {
  // The cliff that the travellers and the viewer stand on.
  b.add('hill', C.grass, new THREE.Vector3(1, GROUND/2-1.5, 1.2), [23.5, GROUND+3, 23.5]);
  // Stones: middle, width and height in the picture, distance.
  for (const [x, y, wide, tall, away] of [[865, 850, 240, 100, 6.4], [925, 905, 170, 75, 5.4], [1110, 858, 130, 50, 6.4], [1300, 830, 180, 38, 7], [1240, 915, 190, 60, 5], [1490, 835, 190, 85, 6.2],
    [1625, 715, 190, 160, 7], [1390, 905, 150, 45, 5.2], [1350, 798, 90, 20, 8]])
    b.add('ball', C.rock, spot(x, y, away), [span(wide, away), span(tall, away), span(wide*.7, away)]);
  // The big tree on the left stands outside the picture; its branches hang in.
  const away = 9, at = (x, y, off = 0) => spot(x, y, away+off), trunk = at(-230, 330);
  b.rod(C.bark, trunk.clone().setY(GROUND-3), at(-170, -150), .55);
  for (const [a, z, thick] of [[at(-200, 200), at(130, 72), .2], [at(130, 72), at(330, 62), .1], [at(-200, 200), at(60, -40), .22], [at(-215, 330), at(150, 262), .15], [at(-220, 420), at(110, 285), .12], [at(20, 225), at(255, 200), .06]]) b.rod(C.bark, a, z, thick);
  for (const [x, y, wide] of [[20, 10, 190], [130, 30, 170], [230, 50, 170], [330, 65, 130], [400, 62, 80], [150, 105, 130], [245, 125, 90], [60, 90, 150], [20, 225, 170], [110, 235, 130], [170, 290, 100], [60, 305, 130], [205, 322, 50], [0, 130, 120], [255, 200, 70]])
    b.add('ball', random() < .5 ? C.leaf : C.dark, at(x, y, random()-.5), [span(wide, away), span(wide*.5, away), span(wide*.7, away)]);
  // Irises: the middle of the flower and its width in the picture. All are equally large, so the width gives the distance.
  for (const [x, y, wide] of [[140, 830, 185], [60, 712, 105], [575, 738, 100], [600, 845, 130], [357, 842, 88], [420, 875, 70], [710, 872, 66], [492, 822, 64], [190, 762, 62], [262, 790, 48], [1632, 752, 98], [1592, 832, 135], [1550, 885, 44]]) {
    const near = .28*FOCAL/wide, head = spot(x, y, near);
    b.rod(C.dark, head.clone().setY(head.y-1.7), head, .018);
    b.add('ball', C.gold, head, [.05, .07, .05]);
    for (let i = 0; i < 6; i++) { // three petals up, three hanging
      const a = i*Math.PI/3+.3, falls = i%2;
      b.add('ball', C.iris, head.clone().add(new THREE.Vector3(Math.cos(a)*.075, falls ? -.03 : .06, Math.sin(a)*.075)), [.13, .04, .08], [0, -a, falls ? -.6 : 1]);
    }
    for (let i = 0; i < 5; i++) {
      const a = i*1.3+x, root = head.clone().add(new THREE.Vector3(0, -1.5, 0));
      b.rod(C.leaf, root, root.clone().add(new THREE.Vector3(Math.cos(a)*.35, 1.1+random()*.3, Math.sin(a)*.2)), .035, 'cone');
    }
  }
  // White flowers in the bank between them, and grass.
  for (let i = 0; i < 90; i++) {
    const x = 180+random()*620, near = 5+random()*3.4, foot = spot(x, 0, near).setY(GROUND-.05), h = .25+random()*.5;
    b.rod(C.leaf, foot, foot.clone().setY(foot.y+h), .02);
    b.add('ball', C.cloud, foot.clone().setY(foot.y+h), [.09, .07, .09]);
  }
  for (let i = 0; i < 420; i++) {
    const right = i%4 === 0, x = right ? 780+random()*900 : -60+random()*830, near = 3.4+random()*5.4, foot = spot(x, 0, near).setY(GROUND-.1), h = right ? .12+random()*.16 : .3+random()*.4;
    b.stand('cone', random() < .5 ? C.leaf : C.dark, foot, [.09, h, .09], [(random()-.5)*.5, 0, (random()-.5)*.5]);
  }
}

/** A traveller seen from behind: the middle, crown and soles in the picture, height in metres, breadth of the body. */
function person(b, {x, crown, soles, tall, broad, body, legs, hair}) {
  const away = tall*FOCAL/(soles-crown), foot = spot(x, soles, away), at = (dx, up, dz = 0) => foot.clone().add(new THREE.Vector3(dx*tall, up*tall, dz*tall));
  for (const side of [-1, 1]) {
    b.rod(legs, at(side*broad*.22, 0), at(side*broad*.2, .5), broad*tall*.34);
    b.rod(body, at(side*broad*.5, .8), at(side*broad*.62, .45), broad*tall*.26);
    b.add('ball', C.skin, at(side*broad*.62, .43), [.09, .1, .09]);
  }
  b.add('tube', body, at(0, .62), [broad*tall, tall*.4, broad*tall*.65]);
  b.add('ball', body, at(0, .8), [broad*tall*1.15, tall*.12, broad*tall*.7]);
  const head = Math.max(.24, tall*.14);
  b.add('ball', hair, foot.clone().setY(foot.y+tall-head/2), [head*.9, head, head]);
  if (foot.y > GROUND+.05) b.stand('hill', C.rock, foot.clone().setY(GROUND-.1), [broad*tall*2, foot.y-GROUND+.1, .8]); // a stone to stand on
  return at;
}

function travellers(b) {
  const knight = person(b, {x: 1018, crown: 485, soles: 818, tall: 1.9, broad: .25, body: C.steel, legs: C.steel, hair: C.blond});
  b.rod(C.blond, knight(-.01, .9, .06), knight(-.07, .64, .13), .1);
  // The cloak blows to the left: strips from the shoulders to the hem.
  for (let i = 0; i < 6; i++) b.rod(C.blue, knight(-.07+i*.024, .8, .1), knight(-.62+i*.115, .47-i*.082, .16), .24, 'tube');
  b.rod(C.steel, knight(.1, .5, .13), knight(-.04, .06, .17), .06, 'box');
  b.add('box', C.gold, knight(.105, .52, .13), [.24, .04, .05], [0, 0, -.3]);

  const dwarf = person(b, {x: 1170, crown: 538, soles: 828, tall: 1.4, broad: .42, body: C.fur, legs: C.bark, hair: C.ginger});
  b.add('ball', C.ginger, dwarf(0, .84, .06), [.3, .34, .28]);
  b.add('ball', C.fur, dwarf(0, .76), [.76, .24, .5]);
  b.add('tube', C.fur, dwarf(0, .4), [.66, .32, .46]);
  b.rod(C.wood, dwarf(-.12, .45, .2), dwarf(.2, .9, .2), .05);
  b.add('box', C.steel, dwarf(.22, .82, .2), [.32, .24, .05], [0, 0, -.6]);

  const ranger = person(b, {x: 1326, crown: 525, soles: 795, tall: 1.7, broad: .22, body: C.green, legs: C.bark, hair: C.night});
  b.add('ball', C.night, ranger(0, .84, .05), [.27, .36, .2]);
  for (let i = 0; i < 4; i++) b.rod(C.green, ranger(-.06+i*.05, .8, .07), ranger(-.12+i*.16, .1-i*.01, .1), .26);
  b.rod(C.wood, ranger(.11, .55, .13), ranger(.2, .8, .13), .15);
  for (const dx of [.21, .24, .27]) b.rod(C.cloth, ranger(.16, .7, .13), ranger(dx, .9, .13), .025);
  b.rod(C.bark, ranger(.12, .62, .12), ranger(.22, .92, .12), .035);
  b.rod(C.bark, ranger(.22, .92, .12), ranger(.2, 1.12, .12), .03);

  const mage = person(b, {x: 1467, crown: 500, soles: 768, tall: 1.75, broad: .24, body: C.robe, legs: C.robe, hair: C.bark});
  b.stand('hill', C.robe, mage(0, 0), [.78, 1.2, .55]);
  b.add('ball', C.gold, mage(0, .82), [.5, .2, .4]);
  for (let i = 0; i < 3; i++) b.rod(C.gold, mage(.04, .8-i*.03, .1), mage(.5, .37+i*.05, .14), .17);
  b.rod(C.bark, mage(.17, 0, -.06), mage(.17, .95, -.06), .045);
  b.add('arch', C.gold, mage(.17, 1.02, -.06), [.22, .3, .3]);
  b.add('arch', C.gold, mage(.17, 1.02, -.06), [.22, .3, .3], [0, 0, Math.PI]);
  b.add('ball', 0x4fb4f5, mage(.17, 1.02, -.06), [.11, .2, .11]);
}

/** Builds the vista in a group measured in units of the world. `dispose` frees it. */
export function createLakeCity() {
  const group = new THREE.Group(), random = mulberry32(7), b = new Blocks();
  for (const part of [backdrop, city, bridge, leftShore, foreground, travellers]) part(b, random);
  const solid = new THREE.MeshLambertMaterial({flatShading: true}), glow = new THREE.MeshBasicMaterial({color: 0xffe9a0, fog: false});
  const lake = new THREE.Mesh(new THREE.CircleGeometry(9000, 48).rotateX(-Math.PI/2), new THREE.MeshLambertMaterial({color: C.water}));
  lake.position.set(0, 0, -CITY); // a corner of it right under the eye is torn apart by some graphics cards
  lake.name = named('Blockout', 'lake');
  const grass = new THREE.MeshLambertMaterial({color: C.grass, flatShading: true}), rock = new THREE.MeshLambertMaterial({color: C.rock, flatShading: true});
  const shore = new THREE.Mesh(shoreShape(), [grass, rock]);
  shore.name = named('Blockout', 'shore');
  const tip = spot(1260, 0, CITY-10).setY(SPIRE), ray = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 500, 8), glow), star = new THREE.Mesh(new THREE.SphereGeometry(3, 12, 8), glow);
  ray.position.copy(tip).setY(tip.y+250);
  star.position.copy(tip);
  ray.name = star.name = named('Blockout', 'ray');
  group.add(...b.meshes(solid), lake, shore, ray, star);
  group.scale.setScalar(1/METRES);
  const meshes = /** @type {THREE.Mesh[]} */ (group.children), materials = [solid, glow, grass, rock, /** @type {THREE.Material} */ (lake.material)];
  return {
    group,
    wireframe(on) { for (const m of materials) /** @type {any} */ (m).wireframe = on; },
    dispose() {
      for (const m of meshes) { m.geometry.dispose(); if (m instanceof THREE.InstancedMesh) m.dispose(); }
      for (const m of materials) m.dispose();
    },
  };
}

/** Sky, haze and sun of the picture. */
export function lightLakeCity(scene) {
  scene.background = new THREE.Color(SKY);
  scene.fog = new THREE.Fog(HAZE, 200/METRES, 6500/METRES);
  const sun = new THREE.DirectionalLight(0xfff3dc, 2.4);
  sun.position.set(-.6, 1, .8);
  scene.add(sun, new THREE.HemisphereLight(0xd8ebff, 0x7f8a70, 1.7));
}

/** Where the viewer of the picture stands, and what they look at when the camera is turned. */
export const EYE_AT = new THREE.Vector3(0, EYE/METRES, 0);
export const CITY_AT = spot(1120, 420, CITY).divideScalar(METRES);

/** Shows the whole picture in a window of any shape. The horizon is moved by shifting the view, so that uprights stay upright. */
export function framePicture(camera, width, height) {
  const scale = Math.min(width/PICTURE.width, height/PICTURE.height);
  camera.aspect = width/height;
  camera.fov = THREE.MathUtils.radToDeg(2*Math.atan(height/2/(FOCAL*scale)));
  camera.setViewOffset(width, height, 0, (PICTURE.height/2-HORIZON)*scale, width, height);
}
