/**
 * dsh-prompt-optimizer — ⑤ 4-minute expression-preference quiz.
 *
 * This is deliberately an *expression preference* profile, not a clinical or
 * psychometric personality diagnosis. Every item maps to one concrete output
 * parameter (role, structure, length, format, jargon density, ...), so the
 * result is directly usable as a "language style card" injected into the
 * prompt. Twelve single-choice items keep the whole run under four minutes.
 */

export const QUIZ_VERSION = 1
export const QUIZ_TIME_LIMIT_SECONDS = 240
export const QUIZ_TITLE = '⑤ 表达偏好测试'

/**
 * @typedef {{ id: string, label: string, cardLabel?: string }} QuizOption
 * @typedef {{ id: string, dim: string, title: string, options: QuizOption[] }} QuizQuestion
 */

/** @type {QuizQuestion[]} */
const QUESTIONS = [
  {
    id: 'q1',
    dim: 'role',
    title: '你目前的职业/角色更接近哪类？',
    options: [
      { id: 'student', label: '学生' },
      { id: 'backend', label: '后端开发' },
      { id: 'frontend', label: '前端开发' },
      { id: 'fullstack', label: '全栈开发' },
      { id: 'data', label: '数据 / AI' },
      { id: 'other', label: '其他' },
    ],
  },
  {
    id: 'q2',
    dim: 'proficiency',
    title: '你对该领域技术的熟练度？',
    options: [
      { id: 'beginner', label: '入门' },
      { id: 'intermediate', label: '中级' },
      { id: 'advanced', label: '熟练' },
    ],
  },
  {
    id: 'q3',
    dim: 'structure',
    title: '理解一个新概念时，你更希望先看到什么？',
    options: [
      { id: 'conclusion_first', label: '先给结论/要点，再解释', cardLabel: '结论先行，再解释' },
      { id: 'process_first', label: '先给推导/过程，最后结论', cardLabel: '先过程后结论' },
      { id: 'example_first', label: '先看例子，再总结', cardLabel: '先例子后总结' },
    ],
  },
  {
    id: 'q4',
    dim: 'abstraction',
    title: '遇到抽象概念时，你希望怎么讲？',
    options: [
      { id: 'definition', label: '直接给定义和术语', cardLabel: '定义/术语直给' },
      { id: 'analogy', label: '用生活类比帮助理解', cardLabel: '生活类比' },
      { id: 'both', label: '两者都要', cardLabel: '定义+类比' },
    ],
  },
  {
    id: 'q5',
    dim: 'detail',
    title: '默认希望回答多详细？',
    options: [
      { id: 'concise', label: '简短，尽量一屏内', cardLabel: '尽量简短（约一屏）' },
      { id: 'standard', label: '适中，关键处展开', cardLabel: '适中，关键处展开' },
      { id: 'detailed', label: '详细步骤，不怕长', cardLabel: '详细步骤，不怕长' },
    ],
  },
  {
    id: 'q6',
    dim: 'format',
    title: '最顺眼的呈现格式是？',
    options: [
      { id: 'bullets', label: '分点清单', cardLabel: '分点清单' },
      { id: 'paragraphs', label: '连续段落', cardLabel: '连续段落' },
      { id: 'table', label: '表格 / 对照', cardLabel: '表格/对照' },
    ],
  },
  {
    id: 'q7',
    dim: 'designBias',
    title: '面对方案选择，你更偏好？',
    options: [
      { id: 'safe', label: '稳妥可行优先', cardLabel: '稳妥可行优先' },
      { id: 'balanced', label: '看场景，均衡', cardLabel: '均衡，看场景' },
      { id: 'creative', label: '大胆尝鲜，接受更多创意', cardLabel: '大胆尝鲜，欢迎创意' },
    ],
  },
  {
    id: 'q8',
    dim: 'jargon',
    title: '专业术语的使用方式？',
    options: [
      { id: 'direct', label: '直接用术语', cardLabel: '直接用术语' },
      { id: 'glossed', label: '术语 + 一句白话', cardLabel: '术语+一句白话' },
      { id: 'plain', label: '尽量用白话，少术语', cardLabel: '尽量白话，少术语' },
    ],
  },
  {
    id: 'q9',
    dim: 'example',
    title: '学习/确认一个方案时，你更想先看？',
    options: [
      { id: 'code', label: '代码示例', cardLabel: '代码示例优先' },
      { id: 'principle', label: '原理/文字说明', cardLabel: '原理说明优先' },
      { id: 'both', label: '两者都要', cardLabel: '代码与原理都要' },
    ],
  },
  {
    id: 'q10',
    dim: 'risk',
    title: '方案有风险或不确定时，你希望怎么提示？',
    options: [
      { id: 'prominent', label: '主动、醒目地标出（前置）', cardLabel: '风险前置、醒目' },
      { id: 'brief', label: '简洁点到即可', cardLabel: '风险简洁点到' },
    ],
  },
  {
    id: 'q11',
    dim: 'tone',
    title: '你更喜欢的沟通语气？',
    options: [
      { id: 'formal', label: '正式严谨', cardLabel: '正式严谨' },
      { id: 'neutral', label: '中性直接', cardLabel: '中性直接' },
      { id: 'casual', label: '轻松口语', cardLabel: '轻松口语' },
    ],
  },
  {
    id: 'q12',
    dim: 'report',
    title: '交付时你更希望看到？',
    options: [
      { id: 'evidence', label: '结果 + 关键验证证据', cardLabel: '结果+关键验证证据' },
      {
        id: 'extended',
        label: '结果 + 证据 + 下一步建议/扩展选项',
        cardLabel: '结果+证据+下一步/扩展选项',
      },
    ],
  },
]

