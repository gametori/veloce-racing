import { dunes } from './world/dunes'
import { circuit } from './world/circuit'
import * as THREE from 'three'
import { activeTrack } from '../app/track'
import { landscape } from './world/terrain'
import { alpine } from './world/alpine'
import { flags, marina } from './world/marina'
import { valley } from './world/valley'
import { Props } from './world/mesh'
import { pavement } from './world/pavement'
import { horizon } from './world/sky'

export function buildWorld(scene: THREE.Scene) {
  const props = new Props(scene)
  horizon(scene, activeTrack.id)
  pavement(scene, props)
  circuit(props)
  flags(props)
  const land = landscape(activeTrack, scene)
  if (activeTrack.id === 'costa') {
    valley(props, land)
    marina(props)
  } else if (activeTrack.id === 'alpine') alpine(props, land)
  else dunes(props, land)
  props.finish()
}
