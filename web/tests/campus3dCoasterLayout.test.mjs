import assert from 'node:assert/strict'
import test from 'node:test'

import { buildCoaster, sampleCoaster, STATION, TRAIN } from '../src/views/services/campus3d/rollerCoaster.js'

const C = buildCoaster()
const at = (list, i) => { const k = ((i % C.n) + C.n) % C.n * 3; return [list[k], list[k + 1], list[k + 2]] }
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
const where = (i) => `${C.section[i].id} at ${(i * C.ds).toFixed(0)} m (${at(C.pos, i).map((v) => v.toFixed(0))})`

// Every check walks the ring including the step from the last sample back to the first.
function eachStep(fn) { for (let i = 0; i < C.n; i++) fn(i, (i + 1) % C.n) }

test('the track is one smooth closed ring through the station', () => {
  assert.ok(C.length > 4000 && C.length < 5000, `length ${C.length}`)
  eachStep((i, j) => {
    assert.ok(Math.abs(dist(at(C.pos, i), at(C.pos, j)) - C.ds) < C.ds * 0.05, `gap in the track, ${where(i)}`)
    const a = at(C.tan, i - 1), b = at(C.tan, i), c = at(C.tan, j), bend = [0, 1, 2].map((k) => (c[k] - 2 * b[k] + a[k]) / C.ds)
    assert.ok(dot(b, c) > Math.cos(0.055), `tight bend, ${where(i)}`)
    assert.ok(Math.hypot(...bend) < 0.012, `kink of ${Math.hypot(...bend).toFixed(4)}, ${where(i)}`)
    assert.ok(Math.abs(dot(at(C.tan, i), at(C.up, i))) < 1e-3, `frame not square, ${where(i)}`)
  })
  const start = sampleCoaster(C, 0)
  assert.ok(Math.hypot(start.p[0] - STATION.x, start.p[1] - STATION.y, start.p[2] - STATION.z0) < 0.1)
  assert.ok(start.u[1] > 0.999)
})

test('riders feel strong but bearable forces', () => {
  eachStep((i) => {
    assert.ok(C.gUp[i] > -1.05 && C.gUp[i] < 4.6, `vertical ${C.gUp[i].toFixed(2)} g, ${where(i)}`)
    assert.ok(Math.abs(C.gSide[i]) < 1.2, `lateral ${C.gSide[i].toFixed(2)} g, ${where(i)}`)
  })
  let hills = 0
  eachStep((i, j) => { if (C.gUp[i] >= 0.3 && C.gUp[j] < 0.3) hills++ })
  assert.ok(hills >= 5, `${hills} airtime hills`)
})

test('the banking never snaps round, not even where the ring closes', () => {
  eachStep((i, j) => {
    const u = at(C.up, i), w = at(C.up, j), r = cross(at(C.tan, i), u)
    const twist = Math.abs(Math.atan2(dot(w, r), dot(w, u))) * 180 / Math.PI / C.ds
    assert.ok(twist < 6, `${twist.toFixed(1)} deg/m, ${where(i)}`)
  })
})

test('the train keeps moving and a lap takes about three and a half minutes', () => {
  const slow = new Set(['station', 'lift', 'crest', 'brake', 'approach'])
  let lap = 0
  eachStep((i) => {
    lap += C.ds / C.speed[i]
    if (!slow.has(C.section[i].id)) assert.ok(C.speed[i] > 9, `${C.speed[i].toFixed(1)} m/s, ${where(i)}`)
  })
  assert.ok(lap > 160 && lap < 215, `lap ${lap.toFixed(0)} s`)
  assert.ok(Math.max(...C.speed) < 40)
})

test('the train never comes near another part of the track', () => {
  const apart = Math.ceil((TRAIN.length + 10) / C.ds)
  let near = Infinity, meet = ''
  for (let i = 0; i < C.n; i += 2) for (let j = i + apart; j < C.n && C.n - (j - i) >= apart; j += 2) {
    const d = Math.hypot(C.pos[i * 3] - C.pos[j * 3], C.pos[i * 3 + 1] - C.pos[j * 3 + 1], C.pos[i * 3 + 2] - C.pos[j * 3 + 2])
    if (d < near) { near = d; meet = `${near.toFixed(1)} m: ${where(i)} meets ${where(j)}` }
  }
  assert.ok(near > 5, meet)
})

test('the car floor stays above the lakes and lawns', () => {
  // Lake level is 0.32 and the spine hangs 1.22 m below the rails.
  eachStep((i) => {
    const min = C.section[i].id === 'station' || C.section[i].id === 'approach' || C.section[i].id === 'lift' ? 1.2 : 1.9
    assert.ok(C.pos[i * 3 + 1] > min, `height ${C.pos[i * 3 + 1].toFixed(2)}, ${where(i)}`)
  })
})
