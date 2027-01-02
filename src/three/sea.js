import * as THREE from "three";
import { createWaves } from "./waves";

const SEA_START = -1;
const SEA_LENGTH = 99;
const ROUGH_TILE = 83;
const LONG_TILE = 37;
const WIDE_TILE = 19;
const FINE_TILE = 4.3;

function createSurface(columns, rows) {
  const surface = new THREE.PlaneGeometry(2, 1, columns, rows);
  const points = surface.attributes.position;
  for (let index = 0; index < points.count; index++) {
    const depth = Math.pow(points.getY(index) + 0.5, 1.9) * SEA_LENGTH;
    const width = 4 + depth * 1.3;
    points.setXYZ(index, points.getX(index) * width, 0, SEA_START - depth);
  }
  return surface;
}

export function createSea(small) {
  const size = small ? 96 : 128;
  const long = createWaves({
    count: 9,
    tile: LONG_TILE,
    shortest: 9,
    steepness: 0.12,
    spread: 1.3,
    seed: 4021,
    size: 128,
  });
  const wide = createWaves({
    count: 16,
    tile: WIDE_TILE,
    shortest: 18,
    steepness: 0.17,
    spread: 1.5,
    seed: 71,
    size,
  });
  const fine = createWaves({
    count: 16,
    tile: FINE_TILE,
    shortest: 26,
    steepness: 0.13,
    spread: 1.5,
    seed: 1309,
    size,
  });
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uLong: { value: long.picture },
      uWide: { value: wide.picture },
      uFine: { value: fine.picture },
      uLight: { value: 0 },
      uExposure: { value: 1.9 },
      uMoon: { value: new THREE.Vector4() },
      uAside: { value: 0 },
    },
    vertexShader: `
      uniform sampler2D uLong, uWide;
      varying vec3 vPlace;

      void main() {
        vec3 place = (modelMatrix * vec4(position, 1.)).xyz;
        float near = 1. - smoothstep(12., 45., -position.z);
        float far = smoothstep(18., 60., -position.z);
        float chop = textureLod(uWide, place.xz / ${WIDE_TILE.toFixed(2)}, 2.).z;
        float swell = textureLod(uLong, place.xz / ${LONG_TILE.toFixed(2)}, 0.).z;
        float rough = textureLod(uLong, place.zx / ${ROUGH_TILE.toFixed(2)}, 0.).z;
        place.y += chop * near + swell;
        place.y += rough * far * ${((ROUGH_TILE / LONG_TILE) * 1.6).toFixed(2)};
        vPlace = place;
        gl_Position = projectionMatrix * viewMatrix * vec4(place, 1.);
      }
    `,
    fragmentShader: `
      uniform sampler2D uLong, uWide, uFine;
      uniform float uLight, uExposure, uAside;
      uniform vec4 uMoon;
      varying vec3 vPlace;

      const mat2 TILT = mat2(.921, .389, -.389, .921);

      void main() {
        vec2 spot = vPlace.xz;
        vec3 view = cameraPosition - vPlace;
        float away = length(view);
        view /= away;

        vec4 wide = texture2D(uWide, spot / ${WIDE_TILE.toFixed(2)});
        vec4 fine = texture2D(uFine, TILT * spot / ${FINE_TILE.toFixed(2)});
        vec2 swell = texture2D(uLong, spot / ${LONG_TILE.toFixed(2)}).xy;
        vec2 rough = texture2D(uLong, spot.yx / ${ROUGH_TILE.toFixed(2)}).yx;
        vec2 tiny = texture2D(uFine, spot.yx / 1.37 + .21).yx;
        float gust = textureLod(uWide, spot.yx / 170. + .61, 1.).z;
        gust = clamp(1. + gust * 5., .55, 1.45);

        vec2 slope = wide.xy + swell + rough * smoothstep(18., 60., away) * 1.3;
        slope += fine.xy * TILT * gust;
        slope += tiny * (1. - smoothstep(5., 20., away)) * .55 * gust;
        float blurred = max(wide.w - dot(wide.xy, wide.xy), 0.)
          + max(fine.w - dot(fine.xy, fine.xy), 0.) * gust * gust;

        vec3 up = normalize(vec3(-slope.x, 1., -slope.y));
        float facing = max(dot(up, view), 0.);
        vec3 bounce = reflect(-view, up);
        bounce.y = abs(bounce.y);

        float mirror = .04 + .96 * pow(1. - facing, 3.5);
        float apart = length(bounce - uMoon.xyz);
        float soft = .06 + sqrt(blurred) * .6;
        float disc = 1. - smoothstep(uMoon.w - soft, uMoon.w + soft, apart);
        float halo = exp(-max(apart - uMoon.w, 0.) * 7.) * .16;
        float sky = exp(-bounce.y * 5.) * mix(.12, .2, uAside);

        float bearing = atan(-view.x, view.z) / uMoon.w;
        float path = exp(-pow(bearing / 1.5, 2.));
        disc *= mix(.25, 1., path);
        halo *= mix(.4, 1., path);

        float glow = (disc + halo + sky) * mirror * uExposure;
        float red = pow(1. - exp(-glow), 1.2);
        gl_FragColor = vec4(vec3(red, red * red * .03, red * .05) * uLight, 1.);
      }
    `,
  });
  const surface = small ? createSurface(90, 90) : createSurface(170, 130);
  const sea = new THREE.Mesh(surface, material);
  sea.frustumCulled = false;

  return {
    sea,
    moveWaves(renderer, time) {
      for (const waves of [long, wide, fine]) waves.move(renderer, time);
    },
    disposeWaves() {
      for (const waves of [long, wide, fine]) waves.dispose();
    },
  };
}
