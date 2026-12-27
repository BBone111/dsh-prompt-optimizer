/**
 * dsh-prompt-optimizer — ③ cross-conversation experience store.
 *
 * Kept in its own file, separate from the gate/profile state, as required by
 * the framework ("代码优化经验需单独存储，并且新开对话也能使用经验"). Only
 * verified lessons should enter the store; the tool layer requires
 * `verified: true` and this module enforces the same flag defensively.
 */

import { readFileSync } from 'node:fs'
import { mkdir, rename, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { dirname, join } from 'node:path'

import { resolveHomeDir } from './state.js'

export const EXPERIENCE_VERSION = 1
export const MAX_EXPERIENCE_ENTRIES = 500

/** Absolute path of the experience store; never part of the install package. */
export function resolveExperiencePath() {
  return join(resolveHomeDir(), 'prompt-optimizer-experience.json')
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isValidEntry(entry) {
  return (
    isObject(entry) &&
    typeof entry.id === 'string' &&
    typeof entry.scenario === 'string' &&
    typeof entry.before === 'string' &&
    typeof entry.after === 'string' &&
    typeof entry.benefit === 'string' &&
    typeof entry.risk === 'string' &&
    typeof entry.applicability === 'string' &&
    typeof entry.evidence === 'string'
  )
}

function readEntries(experiencePath) {
  try {
    const parsed = JSON.parse(readFileSync(experiencePath, 'utf8'))
    const entries = Array.isArray(parsed?.entries) ? parsed.entries : []
    return entries.filter(isValidEntry)
  } catch {
    return []
  }
}

function cleanText(raw, name, max) {
  if (typeof raw !== 'string' || raw.trim() === '') throw new Error(`参数 ${name} 必须是非空字符串`)
  const value = raw.trim()
  if ([...value].length > max) throw new Error(`参数 ${name} 超过 ${max} 个字符上限`)
  return value
}

function normalizeTags(raw) {
  if (raw === undefined || raw === null) return []
  if (!Array.isArray(raw)) throw new Error('参数 tags 必须是字符串数组')
  const tags = []
  for (const item of raw) {
    if (typeof item !== 'string' || item.trim() === '') throw new Error('tags 的每一项都必须是非空字符串')
    const value = item.trim()
    if ([...value].length > 40) throw new Error('tags 的每一项最多 40 个字符')
    if (!tags.includes(value)) tags.push(value)
  }
  if (tags.length > 8) throw new Error('tags 最多 8 项')
  return tags
}

function normalizeKey(value) {
  return value.trim().replace(/\s+/g, ' ').toLowerCase()
}

/** Build search terms: ASCII words plus CJK bigrams; works for short queries. */
function termsOf(text) {
  const lower = String(text).toLowerCase()
  const terms = new Set()
  for (const match of lower.matchAll(/[a-z0-9_+#.-]{2,}/g)) terms.add(match[0])
  for (const match of lower.matchAll(/[\u4e00-\u9fff]+/g)) {
    const run = match[0]
    if (run.length === 1) terms.add(run)
    else for (let index = 0; index < run.length - 1; index += 1) terms.add(run.slice(index, index + 2))
  }
  return [...terms]
}

let writeChain = Promise.resolve()

/**
 * Create the experience-store handle.
 * @param options.experiencePath - absolute JSON file path.
 * @param options.log - logger for persistence failures.
 */
export function createExperienceStore({
  experiencePath = resolveExperiencePath(),
  log = () => {},
} = {}) {
  let entries = readEntries(experiencePath)

  function persist() {
    const payload = JSON.stringify(
      { version: EXPERIENCE_VERSION, entries, updatedAt: new Date().toISOString() },
      null,
      2,
    )
    writeChain = writeChain
      .catch(() => {})
      .then(async () => {
        await mkdir(dirname(experiencePath), { recursive: true })
        const temporary = `${experiencePath}.${process.pid}.tmp`
        await writeFile(temporary, payload, 'utf8')
        await rename(temporary, experiencePath)
      })
      .catch((error) => {
        log(
          'warn',
          `dsh-prompt-optimizer: could not persist experience store to ${experiencePath}: ${String(error?.message ?? error)}`,
        )
      })
    return writeChain
  }

  return {
    /** All entries, newest first. */
    all() {
      return entries.map((entry) => ({ ...entry, tags: [...(entry.tags ?? [])] }))
    },
    count() {
      return entries.length
    },
    /**
     * Add one verified lesson. Duplicate scenario+before+after returns the
     * existing entry instead of growing the store.
     */
    add(raw) {
      if (!isObject(raw)) throw new Error('经验条目必须是对象')
      if (raw.verified !== true) throw new Error('只有验证通过（verified=true）的经验才能入库')
      const scenario = cleanText(raw.scenario, 'scenario', 200)
      const before = cleanText(raw.before, 'before', 800)
      const after = cleanText(raw.after, 'after', 800)
      const benefit = cleanText(raw.benefit, 'benefit', 800)
      const risk = cleanText(raw.risk, 'risk', 800)
      const applicability = cleanText(raw.applicability, 'applicability', 800)
      const evidence = cleanText(raw.evidence, 'evidence', 1000)
      const tags = normalizeTags(raw.tags)
      const key = [normalizeKey(scenario), normalizeKey(before), normalizeKey(after)].join('\u0000')
      const duplicate = entries.find(
        (entry) =>
          [normalizeKey(entry.scenario), normalizeKey(entry.before), normalizeKey(entry.after)].join(
            '\u0000',
          ) === key,
      )
      if (duplicate) return { entry: { ...duplicate, tags: [...(duplicate.tags ?? [])] }, duplicate: true }
      if (entries.length >= MAX_EXPERIENCE_ENTRIES) {
        throw new Error(`经验库已达 ${MAX_EXPERIENCE_ENTRIES} 条上限，请先清理过期或低质量条目`)
      }
      const entry = {
        id: `exp-${Date.now().toString(36)}-${randomUUID().slice(0, 8)}`,
        scenario,
        before,
        after,
        benefit,
        risk,
        applicability,
        evidence,
        tags,
        verified: true,
        createdAt: new Date().toISOString(),
      }
      entries = [entry, ...entries]
      persist()
      return { entry: { ...entry, tags: [...entry.tags] }, duplicate: false }
    },
    /** Keyword/bigram retrieval; returns the most relevant entries, newest first on ties. */
    search(query, limit = 3) {
      const full = String(query ?? '').trim().toLowerCase()
      if (!full) return []
      const terms = termsOf(full)
      const scored = []
      for (const entry of entries) {
        const haystack = [
          entry.scenario,
          entry.before,
          entry.after,
          entry.benefit,
          entry.risk,
          entry.applicability,
          entry.evidence,
          ...(entry.tags ?? []),
        ]
          .join(' ')
          .toLowerCase()
        let score = 0
        for (const term of terms) if (haystack.includes(term)) score += 1
        if (full.length >= 2 && haystack.includes(full)) score += 3
        for (const tag of entry.tags ?? []) {
          if (full === tag.toLowerCase()) score += 4
        }
        if (score > 0) scored.push({ entry, score })
      }
      scored.sort((a, b) => b.score - a.score || String(b.entry.createdAt).localeCompare(String(a.entry.createdAt)))
      return scored.slice(0, Math.max(1, Math.min(10, limit))).map(({ entry }) => ({
        ...entry,
        tags: [...(entry.tags ?? [])],
      }))
    },
    flush() {
      return writeChain
    },
    experiencePath,
  }
}
