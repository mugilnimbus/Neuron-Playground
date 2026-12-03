import type { Dataset, Sample } from './api.ts'
const functions = {
  line: ([x]: number[]) => 1.4 * x - 0.2,
  quadratic: ([x]: number[]) => (x * x) / 3,
  absolute: ([x]: number[]) => Math.abs(x),
  sine: ([x]: number[]) => Math.sin(x),
  step: ([x]: number[]) => Number(x > 0),
  surface: ([x, y]: number[]) => Math.sin(x) * Math.cos(y),
  volume: ([x, y, z]: number[]) => Math.sin(x) * Math.cos(y) + z,
  linear: ([x, y]: number[]) => Number(x + y > 0),
  xor: ([x, y]: number[]) => Number(x > 0 !== y > 0),
  circles: ([x, y]: number[]) => Number(x * x + y * y > 2),
  spiral: ([x, y]: number[]) =>
    Number(Math.sin(Math.atan2(y, x) - 2 * Math.hypot(x, y)) > 0),
  sphere: ([x, y, z]: number[]) => Number(x * x + y * y + z * z > 3),
  helix: ([x, y, z]: number[]) =>
    Number(Math.sin(Math.atan2(y, x) - z * 2) > 0),
}
export type Generator = keyof typeof functions
export const generators: [Generator, string, number, boolean][] = [
  ['line', 'Line', 1, false],
  ['quadratic', 'Quadratic', 1, false],
  ['absolute', 'Absolute value', 1, false],
  ['sine', 'Sine', 1, false],
  ['step', 'Step', 1, false],
  ['surface', 'Wave surface', 2, false],
  ['volume', 'Wave volume', 3, false],
  ['linear', 'Linearly separable', 2, true],
  ['xor', 'XOR', 2, true],
  ['circles', 'Circles', 2, true],
  ['spiral', 'Spiral', 2, true],
  ['sphere', 'Sphere', 3, true],
  ['helix', 'Helix', 3, true],
]
export function generate(
  key: Generator,
  count: number,
  range: number,
  noise: number,
  seed: number,
): Sample[] {
  const [, , dimensions, classification] = generators.find(
    (entry) => entry[0] === key,
  )!
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
  if (key === 'spiral') {
    return Array.from({ length: count }, (_, i) => {
      const label = i % 2
      const radius = range * Math.sqrt(random())
      const angle = (radius / range) * Math.PI * 3 + label * Math.PI
      return {
        x: [
          radius * Math.cos(angle) + noise * range * (2 * random() - 1),
          radius * Math.sin(angle) + noise * range * (2 * random() - 1),
        ],
        y: [label],
        weight: 1,
      }
    })
  }
  return Array.from({ length: count }, () => {
    const x = Array.from(
      { length: dimensions },
      () => range * (2 * random() - 1),
    )
    const value = functions[key](x)
    return {
      x,
      y: [
        classification
          ? random() < noise
            ? 1 - value
            : value
          : value + noise * (2 * random() - 1),
      ],
      weight: 1,
    }
  })
}
export const initialDataset = (): Dataset => ({
  samples: generate('spiral', 300, 3, 0, 7),
  task: 'classification',
  featureNames: ['X1', 'X2'],
  categories: [
    { name: 'Class 1', color: '#62b9ee' },
    { name: 'Class 2', color: '#ed8cb8' },
  ],
  seed: 7,
  validation: 0.2,
  test: 0.2,
  normalize: false,
})
