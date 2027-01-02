import * as THREE from "three";
import outline from "./bird.json";
import { seededRandom } from "./random";

const { degToRad, smoothstep } = THREE.MathUtils;

const SHOULDER = new THREE.Vector3(0.42, 0.3, 0.1);
const BACKWARD = new THREE.Vector3(-0.93, -0.32, 0).normalize();
const UPPER_ARM = 0.9;
const FOREARM = 1.15;
const HAND = 0.8;
const SECONDARIES = 11;
const PRIMARIES = 9;
const FEATHERS = SECONDARIES + PRIMARIES;
const FEATHER_STEPS = 9;
const COVERT_DEPTHS = [1.05, 1, 0.82, 0.3];
const WEB = [0, 0.3, 0.6];

const WINGBEAT = [
  { at: 0.0, arm: 56, reach: -14, hand: 62, sweep: -40, fold: 0.25, open: 0.6 },
  { at: 0.14, arm: 38, reach: -5, hand: 54, sweep: -22, fold: 0.06, open: 0.2 },
  { at: 0.3, arm: 6, reach: 6, hand: 17, sweep: 0, fold: 0, open: 0.05 },
  { at: 0.45, arm: -22, reach: 16, hand: -24, sweep: 20, fold: 0, open: 0.12 },
  { at: 0.58, arm: -34, reach: 21, hand: -50, sweep: 32, fold: 0.1, open: 0.5 },
  { at: 0.7, arm: -8, reach: 14, hand: -60, sweep: 2, fold: 0.45, open: 1 },
  { at: 0.82, arm: 28, reach: 0, hand: -16, sweep: -42, fold: 0.62, open: 0.95 },
  { at: 0.92, arm: 50, reach: -10, hand: 38, sweep: -54, fold: 0.48, open: 0.8 },
];

const speckShader = `
  float speck(vec2 p) {
    return fract(sin(dot(floor(p), vec2(41.7, 289.3))) * 43758.5);
  }
`;

const featherShader = `
  uniform float uGlow;
  varying vec2 vVane;
  ${speckShader}

  void main() {
    float barbs = speck(vec2(vVane.y * 34. + abs(vVane.x) * 9., vVane.x * 2.));
    float quill = exp(-vVane.x * vVane.x * 45.);
    float thin = vVane.y * vVane.y * (.35 + barbs * .65) * (1. - quill * .8);
    float red = (.012 + thin * .1) * uGlow;
    gl_FragColor = vec4(red, 0., red * .06, 1.);
  }
`;

const bodyShader = `
  uniform float uGlow;
  varying vec2 vSpot;
  ${speckShader}

  float soft(vec2 p) {
    vec2 f = fract(p);
    f = f * f * (3. - 2. * f);
    return mix(
      mix(speck(p), speck(p + vec2(1., 0.)), f.x),
      mix(speck(p + vec2(0., 1.)), speck(p + 1.), f.x),
      f.y
    );
  }

  void main() {
    vec2 along = vec2(
      dot(vSpot, vec2(.93, .36)),
      dot(vSpot, vec2(-.36, .93))
    );
    float streaks = soft(vec2(along.x * 2.2 + along.y * 1.5, along.y * 11.));
    float layers = soft(vec2(along.x * 4.5 - along.y * 3., along.y * 4. + 7.));
    float plumage = smoothstep(.45, .95, streaks * .65 + layers * .45);
    plumage *= 1. - smoothstep(1.9, 2.6, vSpot.x);
    float red = (.012 + plumage * .1) * uGlow;
    gl_FragColor = vec4(red, 0., red * .06, 1.);
  }
`;

function poseAt(phase) {
  const count = WINGBEAT.length;
  let index = count - 1;
  while (WINGBEAT[index].at > phase) index--;
  const key = (offset) => WINGBEAT[(index + offset + count) % count];
  const end = index === count - 1 ? 1 : key(1).at;
  const t = (phase - key(0).at) / (end - key(0).at);
  const pose = {};
  for (const name of ["arm", "reach", "hand", "sweep", "fold", "open"]) {
    const [a, b, c, d] = [-1, 0, 1, 2].map((offset) => key(offset)[name]);
    const cubic = 3 * (b - c) + d - a;
    const square = 2 * a - 5 * b + 4 * c - d;
    pose[name] = b + 0.5 * t * (c - a + t * (square + t * cubic));
  }
  return pose;
}

function pointing(lift, reach, side) {
  const up = degToRad(lift);
  const ahead = degToRad(reach);
  return new THREE.Vector3(
    Math.sin(ahead),
    Math.cos(ahead) * Math.sin(up),
    Math.cos(ahead) * Math.cos(up) * side,
  );
}

