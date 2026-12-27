import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const sandbox = join(root, 'test', '.tmp-host')
rmSync(sandbox, { recursive: true, force: true })
mkdirSync(sandbox, { recursive: true })
process.env.DSH_HOME = sandbox

const { createOptimizerPlugin } = await import(pathToFileURL(join(root, 'index.js')).href)

function makeCtx() {
  const sections = new Map()
  const tools = new Map()
  const effects = []
  const routes = new Map()
  const ctx = {
    tools: {
      register(definition) {
        if (tools.has(definition.name)) throw new Error(`duplicate tool ${definition.name}`)
        tools.set(definition.name, definition)
        return () => tools.delete(definition.name)
      },
    },
    systemPrompt: {
      section(entry) {
        sections.set(entry.name, entry)
        return () => sections.delete(entry.name)
      },
    },
    effect(callback) {
      const dispose = callback()
      effects.push(dispose)
      return () => {}
    },
    inject(_deps, callback) {
      callback({
        ...ctx,
        connection: {
          fetch: {
            register(route) {
              routes.set(route.path, route)
              return () => routes.delete(route.path)
            },
          },
        },
      })
      return { dispose() {} }
    },
    logger: { info() {}, warn() {}, error() {} },
  }
  return { ctx, sections, tools, effects, routes }
}

const promptOf = (sections) => sections.get('prompt-optimizer:instructions')?.text() ?? ''

// --- first mount: onboarding gate -----------------------------------------
const first = makeCtx()
createOptimizerPlugin().apply(first.ctx)
assert.equal(first.tools.size, 6, 'six tools registered')
assert.deepEqual(
  [...first.tools.keys()].sort(),
  [
    'optimizer_activate',
    'optimizer_experience_add',
    'optimizer_experience_search',
    'optimizer_profile_submit',
    'optimizer_quiz_get',
    'optimizer_status',
  ],
)
assert.ok(first.sections.has('prompt-optimizer:instructions'))
assert.deepEqual(
  [...first.routes.keys()].sort(),
  [
    '/api/prompt-optimizer/draft',
    '/api/prompt-optimizer/preview',
    '/api/prompt-optimizer/state',
    '/api/prompt-optimizer/submit',
  ],
)

