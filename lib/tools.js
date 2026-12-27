/**
 * dsh-prompt-optimizer — the six model-facing tools.
 *
 * ⑤ gate:   optimizer_quiz_get → optimizer_profile_submit
 * ④ gate:   optimizer_activate (requires the user's explicit confirmation)
 * ③ memory: optimizer_experience_search / optimizer_experience_add
 * status:   optimizer_status
 *
 * The full ①–⑥ behavioral rules live in lib/prompt.js and are injected only
 * after activation; this file owns the data-producing half.
 */

import { formatQuizText, publicQuiz, scoreAnswers } from './quiz.js'

/** Stable output contract shared by all six tools. */
const OUTPUT = {
  schema: { type: 'object', additionalProperties: true },
  render: (_args, value) => [{ type: 'text', text: value?.text ?? '' }],
}

function fail(message) {
  throw new Error(message)
}

function requireString(args, name, max) {
  const value = args?.[name]
  if (typeof value !== 'string' || value.trim() === '') fail(`参数 ${name} 必须是非空字符串`)
  const trimmed = value.trim()
  if ([...trimmed].length > max) fail(`参数 ${name} 最多 ${max} 个字符`)
  return trimmed
}

function optionalInteger(args, name, min, max) {
  const value = args?.[name]
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'number' || !Number.isInteger(value)) fail(`参数 ${name} 必须是整数`)
  if (value < min || value > max) fail(`参数 ${name} 必须在 ${min} 到 ${max} 之间`)
  return value
}

function clip(value, max) {
  const chars = [...String(value ?? '')]
  return chars.length > max ? `${chars.slice(0, max).join('')}…` : chars.join('')
}

function formatEntryText(entry, index) {
  const tags = Array.isArray(entry.tags) && entry.tags.length > 0 ? `\n   标签：${entry.tags.join('、')}` : ''
  return [
    `${index + 1}. ${clip(entry.scenario, 160)}`,
    `   原写法：${clip(entry.before, 300)}`,
    `   新写法：${clip(entry.after, 300)}`,
    `   收益：${clip(entry.benefit, 300)}`,
    `   风险：${clip(entry.risk, 300)}`,
    `   适用：${clip(entry.applicability, 300)}`,
    `   证据：${clip(entry.evidence, 300)}`,
  ].join('\n') + tags
}

const STAGE_LABELS = {
  onboarding: '尚未完成⑤个性化测试，优化包未启用',
  profiled: '已完成⑤画像，等待④方案确认后启用',
  active: '已启用',
}

/**
 * Build the six tools for one plugin instance.
 * @param options.state - persisted gate/profile state.
 * @param options.experiences - persisted experience store.
 * @param options.log - logger (reserved for future diagnostics).
 */