function createWingShape() {
  const vanes = [];
  const faces = [];

  function addSheet(rows, columns, vane) {
    const first = vanes.length / 2;
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        vanes.push((column / (columns - 1)) * 2 - 1, vane ?? row / (rows - 1));
        if (row === rows - 1 || column === columns - 1) continue;
        const corner = first + row * columns + column;
        faces.push(corner, corner + 1, corner + columns);
        faces.push(corner + 1, corner + columns + 1, corner + columns);
      }
    }
  }

  for (let index = 0; index < FEATHERS; index++) addSheet(FEATHER_STEPS, 2);
  for (let index = 1; index < FEATHERS; index++) addSheet(WEB.length, 2, 0.25);
  addSheet(COVERT_DEPTHS.length, 3, 0.25);

  const points = new THREE.Float32BufferAttribute((vanes.length / 2) * 3, 3);
  points.setUsage(THREE.DynamicDrawUsage);
  const shape = new THREE.BufferGeometry();
  shape.setAttribute("position", points);
  shape.setAttribute("vane", new THREE.Float32BufferAttribute(vanes, 2));
  shape.setIndex(faces);
  return shape;
}

function createWing(side, glow) {
  const random = seededRandom(side > 0 ? 97 : 541);
  const feathers = Array.from({ length: FEATHERS }, () => ({
    length: 0.94 + random() * 0.12,
    edges: Array.from({ length: FEATHER_STEPS * 2 }, () => 0.8 + random() * 0.4),
  }));
  const shape = createWingShape();
  const points = shape.attributes.position;
  const wing = new THREE.Mesh(
    shape,
    new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: { uGlow: glow },
      vertexShader: `
        attribute vec2 vane;
        varying vec2 vVane;

        void main() {
          vVane = vane;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }
      `,
      fragmentShader: featherShader,
    }),
  );
  wing.frustumCulled = false;

  const shoulder = SHOULDER.clone();
  shoulder.z *= side;
  const root = new THREE.Vector3();
  const way = new THREE.Vector3();
  const across = new THREE.Vector3();
  const spot = new THREE.Vector3();
  let vertex = 0;

  function place(point) {
    points.setXYZ(vertex++, point.x, point.y, point.z);
  }

  function aimPrimary(share, { wrist, knuckle, palm, back, open }) {
    root.lerpVectors(wrist, knuckle, share);
    way.copy(back).multiplyScalar(1 - share * 0.93);
    way.addScaledVector(palm, 0.28 + share * 0.85).normalize();
    return {
      reach: 1.66 + Math.sin(share * 2.4) * 0.6,
      width: 0.2 - open * 0.075 - share * 0.035,
      flat: palm,
      finger: 0.35 + share * 0.3,
      bend: 0.16 + share * 0.3,
    };
  }

  function aimSecondary(share, bones) {
    const { elbow, wrist, upper, fore, palm, back, open } = bones;
    const along = share * (UPPER_ARM + FOREARM);
    if (along < UPPER_ARM) {
      root.lerpVectors(shoulder, elbow, along / UPPER_ARM);
    } else {
      root.lerpVectors(elbow, wrist, (along - UPPER_ARM) / FOREARM);
    }
    way.copy(back).addScaledVector(palm, share * 0.34).normalize();
    return {
      reach: 1.32 + share * 0.26,
      width: 0.19 - open * 0.035,
      flat: share < 0.45 ? upper : fore,
      finger: 0,
      bend: 0.1,
    };
  }

  function placeFeather({ length, edges }, index, bones) {
    const { reach, width, flat, finger, bend } =
      index < SECONDARIES
        ? aimSecondary(index / SECONDARIES, bones)
        : aimPrimary((index - SECONDARIES) / (PRIMARIES - 1), bones);
    across.copy(flat).addScaledVector(way, -flat.dot(way)).normalize();

    function followQuill(t) {
      spot.copy(root).addScaledVector(way, reach * length * t);
      spot.y += bones.flow * bend * t * t;
      return spot;
    }

    for (let step = 0; step < FEATHER_STEPS; step++) {
      const t = step / (FEATHER_STEPS - 1);
      const slim = 1 - finger * smoothstep(t, 0.5, 0.72);
      const taper = Math.min(1, 0.55 + t * 1.4) * Math.sqrt(1 - t ** 5) * slim;
      for (const edge of [0, 1]) {
        const ragged = t > 0.4 ? edges[step * 2 + edge] : 1;
        const aside = (edge * 2 - 1) * width * taper * ragged;
        place(followQuill(t).addScaledVector(across, aside));
      }
    }
    const webReach = Math.abs(index - SECONDARIES) < 4 ? 1.45 : 1;
    return WEB.map((t) => followQuill(t * webReach).clone());
  }

  function placeWeb(quills) {
    for (let index = 1; index < FEATHERS; index++) {
      for (let row = 0; row < WEB.length; row++) {
        place(quills[index - 1][row]);
        place(quills[index][row]);
      }
    }
  }

  function placeCoverts({ elbow, wrist, knuckle, palm, back }) {
    [shoulder, elbow, wrist, knuckle].forEach((joint, row) => {
      way.copy(back).addScaledVector(palm, row * 0.14).normalize();
      for (const share of [0, 0.5, 1]) {
        const depth = COVERT_DEPTHS[row] * share - 0.1;
        place(spot.copy(joint).addScaledVector(way, depth));
      }
    });
  }

  function pose(phase) {
    const { arm, reach, hand, sweep, fold, open } = poseAt(phase);
    const upper = pointing(arm, reach - fold * 62, side);
    const fore = pointing(arm * 0.8 + hand * 0.2, reach + fold * 58, side);
    const palm = pointing(hand, sweep, side);
    const elbow = shoulder.clone().addScaledVector(upper, UPPER_ARM);
    const wrist = elbow.clone().addScaledVector(fore, FOREARM);
    const knuckle = wrist.clone().addScaledVector(palm, HAND);
    const back = BACKWARD.clone();
    back.y -= 0.24 * Math.cos((phase - 0.8) * Math.PI * 2);
    back.normalize();
    const flow = Math.sin((phase - 0.02) * Math.PI * 2);
    const bones = { upper, fore, palm, elbow, wrist, knuckle, back, open, flow };

    vertex = 0;
    placeWeb(
      feathers.map((feather, index) => placeFeather(feather, index, bones)),
    );
    placeCoverts(bones);
    points.needsUpdate = true;
  }

  return { wing, pose };
}

