import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import vm from 'node:vm'

const root = fileURLToPath(new URL('..', import.meta.url))
const source = readFileSync(join(root, 'client.js'), 'utf8')

// ---- fake browser -----------------------------------------------------------
const styleNodes = []
const registrations = []
const injected = []
const sandbox = { console, Intl, Date, Math, JSON, setTimeout, clearTimeout, setInterval, clearInterval }
sandbox.globalThis = sandbox

const documentStub = {
  head: {
    appendChild(node) {
      styleNodes.push(node)
    },
  },
  body: { appendChild() {} },
  createElement(tag) {
    return {
      tagName: String(tag).toUpperCase(),
      attributes: {},
      textContent: '',
      remove() {},
      setAttribute(name, value) {
        this.attributes[name] = value
      },
    }
  },
}
const windowStub = {
  setTimeout,
  clearTimeout,
  setInterval,
  clearInterval,
  __ModuleLoader__: {
    load(config) {
      windowStub.__loaded = config
    },
  },
}
sandbox.window = windowStub
sandbox.document = documentStub

// ---- fake react -------------------------------------------------------------
const React = {
  createElement(type, props, ...children) {
    return { type, props: { ...(props || {}), children: children.length === 1 ? children[0] : children } }
  },
  useCallback: (fn) => fn,
  useMemo: (fn) => fn(),
  useRef: (value) => ({ current: value }),
  useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
  useEffect: () => {},
}

function requireStub(name) {
  if (name === 'react') return React
  throw new Error(`unexpected require: ${name}`)
}

vm.createContext(sandbox)
vm.runInContext(source, sandbox, { filename: 'client.js' })

const loaded = windowStub.__loaded
assert.ok(loaded, 'module registered through window.__ModuleLoader__')
assert.equal(loaded.id, 'dsh-prompt-optimizer')

const exports = loaded.factory(requireStub)
assert.equal(exports.name, 'dsh-prompt-optimizer')
assert.equal(exports.inject.join(','), 'slots,locale,layout,connection')
assert.equal(typeof exports.apply, 'function')

// ---- fake host ctx ----------------------------------------------------------
// Mimic the real timing: the shell's main and sidebar slots do not exist yet
// when the plugin's apply() runs. A direct register() before ready would throw,
// so the plugin must use slots.inject() for both registrations.
const slotCallbacks = new Map()
const slotReady = { main: false, 'sidebar.panellist': false }
const ctx = {
  slots: {
    register(meta, render) {
      if (meta.name === 'main' && !slotReady.main) throw new Error('main slot is not available yet')
      if (meta.name === 'sidebar.panellist' && !slotReady['sidebar.panellist']) {
        throw new Error('sidebar slot is not available yet')
      }
      registrations.push({ meta, render })
      return () => {}
    },
    inject(name, callback) {
      injected.push(name)
      slotCallbacks.set(name, callback)
      return () => slotCallbacks.delete(name)
    },
  },
  effect(callback) {
    return callback()
  },
  get() {
    return undefined
  },
  inject() {
    return { dispose() {} }
  },
}

exports.apply(ctx)

// ---- registrations wait for their slots, then both land ----------------------
assert.ok(styleNodes.some((node) => node.attributes['data-dsh-prompt-optimizer'] === 'styles'))
assert.ok(injected.includes('sidebar.panellist'), 'sidebar slot injected')
assert.ok(injected.includes('main'), 'main slot injected')
assert.equal(registrations.length, 0, 'nothing registered before its slot exists')

// main arrives first, sidebar later: the sidebar entry must still register
slotReady.main = true
slotCallbacks.get('main')()
assert.equal(registrations.length, 1)
assert.equal(registrations[0].meta.name, 'main')
slotReady['sidebar.panellist'] = true
slotCallbacks.get('sidebar.panellist')()
assert.equal(registrations.length, 2, 'main panel + sidebar entry')
const main = registrations.find((entry) => entry.meta.name === 'main')
assert.equal(main.meta.key, 'prompt-optimizer')
const sidebar = registrations.find((entry) => entry.meta.name === 'sidebar.panellist')
assert.equal(sidebar.meta.id, 'prompt-optimizer')
assert.equal(sidebar.meta.order, 5)
assert.equal(sidebar.meta.label(), '提示词优化包')