function optionLetter(index) {
  return String.fromCharCode(65 + index)
}

/** Public quiz shape: never exposes internal dimension names or scoring. */
export function publicQuiz() {
  return {
    version: QUIZ_VERSION,
    title: QUIZ_TITLE,
    timeLimitSeconds: QUIZ_TIME_LIMIT_SECONDS,
    instructions:
      '共 12 题，按题号回复选项字母即可（如：1A 2B 3C…）；第1题可多选（如 1A+B）；4 分钟内可完成。',
    questions: QUESTIONS.map((question) => ({
      id: question.id,
      title: question.title,
      multi: question.id === 'q1',
      options: question.options.map((option, index) => ({
        key: optionLetter(index),
        id: option.id,
        label: option.label,
      })),
    })),
  }
}

/** Ready-to-display text, compact enough to paste in one message. */
export function formatQuizText() {
  const quiz = publicQuiz()
  const lines = [`${quiz.title}（12 题，约 4 分钟）`, quiz.instructions, '']
  quiz.questions.forEach((question, index) => {
    const options = question.options.map((option) => `${option.key}. ${option.label}`).join('　')
    lines.push(`${index + 1}. ${question.title}`)
    lines.push(`   ${options}`)
  })
  lines.push('', '直接把选项字母按题号发给我即可，例如：1A 2B 3C …（第1题可多选，如 1A+B）')
  return lines.join('\n')
}

/** Resolve an answer given as a letter, a 1-based number, an option id or its label. */
export function resolveOption(question, raw) {
  const text = String(raw ?? '').trim()
  if (!text) return undefined
  const upper = text.toUpperCase()
  if (upper.length === 1) {
    const index = upper.charCodeAt(0) - 65
    if (index >= 0 && index < question.options.length) return question.options[index]
  }
  if (/^\d+$/.test(text)) {
    const index = Number(text) - 1
    if (index >= 0 && index < question.options.length) return question.options[index]
  }
  const lower = text.toLowerCase()
  return (
    question.options.find((option) => option.id === text || option.id.toLowerCase() === lower) ??
    question.options.find((option) => option.label === text)
  )
}

/**
 * Resolve an answer that may carry several options. q1 is multi-select in the
 * window; the chat tool may pass "A+B" (or an array).
 */
export function resolveOptions(question, raw) {
  const multi = question.id === 'q1'
  const rawValues = Array.isArray(raw)
    ? raw
    : multi && typeof raw === 'string'
      ? raw.split(/[+＋,，、;；\s]+/).filter((part) => part.trim() !== '')
      : [raw]
  const options = []
  const invalid = []
  for (const value of rawValues) {
    if (value === undefined || value === null || String(value).trim() === '') continue
    const option = resolveOption(question, value)
    if (!option) {
      invalid.push(String(value))
      continue
    }
    if (!options.includes(option)) options.push(option)
  }
  return { options, invalid }
}

