import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

const source = readFileSync(new URL('../../voicehub/public/appearance.js', import.meta.url), 'utf8')
const key = 'cpu-appearance-mode-v1'

function bootstrap(mode, dark) {
  const events = {}
  const addEventListener = (name, listen) => { events[name] = listen }
  const media = { matches: dark, addEventListener }
  const storage = {
    value: mode,
    getItem(k) {
      assert.equal(k, key)
      if (this.value instanceof Error) throw this.value
      return this.value
    }
  }
  const root = { dataset: {} }
  const meta = { setAttribute(name, value) { this[name] = value } }
  runInNewContext(source, {
    window: { matchMedia: () => media, addEventListener },
    document: { documentElement: root, querySelector: () => meta },
    localStorage: storage
  })
  return { events, media, storage, root, meta }
}

test('VoiceHub uses the site appearance before hydration and tracks changes across tabs', () => {
  const { events, storage, root, meta, media } = bootstrap('dark', false)
  assert.equal(root.dataset.theme, 'dark')
  assert.equal(meta.content, '#262624')
  storage.value = 'light'
  events.storage({ key })
  assert.equal(root.dataset.theme, 'light')
  assert.equal(meta.content, '#faf9f5')
  media.matches = true
  events.change()
  assert.equal(root.dataset.theme, 'light')
  storage.value = 'system'
  events.pageshow()
  assert.equal(root.dataset.theme, 'dark')
  media.matches = false
  events.change()
  assert.equal(root.dataset.theme, 'light')
})

test('VoiceHub follows the system when appearance is missing, invalid or unavailable', () => {
  for (const value of [null, 'unknown', new Error('storage unavailable')]) {
    assert.equal(bootstrap(value, false).root.dataset.theme, 'light')
    assert.equal(bootstrap(value, true).root.dataset.theme, 'dark')
  }
  const { events, storage, root } = bootstrap('light', true)
  storage.value = null
  events.storage({ key: null })
  assert.equal(root.dataset.theme, 'dark')
})