// sidebar glyph renders an svg
const glyph = sidebar.render({ size: 18 })
assert.equal(typeof glyph.type, 'function')
const glyphTree = glyph.type(glyph.props)
assert.equal(glyphTree.type, 'span')
const iconElement = glyphTree.props.children
assert.equal(typeof iconElement.type, 'function')
const iconTree = iconElement.type(iconElement.props)
assert.equal(iconTree.type, 'svg')

// main panel initial render (state is null before the async host pull resolves)
const panelElement = main.render()
assert.equal(panelElement.type.name, 'PromptPanel')
const panelTree = panelElement.type(panelElement.props)
function collectText(node, out = []) {
  if (node === null || node === undefined || typeof node === 'boolean') return out
  if (typeof node === 'string' || typeof node === 'number') {
    out.push(String(node))
    return out
  }
  if (typeof node === 'object') {
    if (typeof node.type === 'function') return collectText(node.type(node.props), out)
    const children = node.props?.children
    const list = Array.isArray(children) ? children : children === undefined ? [] : [children]
    for (const child of list) collectText(child, out)
  }
  return out
}
const initialText = collectText(panelTree).join(' ')
assert.match(initialText, /提示词优化包/)
assert.match(initialText, /正在读取优化包状态/)

// ---- pure client helpers -----------------------------------------------------
const { publicQuiz } = await import(pathToFileURL(join(root, 'lib', 'quiz.js')).href)
const quiz = publicQuiz()
assert.equal(quiz.questions.length, 12)
assert.equal(quiz.questions[0].multi, true)

const { formatClock, normalizeIds, isAnswered, countAnswered, toggleAnswer, copyAnswers, sameAnswers } =
  exports.__test
assert.equal(formatClock(240), '04:00')
assert.equal(formatClock(65), '01:05')
assert.equal(formatClock(0), '00:00')
assert.equal(JSON.stringify(normalizeIds('student')), JSON.stringify(['student']))
assert.equal(JSON.stringify(normalizeIds(['student', 'backend'])), JSON.stringify(['student', 'backend']))
assert.equal(JSON.stringify(normalizeIds(undefined)), JSON.stringify([]))

const q1 = quiz.questions[0]
const q2 = quiz.questions[1]
let answers = {}
answers = toggleAnswer(q1, answers, 'student')
assert.equal(JSON.stringify(answers), JSON.stringify({ q1: ['student'] }))
answers = toggleAnswer(q1, answers, 'backend')
assert.equal(JSON.stringify(answers), JSON.stringify({ q1: ['student', 'backend'] }))
answers = toggleAnswer(q1, answers, 'student')
assert.equal(JSON.stringify(answers), JSON.stringify({ q1: ['backend'] }))
answers = toggleAnswer(q2, answers, 'beginner')
assert.equal(answers.q2, 'beginner')
assert.equal(isAnswered(q1, answers), true)
assert.equal(isAnswered(quiz.questions[2], answers), false)
assert.equal(countAnswered(quiz.questions, answers), 2)
assert.equal(countAnswered(quiz.questions, {}), 0)

const copied = copyAnswers({ q1: ['student', 'backend'], q2: 'beginner' })
copied.q1.push('frontend')
assert.equal(JSON.stringify(copied.q1), JSON.stringify(['student', 'backend', 'frontend']))
assert.equal(JSON.stringify(answers.q1), JSON.stringify(['backend']), 'copyAnswers returns a fresh array')
assert.equal(sameAnswers({ q1: ['student', 'backend'] }, { q1: ['backend', 'student'] }), true)
assert.equal(sameAnswers({ q1: ['student'] }, { q1: ['student', 'backend'] }), false)

console.log('browser half: OK')