function cardText(labels) {
  return (
    [
      '【语言风格卡】',
      `角色=${labels.role}（${labels.proficiency}）`,
      `结构=${labels.structure}`,
      `概念=${labels.abstraction}`,
      `篇幅=${labels.detail}`,
      `格式=${labels.format}`,
      `术语=${labels.jargon}`,
      `示例=${labels.example}`,
      `方案=${labels.designBias}`,
      `风险提示=${labels.risk}`,
      `语气=${labels.tone}`,
      `交付=${labels.report}`,
    ].join('；') + '。'
  )
}

/**
 * Score the 12 answers into a stable profile object. Missing or unknown
 * answers are rejected so the model cannot silently submit a half profile.
 * q1 stores one id or an array of ids; all other questions store one id.
 */
export function scoreAnswers(answers) {
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) {
    throw new Error('answers 必须是对象，例如 { "q1": "A", "q2": "B", ... }')
  }
  const values = {}
  const normalized = {}
  const labels = {}
  const missing = []
  const invalid = []
  for (const question of QUESTIONS) {
    const raw = answers[question.id]
    const blank =
      raw === undefined ||
      raw === null ||
      (Array.isArray(raw) ? raw.length === 0 : String(raw).trim() === '')
    if (blank) {
      missing.push(question.id)
      continue
    }
    const resolved = resolveOptions(question, raw)
    if (resolved.options.length === 0) {
      missing.push(question.id)
      continue
    }
    if (resolved.invalid.length > 0) {
      invalid.push(`${question.id}=${resolved.invalid.join('+')}`)
      continue
    }
    const multi = question.id === 'q1'
    if (!multi && resolved.options.length > 1) {
      invalid.push(`${question.id} 只能单选`)
      continue
    }
    const ids = resolved.options.map((option) => option.id)
    const normalizedValue = ids.length === 1 ? ids[0] : ids
    normalized[question.id] = normalizedValue
    values[question.dim] = normalizedValue
    labels[question.dim] = resolved.options
      .map((option) => option.cardLabel ?? option.label)
      .join('+')
  }
  if (missing.length > 0) {
    throw new Error(`缺少题目答案：${missing.join(', ')}。请收齐 12 题后再提交。`)
  }
  if (invalid.length > 0) {
    throw new Error(`无法识别的答案：${invalid.join('；')}。请使用选项字母（A/B/C…）、选项 id 或原文。`)
  }

  return {
    version: QUIZ_VERSION,
    answers: normalized,
    values,
    labels,
    card: cardText(labels),
    completedAt: new Date().toISOString(),
  }
}

/**
 * Real-time preview for the window. Unanswered/invalid items become
 * "待选择"; once every question is answered the card matches scoreAnswers().
 */
export function previewFromAnswers(answers) {
  const source = answers && typeof answers === 'object' && !Array.isArray(answers) ? answers : {}
  const dims = {}
  let answered = 0
  for (const question of QUESTIONS) {
    const raw = source[question.id]
    const blank =
      raw === undefined ||
      raw === null ||
      (Array.isArray(raw) ? raw.length === 0 : String(raw).trim() === '')
    let options = []
    if (!blank) {
      const resolved = resolveOptions(question, raw)
      options = question.id === 'q1' ? resolved.options : resolved.options.slice(0, 1)
    }
    if (options.length > 0) answered += 1
    dims[question.dim] =
      options.length > 0
        ? options.map((option) => option.cardLabel ?? option.label).join('+')
        : '待选择'
  }
  const items = [
    ['角色', `${dims.role}（${dims.proficiency}）`, dims.role === '待选择' || dims.proficiency === '待选择'],
    ['结构', dims.structure, dims.structure === '待选择'],
    ['概念', dims.abstraction, dims.abstraction === '待选择'],
    ['篇幅', dims.detail, dims.detail === '待选择'],
    ['格式', dims.format, dims.format === '待选择'],
    ['术语', dims.jargon, dims.jargon === '待选择'],
    ['示例', dims.example, dims.example === '待选择'],
    ['方案', dims.designBias, dims.designBias === '待选择'],
    ['风险提示', dims.risk, dims.risk === '待选择'],
    ['语气', dims.tone, dims.tone === '待选择'],
    ['交付', dims.report, dims.report === '待选择'],
  ].map(([label, value, pending]) => ({ label, value, pending }))
  return {
    card: cardText(dims),
    items,
    answered,
    total: QUESTIONS.length,
    complete: answered === QUESTIONS.length,
  }
}

/** Export the raw questions for tests and future re-scoring migrations. */
export const QUIZ_QUESTIONS = QUESTIONS
