/**
 * dsh-prompt-optimizer — host half.
 *
 * Owns the persisted optimization-pack state (⑤ style profile + draft, ④
 * confirmed design, gate stage), the experience store (③), the prompt
 * section, the six model-facing tools, and the /api routes used by the
 * browser half's ⑤ quiz window.
 *
 * The prompt section is always registered but renders different text for the
 * three stages:
 *   onboarding — ⑤ quiz + ④ design confirmation + activate is required
 *   profiled   — wait for ④ confirmation, then activate
 *   active     — the full ①–⑥ rules plus the language style card
 */

import { appendFileSync } from 'node:fs'
import { join } from 'node:path'

import { createOptimizerState, resolveHomeDir } from './lib/state.js'
import { createExperienceStore } from './lib/experience.js'
import { createOptimizerTools } from './lib/tools.js'
import { buildOptimizerInstructions } from './lib/prompt.js'
import { RPC_ROUTES, createRpcHandler } from './lib/rpc.js'

/** Public bundle identity; also the Cordis entry id in cordis.patch.yml. */
export const name = 'dsh-prompt-optimizer'
/** Services that must exist before this plugin mounts. */
export const inject = ['tools', 'systemPrompt']

/** Opt-in host diagnostics: `DSH_PROMPT_OPTIMIZER_DEBUG=1` appends to <home>/prompt-optimizer-debug.log. */
const DEBUG = process.env.DSH_PROMPT_OPTIMIZER_DEBUG === '1'

function debugLog(message) {
  if (!DEBUG) return
  try {
    appendFileSync(join(resolveHomeDir(), 'prompt-optimizer-debug.log'), `${new Date().toISOString()} ${message}\n`)
  } catch {
    /* diagnostics must never break the host */
  }
}

/** Adapt the host logger without letting logging throw into a turn. */
function resolveLogger(ctx) {
  const logger = ctx?.logger
  return (level, message) => {
    try {
      const sink = logger?.[level]
      if (typeof sink === 'function') sink.call(logger, message)
      else if (level === 'warn' || level === 'error') console[level](message)
    } catch {
      /* logging must never break a turn */
    }
  }
}

/**
 * Build one plugin instance. Tests may inject explicit state/experience paths
 * and fake stores; production uses the defaults under the harness home.
 */
export function createOptimizerPlugin(options = {}) {
  return {
    name,
    inject,

    apply(ctx) {
      debugLog('apply: start')
      const log = resolveLogger(ctx)
      const state = options.state ?? createOptimizerState({ log, statePath: options.statePath })
      const experiences =
        options.experiences ??
        createExperienceStore({ log, experiencePath: options.experiencePath })
      const tools = createOptimizerTools({ state, experiences, log })

      const disposers = []
      let disposed = false

      try {
        for (const definition of tools.all) {
          disposers.push(ctx.tools.register(definition))
        }
      } catch (error) {
        debugLog(`apply: tool registration failed: ${String(error?.message ?? error)}`)
        log('error', `dsh-prompt-optimizer: could not register a tool: ${String(error?.message ?? error)}`)
      }

      let sectionDisposer
      try {
        sectionDisposer = ctx.systemPrompt.section({
          name: 'prompt-optimizer:instructions',
          // After vision-mode's 5000 section; stable names keep prompt caching clean.
          order: 5100,
          text: () => buildOptimizerInstructions(state),
        })
      } catch (error) {
        debugLog(`apply: prompt section failed: ${String(error?.message ?? error)}`)
        log('error', `dsh-prompt-optimizer: could not register the prompt section: ${String(error?.message ?? error)}`)
      }

      // The browser half needs these authenticated exact routes. Registration
      // only stores routes in the Connection service's map, so it works for
      // both the web origin and the desktop `dsh-app://` shell (same carrier
      // as the first-party API). Headless deployments simply never call them.
      const rpcHandler = createRpcHandler({ state, experiences, log })
      ctx.inject(['connection'], (connectionCtx) => {
        for (const [endpoint, route] of Object.entries(RPC_ROUTES)) {
          try {
            connectionCtx.connection.fetch.register({
              path: route,
              methods: ['POST'],
              requestBody: 'buffered',
              fetch: (request) => rpcHandler(endpoint, request),
            })
            debugLog(`inject: route ${route} registered`)
          } catch (error) {
            debugLog(`inject: route ${route} failed: ${String(error?.message ?? error)}`)
            log(
              'warn',
              `dsh-prompt-optimizer: could not register ${route}: ${String(error?.message ?? error)}`,
            )
          }
        }
      })

      debugLog(
        `apply: mounted stage=${state.stage}; tools=${tools.all.map((tool) => tool.name).join(',')}; section=${Boolean(sectionDisposer)}`,
      )
      log(
        'info',
        `dsh-prompt-optimizer: mounted at stage=${state.stage}; ${tools.all.length} tool(s) registered`,
      )

      ctx.effect(
        () => () => {
          disposed = true
          for (const dispose of disposers) {
            try {
              const result = dispose()
              if (result && typeof result.catch === 'function') result.catch(() => {})
            } catch {
              /* teardown must not throw */
            }
          }
          try {
            if (typeof sectionDisposer === 'function') sectionDisposer()
          } catch {
            /* teardown must not throw */
          }
        },
        'dsh-prompt-optimizer: teardown',
      )

      // Keep the unused variable meaningful for future debug hooks.
      void disposed
    },
  }
}

/** Cordis entry point; the bundle patch names this module. */
export function apply(ctx) {
  return createOptimizerPlugin().apply(ctx)
}
