import * as THREE from 'three'
import type { Driver } from '../simulation/vehicle'
import { cueAt, racingPath } from '../simulation/guidance'
import { activeTrack, LENGTH, sample } from '../app/track'
import { ribbon } from './world/mesh'

const vertexShader = `
  attribute float cue;
  varying vec3 vLine;
  void main(){
    vLine = vec3(uv, cue);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }
`

const fragmentShader = `
  varying vec3 vLine;
  uniform float carS;
  uniform float repeatLength;
  void main(){
    float ahead = vLine.y - carS;
    float fade = smoothstep(-9., -3., ahead) * (1. - smoothstep(172., 248., ahead));
    float braking = smoothstep(.65, 1., vLine.z);
    vec3 green = vec3(.012, 1.2, .18);
    vec3 amber = vec3(1.6, .65, .004);
    vec3 red = vec3(1.65, .003, .012);
    vec3 ink = mix(mix(green, amber, smoothstep(.01, .5, vLine.z)), red, braking);

    // Chevrons widen under braking. Integrate the pattern into a continuous
    // strip in the distance before the markings become sub-pixel.
    float x = abs(vLine.x * 2. - 1.);
    float phase = vLine.y / repeatLength + .31 * x;
    float aa = max(.005, .5 * fwidth(phase));
    float weight = .13 + .1 * braking;
    float chevron = 1. - smoothstep(weight - aa, weight + aa, abs(fract(phase) - .5));
    chevron = mix(chevron, .5 + .22 * braking, smoothstep(.09, .35, aa));
    float core = 1. - smoothstep(.68, .79, x);
    float rail = 1. - smoothstep(.02, .07, abs(x - .86));
    float veil = 1. - smoothstep(.76, 1., x);
    float opacity = (.19 + .18 * braking) * veil + .55 * core * chevron + .44 * rail;
    gl_FragColor = vec4(ink, opacity * fade);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

export function createLine(scene: THREE.Scene) {
  const offset = racingPath(activeTrack)
  // Match pavement tessellation. Duplicate a short stretch past the finish
  // so the visible section always fits in one contiguous draw and upload.
  const rows = Math.ceil(LENGTH / 2)
  const step = LENGTH / rows
  const count = Math.ceil(260 / step)
  const geometry = ribbon(
    0,
    rows + count,
    1,
    (row, lateral) => sample(row * step, offset(row * step) + lateral),
    [
      [-1.12, 0.025, 0],
      [1.12, 0.025, 1],
    ],
    1 / step
  )
  const cues = new THREE.BufferAttribute(new Float32Array(geometry.attributes.position.count), 1)
  cues.setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('cue', cues)
  const uniforms = {
    carS: { value: 0 },
    repeatLength: { value: LENGTH / Math.round(LENGTH / 6.4) },
  }
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -0.3,
    polygonOffsetUnits: -1,
  })
  const line = new THREE.Mesh(geometry, material)
  line.name = 'racing-line'
  line.visible = false
  scene.add(line)
  return (driver: Driver, enabled: boolean) => {
    line.visible = enabled
    if (!enabled) return
    const start = (((driver.s - 10) % LENGTH) + LENGTH) % LENGTH
    const first = Math.floor(start / step)
    uniforms.carS.value = start + 10
    geometry.setDrawRange(first * 6, count * 6)
    // A sudden rise in the speed limit at the exit should wash through
    // amber over several metres. Red still begins and ends with the HUD.
    let cue = 0
    for (let i = first; i <= first + count; i++) {
      cue = Math.max(cueAt(i * step, driver.speed, activeTrack), Math.min(0.65, cue - 0.16))
      cues.setX(2 * i, cue).setX(2 * i + 1, cue)
    }
    cues.clearUpdateRanges()
    cues.addUpdateRange(2 * first, 2 * (count + 1))
    cues.needsUpdate = true
  }
}
