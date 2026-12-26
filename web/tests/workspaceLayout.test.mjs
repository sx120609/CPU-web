import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { setImmediate as flushRequests } from 'node:timers/promises'
import { runInNewContext } from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as Vue from 'vue'

// Exercise the actual setup/composables with reactive routes and controlled API responses.
function load(path, imports, window) {
  const source = readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')
  const script = path.endsWith('.vue')
    ? compileScript(parse(source).descriptor, { id: 'workspace-test' }).content
    : source
  const { outputText } = ts.transpileModule(script, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  })
  const modules = { vue: { ...Vue, onMounted() {} }, ...imports }
  const exports = {}
  runInNewContext(outputText, { exports, require: name => modules[name] ?? {}, window })
  return exports
}

test('a phone in landscape keeps list navigation, and the dock listener is released', () => {
  const factor = Vue.ref({ device: 'phone', compact: false })
  let onChange
  const media = {
    matches: false,
    addEventListener(name, listener) { assert.equal(name, 'change'); onChange = listener },
    removeEventListener(name, listener) { assert.equal(listener, onChange); onChange = undefined },
  }
  const layout = load('utils/workspaceLayout.ts', {
    './formFactor': { useFormFactor: () => factor },
  }, { matchMedia: query => { assert.equal(query, '(min-width: 1024px)'); return media } })
  const scope = Vue.effectScope()
  const compact = scope.run(layout.useWorkspaceCompact)
  const docked = scope.run(layout.useWorkspaceDocked)
  assert.equal(compact.value, true)
  assert.equal(docked.value, false)
  factor.value = { device: 'desktop', compact: true }
  assert.equal(compact.value, true)
  factor.value.compact = false
  onChange({ matches: true })
  assert.equal(compact.value, false)
  assert.equal(docked.value, true)
  scope.stop()
  assert.equal(onChange, undefined)
})

function collection(t, query = {}) {
  const route = Vue.reactive({ query: { source: 'tools', ...query } })
  const history = []
  const router = Object.fromEntries(['push', 'replace'].map(method => [method, location => {
    history.push(method)
    route.query = location.query
  }]))
  const requests = []
  const filestoreApi = {
    me: async () => ({ settings: { taskTemplates: [] } }),
    tasks: async () => [{ id: 1, title: '药学' }, { id: 2, title: '计算机' }],
    task: id => new Promise((resolve, reject) => requests.push({ id, resolve, reject })),
  }
  const { useFilestoreWorkspace } = load('views/services/filestore/workspace.ts', {
    'vue-router': { useRoute: () => route, useRouter: () => router },
    '@/api/filestore': { filestoreApi },
    './shared': { createFilestoreDraft: () => ({}), requestErrorMessage: error => error.message },
  })
  const scope = Vue.effectScope()
  t.after(() => scope.stop())
  const autoSelectFirst = Vue.ref(false)
  const ws = scope.run(() => useFilestoreWorkspace({ autoSelectFirst }))
  return { ws, route, history, requests, autoSelectFirst }
}

test('mobile collection keeps list search and ignores late responses after switching or returning', async t => {
  const { ws, route, history, requests } = collection(t)
  await ws.load()
  assert.equal(requests.length, 0)
  ws.taskQuery.value = '药学'
  ws.openTask(1)
  await Vue.nextTick()
  ws.submissionQuery.value = '姓名'
  ws.openTask(2)
  await Vue.nextTick()
  assert.deepEqual(history, ['push', 'replace'])
  assert.deepEqual(requests.map(r => r.id), [1, 2])
  assert.equal(ws.submissionQuery.value, '')
  requests[1].resolve({ id: 2 })
  await flushRequests()
  requests[0].resolve({ id: 1 })
  await flushRequests()
  assert.equal(ws.detail.value.id, 2)
  ws.openTask(1)
  await Vue.nextTick()
  assert.equal(ws.detail.value, null)
  assert.equal(ws.detailLoading.value, true)
  ws.clearTaskQuery()
  await Vue.nextTick()
  requests[2].resolve({ id: 1 })
  await flushRequests()
  assert.equal(ws.detail.value, null)
  assert.equal(ws.detailLoading.value, false)
  assert.equal(route.query.task, undefined)
  assert.equal(route.query.source, 'tools')
  assert.equal(ws.taskQuery.value, '药学')
})

test('invalid task links return to the list, desktop auto-selection and retry preserve history', async t => {
  const { ws, route, history, requests, autoSelectFirst } = collection(t, { task: '404' })
  await ws.load()
  assert.equal(route.query.task, undefined)
  autoSelectFirst.value = true
  await Vue.nextTick()
  assert.equal(requests[0].id, 1)
  requests[0].reject(new Error('离线'))
  await flushRequests()
  assert.equal(ws.detailError.value, '离线')
  ws.openTask(1)
  requests[1].resolve({ id: 1 })
  await flushRequests()
  assert.equal(ws.detail.value.id, 1)
  assert.equal(ws.detailError.value, '')
  assert.deepEqual(history, ['replace', 'replace'])
})

