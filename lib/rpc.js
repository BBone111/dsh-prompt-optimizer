/**
 * dsh-prompt-optimizer — host-side RPC endpoints for the ⑤ UI window.
 *
 * The client half calls these over the authenticated /api carrier via
 * connection.rpc.call('/api', 'prompt-optimizer/<endpoint>', payload). Each
 * response follows the same envelope as the first-party channels:
 *   { type: 'server-response', rpcId, result: { ok: true, value: { ok: true, ... } } }
 * or on failure:
 *   { type: 'server-response', rpcId, result: { ok: false, error: { code, message, details } } }
 *
 * The model-facing tools remain the source of truth for ①–④; these routes
 * only serve the panel's ⑤ quiz / profile view / draft autosave.
 */

import {
  QUIZ_TIME_LIMIT_SECONDS,
  previewFromAnswers,
  publicQuiz,
  scoreAnswers,
} from './quiz.js'

/** Authenticated /api routes shared with the browser half. */
export const RPC_ROUTES = Object.freeze({
  state: '/api/prompt-optimizer/state',
  draft: '/api/prompt-optimizer/draft',
  preview: '/api/prompt-optimizer/preview',
  submit: '/api/prompt-optimizer/submit',
})

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function cleanOptionText(value, key) {
  if (typeof value !== 'string') throw new Error(`${key} 的选项必须是字符串`)
  const text = value.trim()
  if ([...text].length > 80) throw new Error(`${key} 的单个选项过长`)
  return text
}

/**
 * Accept the draft/submit payload shape: q1..q12 → string, except q1 may be a
 * string array. Unknown keys and empty values are ignored. Option validity is
 * checked later by preview/submit.
 */
export function sanitizeAnswers(raw) {
  if (raw === undefined || raw === null) return {}
  if (!isObject(raw)) throw new Error('answers 必须是对象')
  const cleaned = {}
  for (const [key, value] of Object.entries(raw)) {
    if (!/^q(?:[1-9]|1[0-2])$/.test(key)) continue
    if (Array.isArray(value)) {
      if (key !== 'q1') throw new Error(`${key} 只能单选`)
      if (value.length > 6) throw new Error('q1 最多选择 6 项')
      const ids = []
      for (const item of value) {
        const text = cleanOptionText(item, key)
        if (text && !ids.includes(text)) ids.push(text)
      }
      if (ids.length > 0) cleaned[key] = ids
    } else if (typeof value === 'string') {
      const text = cleanOptionText(value, key)
      if (text) cleaned[key] = text
    } else if (value !== undefined && value !== null) {
      throw new Error(`${key} 的值必须是字符串或字符串数组`)
    }
  }
  return cleaned
}

/** Serialisable state the browser half needs for the panel and quiz window. */
export function buildClientState(state, experiences) {
  const snap = state.snapshot()
  return {
    stage: snap.stage,
    active: snap.active,
    profile: snap.profile
      ? {
          card: snap.profile.card,
          answers: snap.profile.answers,
          labels: snap.profile.labels ?? null,
          completedAt: snap.profile.completedAt ?? null,
        }
      : null,
    design: snap.design
      ? { summary: snap.design.summary, confirmedAt: snap.design.confirmedAt ?? null }
      : null,
    draft: snap.draft ?? null,
    experienceCount: experiences.count(),
    quiz: publicQuiz(),
  }
}

/**
 * Build the request handler for the four routes.
 * @param options.state - persisted gate/profile/draft state.
 * @param options.experiences - experience store (count shown in the panel).
 * @param options.log - logger for unexpected handler errors.
 */
export function createRpcHandler({ state, experiences, log = () => {} }) {
  async function handleRpcRequest(endpoint, request) {
    let body
    try {
      body = await request.json()
    } catch {
      return Response.json({ error: 'body is not JSON' }, { status: 400 })
    }
    const rpcId = typeof body?.rpcId === 'string' ? body.rpcId : 'unknown'
    const respond = (result) => Response.json({ type: 'server-response', rpcId, result })
    const payload = isObject(body?.payload) ? body.payload : {}

    try {
      if (endpoint === 'state') {
        return respond({
          ok: true,
          value: { ok: true, state: buildClientState(state, experiences) },
        })
      }
      if (endpoint === 'draft') {
        const answers = sanitizeAnswers(payload.answers)
        const hasAnswers = Object.keys(answers).length > 0
        if (!hasAnswers) {
          state.clearDraft()
        } else {
          const remaining =
            typeof payload.remainingSeconds === 'number' && Number.isFinite(payload.remainingSeconds)
              ? Math.max(0, Math.min(QUIZ_TIME_LIMIT_SECONDS, Math.round(payload.remainingSeconds)))
              : null
          state.saveDraft(answers, remaining)
        }
        await state.flush()
        return respond({
          ok: true,
          value: { ok: true, state: buildClientState(state, experiences) },
        })
      }
      if (endpoint === 'preview') {
        const answers = sanitizeAnswers(payload.answers)
        return respond({ ok: true, value: { ok: true, preview: previewFromAnswers(answers) } })
      }
      if (endpoint === 'submit') {
        const answers = sanitizeAnswers(payload.answers)
        const profile = scoreAnswers(answers)
        // setProfile clears the in-progress draft; active stays active on re-test.
        state.setProfile(profile)
        await state.flush()
        return respond({
          ok: true,
          value: { ok: true, state: buildClientState(state, experiences) },
        })
      }
      return respond({
        ok: false,
        error: { code: 'NOT_FOUND', message: `未知端点：${endpoint}`, details: {} },
      })
    } catch (error) {
      const message = String(error?.message ?? error)
      log('warn', `dsh-prompt-optimizer: RPC ${endpoint} failed: ${message}`)
      return respond({
        ok: false,
        error: { code: 'BAD_REQUEST', message, details: {} },
      })
    }
  }

  return handleRpcRequest
}
