// Bridges of rock over lava and void: what vfx/crossings.js adds to the paint of the cliffs.

/** Dust of the land lies on their ends. */
export const crossingDust = /* glsl */ `
        stone = mix(stone,crossingDust*(.85+.5*cloud.b+.12*rock.a),smoothstep(.55,.85,face.y)*(1.-smoothstep(.12,.52,at.y+.8*cloud.r+.5*wisp.g)));
        diffuseColor.rgb = max(stone,vec3(.004));`;

/** What flows below lights their lower side. */
export const crossingGlow = /* glsl */ `#include <aomap_fragment>
        float nearGlow = 1.-smoothstep(-.1,1.,cliffAt.y);
        totalEmissiveRadiance += crossingGlow*diffuseColor.rgb*nearGlow*nearGlow*(1.-smoothstep(-.7,.55,normalize(cliffUp).y));`;