function ruffle(points) {
  const random = seededRandom(313);
  const ragged = [];
  points.forEach(([x, y], index) => {
    const [nextX, nextY] = points[(index + 1) % points.length];
    const length = Math.hypot(nextX - x, nextY - y);
    ragged.push([x, y]);
    const softness = smoothstep(2.1 - x, 0, 1.2);
    const tufts = Math.floor(length / 0.13);
    for (let tuft = 1; tuft < tufts; tuft++) {
      const t = tuft / tufts;
      const size = softness * (0.03 + random() * 0.09);
      const baseX = x + (nextX - x) * t;
      const baseY = y + (nextY - y) * t;
      ragged.push([
        baseX - ((nextY - y) / length) * size * 0.5 - size * 1.5,
        baseY + ((nextX - x) / length) * size * 0.5 - size * 0.5,
      ]);
      ragged.push([baseX + 0.02, baseY]);
    }
  });
  return ragged;
}

function createBody(glow, sway) {
  const shape = new THREE.Shape(
    ruffle(outline.body).map(([x, y]) => new THREE.Vector2(x, y)),
  );
  const body = new THREE.Mesh(
    new THREE.ExtrudeGeometry(shape, { depth: 0.24, bevelEnabled: false }),
    new THREE.ShaderMaterial({
      uniforms: { uGlow: glow, uSway: sway },
      vertexShader: `
        uniform vec2 uSway;
        varying vec2 vSpot;

        void main() {
          vSpot = position.xy;
          vec3 place = position;
          float tail = max(-position.x - .7, 0.);
          float neck = smoothstep(.9, 2.2, position.x);
          place.y += tail * tail * uSway.x + neck * uSway.y;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(place, 1.);
        }
      `,
      fragmentShader: bodyShader,
    }),
  );
  body.position.z = -0.12;
  return body;
}

export function createBird() {
  const glow = { value: 1 };
  const sway = { value: new THREE.Vector2() };
  const bird = new THREE.Group();
  const near = createWing(1, glow);
  const far = createWing(-1, glow);
  bird.add(createBody(glow, sway), near.wing, far.wing);

  function flap(beats, light) {
    const phase = beats % 1;
    near.pose(phase);
    far.pose(phase);
    glow.value = light;
    const rise = -Math.cos((phase - 0.08) * Math.PI * 2);
    sway.value.set(Math.sin((phase - 0.2) * Math.PI * 2) * 0.035, -rise * 0.09);
    return rise;
  }

  return { bird, flap };
}
