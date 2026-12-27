/**
 * dsh-prompt-optimizer — browser half (v0.2).
 *
 * Adds a left-sidebar entry and a panel with:
 *   - stage / confirmed ④ design / style-card summary
 *   - a ⑤ quiz window: 12 questions (q1 multi-select), 4-minute countdown,
 *     live style-card preview, per-answer autosave and resume-after-close
 *
 * The host half owns state and validation; this module only renders and calls
 * the authenticated /api/prompt-optimizer/* routes through Connection RPC.
 */

window.__ModuleLoader__.load({
  id: 'dsh-prompt-optimizer',
  factory: (require) => {
    var module = { exports: {} }
    var exports = module.exports
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' })

    const React = require('react')
    const { createElement: h, useCallback, useEffect, useRef, useState } = React

    const PANEL_ID = 'prompt-optimizer'
    const SIDEBAR_ORDER = 5
    const CHANNEL = '/api'
    const ENDPOINTS = {
      state: 'prompt-optimizer/state',
      draft: 'prompt-optimizer/draft',
      preview: 'prompt-optimizer/preview',
      submit: 'prompt-optimizer/submit',
    }
    const STAGE_LABELS = { onboarding: '尚未测试', profiled: '待启用', active: '已启用' }
    const STAGE_HINTS = {
      onboarding: '启用前需完成 ⑤ 测试，并在对话中完成 ④ 方案确认。',
      profiled: '⑤ 已完成；回到对话让助手给出 ④ 方案确认，确认后优化包才会启用。',
      active: '已启用；新对话会自动带上语言风格卡。',
    }
    const SAVE_LABELS = {
      saving: '自动保存中…',
      saved: '已自动保存',
      error: '自动保存失败，请检查连接',
    }

    const CSS = `
.po-page{position:relative;box-sizing:border-box;width:100%;max-width:100%;min-width:0;overflow-x:hidden;height:100%;min-height:0;display:flex;flex-direction:column;color:var(--dsw-alias-label-primary,#1f2328);padding-top:calc(28px + var(--dsh-frame-top-clearance,0px))}
.po-head{box-sizing:border-box;width:100%;min-width:0;display:flex;align-items:flex-start;justify-content:space-between;gap:16px;padding:0 max(clamp(16px,4vw,48px),calc((100% - 980px)/2)) 14px;flex:0 0 auto}
.po-headText{display:flex;flex-direction:column;gap:6px;min-width:0}
.po-title{margin:0;font-size:18px;line-height:26px;font-weight:600}
.po-sub{margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,#6b7280);max-width:78ch}
.po-pill{flex:0 0 auto;display:inline-flex;align-items:center;gap:6px;height:26px;padding:0 10px;border-radius:13px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,#6b7280);background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.1))}
.po-pill[data-stage="active"]{color:#0f7a4a;background:rgba(38,196,125,.14)}
.po-pill[data-stage="profiled"]{color:#8a5a00;background:rgba(245,158,11,.16)}
.po-dot{width:7px;height:7px;border-radius:50%;background:currentColor;opacity:.7}
.po-body{box-sizing:border-box;width:100%;min-width:0;flex:1 1 auto;min-height:0;overflow-y:auto;overflow-x:hidden;padding:0 max(clamp(16px,4vw,48px),calc((100% - 980px)/2)) 64px;display:flex;flex-direction:column;gap:12px}
.po-card{box-sizing:border-box;min-width:0;background:var(--dsw-alias-settings-card-fill,var(--dsw-alias-bg-layer-1,#fff));border:.5px solid var(--dsw-alias-settings-card-stroke,var(--dsw-alias-border-l1,rgba(0,0,0,.08)));border-radius:16px;padding:14px 16px;display:flex;flex-direction:column;gap:10px}
.po-h2{margin:0;font-size:13px;line-height:20px;font-weight:600}
.po-h3{margin:0;font-size:12px;line-height:18px;font-weight:600;color:var(--dsw-alias-label-secondary,#6b7280)}
.po-kv{min-width:0;display:grid;grid-template-columns:92px minmax(0,1fr);gap:6px 12px;font-size:12px;line-height:18px}
.po-k{color:var(--dsw-alias-label-secondary,#6b7280)}
.po-v{min-width:0;color:var(--dsw-alias-label-primary,#1f2328);word-break:break-word;overflow-wrap:anywhere}
.po-cardText{margin:0;min-width:0;font-size:13px;line-height:21px;white-space:pre-wrap;word-break:break-word;overflow-wrap:anywhere;background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.08));border-radius:10px;padding:10px 12px}
.po-muted{margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,#6b7280)}
.po-hint{margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary,#9ca3af)}
.po-notice{margin:0;padding:8px 12px;border-radius:10px;font-size:12px;line-height:18px;color:#0f7a4a;background:rgba(38,196,125,.12)}
.po-error{margin:0;font-size:12px;line-height:18px;color:#b91c1c}
.po-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:32px;padding:0 12px;border-radius:9px;border:.5px solid var(--dsw-alias-border-l1,rgba(0,0,0,.12));background:transparent;color:inherit;font-size:12px;line-height:18px;cursor:pointer}
.po-btn:hover{border-color:var(--dsw-alias-brand-primary,#4d6bfe)}
.po-btn:disabled{opacity:.5;cursor:not-allowed}
.po-btnPrimary{background:var(--dsw-alias-brand-primary,#4d6bfe);color:#fff;border-color:transparent}
.po-btnPrimary:hover{filter:brightness(1.04)}
.po-btnRow{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.po-foot{margin:2px 0 0;font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary,#9ca3af)}
.po-modalBackdrop{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(0,0,0,.45)}
.po-modal{width:min(1020px,100%);max-height:90vh;display:flex;flex-direction:column;background:var(--dsw-alias-bg-layer-1,#fff);border:.5px solid var(--dsw-alias-border-l1,rgba(0,0,0,.1));border-radius:16px;box-shadow:0 18px 60px rgba(0,0,0,.25);overflow:hidden;color:var(--dsw-alias-label-primary,#1f2328)}
.po-modalHead{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:16px 18px 12px;border-bottom:.5px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));flex:0 0 auto}
.po-modalTitle{margin:0;font-size:16px;line-height:24px;font-weight:600}
.po-modalMeta{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:6px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,#6b7280)}
.po-badge{display:inline-flex;align-items:center;height:22px;padding:0 8px;border-radius:11px;background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.1));font-size:12px;line-height:18px}
.po-badge[data-expired="true"]{color:#b91c1c;background:rgba(239,68,68,.12)}
.po-close{border:0;background:transparent;color:var(--dsw-alias-label-secondary,#6b7280);font-size:20px;line-height:24px;cursor:pointer;padding:0 4px;border-radius:6px}
.po-close:hover{background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.1))}
.po-modalBody{display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:16px;padding:14px 18px;min-height:0;overflow:auto;flex:1 1 auto}
.po-questions{display:flex;flex-direction:column;gap:10px;min-width:0}
.po-question{border:.5px solid var(--dsw-alias-border-l1,rgba(0,0,0,.1));border-radius:12px;padding:10px 12px;display:flex;flex-direction:column;gap:8px;background:var(--dsw-alias-bg-layer-1,#fff)}
.po-qhead{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}
.po-qnum{font-weight:600;font-size:13px;line-height:20px;color:var(--dsw-alias-brand-primary,#4d6bfe);flex:0 0 auto}
.po-qtitle{font-size:13px;line-height:20px;font-weight:600}
.po-tag{font-size:11px;line-height:16px;padding:1px 6px;border-radius:6px;background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.1));color:var(--dsw-alias-label-secondary,#6b7280)}
.po-options{display:flex;flex-wrap:wrap;gap:6px}
.po-option{display:inline-flex;align-items:center;gap:6px;border:.5px solid var(--dsw-alias-border-l1,rgba(0,0,0,.12));background:transparent;color:inherit;border-radius:8px;padding:5px 8px;font-size:12px;line-height:18px;cursor:pointer;text-align:left}
.po-option:hover{border-color:var(--dsw-alias-brand-primary,#4d6bfe)}
.po-option[data-selected="true"]{border-color:var(--dsw-alias-brand-primary,#4d6bfe);background:rgba(77,107,254,.10);color:var(--dsw-alias-brand-primary,#4d6bfe);font-weight:600}
.po-optionKey{font-size:11px;line-height:16px;min-width:14px;text-align:center;opacity:.8}
.po-preview{display:flex;flex-direction:column;gap:8px;min-width:0;align-self:start;position:sticky;top:0}
.po-previewCard{border:.5px solid var(--dsw-alias-border-l1,rgba(0,0,0,.1));border-radius:12px;padding:10px 12px;background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.06));display:flex;flex-direction:column;gap:8px}
.po-previewItem{display:grid;grid-template-columns:64px minmax(0,1fr);gap:8px;font-size:12px;line-height:18px}
.po-previewLabel{color:var(--dsw-alias-label-secondary,#6b7280)}
.po-previewValue{word-break:break-word}
.po-previewValue[data-pending="true"]{color:var(--dsw-alias-label-tertiary,#9ca3af)}
.po-progress{height:6px;border-radius:3px;background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.18));overflow:hidden}
.po-progressBar{height:100%;border-radius:3px;background:var(--dsw-alias-brand-primary,#4d6bfe);transition:width 180ms ease}
.po-modalFoot{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:12px 18px;border-top:.5px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08));flex:0 0 auto}
.po-saveState{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,#6b7280)}
@media (max-width:760px){.po-modalBody{grid-template-columns:minmax(0,1fr)}.po-preview{position:static}}
@media (prefers-reduced-motion:reduce){.po-progressBar{transition:none}}
`

    // ---- small pure helpers (also exported as `__test` for smoke tests) ----
    function formatClock(seconds) {
      const safe = Math.max(0, Math.floor(Number(seconds) || 0))
      const minutes = String(Math.floor(safe / 60)).padStart(2, '0')
      const rest = String(safe % 60).padStart(2, '0')
      return `${minutes}:${rest}`
    }

    function isMultiQuestion(question) {
      return question?.multi === true || question?.id === 'q1'
    }

    function normalizeIds(value) {
      if (Array.isArray(value)) return value.filter((item) => typeof item === 'string' && item !== '')
      if (typeof value === 'string' && value !== '') return [value]
      return []
    }

    function isAnswered(question, answers) {
      return normalizeIds(answers?.[question.id]).length > 0
    }

    function countAnswered(questions, answers) {
      let count = 0
      for (const question of questions) if (isAnswered(question, answers)) count += 1
      return count
    }

    function toggleAnswer(question, answers, optionId) {
      const current = answers && typeof answers === 'object' ? answers : {}
      const next = { ...current }
      if (isMultiQuestion(question)) {
        const ids = normalizeIds(current[question.id])
        const updated = ids.includes(optionId) ? ids.filter((id) => id !== optionId) : [...ids, optionId]
        if (updated.length === 0) delete next[question.id]
        else next[question.id] = updated
        return next
      }
      next[question.id] = optionId
      return next
    }

    function copyAnswers(answers) {
      const next = {}
      for (const [key, value] of Object.entries(answers ?? {})) {
        next[key] = Array.isArray(value) ? [...value] : value
      }
      return next
    }

    function sameAnswers(left, right) {
      const snapshot = (answers) => {
        const out = {}
        for (const key of Object.keys(answers ?? {}).sort()) {
          const value = answers[key]
          if (Array.isArray(value)) out[key] = [...value].map(String).sort()
          else if (value !== undefined && value !== null && String(value).trim() !== '') out[key] = String(value)
        }
        return JSON.stringify(out)
      }
      return snapshot(left) === snapshot(right)
    }

    function errorText(error) {
      if (!error) return '未知错误'
      if (typeof error === 'string') return error
      return error.message || String(error)
    }

    // ---- host connection / RPC ---------------------------------------------
    let hostConnection

    function connectionOf(ctx) {
      if (hostConnection) return hostConnection
      try {
        const service = ctx.get('connection')
        if (service) hostConnection = service
      } catch (error) {
        /* service not ready */
      }
      return hostConnection
    }

    async function callHost(ctx, endpoint, payload) {
      const connection = connectionOf(ctx)
      if (!connection?.rpc?.call) throw new Error('与 DSH 的连接尚未就绪，请稍后重试')
      const result = await connection.rpc.call(CHANNEL, endpoint, payload ?? {})
      if (!result || typeof result !== 'object') throw new Error('宿主返回为空')
      if (result.ok !== true) {
        throw new Error(result?.error?.message || result?.error?.code || '宿主调用失败')
      }
      const envelope = result.value
      if (!envelope || envelope.ok !== true) {
        throw new Error(envelope?.error?.message || envelope?.message || '宿主拒绝了请求')
      }
      return envelope
    }

    // ---- glyphs -------------------------------------------------------------
    function ChecklistIcon({ size = 18 }) {
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 20 20',
          fill: 'none',
          'aria-hidden': 'true',
          focusable: 'false',
          style: { display: 'block' },
        },
        h('rect', { x: 3.2, y: 2.5, width: 13.6, height: 15, rx: 2.4, stroke: 'currentColor', strokeWidth: 1.4 }),
        h('path', {
          d: 'M7 6.2h6M7 10h4.2M7 13.8h2.4',
          stroke: 'currentColor',
          strokeWidth: 1.4,
          strokeLinecap: 'round',
        }),
        h('path', {
          d: 'M14.6 11.2l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7.7-1.8Z',
          fill: 'currentColor',
        }),
      )
    }

    function SidebarGlyph({ size }) {
      return h('span', { style: { display: 'block' } }, h(ChecklistIcon, { size: size || 18 }))
    }

    // ---- panel --------------------------------------------------------------
    function PromptPanel({ ctx }) {
      const [state, setState] = useState(null)
      const [loading, setLoading] = useState(true)
      const [error, setError] = useState('')
      const [notice, setNotice] = useState('')
      const [quizOpen, setQuizOpen] = useState(false)
      const [quizInit, setQuizInit] = useState(null)

      const loadState = useCallback(async () => {
        setLoading(true)
        setError('')
        try {
          const result = await callHost(ctx, ENDPOINTS.state)
          setState(result.state)
        } catch (loadError) {
          setError(errorText(loadError))
        } finally {
          setLoading(false)
        }
      }, [ctx])

      useEffect(() => {
        void loadState()
      }, [loadState])

      useEffect(() => {
        if (!notice) return undefined
        const timer = window.setTimeout(() => setNotice(''), 4000)
        return () => window.clearTimeout(timer)
      }, [notice])

      async function openQuiz() {
        setError('')
        try {
          const result = await callHost(ctx, ENDPOINTS.state)
          const fresh = result.state
          setState(fresh)
          const draftAnswers =
            fresh.draft && fresh.draft.answers && typeof fresh.draft.answers === 'object'
              ? fresh.draft.answers
              : null
          const hasDraft = Boolean(draftAnswers && Object.keys(draftAnswers).length > 0)
          const baseAnswers = hasDraft ? draftAnswers : fresh.profile?.answers ?? {}
          const remaining =
            fresh.draft && typeof fresh.draft.remainingSeconds === 'number'
              ? fresh.draft.remainingSeconds
              : fresh.quiz?.timeLimitSeconds ?? 240
          setQuizInit({ answers: copyAnswers(baseAnswers), remaining, resumed: hasDraft })
          setQuizOpen(true)
        } catch (openError) {
          setError(errorText(openError))
        }
      }

      function handleSubmitted(nextState) {
        setState(nextState)
        setQuizOpen(false)
        setNotice('⑤ 画像已保存，语言风格卡已更新')
        setError('')
      }

      const stage = state?.stage ?? 'onboarding'
      const stageLabel = STAGE_LABELS[stage] ?? stage
      const stageHint = STAGE_HINTS[stage] ?? ''
      const hasDraft = Boolean(
        state?.draft && state.draft.answers && Object.keys(state.draft.answers).length > 0,
      )
      const profileCard = state?.profile?.card ?? ''

      const body = []
      if (error) body.push(h('p', { className: 'po-error', key: 'error' }, error))
      if (notice) body.push(h('p', { className: 'po-notice', key: 'notice' }, notice))
      if (loading && !state) {
        body.push(h('p', { className: 'po-muted', key: 'loading' }, '正在读取优化包状态…'))
      } else if (!state) {
        body.push(
          h(
            'section',
            { className: 'po-card', key: 'retry' },
            h('p', { className: 'po-muted' }, '未能读取优化包状态。'),
            h(
              'div',
              { className: 'po-btnRow' },
              h('button', { type: 'button', className: 'po-btn po-btnPrimary', onClick: () => void loadState() }, '重试'),
            ),
          ),
        )
      } else {
        body.push(
          h(
            'section',
            { className: 'po-card', key: 'status' },
            h('h2', { className: 'po-h2' }, '当前状态'),
            h(
              'div',
              { className: 'po-kv' },
              h('span', { className: 'po-k' }, '阶段'),
              h('span', { className: 'po-v' }, stageLabel),
              h('span', { className: 'po-k' }, '④ 已确认方案'),
              h('span', { className: 'po-v' }, state.design?.summary || '尚未确认'),
              h('span', { className: 'po-k' }, '经验库'),
              h('span', { className: 'po-v' }, `${state.experienceCount ?? 0} 条`),
            ),
            h('p', { className: 'po-hint' }, stageHint),
          ),
        )
        body.push(
          h(
            'section',
            { className: 'po-card', key: 'card' },
            h('h2', { className: 'po-h2' }, '语言风格卡'),
            profileCard
              ? h('p', { className: 'po-cardText' }, profileCard)
              : h('p', { className: 'po-muted' }, '尚未完成 ⑤ 测试；完成后会显示在这里，并在启用后自动注入每次编程任务。'),
          ),
        )
        body.push(
          h(
            'section',
            { className: 'po-card', key: 'quiz' },
            h('h2', { className: 'po-h2' }, '⑤ 表达偏好测试'),
            h(
              'p',
              { className: 'po-muted' },
              '12 题，约 4 分钟；窗口内支持实时风格预览、进度与倒计时，进度会自动保存，关闭后可继续。第 1 题（角色）可多选。',
            ),
            hasDraft
              ? h('p', { className: 'po-hint' }, '检测到未提交的测试进度，打开后会接着上次继续。')
              : null,
            h(
              'div',
              { className: 'po-btnRow' },
              h(
                'button',
                {
                  type: 'button',
                  className: state.profile ? 'po-btn po-btnGhost' : 'po-btn po-btnPrimary',
                  onClick: () => void openQuiz(),
                },
                state.profile ? '重新测试 / 修改画像' : '开始 ⑤ 测试（约 4 分钟）',
              ),
            ),
          ),
        )
        body.push(
          h('p', { className: 'po-foot', key: 'foot' }, 'v0.2：⑤ 画像窗口；④ 方案确认与启用仍在对话中完成。数据只保存在本机 DSH 目录。'),
        )
      }

      return h(
        'div',
        { className: 'po-page' },
        h(
          'header',
          { className: 'po-head' },
          h(
            'div',
            { className: 'po-headText' },
            h('h1', { className: 'po-title' }, '提示词优化包'),
            h(
              'p',
              { className: 'po-sub' },
              '⑤ 画像 → ④ 方案确认 → 启用 → ① 自测 / ③ 经验库。数据只保存在本机 DSH 目录。',
            ),
          ),
          state
            ? h(
                'span',
                { className: 'po-pill', 'data-stage': stage, 'aria-live': 'polite' },
                h('span', { className: 'po-dot' }),
                stageLabel,
              )
            : null,
        ),
        h('div', { className: 'po-body' }, body),
        quizOpen && state?.quiz && quizInit
          ? h(QuizModal, {
              ctx,
              quiz: state.quiz,
              initial: quizInit,
              onClose: () => setQuizOpen(false),
              onSubmitted: handleSubmitted,
            })
          : null,
      )
    }

    // ---- quiz window --------------------------------------------------------
    function QuizModal({ ctx, quiz, initial, onClose, onSubmitted }) {
      const questions = quiz.questions
      const [answers, setAnswers] = useState(() => copyAnswers(initial.answers))
      const [remaining, setRemaining] = useState(
        typeof initial.remaining === 'number' ? initial.remaining : quiz.timeLimitSeconds ?? 240,
      )
      const [preview, setPreview] = useState(null)
      const [previewError, setPreviewError] = useState('')
      const [submitError, setSubmitError] = useState('')
      const [submitting, setSubmitting] = useState(false)
      const [saveState, setSaveState] = useState('')

      const answersRef = useRef(answers)
      const remainingRef = useRef(remaining)
      const aliveRef = useRef(true)
      const previewSeq = useRef(0)
      const draftTimerRef = useRef(0)
      const draftInFlightRef = useRef(null)
      const firstDraftEffect = useRef(true)

      useEffect(() => {
        aliveRef.current = true
        return () => {
          aliveRef.current = false
        }
      }, [])

      // countdown; at 0 it stops and the window still allows submitting
      useEffect(() => {
        const timer = window.setInterval(() => {
          setRemaining((value) => {
            if (value <= 0) return 0
            const next = value - 1
            remainingRef.current = next
            return next
          })
        }, 1000)
        return () => window.clearInterval(timer)
      }, [])

      // live preview (debounced; latest request wins)
      useEffect(() => {
        const seq = (previewSeq.current += 1)
        const timer = window.setTimeout(() => {
          callHost(ctx, ENDPOINTS.preview, { answers })
            .then((result) => {
              if (!aliveRef.current || seq !== previewSeq.current) return
              setPreview(result.preview)
              setPreviewError('')
            })
            .catch((previewFailure) => {
              if (!aliveRef.current || seq !== previewSeq.current) return
              setPreviewError(errorText(previewFailure))
            })
        }, 120)
        return () => window.clearTimeout(timer)
      }, [answers, ctx])

      // autosave on every answer change (skip the initial mount)
      useEffect(() => {
        if (firstDraftEffect.current) {
          firstDraftEffect.current = false
          return undefined
        }
        setSaveState('saving')
        const timer = window.setTimeout(() => {
          const promise = callHost(ctx, ENDPOINTS.draft, {
            answers,
            remainingSeconds: remainingRef.current,
          })
            .then(() => {
              if (aliveRef.current) setSaveState('saved')
            })
            .catch(() => {
              if (aliveRef.current) setSaveState('error')
            })
            .finally(() => {
              if (draftInFlightRef.current === promise) draftInFlightRef.current = null
            })
          draftInFlightRef.current = promise
        }, 400)
        draftTimerRef.current = timer
        return () => window.clearTimeout(timer)
      }, [answers, ctx])

      function pick(question, optionId) {
        const next = toggleAnswer(question, answersRef.current, optionId)
        answersRef.current = next
        setAnswers(next)
      }

      async function handleClose() {
        window.clearTimeout(draftTimerRef.current)
        try {
          if (draftInFlightRef.current) await draftInFlightRef.current.catch(() => {})
          const keepDraft = initial.resumed || !sameAnswers(answersRef.current, initial.answers)
          await callHost(ctx, ENDPOINTS.draft, {
            answers: keepDraft ? answersRef.current : {},
            remainingSeconds: remainingRef.current,
          })
        } catch (closeFailure) {
          /* closing must still work if the host is unreachable */
        }
        onClose()
      }

      async function handleSubmit() {
        if (submitting) return
        if (countAnswered(questions, answersRef.current) !== questions.length) {
          setSubmitError('还有题目未作答，请补全后再提交。')
          return
        }
        setSubmitting(true)
        setSubmitError('')
        window.clearTimeout(draftTimerRef.current)
        try {
          if (draftInFlightRef.current) await draftInFlightRef.current.catch(() => {})
          const result = await callHost(ctx, ENDPOINTS.submit, { answers: answersRef.current })
          if (aliveRef.current) onSubmitted(result.state)
        } catch (submitFailure) {
          if (aliveRef.current) {
            setSubmitError(errorText(submitFailure))
            setSubmitting(false)
          }
        }
      }

      const answered = countAnswered(questions, answers)
      const complete = answered === questions.length
      const expired = remaining <= 0
      const saveLabel = SAVE_LABELS[saveState] ?? ''

      const previewNode = previewError
        ? h('p', { className: 'po-error' }, previewError)
        : preview
          ? h(
              'div',
              { className: 'po-previewCard' },
              preview.items.map((item) =>
                h(
                  'div',
                  { className: 'po-previewItem', key: item.label },
                  h('span', { className: 'po-previewLabel' }, item.label),
                  h('span', { className: 'po-previewValue', 'data-pending': item.pending ? 'true' : 'false' }, item.value),
                ),
              ),
              h('p', { className: 'po-hint' }, '未答项显示为“待选择”；提交后生成正式风格卡。'),
            )
          : h('p', { className: 'po-muted' }, '正在生成预览…')

      return h(
        'div',
        { className: 'po-modalBackdrop' },
        h(
          'div',
          {
            className: 'po-modal',
            role: 'dialog',
            'aria-modal': 'true',
            'aria-label': '⑤ 表达偏好测试',
          },
          h(
            'div',
            { className: 'po-modalHead' },
            h(
              'div',
              null,
              h('h2', { className: 'po-modalTitle' }, '⑤ 表达偏好测试'),
              h(
                'div',
                { className: 'po-modalMeta' },
                h('span', { className: `po-badge${expired ? '' : ''}`, 'data-expired': expired ? 'true' : 'false' }, expired ? '已超时，可继续提交' : `剩余 ${formatClock(remaining)}`),
                h('span', { className: 'po-badge' }, `已答 ${answered}/${questions.length}`),
                initial.resumed ? h('span', { className: 'po-badge' }, '已恢复上次进度') : null,
                h('span', null, '进度会自动保存，关闭后可继续'),
              ),
              h('div', { className: 'po-progress', style: { marginTop: '8px' } },
                h('div', { className: 'po-progressBar', style: { width: `${Math.round((answered / questions.length) * 100)}%` } }),
              ),
            ),
            h('button', { type: 'button', className: 'po-close', 'aria-label': '保存并关闭', onClick: () => void handleClose() }, '×'),
          ),
          h(
            'div',
            { className: 'po-modalBody' },
            h(
              'div',
              { className: 'po-questions' },
              questions.map((question, index) => {
                const selectedIds = normalizeIds(answers[question.id])
                return h(
                  'div',
                  { className: 'po-question', key: question.id },
                  h(
                    'div',
                    { className: 'po-qhead' },
                    h('span', { className: 'po-qnum' }, `${index + 1}`),
                    h('span', { className: 'po-qtitle' }, question.title),
                    isMultiQuestion(question) ? h('span', { className: 'po-tag' }, '可多选') : null,
                  ),
                  h(
                    'div',
                    { className: 'po-options' },
                    question.options.map((option) => {
                      const selected = selectedIds.includes(option.id)
                      return h(
                        'button',
                        {
                          key: option.id,
                          type: 'button',
                          className: 'po-option',
                          'data-selected': selected ? 'true' : 'false',
                          'aria-pressed': selected ? 'true' : 'false',
                          onClick: () => pick(question, option.id),
                        },
                        h('span', { className: 'po-optionKey' }, option.key),
                        h('span', null, option.label),
                      )
                    }),
                  ),
                )
              }),
            ),
            h('aside', { className: 'po-preview' }, h('h3', { className: 'po-h3' }, '语言风格卡 · 实时预览'), previewNode),
          ),
          h(
            'div',
            { className: 'po-modalFoot' },
            h(
              'span',
              { className: 'po-saveState' },
              saveLabel
                ? `${saveLabel}${initial.resumed ? ' · 已恢复上次进度' : ''}`
                : initial.resumed
                  ? '已恢复上次进度'
                  : '进度会自动保存',
            ),
            h(
              'div',
              { className: 'po-btnRow' },
              complete
                ? h('span', { className: 'po-hint' }, '12 题已答完')
                : h('span', { className: 'po-hint' }, `还差 ${questions.length - answered} 题`),
              h('button', { type: 'button', className: 'po-btn', onClick: () => void handleClose() }, '保存并关闭'),
              h(
                'button',
                {
                  type: 'button',
                  className: 'po-btn po-btnPrimary',
                  disabled: !complete || submitting,
                  onClick: () => void handleSubmit(),
                },
                submitting ? '提交中…' : '提交 ⑤ 画像',
              ),
            ),
          ),
          submitError ? h('p', { className: 'po-error', style: { padding: '0 18px 12px' } }, submitError) : null,
        ),
      )
    }

    // ---- mount --------------------------------------------------------------
    function mount(ctx) {
      ctx.effect(() => {
        const style = document.createElement('style')
        style.setAttribute('data-dsh-prompt-optimizer', 'styles')
        style.textContent = CSS
        document.head.appendChild(style)
        return () => style.remove()
      }, 'dsh-prompt-optimizer: styles')

      // Wait for each slot to exist before registering into it. Registering a
      // keyed main panel directly during apply can throw before the shell has
      // mounted the slot, which used to abort this function before the sidebar
      // entry was registered. Sidebar first keeps the entry available even if
      // the main slot arrives later.
      ctx.effect(
        () =>
          ctx.slots.inject('sidebar.panellist', () => {
            const off = ctx.slots.register(
              { name: 'sidebar.panellist', id: PANEL_ID, order: SIDEBAR_ORDER, label: () => '提示词优化包' },
              (owner) => h(SidebarGlyph, { size: (owner && owner.size) || 18 }),
            )
            return () => {
              if (typeof off === 'function') off()
            }
          }),
        'dsh-prompt-optimizer: sidebar panel',
      )

      ctx.effect(
        () =>
          ctx.slots.inject('main', () => {
            const off = ctx.slots.register({ name: 'main', key: PANEL_ID }, () => h(PromptPanel, { ctx }))
            return () => {
              if (typeof off === 'function') off()
            }
          }),
        'dsh-prompt-optimizer: main panel',
      )

      // The connection may already exist or arrive later; the panel also
      // throws a friendly retry error if the first pull runs too early.
      try {
        hostConnection = ctx.get('connection') ?? undefined
      } catch (error) {
        /* not ready yet */
      }
      ctx.inject(['connection'], (connectionCtx) => {
        hostConnection = connectionCtx.connection
      })
    }

    exports.name = 'dsh-prompt-optimizer'
    exports.inject = ['slots', 'locale', 'layout', 'connection']
    exports.apply = function apply(ctx) {
      try {
        mount(ctx)
      } catch (error) {
        console.error('[dsh-prompt-optimizer] mount failed; the panel is missing for this session.', error)
      }
    }
    exports.__test = {
      formatClock,
      normalizeIds,
      isAnswered,
      countAnswered,
      toggleAnswer,
      copyAnswers,
      sameAnswers,
    }

    return module.exports
  },
})