export function createOptimizerTools({ state, experiences, log = () => {} }) {
  void log

  const status = {
    name: 'optimizer_status',
    description:
      '查看提示词优化包状态：阶段（未测试/待启用/已启用）、语言风格卡、已确认方案与经验库条数。',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    output: OUTPUT,
    isConcurrencySafe: () => true,
    async execute() {
      const snap = state.snapshot()
      const card = snap.profile?.card ?? '（未完成）'
      const design = snap.design?.summary ? clip(snap.design.summary, 300) : '（未确认）'
      const lines = [
        `优化包状态：${STAGE_LABELS[snap.stage] ?? snap.stage}`,
        `语言风格卡：${card}`,
        `已确认方案：${design}`,
        `经验库：${experiences.count()} 条`,
      ]
      if (snap.stage === 'onboarding') {
        lines.push('下一步：调用 optimizer_quiz_get 完成⑤画像（≤4分钟），再完成④方案确认并调用 optimizer_activate。')
      } else if (snap.stage === 'profiled') {
        lines.push('下一步：给出④常规缺项与最多2个创意选项，用户确认后调用 optimizer_activate。')
      } else {
        lines.push('规则已启用；新对话会自动带上语言风格卡，改代码前先检索经验库。')
      }
      return {
        text: lines.join('\n'),
        stage: snap.stage,
        active: snap.active,
        card,
        design: snap.design?.summary ?? null,
        experienceCount: experiences.count(),
      }
    },
  }

  const quizGet = {
    name: 'optimizer_quiz_get',
    description:
      '返回⑤表达偏好测试的完整题目与选项文本（12题，4分钟内可答完），可直接一屏展示给用户，请用户按题号回复选项字母。',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    output: OUTPUT,
    isConcurrencySafe: () => true,
    async execute() {
      return { text: formatQuizText(), quiz: publicQuiz() }
    },
  }

  const profileSubmit = {
    name: 'optimizer_profile_submit',
    description:
      '保存⑤表达偏好测试答案并生成语言风格卡。answers 的键为题号 q1..q12，值为选项字母（A/B/C…）、选项 id 或选项原文；12题全部必填；第1题（q1 角色）可多选，用 + 连接（如 "A+B"）。',
    parameters: {
      type: 'object',
      properties: {
        answers: {
          type: 'object',
          additionalProperties: { type: 'string' },
          description:
            '题号→选项，例如 {"q1":"A+B","q2":"B",...}；12题全部必填；仅 q1 可用 + 多选',
        },
      },
      required: ['answers'],
      additionalProperties: false,
    },
    output: OUTPUT,
    async execute(args) {
      const profile = scoreAnswers(args?.answers)
      const snap = state.setProfile(profile)
      await state.flush()
      const active = snap.stage === 'active'
      const lines = ['⑤画像已保存，已生成语言风格卡：', profile.card]
      lines.push(
        active
          ? '优化包保持启用状态。'
          : '下一步：完成④方案确认（常规缺项+最多2个创意选项），用户确认后调用 optimizer_activate。',
      )
      return { text: lines.join('\n'), card: profile.card, stage: snap.stage, active }
    },
  }

  const activate = {
    name: 'optimizer_activate',
    description:
      '在⑤画像完成、④方案设计已获得用户明确确认后启用优化包。仅在用户明确确认后调用；designSummary 写已确认的结论（常规缺项+创意选项及用户选择）；未完成画像时会被拒绝。',
    parameters: {
      type: 'object',
      properties: {
        designSummary: {
          type: 'string',
          description: '已确认的方案结论：常规缺项、创意选项、用户选择与理由',
        },
        userConfirmed: {
          type: 'boolean',
          description: '用户是否已明确确认；必须为 true',
        },
      },
      required: ['designSummary', 'userConfirmed'],
      additionalProperties: false,
    },
    output: OUTPUT,
    async execute(args) {
      if (args?.userConfirmed !== true) {
        fail('必须先获得用户明确确认，再调用 optimizer_activate')
      }
      const summary = requireString(args, 'designSummary', 4000)
      const snap = state.activate({ summary, confirmedAt: new Date().toISOString() })
      await state.flush()
      return {
        text: [
          '优化包已启用。',
          `已确认方案：${summary}`,
          state.profile?.card ?? '',
          '后续编程任务将按已启用规则执行。',
        ]
          .filter(Boolean)
          .join('\n'),
        stage: snap.stage,
        active: snap.active,
      }
    },
  }

  const experienceSearch = {
    name: 'optimizer_experience_search',
    description:
      '检索③代码优化经验库（跨对话持久化）。改代码前调用，取最相关经验；默认返回3条。',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '任务/问题关键词或简述，例如“Python 重复日志拼接”' },
        limit: { type: 'integer', minimum: 1, maximum: 10, description: '最多返回条数，默认3' },
      },
      required: ['query'],
      additionalProperties: false,
    },
    output: OUTPUT,
    isConcurrencySafe: () => true,
    async execute(args) {
      const query = requireString(args, 'query', 500)
      const limit = optionalInteger(args, 'limit', 1, 10) ?? 3
      const hits = experiences.search(query, limit)
      if (hits.length === 0) {
        return {
          text: '经验库中没有匹配条目；按通用规则处理，不臆造经验。',
          entries: [],
          total: experiences.count(),
        }
      }
      const lines = [
        `找到 ${hits.length} 条相关经验（共 ${experiences.count()} 条）：`,
        ...hits.map(formatEntryText),
      ]
      return { text: lines.join('\n'), entries: hits, total: experiences.count() }
    },
  }

  const experienceAdd = {
    name: 'optimizer_experience_add',
    description:
      '把一条已验证有效的③代码优化经验写入经验库（跨对话可用）。仅在测试/运行验证通过且效率回退未超限后调用；各字段尽量简短。',
    parameters: {
      type: 'object',
      properties: {
        scenario: { type: 'string', description: '适用场景/问题（建议≤200字）' },
        before: { type: 'string', description: '原写法/原设计' },
        after: { type: 'string', description: '新写法/新设计' },
        benefit: { type: 'string', description: '收益（行数、耗时、复杂度等）' },
        risk: { type: 'string', description: '风险与边界' },
        applicability: { type: 'string', description: '适用条件' },
        evidence: { type: 'string', description: '验证证据（测试命令与结果、运行数据）' },
        tags: { type: 'array', items: { type: 'string' }, description: '可选标签，最多8个' },
        verified: { type: 'boolean', description: '是否已通过测试/运行验证；必须为 true' },
      },
      required: [
        'scenario',
        'before',
        'after',
        'benefit',
        'risk',
        'applicability',
        'evidence',
        'verified',
      ],
      additionalProperties: false,
    },
    output: OUTPUT,
    async execute(args) {
      if (args?.verified !== true) fail('只有验证通过（verified=true）的经验才能入库')
      const { entry, duplicate } = experiences.add({
        scenario: args.scenario,
        before: args.before,
        after: args.after,
        benefit: args.benefit,
        risk: args.risk,
        applicability: args.applicability,
        evidence: args.evidence,
        tags: args.tags,
        verified: true,
      })
      await experiences.flush()
      const text = duplicate
        ? `经验库中已存在同一条经验（${entry.id}），未重复写入；当前共 ${experiences.count()} 条。`
        : `经验已写入（${entry.id}），当前共 ${experiences.count()} 条；新对话已可检索。`
      return { text, id: entry.id, duplicate, count: experiences.count() }
    },
  }

  return {
    status,
    quizGet,
    profileSubmit,
    activate,
    experienceSearch,
    experienceAdd,
    all: [status, quizGet, profileSubmit, activate, experienceSearch, experienceAdd],
  }
}
