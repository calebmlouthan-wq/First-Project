import { expect, mock, test } from 'claude-code/testing'
import type { On, SessionMeasureInput } from 'claude-code'

const BAR = {
  plugin: 'master-bar',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 3,
    bodyColumns: 120,
    scroll: { offset: 0, bodyRows: 3 },
    view: {},
  },
} as const
const USAGE = { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 }
const SURFACES = ['terminal', 'desktop'] as const
const MIN = 60_000

const MEASURE: SessionMeasureInput = {
  context: { window: 200_000, tokens: 84_000, percent: 42 },
  rateLimits: [
    { kind: 'five_hour', percentUsed: 63 },
    { kind: 'seven_day', percentUsed: 91.5 },
  ],
  promptCache: { isWarm: true, expiresAt: 60 * MIN, ttl: '1h' as const },
  changed: ['context', 'rateLimits', 'promptCache'],
}

const texts = async (ui: { find: Function }, re: RegExp) => (await ui.find({ type: 'Text', text: re }))?.text

test('the bar shows context, 5h and 7d rings and a warm cache, on terminal and desktop', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  on('session.measure', (_, e) => ({ changed: e.changed }))
  await $.session.measure(MEASURE)
  await clock.advance(17 * MIN + 1)

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...BAR, surface })

    expect(await texts(ui, /Context/)).toContain('Context 42%')
    expect(await texts(ui, /5h/)).toContain('5h 63%')
    expect(await texts(ui, /7d/)).toContain('7d 92%')
    expect(await texts(ui, /Cache/)).toContain('Cache warm · 43m')
    expect(await ui.find({ type: 'Button', key: 'master' })).toBeDefined()
    if (surface === 'desktop') {
      expect(await ui.find({ type: 'Svg' })).toBeDefined()
    } else {
      expect(await texts(ui, /5h/)).toContain('◕ 5h')
    }
    await ui.unmount()
  }
})

test('an expired cache reads cold, and missing limits read as dashes', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  on('session.measure', (_, e) => ({ changed: e.changed }))
  await $.session.measure({ ...MEASURE, rateLimits: [] })
  await clock.advance(61 * MIN)

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...BAR, surface })

    expect(await texts(ui, /Cache/)).toContain('Cache cold')
    expect(await texts(ui, /5h/)).toContain('5h –')
    expect(await texts(ui, /7d/)).toContain('7d –')
    await ui.unmount()
  }
})

test('Master prompt rewrites the draft and puts it back unsent', async ($, on) => {
  mock.clock(on)
  const asked: string[] = []
  const filled: string[] = []
  on('prompt.read', () => ({ value: { text: 'fix the login bug', cursor: 17 } }))
  on('session.model', () => ({ value: 'claude-opus-5-5' }))
  on('model.complete', (_, e) => {
    asked.push(e.model, e.prompt)

    return {
      value: {
        isAnswered: true,
        text: '  Find and fix the login bug, add a regression test.  ',
        usage: USAGE,
      },
    }
  })
  on('prompt.fill', (_, e) => {
    filled.push(e.text)

    return { isFilled: true, text: e.text, cursor: e.text.length }
  })
  on('prompt.submit', () => {
    throw new Error('must not send')
  })

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...BAR, surface })
    await ui.press({ key: 'master' })
    await ui.unmount()
  }

  expect(asked.slice(0, 2)).toEqual(['claude-opus-5-5', 'fix the login bug'])
  expect(filled).toEqual([
    'Find and fix the login bug, add a regression test.',
    'Find and fix the login bug, add a regression test.',
  ])
})

test('an empty draft makes no model call', async ($, on) => {
  mock.clock(on)
  let calls = 0
  on('prompt.read', () => ({ value: { text: '   ', cursor: 0 } }))
  on('model.complete', () => {
    calls += 1

    return { value: { isAnswered: false as const, reason: 'aborted' as const, usage: USAGE } }
  })

  const ui = await $.ui.mount({ ...BAR, surface: 'terminal' })
  await ui.press({ key: 'master' })
  await ui.unmount()

  expect(calls).toBe(0)
})

test('a failed rewrite leaves the draft alone', async ($, on) => {
  mock.clock(on)
  const filled: string[] = []
  on('prompt.read', () => ({ value: { text: 'draft', cursor: 5 } }))
  on('session.model', () => ({ value: 'sonnet' }))
  on('model.complete', () => ({ value: { isAnswered: false as const, reason: 'empty-reply' as const, usage: USAGE } }))
  on('prompt.fill', (_, e) => (filled.push(e.text), { isFilled: true, text: e.text, cursor: 0 }))

  const ui = await $.ui.mount({ ...BAR, surface: 'desktop' })
  await ui.press({ key: 'master' })
  await ui.unmount()

  expect(filled).toEqual([])
})

test('the cache countdown ticks down between turns', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  on('session.usage', () => ({ value: { startedAt: 0, context: MEASURE.context, rateLimits: MEASURE.rateLimits, promptCache: MEASURE.promptCache } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('command.register', () => ({ value: { command: 'master' } }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const ui = await $.ui.mount({ ...BAR, surface: 'terminal' })
  expect(await texts(ui, /Cache/)).toContain('Cache warm · 60m')
  await clock.advance(30 * MIN)
  expect(await texts(ui, /Cache/)).toContain('Cache warm · 30m')
  await ui.unmount()
})

const RUN = { origin: { kind: 'bridge' }, presentation: { isFullscreen: false, columns: 100 } } as const

function answerRewrite(on: On, isFilled: boolean) {
  const filled: string[] = []
  on('session.model', () => ({ value: 'sonnet' }))
  on('model.complete', () => ({ value: { isAnswered: true as const, text: 'Stronger prompt.', usage: USAGE } }))
  on('prompt.fill', (_, e) => (filled.push(e.text), { isFilled, text: e.text, cursor: 0 }))

  return filled
}

test('/master <draft> rewrites the draft and puts it in the box, for the Desktop app', async ($, on) => {
  const filled = answerRewrite(on, true)
  const r = await $.command.run({ ...RUN, command: 'master', args: 'fix the login bug' })

  expect(filled).toEqual(['Stronger prompt.'])
  expect(r.text).toContain('in your prompt box')
})

test('/master shows the prompt to copy when the box cannot be filled', async ($, on) => {
  answerRewrite(on, false)
  const r = await $.command.run({ ...RUN, command: 'master', args: 'fix the login bug' })

  expect(r.text).toContain('Stronger prompt.')
})

test('/master with no draft says how to use it and makes no call', async ($, on) => {
  let calls = 0
  on('model.complete', () => (calls++, { value: { isAnswered: false as const, reason: 'aborted' as const, usage: USAGE } }))
  const r = await $.command.run({ ...RUN, command: 'master', args: '  ' })

  expect(calls).toBe(0)
  expect(r.text).toContain('/master <draft>')
})