const postRpc = async (endpoint, payload = {}) => {
  const route = first.routes.get(`/api/prompt-optimizer/${endpoint}`)
  assert.ok(route, `route ${endpoint} registered`)
  const response = await route.fetch(
    new Request(`http://127.0.0.1/api/prompt-optimizer/${endpoint}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        type: 'client-request',
        rpcId: 'test',
        method: `prompt-optimizer/${endpoint}`,
        payload,
      }),
    }),
  )
  return (await response.json()).result
}

// RPC: initial state, multi-select preview, draft autosave
const rpcState0 = await postRpc('state')
assert.equal(rpcState0.ok, true)
assert.equal(rpcState0.value.state.stage, 'onboarding')
assert.equal(rpcState0.value.state.quiz.questions.length, 12)
assert.equal(rpcState0.value.state.quiz.questions[0].multi, true)

const rpcPreview = await postRpc('preview', { answers: { q1: ['student', 'backend'], q2: 'A' } })
assert.equal(rpcPreview.ok, true)
assert.equal(rpcPreview.value.preview.answered, 2)
assert.equal(rpcPreview.value.preview.complete, false)
assert.match(rpcPreview.value.preview.card, /角色=学生\+后端开发（入门）/)
assert.match(rpcPreview.value.preview.card, /结构=待选择/)

const rpcDraft = await postRpc('draft', {
  answers: { q1: ['student', 'backend'], q2: 'A' },
  remainingSeconds: 200,
})
assert.equal(rpcDraft.ok, true)
assert.deepEqual(rpcDraft.value.state.draft.answers.q1, ['student', 'backend'])
assert.equal(rpcDraft.value.state.draft.remainingSeconds, 200)
assert.equal(JSON.parse(readFileSync(join(sandbox, 'prompt-optimizer.json'), 'utf8')).draft.remainingSeconds, 200)
assert.match(rpcDraft.value.state.quiz.questions[0].title, /职业/)
const badRpcSubmit = await postRpc('submit', { answers: { q1: 'A' } })
assert.equal(badRpcSubmit.ok, false)
assert.match(badRpcSubmit.error.message, /缺少题目答案/)

const initialPrompt = promptOf(first.sections)
assert.match(initialPrompt, /尚未启用/)
assert.match(initialPrompt, /optimizer_quiz_get/)
assert.doesNotMatch(initialPrompt, /交付前自测/, 'full rules are not injected before activation')

for (const definition of first.tools.values()) {
  assert.equal(definition.parameters.type, 'object')
  assert.equal(typeof definition.output.render, 'function')
  assert.equal(definition.output.schema.type, 'object')
}

const run = (name, args = {}) => first.tools.get(name).execute(args, {})

// status before onboarding
const status0 = await run('optimizer_status')
assert.equal(status0.stage, 'onboarding')
assert.equal(status0.active, false)
assert.match(status0.text, /尚未完成⑤个性化测试/)

// quiz: 12 questions, 4-minute budget, no hidden scoring fields leak
const quizResult = await run('optimizer_quiz_get')
assert.equal(quizResult.quiz.questions.length, 12)
assert.equal(quizResult.quiz.timeLimitSeconds, 240)
assert.match(quizResult.text, /1\. 你目前的职业/)
assert.match(quizResult.text, /12\. 交付时你更希望看到/)
assert.doesNotMatch(JSON.stringify(quizResult.quiz), /cardLabel|dimension|values/)

// invalid submissions are rejected
await assert.rejects(
  () => run('optimizer_profile_submit', { answers: {} }),
  /缺少题目答案/,
)
await assert.rejects(
  () => run('optimizer_profile_submit', { answers: { q1: 'Z' } }),
  /缺少题目答案/,
)

// valid submission: mix of letter / option id / label to exercise resolvers
const answers = {}
quizResult.quiz.questions.forEach((question, index) => {
  const option = question.options[0]
  answers[question.id] = index % 3 === 0 ? option.key : index % 3 === 1 ? option.id : option.label
})
const saved = await run('optimizer_profile_submit', { answers })
assert.match(saved.card, /语言风格卡/)
assert.match(saved.card, /角色=学生（入门）/)
assert.equal(saved.stage, 'profiled')
assert.equal(saved.active, false)
assert.ok(existsSync(join(sandbox, 'prompt-optimizer.json')))
const stateAfterQuiz = JSON.parse(readFileSync(join(sandbox, 'prompt-optimizer.json'), 'utf8'))
assert.equal(stateAfterQuiz.stage, 'profiled')
assert.equal(stateAfterQuiz.profile.card, saved.card)
assert.equal(stateAfterQuiz.draft, null, 'submit clears the draft')

const profiledPrompt = promptOf(first.sections)
assert.match(profiledPrompt, /待启用/)
assert.match(profiledPrompt, /语言风格卡/)
assert.doesNotMatch(profiledPrompt, /交付前自测/, 'still not active before ④ confirmation')

// activation requires an explicit confirmation and an existing profile
await assert.rejects(
  () => run('optimizer_activate', { designSummary: 'x', userConfirmed: false }),
  /用户明确确认/,
)
await assert.rejects(
  () => run('optimizer_activate', { designSummary: '   ', userConfirmed: true }),
  /designSummary/,
)
const activated = await run('optimizer_activate', {
  designSummary: '常规：补错误处理；创意A：离线缓存（成本中/风险低/推荐）；用户选常规项',
  userConfirmed: true,
})
assert.equal(activated.stage, 'active')
assert.equal(activated.active, true)

const activePrompt = promptOf(first.sections)
assert.match(activePrompt, /已启用/)
assert.match(activePrompt, /交付前自测/)
assert.match(activePrompt, /术语表/)
assert.match(activePrompt, /optimizer_experience_search/)
assert.match(activePrompt, /工作效率回退≥5%/)
assert.match(activePrompt, /方案扩展/)
assert.match(activePrompt, /结论先行/)
assert.ok(activePrompt.length < 3000, `active prompt is ${activePrompt.length} chars`)
console.log(`active prompt: ${activePrompt.length} chars (~${Math.round(activePrompt.length * 0.6)} tokens, 中文粗估)`)

// RPC submit with q1 multi-select while already active: keeps active, updates card
const rpcSubmitted = await postRpc('submit', { answers: { ...answers, q1: ['student', 'backend'] } })
assert.equal(rpcSubmitted.ok, true)
assert.equal(rpcSubmitted.value.state.stage, 'active')
assert.equal(rpcSubmitted.value.state.active, true)
assert.match(rpcSubmitted.value.state.profile.card, /角色=学生\+后端开发（入门）/)
assert.match(promptOf(first.sections), /角色=学生\+后端开发（入门）/)

// --- ③ experience store ---------------------------------------------------
const emptySearch = await run('optimizer_experience_search', { query: '日志 拼接' })
assert.equal(emptySearch.entries.length, 0)
assert.match(emptySearch.text, /没有匹配条目/)

await assert.rejects(
  () =>
    run('optimizer_experience_add', {
      scenario: '重复日志拼接',
      before: '每处都拼接字符串',
      after: '复用同一个列表',
      benefit: '减少重复代码',
      risk: '低',
      applicability: 'Python 脚本',
      evidence: '测试通过',
      verified: false,
    }),
  /verified=true/,
)

const added = await run('optimizer_experience_add', {
  scenario: '重复日志拼接导致性能下降',
  before: '循环里反复 str +=',
  after: '收集到列表后 join',
  benefit: '行数持平，耗时下降约 30%',
  risk: '内存占用略增',
  applicability: 'Python 中等规模循环',
  evidence: 'tests/test_log.py 通过；基准 120ms→84ms',
  tags: ['python', '日志'],
  verified: true,
})
assert.equal(added.duplicate, false)
assert.equal(added.count, 1)
const hit = await run('optimizer_experience_search', { query: '日志 拼接', limit: 3 })
assert.equal(hit.entries.length, 1)
assert.match(hit.text, /重复日志拼接导致性能下降/)
assert.match(hit.text, /原写法/)
assert.match(hit.text, /tests\/test_log\.py/)

const duplicate = await run('optimizer_experience_add', {
  scenario: '重复日志拼接导致性能下降',
  before: '循环里反复 str +=',
  after: '收集到列表后 join',
  benefit: '行数持平，耗时下降约 30%',
  risk: '内存占用略增',
  applicability: 'Python 中等规模循环',
  evidence: '再次验证',
  tags: ['python'],
  verified: true,
})
assert.equal(duplicate.duplicate, true)
assert.equal(duplicate.count, 1)

// --- persistence across a new plugin instance (new conversation) ---------
const second = makeCtx()
createOptimizerPlugin().apply(second.ctx)
const status1 = await second.tools.get('optimizer_status').execute({}, {})
assert.equal(status1.stage, 'active')
assert.equal(status1.active, true)
assert.match(status1.card, /角色=学生\+后端开发（入门）/)
assert.equal(status1.experienceCount, 1)
assert.match(promptOf(second.sections), /交付前自测/)
const secondSearch = await second.tools.get('optimizer_experience_search').execute({ query: '日志 拼接' }, {})
assert.equal(secondSearch.entries.length, 1)
assert.ok(existsSync(join(sandbox, 'prompt-optimizer-experience.json')))

// --- teardown removes tools and the prompt section ------------------------
for (const dispose of second.effects) dispose()
assert.equal(second.tools.size, 0, 'tools removed on teardown')
assert.equal(second.sections.size, 0, 'prompt section removed on teardown')

// clean the sandbox so tests leave no user-looking state in the package
rmSync(sandbox, { recursive: true, force: true })
console.log('prompt optimizer host: OK')
