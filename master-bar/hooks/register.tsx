import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, SessionMeasureInput, Timer } from 'claude-code'

import type { Snapshot } from '../types'

const usage = atom({ plugin: 'master-bar', key: 'usage' } as const, null)
const now = atom({ plugin: 'master-bar', key: 'now' } as const, 0)
const isBusy = atom({ plugin: 'master-bar', key: 'isBusy' } as const, false)

const SYSTEM = `You rewrite a draft prompt for Claude Code into a stronger, more ambitious one.
Keep the person's intent, facts, names and constraints; invent no facts.
Make it specific: the goal, the relevant context, constraints, concrete deliverables, and how to tell it is done.
Raise the ambition where it serves the goal (completeness, quality, verification), without changing what is asked.
Reply with the rewritten prompt only: no preamble, no quotes, no commentary.`

type Measure = Pick<SessionMeasureInput, 'context' | 'rateLimits' | 'promptCache'>

export function snapshot(m: Measure): Snapshot {
  const pct = (kind: string) => m.rateLimits.find(r => r.kind === kind)?.percentUsed ?? null

  return {
    contextPct: m.context.percent ?? null,
    fiveHourPct: pct('five_hour'),
    sevenDayPct: pct('seven_day'),
    cacheExpiresAt: m.promptCache?.isWarm ? (m.promptCache.expiresAt ?? null) : null,
  }
}

const color = (p: number) => (p >= 90 ? 'red' : p >= 70 ? 'yellow' : 'green')
const HEX = { red: '#e5484d', yellow: '#e5a50a', green: '#30a46c' } as const
const GLYPHS = ['○', '◔', '◑', '◕', '●']

function ringSvg(p: number) {
  const c = 2 * Math.PI * 7
  const on = (Math.min(100, Math.max(0, p)) / 100) * c

  return `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 18 18"><circle cx="9" cy="9" r="7" fill="none" stroke="#8884" stroke-width="3"/><circle cx="9" cy="9" r="7" fill="none" stroke="${HEX[color(p)]}" stroke-width="3" stroke-dasharray="${on.toFixed(2)} ${c.toFixed(2)}" transform="rotate(-90 9 9)"/></svg>`
}

/** Rewrites `draft` with the session's model; the new prompt, or null after telling the person why not. */
async function strengthen($: EngineInterface, draft: string): Promise<string | null> {
  await update($, isBusy, () => true)
  try {
    const r = await $.model.complete({ model: await $.session.model(), system: SYSTEM, prompt: draft })

    if (!r.isAnswered) {
      $.ui.toast(`Master prompt failed (${r.reason}); your draft is unchanged`)

      return null
    }

    return r.text.trim()
  } finally {
    await update($, isBusy, () => false)
  }
}

async function pressMaster($: EngineInterface) {
  const draft = (await $.prompt.read()).text

  if (!draft.trim()) {
    // The Desktop app's box may not be readable here: /master takes the draft as its argument instead.
    $.ui.toast('Type a draft first. In the Desktop app, type /master followed by your draft')

    return
  }

  const text = await strengthen($, draft)

  if (text === null) {
    return
  }

  if ((await $.prompt.read()).text !== draft) {
    $.ui.toast('You edited the draft while it was rewriting; left yours in place')
  } else if ((await $.prompt.fill({ text, mode: 'replace' })).isFilled) {
    $.ui.toast('Master prompt ready: read it, then send')
  } else {
    $.ui.toast('Could not put it in the box: type /master followed by your draft instead')
  }
}

async function tick($: EngineInterface) {
  const t = await $.clock.now()
  await update($, now, () => t)
}

export const register: Register = on => {
  let timer: Timer | undefined

  on('session.start', async ($, e, next) => {
    const result = await next(e)
    await $.command.register({
      name: 'master',
      description: 'Rewrite your draft into a stronger prompt and put it in the box: /master <draft>',
    })
    const u = await $.session.usage()
    await update($, usage, () => snapshot(u))
    await tick($)
    // Redraw the minutes-left countdown between turns, when nothing else measures.
    timer?.cancel()
    timer = $.clock.every(30_000, () => void tick($))

    return result
  })

  on('command.run', { command: 'master' }, async ($, e) => {
    const draft = e.args.trim()

    if (!draft) {
      return { text: 'Type your draft after the command: /master <draft>', isTextDisplayOnly: true }
    }

    const text = await strengthen($, draft)

    if (text === null) {
      return { text: 'Master prompt failed; nothing was changed.', isTextDisplayOnly: true }
    }

    const { isFilled } = await $.prompt.fill({ text, mode: 'replace' })

    return {
      text: isFilled
        ? 'Master prompt is in your prompt box: read it, then send.'
        : `Master prompt (copy it into the box):\n\n${text}`,
      isTextDisplayOnly: true,
    }
  })

  on('session.measure', async ($, e, next) => {
    await update($, usage, () => snapshot(e))
    await tick($)

    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) {
      return next(e)
    }

    const { Box, Text, Button } = $.ui.resolve(e)
    const u = await read($, usage)
    await read($, now) // subscribes the bar to the 30s tick; the time itself is read fresh
    const t = await $.clock.now()
    const busy = await read($, isBusy)

    const ring = (label: string, p: number | null | undefined) => {
      if (p == null) {
        return <Text dimColor>{`○ ${label} –  `}</Text>
      }

      const text = `${label} ${Math.round(p)}%`

      // The terminal has no Svg: a glyph ring there.
      if (e.surface === 'terminal') {
        return <Text color={color(p)}>{`${GLYPHS[Math.min(4, Math.floor(p / 20))]} ${text}  `}</Text>
      }

      const { Svg } = $.ui.resolve(e)

      return (
        <Box flexDirection="row" gap={1}>
          <Svg source={ringSvg(p)} alt={`${label} ${Math.round(p)} percent used`} width={18} height={18} />
          <Text>{`${text}  `}</Text>
        </Box>
      )
    }

    const left = u?.cacheExpiresAt != null ? u.cacheExpiresAt - t : 0
    const cache = left > 0 ? `Cache warm · ${Math.ceil(left / 60_000)}m` : 'Cache cold'

    return (
      <Box flexDirection="row" gap={1}>
        {ring('Context', u?.contextPct)}
        {ring('5h', u?.fiveHourPct)}
        {ring('7d', u?.sevenDayPct)}
        <Text color={left > 0 ? 'green' : undefined} dimColor={left <= 0}>{`${cache}  `}</Text>
        <Button
          key="master"
          label={busy ? 'Rewriting…' : 'Master prompt'}
          onPress={() => (busy ? undefined : pressMaster($))}
        />
      </Box>
    )
  })
}
