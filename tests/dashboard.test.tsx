import { expect, test } from 'claude-code/testing'

const BAND = { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 20, bodyColumns: 155, scroll: { offset: 0, bodyRows: 20 }, view: {} }

test('the band shows both panels with the figures Claude Code and Windows gave', async ($, on) => {
  on('command.register', () => ({ value: { command: 'dashboard' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.usage', () => ({
    value: {
      startedAt: 0,
      context: { window: 200_000, tokens: 88_000, percent: 44 },
      rateLimits: [
        { kind: 'five_hour', percentUsed: 16 },
        { kind: 'seven_day', percentUsed: 91 },
      ],
      cost: { usd: 3.5 },
    },
  }))
  on('session.model', () => ({ value: 'claude-fable-5-2' }))
  on('ui.invalidate', () => ({ value: undefined }))
  on('clock.every', () => ({ value: undefined }))
  // 16 GB of which 4 GB free; this Claude 512 MB, all Claude processes 2 GB.
  on('clock.now', () => ({ value: 1_000_000_000 }))
  on('process.run', (_, e) => ({
    value: {
      exitCode: 0,
      stdout:
        e.argv[0] === 'tasklist'
          ? '"claude.exe","4242","Console","1","524,288 K"\r\n"claude.exe","77","Console","1","1,572,864 K"\r\n'
          : '16777216 4194304 4242\r\n',
      stderr: '',
      isStdoutTruncated: false,
      isStderrTruncated: false,
    },
  }))

  await $.session.start({ cwd: 'C:\\Work', surface: 'terminal', isInteractive: true })
  // The first measuring runs beside the start: let it land.
  for (let turn = 0; turn < 50; turn++) await Promise.resolve()

  const band = await $.ui.mount({
    plugin: 'dashboard',
    surface: 'terminal',
    component: 'AbovePrompt',
    viewport: { columns: 160, rows: 40 },
    props: BAND,
  })
  const all = (await band.findAll({ type: 'Text' })).map(one => one.text).join('\n')
  expect(all).toContain('TOKEN USAGE \u00b7 Fable 5.2')
  expect(all).toContain('44%')
  expect(all).toContain('5 hours')
  expect(all).toContain('91%')
  expect(all).toContain('$3.50')
  expect(all).toContain('MEMORY')
  expect(all).toContain('75%')
  expect(all).toContain('512M')
  expect(all).toContain('2.0G')
  // The CLEAN box goes with the MEMORY panel; HAND-OFF only with the hand-off mod.
  expect(all).toContain('CLEAN')
  expect(all).not.toContain('HAND-OFF')
  await band.unmount()

  // Hidden by its command: the band is left to whatever else draws there.
  await $.command.run({ command: 'dashboard', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: true, columns: 160 } })
  const hidden = await $.ui.mount({
    plugin: 'dashboard',
    surface: 'terminal',
    component: 'AbovePrompt',
    viewport: { columns: 160, rows: 40 },
    props: BAND,
  })
  expect(await hidden.find({ type: 'Text', text: /TOKEN USAGE/ })).toBeUndefined()
  await hidden.unmount()
})

test('with the hand-off mod installed too, its button is drawn with the panels', async ($, on) => {
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('command.list', () => ({ value: [{ name: 'handoff', description: 'Compact by hand-off', source: 'plugin' as const }] }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 200_000, tokens: 120_000, percent: 60 }, rateLimits: [] } }))
  on('session.model', () => ({ value: 'claude-fable-5-2' }))
  on('ui.invalidate', () => ({ value: undefined }))
  on('clock.every', () => ({ value: undefined }))
  on('clock.now', () => ({ value: 1_000_000_000 }))
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))

  await $.session.start({ cwd: 'C:\\Work', surface: 'terminal', isInteractive: true })
  for (let turn = 0; turn < 50; turn++) await Promise.resolve()
  const band = await $.ui.mount({ plugin: 'dashboard', surface: 'terminal', component: 'AbovePrompt', viewport: { columns: 160, rows: 40 }, props: BAND })
  expect(await band.find({ type: 'Text', text: /TOKEN USAGE/ })).toBeDefined()
  expect(await band.find({ type: 'Button' })).toBeDefined()
  expect(await band.find({ type: 'Text', text: /HAND-OFF/ })).toBeDefined()
  await band.unmount()

  // Hidden, the HAND-OFF box stays alone (the hand-off mod left its own button out).
  await $.command.run({ command: 'dashboard', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: true, columns: 160 } })
  const hidden = await $.ui.mount({ plugin: 'dashboard', surface: 'terminal', component: 'AbovePrompt', viewport: { columns: 160, rows: 40 }, props: BAND })
  const lines = await linesOf(hidden)
  expect(lines.length).toBe(4)
  expect(lines[0]).toContain('HAND-OFF')
  expect(lines[0]).not.toContain('TOKEN USAGE')
  expect(await hidden.find({ type: 'Button' })).toBeDefined()
  await hidden.unmount()
})

/** The band's lines as they read, one string per line (a line's pieces joined). */
async function linesOf(band: { findAll: (query: { type: 'Box' }) => Promise<{ key?: string; text?: string }[]> }): Promise<string[]> {
  const boxes = await band.findAll({ type: 'Box' })
  return boxes.filter(one => one.key?.startsWith('dashboard-')).map(one => one.text ?? '')
}

