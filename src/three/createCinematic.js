import * as THREE from 'three'
import { createEnvironment } from './geometry.js'
import { cinematicTimeline } from '../animation/cinematicTimeline.js'

export function createCinematic(host, root, onFailure) {
  const compact = window.innerWidth < 768 || (navigator.hardwareConcurrency || 4) <= 4
  const wordmark = root.querySelector('.wordmark')
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'low-power' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, compact ? 1.25 : 1.5))
  renderer.setClearColor(0x000000)
  renderer.domElement.setAttribute('aria-hidden','true')
  host.appendChild(renderer.domElement)
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(45,1,.1,500)
  const environment = createEnvironment(compact, wordmark)
  scene.add(environment.group)
  const state = { cameraZ: 18, ocean: 0, horizon: 0, form: 0 }
  let finished = false
  let disposed = false
  let timeline
  let sceneTime = 0
  let lastFrame = performance.now()
  function draw() {
    const now = performance.now()
    sceneTime += Math.min(Math.max((now - lastFrame) / 1000, 0), .05)
    lastFrame = now
    camera.position.set(0,3.4,state.cameraZ)
    camera.lookAt(0,1,-29)
    environment.update(sceneTime,state)
    renderer.render(scene,camera)
  }
  const resize = () => {
    const { width,height } = host.getBoundingClientRect()
    if (!width || !height) return
    camera.aspect = width/height
    camera.updateProjectionMatrix()
    environment.resize(width,height)
    renderer.setSize(width,height)
    draw()
  }
  const observer = new ResizeObserver(resize)
  observer.observe(host)
  resize()
  timeline = cinematicTimeline(state,root,() => {
    finished = true
    draw()
    renderer.setAnimationLoop(draw)
    root.dataset.phase = 'complete'
  })
  const onVisibility = () => {
    if (document.hidden) { timeline.pause(); renderer.setAnimationLoop(null) }
    else {
      lastFrame = performance.now()
      if (!finished) timeline.resume()
      renderer.setAnimationLoop(draw)
    }
  }
  const onContextLost = (event) => { event.preventDefault(); if (!disposed) onFailure() }
  document.addEventListener('visibilitychange',onVisibility)
  renderer.domElement.addEventListener('webglcontextlost',onContextLost)
  root.dataset.phase = 'opening'
  root.classList.add('is-ready')
  renderer.setAnimationLoop(draw)
  if (document.hidden) onVisibility()

  return () => {
    if (disposed) return
    disposed = true
    timeline?.kill()
    renderer.setAnimationLoop(null)
    observer.disconnect()
    document.removeEventListener('visibilitychange',onVisibility)
    renderer.domElement.removeEventListener('webglcontextlost',onContextLost)
    scene.traverse((object) => {
      object.geometry?.dispose()
      const materials = Array.isArray(object.material) ? object.material : [object.material]
      materials.forEach((material) => material?.dispose())
    })
    renderer.dispose()
    renderer.domElement.remove()
  }
}
