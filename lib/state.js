/**
 * dsh-prompt-optimizer — persisted optimization-pack state.
 *
 * One small JSON file under the harness home stores the gate state:
 *   onboarding → profiled → active
 * plus the ⑤ profile (answers + generated style card) and the ④ confirmed
 * design summary. The in-memory value is authoritative for the running
 * session; a write failure is logged and never breaks a turn.
 */

import { readFileSync } from 'node:fs'
import { mkdir, rename, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

/** File format version; bump only for an incompatible shape. */
export const STATE_VERSION = 1
/** Gate stages. `active` is the only stage that injects the full rules. */
export const STAGES = ['onboarding', 'profiled', 'active']

/** Harness home directory, honouring `$DSH_HOME` when a deployment overrides it. */
export function resolveHomeDir() {
  const configured = process.env.DSH_HOME?.trim()
  return configured && configured.length > 0 ? configured : join(homedir(), '.dsh')
}

/** Absolute path of the optimization-pack state file. */
export function resolveStatePath() {
  return join(resolveHomeDir(), 'prompt-optimizer.json')
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function readState(statePath) {
  const fallback = { stage: 'onboarding', profile: null, design: null, draft: null }
  try {
    const parsed = JSON.parse(readFileSync(statePath, 'utf8'))
    if (!isObject(parsed)) return fallback
    let stage = STAGES.includes(parsed.stage) ? parsed.stage : 'onboarding'
    const profile =
      isObject(parsed.profile) &&
      typeof parsed.profile.card === 'string' &&
      isObject(parsed.profile.answers)
        ? parsed.profile
        : null
    const design =
      isObject(parsed.design) && typeof parsed.design.summary === 'string' ? parsed.design : null
    const draft = isObject(parsed.draft) && isObject(parsed.draft.answers) ? parsed.draft : null
    // A gate stage without the data it requires falls back to onboarding.
    if (stage !== 'onboarding' && !profile) stage = 'onboarding'
    return { stage, profile, design, draft }
  } catch {
    // Missing/malformed file means "not onboarded", the documented default.
    return fallback
  }
}

let writeChain = Promise.resolve()

/**
 * Create the state handle.
 * @param options.statePath - absolute state file path.
 * @param options.log - logger for persistence failures.
 */
export function createOptimizerState({
  statePath = resolveStatePath(),
  log = () => {},
} = {}) {
  const loaded = readState(statePath)
  let stage = loaded.stage
  let profile = loaded.profile
  let design = loaded.design
  let draft = loaded.draft

  function persist() {
    const payload = JSON.stringify(
      { version: STATE_VERSION, stage, profile, design, draft, updatedAt: new Date().toISOString() },
      null,
      2,
    )
    writeChain = writeChain
      .catch(() => {})
      .then(async () => {
        await mkdir(dirname(statePath), { recursive: true })
        const temporary = `${statePath}.${process.pid}.tmp`
        await writeFile(temporary, payload, 'utf8')
        await rename(temporary, statePath)
      })
      .catch((error) => {
        log(
          'warn',
          `dsh-prompt-optimizer: could not persist state to ${statePath}: ${String(error?.message ?? error)}`,
        )
      })
    return writeChain
  }

  return {
    get stage() {
      return stage
    },
    get profile() {
      return profile
    },
    get design() {
      return design
    },
    get statePath() {
      return statePath
    },
    get draft() {
      return draft
    },
    /** Save a completed ⑤ profile. Re-testing while active keeps the pack active. */
    setProfile(nextProfile) {
      profile = nextProfile
      draft = null
      if (stage !== 'active') stage = 'profiled'
      persist()
      return this.snapshot()
    },
    /** Save a partially answered quiz so the window can resume after closing/reloading. */
    saveDraft(answers, remainingSeconds) {
      draft = {
        answers,
        remainingSeconds:
          typeof remainingSeconds === 'number' && Number.isFinite(remainingSeconds)
            ? Math.max(0, Math.round(remainingSeconds))
            : null,
        updatedAt: new Date().toISOString(),
      }
      persist()
      return this.snapshot()
    },
    /** Drop the in-progress draft. Used after a successful submit and by the UI close path. */
    clearDraft() {
      if (draft === null) return this.snapshot()
      draft = null
      persist()
      return this.snapshot()
    },
    /** Enable the pack after ⑤ and ④ are complete. */
    activate(nextDesign) {
      if (!profile) throw new Error('尚未完成⑤个性化测试，不能启用优化包')
      design = nextDesign
      stage = 'active'
      persist()
      return this.snapshot()
    },
    /** Wait for queued writes to settle (tests, tool acknowledgements). */
    flush() {
      return writeChain
    },
    /** Read-only snapshot used by tools and tests. */
    snapshot() {
      return {
        version: STATE_VERSION,
        stage,
        active: stage === 'active',
        profile,
        design,
        draft,
        statePath,
      }
    },
  }
}
