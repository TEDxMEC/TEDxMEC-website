import { gsap } from "gsap";
import * as THREE from "three";
import moonSurface from "@/assets/moon-surface.webp";
import { createBird } from "./bird";
import { createMoon, MOON_DISTANCE } from "./moon";
import { createSea } from "./sea";

const HORIZON = 0.668;
const LENS = 40;
const EYE_HEIGHT = 1.7;
const BIRD_DISTANCE = 70;
const WINGBEATS = 1.3;
const SLOW_FRAME = 1 / 45;
const FRAMES_TO_CHECK = 40;

export async function createCinematic({ host, titles, onFailure }) {
  const surface = await new THREE.TextureLoader().loadAsync(
    moonSurface.src,
  );
  const small =
    window.innerWidth < 768 || (navigator.hardwareConcurrency || 4) <= 4;
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: "low-power",
  });
  let sharpness = Math.min(window.devicePixelRatio, 1.5);
  renderer.setPixelRatio(sharpness);
  renderer.setClearColor(0x000000);
  renderer.domElement.className = "block size-full";
  host.append(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(LENS, 1, 0.1, 400);
  const moon = createMoon(surface);
  const { sea, moveWaves, disposeWaves } = createSea(small);
  const { bird, flap } = createBird();
  scene.add(moon, sea, bird);

  const film = {
    light: 0,
    horizon: -0.03,
    south: 30,
    west: 26,
    heading: Math.PI / 2,
    height: 2.3,
    moon: 0.4,
    flight: -1.5,
  };
  const view = { width: 1, height: 1 };
  let moonSize = 1;
  let time = 0;
  let last = performance.now();
  let closed = false;
  let frames = 0;
  let spent = 0;

  function keepSmooth(seconds) {
    frames++;
    spent += seconds;
    if (frames < FRAMES_TO_CHECK) return;
    if (spent / frames > SLOW_FRAME && sharpness > 1) {
      sharpness = Math.max(sharpness * 0.82, 1);
      renderer.setPixelRatio(sharpness);
    }
    frames = 0;
    spent = 0;
  }

  function aimCamera() {
    const { width, height } = view;
    camera.position.set(film.south, film.height, film.west);
    camera.rotation.y = film.heading;
    camera.setViewOffset(
      width,
      height,
      0,
      (0.5 - film.horizon) * height,
      width,
      height,
    );
  }

  function moveSea() {
    const { uniforms } = sea.material;
    const toMoon = moon.position.clone().sub(camera.position);
    const distance = toMoon.length();
    toMoon.divideScalar(distance);
    uniforms.uLight.value = film.light;
    uniforms.uExposure.value = 1.7 + film.heading * 1.1;
    uniforms.uAside.value = Math.min(film.heading, 1);
    uniforms.uMoon.value.set(
      toMoon.x,
      toMoon.y,
      toMoon.z,
      (moonSize * film.moon) / distance,
    );
    sea.position.set(film.south, 0, film.west);
    sea.rotation.y = film.heading;
    moveWaves(renderer, time);
  }

  function flyBird() {
    bird.visible = film.flight > -1.5 && film.flight < 1.6;
    if (!bird.visible) return;
    const size = (moonSize * film.moon * BIRD_DISTANCE) / MOON_DISTANCE;
    const glide = 0.55 + 0.45 * Math.sin(time * 0.9 + 0.6);
    const light =
      1 - THREE.MathUtils.smoothstep(Math.abs(film.flight), 0.8, 1.15);
    const rise = flap(time * WINGBEATS, light);
    bird.scale.setScalar(size * 0.074);
    bird.position.set(
      film.south + film.flight * size,
      film.height + size * (0.34 + film.flight * 0.07 + rise * 0.01),
      film.west - BIRD_DISTANCE,
    );
    bird.rotation.set(0.06, 0.22 - film.flight * 0.14, glide * 0.05);
  }

  function draw() {
    const now = performance.now();
    const step = Math.min((now - last) / 1000, 0.05);
    last = now;
    time += step;
    keepSmooth(step);
    aimCamera();

    moon.scale.setScalar(moonSize * film.moon);
    moon.position.set(
      film.south,
      (EYE_HEIGHT - moonSize * 0.08) * film.moon,
      film.west - MOON_DISTANCE,
    );
    moon.material.uniforms.uLight.value = film.light;
    moon.material.uniforms.uGlow.value = 1 + Math.sin(time * 0.8) * 0.12;
    moveSea();
    flyBird();
    renderer.render(scene, camera);
  }

  function resize() {
    const { clientWidth: width, clientHeight: height } = host;
    if (!width || !height) return;
    view.width = width;
    view.height = height;
    const reach = Math.tan(THREE.MathUtils.degToRad(LENS / 2));
    moonSize = Math.min(0.47, (width * 0.72) / height) * reach * MOON_DISTANCE;
    renderer.setSize(width, height, false);
    draw();
  }

  const timeline = gsap
    .timeline()
    .to(film, { light: 1, duration: 2.4, ease: "sine.inOut" }, 0.1)
    .to(film, { south: 0, duration: 7, ease: "sine.out" }, 0)
    .to(film, { west: 0, duration: 7.2, ease: "sine.inOut" }, 2.4)
    .to(film, { heading: 0, duration: 6.4, ease: "sine.inOut" }, 1.6)
    .to(film, { horizon: HORIZON, duration: 5, ease: "power2.inOut" }, 1.8)
    .to(film, { height: EYE_HEIGHT, duration: 6.4, ease: "sine.inOut" }, 2)
    .to(film, { moon: 1, duration: 6.4, ease: "sine.inOut" }, 3)
    .to(film, { flight: 1.6, duration: 7, ease: "none" }, 5.6)
    .fromTo(
      titles,
      { opacity: 0, y: 16, filter: "blur(8px)" },
      {
        opacity: 1,
        y: 0,
        filter: "blur(0px)",
        duration: 1.8,
        stagger: 0.6,
        ease: "power2.out",
      },
      7.6,
    );

  function onVisibility() {
    last = performance.now();
    timeline.paused(document.hidden);
    renderer.setAnimationLoop(document.hidden ? null : draw);
  }

  function onContextLost(event) {
    event.preventDefault();
    if (!closed) onFailure();
  }

  const observer = new ResizeObserver(resize);
  observer.observe(host);
  document.addEventListener("visibilitychange", onVisibility);
  renderer.domElement.addEventListener("webglcontextlost", onContextLost);
  resize();
  onVisibility();

  return () => {
    if (closed) return;
    closed = true;
    timeline.kill();
    gsap.set(titles, { clearProps: "all" });
    observer.disconnect();
    document.removeEventListener("visibilitychange", onVisibility);
    renderer.domElement.removeEventListener("webglcontextlost", onContextLost);
    renderer.setAnimationLoop(null);
    scene.traverse((item) => {
      item.geometry?.dispose();
      item.material?.dispose();
    });
    disposeWaves();
    surface.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  };
}
