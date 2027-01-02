import * as THREE from "three";

export const MOON_DISTANCE = 100;
const PICTURE_REACH = 1.299;

export function createMoon(surface) {
  const material = new THREE.ShaderMaterial({
    depthWrite: false,
    uniforms: {
      uSurface: { value: surface },
      uLight: { value: 0 },
      uGlow: { value: 1 },
    },
    vertexShader: `
      varying vec2 vPoint;

      void main() {
        vPoint = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: `
      uniform sampler2D uSurface;
      uniform float uLight, uGlow;
      varying vec2 vPoint;

      void main() {
        vec2 spot = vec2(vPoint.x, abs(vPoint.y)) / ${PICTURE_REACH};
        vec3 color = texture2D(uSurface, vec2(spot.x * .5 + .5, spot.y)).rgb;
        color *= mix(1., uGlow, smoothstep(1., 1.06, length(vPoint)));
        gl_FragColor = vec4(color * uLight, 1.);
      }
    `,
  });
  const moon = new THREE.Mesh(
    new THREE.PlaneGeometry(PICTURE_REACH * 2, PICTURE_REACH * 2),
    material,
  );
  moon.renderOrder = -1;
  return moon;
}