test('one row of framed boxes: HAND-OFF (RUN over SETTING) first, CLEAN just before MEMORY; keys keep their work; narrow, CLEAN and MEMORY go first', async ($, on) => {
  const commands: string[] = []
  const processes: string[] = []
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('command.list', () => ({ value: [{ name: 'handoff', description: 'Compact by hand-off', source: 'plugin' as const }] }))
  on('command.run', (_, e) => {
    commands.push(`${e.command} ${e.args ?? ''}`.trim())
    return { text: '' }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 200_000, tokens: 88_000, percent: 44 }, rateLimits: [{ kind: 'five_hour', percentUsed: 16 }] } }))
  on('session.model', () => ({ value: 'claude-fable-5-2' }))
  on('ui.invalidate', () => ({ value: undefined }))
  on('clock.every', () => ({ value: undefined }))
  on('clock.after', () => ({ value: undefined }))
  on('clock.now', () => ({ value: 1_000_000_000 }))
  on('process.run', (_, e) => {
    processes.push(e.argv.join(' '))
    return {
      value: {
        exitCode: 0,
        stdout: e.argv[0] === 'tasklist' ? '"claude.exe","4242","Console","1","524,288 K"\r\n' : '16777216 4194304 4242\r\n',
        stderr: '',
        isStdoutTruncated: false,
        isStderrTruncated: false,
      },
    }
  })

  await $.session.start({ cwd: 'C:\\Work', surface: 'terminal', isInteractive: true })
  for (let turn = 0; turn < 50; turn++) await Promise.resolve()
  const mount = (columns: number) =>
    $.ui.mount({ plugin: 'dashboard', surface: 'terminal', component: 'AbovePrompt', viewport: { columns: columns + 5, rows: 40 }, props: { ...BAND, bodyColumns: columns } })

  const band = await mount(155)
  const lines = await linesOf(band)
  expect(lines.length).toBe(4)
  // Every box is four rows tall, so every line is as wide as the first.
  expect(lines.map(line => [...line].length)).toEqual(Array(4).fill([...(lines[0] ?? '')].length))
  const top = lines[0] ?? ''
  expect(top.startsWith('\u256d\u2500 HAND-OFF ')).toBe(true)
  const order = ['HAND-OFF', 'TOKEN USAGE', 'CLEAN', 'MEMORY'].map(word => top.indexOf(`\u256d\u2500 ${word}`))
  expect(order.every((at, nth) => at >= 0 && (nth === 0 || at > (order[nth - 1] ?? 0)))).toBe(true)
  expect(lines[1]).toContain('\u25ba RUN')
  expect(lines[2]).toContain('\u2261 SETTING')
  expect(lines[1]).toContain('\u2727 OPEN')
  // RUN and SETTING sit under each other, at the same column.
  expect((lines[1] ?? '').indexOf('\u25ba RUN')).toBe((lines[2] ?? '').indexOf('\u2261 SETTING'))
  // The old tabs are gone: nothing above the boxes.
  expect(await band.find({ type: 'Text', text: ' HAND-OFF  ' })).toBeUndefined()
  expect(await band.find({ type: 'Text', text: '  CLEAN  ' })).toBeUndefined()

  await band.press({ key: 'hand-off' })
  await band.press({ key: 'hand-off-setup' })
  await band.press({ key: 'clean' })
  for (let turn = 0; turn < 50; turn++) await Promise.resolve()
  expect(commands).toEqual(['handoff', 'handoff setup'])
  expect(processes.some(one => one.includes('Start-Process') && one.includes('clean.ps1'))).toBe(true)
  await band.unmount()

  // Too narrow for all four: HAND-OFF and TOKEN USAGE stay, CLEAN and MEMORY go.
  const wide = [...top].length
  const narrower = await mount(wide - 10)
  const two = await linesOf(narrower)
  expect(two.length).toBe(4)
  expect(two[0]).toContain('HAND-OFF')
  expect(two[0]).toContain('TOKEN USAGE')
  expect(two[0]).not.toContain('MEMORY')
  expect(two[0]).not.toContain('CLEAN')
  expect(Math.max(...two.map(line => [...line].length))).toBeLessThanOrEqual(wide - 10)
  await narrower.unmount()

  // Narrower still: HAND-OFF alone, and the figures as one plain line under it.
  const narrow = await mount(40)
  const one = await linesOf(narrow)
  expect(one.length).toBe(5)
  expect(one[0]).toContain('HAND-OFF')
  expect(one[0]).not.toContain('TOKEN USAGE')
  expect(one[4]).toContain('context 44%')
  expect(Math.max(...one.map(line => [...line].length))).toBeLessThanOrEqual(40)
  await narrow.unmount()
})

test('alone, the dashboard draws no button', async ($, on) => {
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('command.list', () => ({ value: [] }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 200_000, tokens: 120_000, percent: 60 }, rateLimits: [] } }))
  on('session.model', () => ({ value: 'claude-fable-5-2' }))
  on('ui.invalidate', () => ({ value: undefined }))
  on('clock.every', () => ({ value: undefined }))
  on('clock.now', () => ({ value: 1_000_000_000 }))
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))

  await $.session.start({ cwd: 'C:\\Work', surface: 'terminal', isInteractive: true })
  for (let turn = 0; turn < 50; turn++) await Promise.resolve()
  const band = await $.ui.mount({ plugin: 'dashboard', surface: 'terminal', component: 'AbovePrompt', viewport: { columns: 160, rows: 40 }, props: BAND })
  expect(await band.find({ type: 'Text', text: /TOKEN USAGE/ })).toBeDefined()
  expect(await band.find({ type: 'Button' })).toBeUndefined()
  await band.unmount()
})
