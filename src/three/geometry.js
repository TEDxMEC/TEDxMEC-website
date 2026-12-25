import * as THREE from 'three'

function seeded(index) {
  const value = Math.sin(index * 127.1 + 311.7) * 43758.5453
  return value - Math.floor(value)
}

function createTiles(image, compact) {
  const cols = compact ? 68 : 128
  const rows = compact ? 92 : 164
  const markCols = compact ? 96 : 160
  const markRows = Math.max(12, Math.round(markCols * image.height / image.width))
  const sample = document.createElement('canvas')
  sample.width = markCols
  sample.height = markRows
  const context = sample.getContext('2d', { willReadFrequently: true })
  context.drawImage(image, 0, 0, markCols, markRows)
  const pixels = context.getImageData(0, 0, markCols, markRows).data
  const count = cols * rows + markCols * markRows
  const offsets = new Float32Array(count * 2)
  const targets = new Float32Array(count * 2)
  const colors = new Float32Array(count * 3)
  const sizes = new Float32Array(count)
  const isBrand = new Float32Array(count)
  const mask = new Float32Array(count)
  const cell = compact ? .48 : .44
  let index = 0

  for (let z = 0; z < rows; z++) {
    for (let x = 0; x < cols; x++, index++) {
      offsets[index * 2] = (x - (cols - 1) / 2 + (seeded(index + 42) - .5) * .14) * cell
      offsets[index * 2 + 1] = 10 - (z + (seeded(index + 89) - .5) * .14) * cell
      colors.set([.008, .008, .008], index * 3)
      sizes[index] = cell * (.48 + seeded(index) * .18)
    }
  }

  const width = 28
  const height = width * image.height / image.width
  for (let y = 0; y < markRows; y++) {
    for (let x = 0; x < markCols; x++, index++) {
      const pixel = (y * markCols + x) * 4
      const alpha = pixels[pixel + 3] / 255
      const red = pixels[pixel] / 255
      const green = pixels[pixel + 1] / 255
      offsets[index * 2] = (x - (markCols - 1) / 2) * (width / markCols)
      offsets[index * 2 + 1] = -29 + (y - (markRows - 1) / 2) * (height / markRows)
      targets[index * 2] = offsets[index * 2]
      targets[index * 2 + 1] = -((y + .5) / markRows - .5) * height
      const redPixel = red > .45 && red > green * 1.35
      colors.set(alpha > .5 ? (redPixel ? [red, .04, .035] : [.88, .88, .88]) : [.008, .008, .008], index * 3)
      sizes[index] = Math.min(width / markCols, height / markRows) * 1.02
      isBrand[index] = 1
      mask[index] = alpha
    }
  }

  const geometry = new THREE.InstancedBufferGeometry()
  geometry.copy(new THREE.BoxGeometry(1, 1, 1))
  geometry.instanceCount = count
  geometry.setAttribute('aOffset', new THREE.InstancedBufferAttribute(offsets, 2))
  geometry.setAttribute('aTarget', new THREE.InstancedBufferAttribute(targets, 2))
  geometry.setAttribute('aColor', new THREE.InstancedBufferAttribute(colors, 3))
  geometry.setAttribute('aSize', new THREE.InstancedBufferAttribute(sizes, 1))
  geometry.setAttribute('aBrand', new THREE.InstancedBufferAttribute(isBrand, 1))
  geometry.setAttribute('aMask', new THREE.InstancedBufferAttribute(mask, 1))
  return geometry
}

export function createEnvironment(compact, wordmark) {
  const group = new THREE.Group()
  const geometry = createTiles(wordmark, compact)
  const logoScale = aspect => Math.min(1, 2 * Math.tan(THREE.MathUtils.degToRad(22.5)) * aspect * 33 * .92 / 28)
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 }, uOpacity: { value: 0 }, uForm: { value: 0 },
      uLogoScale: { value: logoScale(window.innerWidth / Math.max(window.innerHeight, 1)) },
    },
    vertexShader: `
      uniform float uTime, uForm, uLogoScale;
      attribute vec2 aOffset, aTarget;
      attribute vec3 aColor;
      attribute float aSize, aBrand, aMask;
      varying vec3 vColor;
      varying float vShade, vFade;
      void main() {
        float t = uTime;
        float brand = step(.5,aBrand);
        float form = uForm*brand;
        float wave = sin(aOffset.y*.29+t*.62+sin(aOffset.x*.16)*.75)*.17
          + sin(aOffset.y*.67-aOffset.x*.2-t*.42)*.07
          + sin(aOffset.x*.88+aOffset.y*.53+t*.4)*.035;
        wave *= 1.-form*.92;
        float markScale=mix(1.,uLogoScale,brand);
        vec3 p = position*aSize*markScale;
        p.x += mix(aOffset.x,aTarget.x,form)*markScale;
        p.y += wave + mix(0.,aTarget.y*uLogoScale,form);
        p.z += mix(aOffset.y*uLogoScale,-29.,form);
        p *= 1.-brand*(1.-aMask)*form*.98;
        vec4 mv = modelViewMatrix*vec4(p,1.);
        gl_Position = projectionMatrix*mv;
        float glint=pow(max(0.,sin(aOffset.x*.31+aOffset.y*.23+t*.8+sin(aOffset.y*.09))),14.)*.48;
        float redLine=exp(-pow((aOffset.x+sin(aOffset.y*.22+t*.24)*.8)/1.8,2.))
          *(1.-smoothstep(-46.,-8.,aOffset.y))*.055;
        vec3 waterColor=vec3(.008)+vec3(.82)*glint+vec3(.902,.04,.03)*redLine;
        vColor=mix(waterColor,aColor,form*brand);
        vShade=.46+max(dot(normal,normalize(vec3(-.42,.82,.38))),0.)*.52;
        float distanceFade=1.-smoothstep(52.,100.,length(mv.xyz));
        vFade=mix(distanceFade,aMask,form*brand);
      }`,
    fragmentShader: `
      uniform float uOpacity;
      varying vec3 vColor;
      varying float vShade,vFade;
      void main(){
        vec3 color=vColor*vShade;
        gl_FragColor=vec4(color,uOpacity*vFade);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: true,
    side: THREE.FrontSide,
  })
  const tiles = new THREE.Mesh(geometry, material)
  tiles.frustumCulled = false
  group.add(tiles)

  const horizon = new THREE.Mesh(new THREE.PlaneGeometry(38, .018), new THREE.MeshBasicMaterial({
    color: 0xffffff, transparent: true, opacity: 0, depthWrite: false,
  }))
  horizon.position.set(0, .04, -29)
  group.add(horizon)
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(52, 12), new THREE.ShaderMaterial({
    uniforms: { uOpacity: { value: 0 } }, transparent: true, depthWrite: false,
    vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform float uOpacity;varying vec2 vUv;
      void main(){float d=length((vUv-vec2(.5,.42))*vec2(1.3,2.));float glow=exp(-d*d*13.);
        gl_FragColor=vec4(vec3(1.),glow*.045*uOpacity);}`,
  }))
  halo.position.set(0, 4.8, -30)
  group.add(halo)

  return { group, resize(width, height) {
    material.uniforms.uLogoScale.value = logoScale(width / Math.max(height, 1))
  }, update(time, state) {
    material.uniforms.uTime.value = time
    material.uniforms.uOpacity.value = state.ocean
    material.uniforms.uForm.value = state.form
    horizon.material.opacity = state.horizon * state.ocean
    halo.material.uniforms.uOpacity.value = state.horizon * state.ocean
  } }
}
