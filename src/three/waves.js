import * as THREE from "three";
import { seededRandom } from "./random";

const GRAVITY = 9.8;
const WIND = 0.6;

function pickWaves({ count, tile, shortest, steepness, spread, seed }) {
  const random = seededRandom(seed);
  const waves = [];
  for (let index = 0; index < count; index++) {
    const cycles = 3 * Math.pow(shortest / 3, (index + random()) / count);
    const turn = WIND + (random() + random() + random() - 1.5) * spread;
    const across = Math.round(Math.cos(turn) * cycles);
    const along = Math.round(Math.sin(turn) * cycles) || 1;
    const length = Math.hypot(across, along);
    const pull = (length * Math.PI * 2) / tile;
    waves.push({
      across,
      along,
      height:
        (steepness * Math.sqrt(2 / count) * (0.6 + random() * 0.8)) / pull,
      start: random() * Math.PI * 2,
      speed: Math.sqrt(GRAVITY * pull),
    });
  }
  return waves;
}

export function createWaves(options) {
  const { count, tile, size } = options;
  const waves = pickWaves(options);
  const list = waves.map(
    ({ across, along, height }) => new THREE.Vector4(across, along, height, 0),
  );
  const target = new THREE.WebGLRenderTarget(size, size, {
    type: THREE.HalfFloatType,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    generateMipmaps: true,
    anisotropy: 4,
    depthBuffer: false,
  });
  const material = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: { uWaves: { value: list } },
    vertexShader: `
      varying vec2 vSpot;

      void main() {
        vSpot = uv;
        gl_Position = vec4(position.xy, 0., 1.);
      }
    `,
    fragmentShader: `
      uniform vec4 uWaves[${count}];
      varying vec2 vSpot;

      const float TURN = 6.2831853;
      const float TILE = ${tile.toFixed(2)};
      const float SHARPNESS = .95;

      vec2 pushed(vec2 spot) {
        vec2 push = vec2(0.);
        for (int i = 0; i < ${count}; i++) {
          vec4 wave = uWaves[i];
          float phase = dot(wave.xy, spot) * TURN + wave.w;
          push -= normalize(wave.xy) * wave.z * sin(phase);
        }
        return push * SHARPNESS / TILE;
      }

      void main() {
        vec2 spot = vSpot - pushed(vSpot);

        float height = 0.;
        vec2 slope = vec2(0.);
        vec3 squeeze = vec3(0.);
        for (int i = 0; i < ${count}; i++) {
          vec4 wave = uWaves[i];
          float phase = dot(wave.xy, spot) * TURN + wave.w;
          vec2 pull = wave.xy * TURN / TILE;
          vec2 way = normalize(wave.xy);
          float crest = cos(phase) * wave.z;
          height += crest;
          slope -= pull * wave.z * sin(phase);
          squeeze += vec3(way.x * pull.x, way.y * pull.y, way.x * pull.y) * crest;
        }
        squeeze *= SHARPNESS;
        float a = 1. - squeeze.x;
        float d = 1. - squeeze.y;
        float b = -squeeze.z;
        float area = max(a * d - b * b, .25);
        slope = vec2(d * slope.x - b * slope.y, a * slope.y - b * slope.x) / area;
        gl_FragColor = vec4(slope, height, dot(slope, slope));
      }
    `,
  });
  const scene = new THREE.Scene();
  const camera = new THREE.Camera();
  const page = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  page.frustumCulled = false;
  scene.add(page);

  return {
    picture: target.texture,
    move(renderer, time) {
      waves.forEach(({ start, speed }, index) => {
        list[index].w = (start - speed * time) % (Math.PI * 2);
      });
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
    },
    dispose() {
      target.dispose();
      material.dispose();
      page.geometry.dispose();
    },
  };
}
