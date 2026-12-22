import { activeTrack } from '../../app/track'

const tracks = {
  costa: {
    title: 'COSTA AZZURRA',
    event: 'GRAN PREMIO',
    team: 'SQUADRA CORSE',
    barrier: ['AZZURRA', 'V E R D I', 'PISTA'],
    ad: '#003c39',
    accent: '#d71c23',
    primary: '#122235',
    stripe: '#bf2922',
    kerb: '#e72324',
    runoff: '#146e67',
    verge: ['#808044', '#7a793e'],
    stands: [
      [-76, 3],
      [-12, 1],
      [84, 3],
    ],
    gates: [945, 2165, 3220, 4320],
  },
  alpine: {
    title: 'ALPEN RING',
    event: 'ÖSTERREICH',
    team: 'WERKSPORT',
    barrier: ['ALPEN', 'E D E L', 'SUMMIT'],
    ad: '#174993',
    accent: '#155296',
    primary: '#122440',
    stripe: '#e4f2ff',
    kerb: '#e62627',
    runoff: '#72a943',
    verge: ['#669633', '#609438'],
    stands: [
      [-105, 2],
      [109, 2],
    ],
    gates: [480, 1530, 2520, 3710],
  },
  dunes: {
    title: 'DUNE SPRINT',
    event: 'EMIRATES GP',
    team: 'GULF RACING',
    barrier: ['DUNE', 'O A S I S', 'VOLT'],
    ad: '#75467c',
    accent: '#06797e',
    primary: '#18324b',
    stripe: '#37c0d6',
    kerb: '#dc2447',
    runoff: '#20aac7',
    verge: ['#dba969', '#d6a562'],
    stands: [
      [-166, 3],
      [116, 2],
    ],
    gates: [415, 1280, 2760, 3920],
  },
}

export const theme = tracks[activeTrack.id]
