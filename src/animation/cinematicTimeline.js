import { gsap } from 'gsap'

export function cinematicTimeline(state,root,onComplete) {
  const timeline = gsap.timeline({ repeat: 0, onComplete, defaults: { ease: 'sine.inOut' } })
  timeline
    .set(root.querySelector('h1'),{ opacity: 0, y: 18, filter: 'blur(5px)' },0)
    .set(root.querySelector('.subtitle'),{ opacity: 0, y: 8 },0)
    .to(state,{ ocean: .82, horizon: .7, duration: 4 },.5)
    .to(state,{ cameraZ: 9, duration: 14, ease: 'none' },1)
    .to(state,{ form: 1, horizon: 1, duration: 6, ease: 'power2.inOut' },12)
    .to(root.querySelector('h1'),{ opacity: 1, y: 0, filter: 'blur(0px)', duration: 3 },17)
    .to(root.querySelector('.subtitle'),{ opacity: 1, y: 0, duration: 2.5 },20.5)
    .to(state,{ ocean: .18, horizon: .16, duration: 5 },20)
  return timeline
}
