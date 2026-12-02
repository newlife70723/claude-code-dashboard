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
  // The CLEAN tab sits on the MEMORY panel; HAND-OFF only with the hand-off mod.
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