test('admin deep links respect permissions and filtering does not replace the active pane', () => {
  const auth = Vue.reactive({ user: { role: 'admin', platformAdmin: true }, isAdmin: true, isMod: true })
  const route = Vue.reactive({ query: { tab: 'ai-quota' } })
  const admin = load('views/admin/Index.vue', {
    'vue-router': { useRoute: () => route, useRouter: () => ({}) },
    '@/stores/auth': { useAuthStore: () => auth },
    '@/stores/site': { useSiteStore: () => ({ pathEnabled: () => true }) },
    '@/utils/adminSchool': { adminSchool: Vue.ref('') },
  }).default.setup({}, { expose() {} })
  assert.equal(admin.current.value.key, 'ai')
  admin.query.value = '用户与模块'
  assert.deepEqual(Array.from(admin.filteredSections.value, item => item.key), ['users'])
  assert.equal(admin.current.value.key, 'ai')
  auth.user.platformAdmin = false
  assert.equal(admin.current.value.key, 'overview')
  auth.isAdmin = auth.isMod = false
  auth.user = { role: 'user', lostFoundRole: 'admin' }
  assert.deepEqual(Array.from(admin.sections.value, item => item.key), ['lost-found'])
  assert.equal(admin.current.value.key, 'lost-found')
  auth.user = { role: 'user', voiceHubRole: 'admin' }
  assert.equal(admin.current.value, undefined)
})

test('saving a reminder leaves unsaved changes in another task with the same numeric id intact', async () => {
  const items = ['file_collect', 'questionnaire'].map(targetType => ({
    targetType, targetId: 1, title: targetType, enabled: false, eventOptions: [{ value: 'submit' }],
  }))
  const toolsApi = {
    toolReminders: async () => ({ items }),
    updateToolReminder: async (type, id, config) => {
      assert.equal(type, 'questionnaire')
      assert.equal(id, 1)
      return { ...items[1], enabled: config.enabled, config }
    },
  }
  const state = load('views/services/ToolReminders.vue', {
    'vue-router': { useRouter: () => ({}) },
    '@/api/tools': { toolsApi },
    'element-plus': { ElMessage: { success() {} } },
  }).default.setup({}, { expose() {} })
  await state.loadPage()
  state.drafts['file_collect:1'].enabled = true
  state.query.value = 'question'
  state.selectedKey.value = state.itemKey(state.filteredItems.value[0])
  state.drafts['questionnaire:1'].enabled = true
  await state.saveItem(state.selected.value)
  assert.equal(state.selected.value.enabled, true)
  assert.equal(state.drafts['file_collect:1'].enabled, true)
  assert.equal(state.items.value[0].enabled, false)
})

test('late questionnaire data cannot replace a different tool after a sidebar switch', async () => {
  const route = Vue.reactive({ path: '/services/tools/manage', query: { tool: 'questionnaire' } })
  const pending = new Map()
  const codes = ['feedback', 'questionnaire']
  const toolsApi = {
    tools: async () => codes.map(code => ({ code })),
    myPermissions: async () => ({ toolCodes: codes, adminToolCodes: codes }),
    managers: async code => [{ name: code }],
    questionnaires: ({ toolCode }) => new Promise(resolve => pending.set(toolCode, resolve)),
  }
  const state = load('views/services/ToolManage.vue', {
    'vue-router': {
      useRoute: () => route,
      useRouter: () => ({ replace: location => { route.query = location.query } }),
    },
    '@/stores/auth': { useAuthStore: () => ({}) },
    '@/utils/clientInfo': { detectClientPlatform: () => 'web' },
    '@/api/tools': { toolsApi },
  }, {}).default.setup({}, { expose() {} })
  const first = state.loadTool()
  await flushRequests()
  const last = state.loadTool('feedback')
  await flushRequests()
  pending.get('feedback')([{ title: '反馈' }])
  await last
  pending.get('questionnaire')([{ title: '问卷' }])
  await first
  assert.equal(route.query.tool, 'feedback')
  assert.equal(state.managers.value[0].name, 'feedback')
  assert.equal(state.questionnaires.value[0].title, '反馈')
  assert.equal(state.loading.value, false)
})

test('sponsor category identity survives editing the identifier and removing another category', async () => {
  let saved
  const adminApi = { updateSponsorConfig: async payload => (saved = payload) }
  const pane = load('views/admin/SponsorPane.vue', {
    '@/api/admin': { adminApi },
    'element-plus': { ElMessage: { success() {} } },
  }, {}).default.setup({}, { expose() {} })
  const categories = pane.config.categories
  const before = categories.length
  await pane.addCategory()
  const draft = categories.at(-1)
  const key = pane.categoryKey(draft)
  draft.id = categories[0].id
  assert.notEqual(key, pane.categoryKey(categories[0]))
  draft.id = '  Weekend-Fund  '
  assert.equal(pane.categoryKey(draft), key)
  pane.setFeaturedCategory(before, true)
  pane.removeCategory(0)
  assert.equal(pane.categoryKey(categories.at(-1)), key)
  assert.equal(categories.filter(category => category.featured).length, 1)
  pane.presetAmountsText.value = '5，10,20'
  await pane.saveConfig()
  assert.equal(saved.categories.at(-1).id, 'weekend-fund')
  assert.equal(saved.categories.at(-1).featured, true)
  assert.deepEqual(Object.keys(saved.categories.at(-1)).sort(),
    ['deadline', 'description', 'enabled', 'featured', 'goalAmount', 'id', 'title'])
  assert.deepEqual([...saved.presetAmounts], [5, 10, 20])
})
