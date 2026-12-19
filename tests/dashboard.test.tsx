import { expect, test } from 'claude-code/testing'
import { bar, macPercentOf } from '../hooks/register'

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

type TestBody = Parameters<typeof test>[1]
type Ran = { exitCode: number; stdout: string }

/** vm_stat and hw.memsize as a 16 GB Mac gave them: 3.2 GB app, 3.6 GB wired, 2.8 GB compressed; 60 %. */
const VM_STAT = `Mach Virtual Memory Statistics: (page size of 4096 bytes)
Pages free:                                   242067.
Pages active:                                 920950.
Pages inactive:                              1266329.
Pages speculative:                             81634.
Pages throttled:                                   0.
Pages wired down:                             952251.
Pages purgeable:                              141227.
"Translation faults":                      264471424.
File-backed pages:                           1299861.
Anonymous pages:                              969052.
Pages stored in compressor:                  1890604.
Pages occupied by compressor:                 730294.
Swapouts:                                          0.
17179869184
`

/** What `ps` lists: this Claude (28834, over a shell and the asking one), others, and what is not Claude Code. */
const PS = `from 45700
  501     1 /Applications/Claude.app/Contents/MacOS/Claude
  502   501 /Applications/Claude.app/Contents/Frameworks/Claude Helper (Renderer).app/Contents/MacOS/Claude Helper (Renderer)
  503     1 /Users/someone/claude-notes/bin/server
  504     1 ugrep
 9522     1 -zsh
11562     1 /usr/local/Caskroom/claude-code/2.1.352/claude
13484 11562 claude bg-pty-host
13495 13484 claude bg-spare
28834  9522 claude
45690 28834 /bin/zsh
45700 45690 /bin/sh
  601     1 /Users/someone/.local/share/claude/versions/2.1.352
  602   501 /Users/someone/Library/Application Support/Claude/claude-code/2.1.353/ab/claude.app/Contents/MacOS/claude
`
const MB = 1024 * 1024
const SIZES: Record<number, number> = { 11562: 26 * MB, 13484: 16 * MB, 13495: 118 * MB, 28834: 144 * MB, 601: 100 * MB, 602: 108 * MB }

/** `footprint` as it writes: a block for each process it finds; none found is exit code 66. */
function footprintOf(argv: readonly string[], sizes: Record<number, number>): Ran {
  const ids = argv.filter((_, at) => argv[at - 1] === '-p').map(Number)
  const found = ids.filter(id => sizes[id] !== undefined)
  const line = '='.repeat(70)
  return {
    exitCode: found.length === 0 ? 66 : 0,
    stdout: found
      .map(id => `${line}\nclaude [${id}]: 64-bit    Footprint: ${(sizes[id] ?? 0) - 5} B (4096 bytes per page)\n${line}\n\nAuxiliary data:\n    phys_footprint: ${sizes[id]} B\n    phys_footprint_peak: ${(sizes[id] ?? 0) * 2} B\n\n`)
      .join(''),
  }
}

/** A session whose commands are answered by `answer`; `tick` is the next measuring, `seconds` later. */
async function world($: Parameters<TestBody>[0], on: Parameters<TestBody>[1], platform: string, answer: (argv: readonly string[]) => Ran | undefined, percent = 44) {
  const asked: string[][] = []
  let now = 1_000_000_000
  let measure: () => void = () => undefined
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('command.list', () => ({ value: [] }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.info', () => ({ value: { transcriptPath: '', platform } }) as never)
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 200_000, tokens: 88_000, percent }, rateLimits: [{ kind: 'five_hour', percentUsed: 16 }], cost: { usd: 0.5 } } }))
  on('session.model', () => ({ value: 'claude-opus-5-5' }))
  on('ui.invalidate', () => ({ value: undefined }))
  on('clock.after', () => ({ value: undefined }))
  on('clock.every', (_, e) => {
    measure = (e as unknown as { fn: () => void }).fn ?? measure
    return { value: undefined }
  })
  on('clock.now', () => ({ value: now }))
  on('process.run', (_, e) => {
    asked.push([...e.argv])
    const ran = answer(e.argv)
    if (ran === undefined) throw new Error('cannot start')
    return { value: { ...ran, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  const settle = async () => {
    for (let turn = 0; turn < 200; turn++) await Promise.resolve()
  }
  await $.session.start({ cwd: '/work', surface: 'terminal', isInteractive: true })
  await settle()
  // Hidden and shown again measures at once: the tests' way to the next measuring.
  const toggle = () => $.command.run({ command: 'dashboard', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: true, columns: 160 } })
  return {
    asked,
    mount: (columns = 155) => $.ui.mount({ plugin: 'dashboard', surface: 'terminal', component: 'AbovePrompt', viewport: { columns: columns + 5, rows: 40 }, props: { ...BAND, bodyColumns: columns } }),
    tick: async (seconds: number) => {
      now += seconds * 1000
      asked.length = 0
      await toggle()
      await toggle()
      await settle()
    },
  }
}

const mac = (given: { pc?: Ran; ps?: () => Ran; sizes?: Record<number, number>; footprint?: Ran } = {}) => (argv: readonly string[]): Ran | undefined => {
  if (argv[0] === '/usr/bin/footprint') return given.footprint ?? footprintOf(argv, given.sizes ?? SIZES)
  if (argv[0] !== '/bin/sh') return undefined
  return argv[2]?.includes('vm_stat') ? (given.pc ?? { exitCode: 0, stdout: VM_STAT }) : (given.ps?.() ?? { exitCode: 0, stdout: PS })
}
const windows = (argv: readonly string[]): Ran => ({
  exitCode: 0,
  stdout: argv[0] === 'tasklist' ? '"claude.exe","4242","Console","1","147,456 K"\r\n"claude.exe","77","Console","1","376,832 K"\r\n' : '10000 4004 4242\r\n',
})

test('macOS: the MEMORY panel shows the Mac, this Claude and all Claudes, by their footprint; no CLEAN', async ($, on) => {
  const here = await world($, on, 'macos', mac())
  const band = await here.mount()
  const lines = await linesOf(band)
  expect(lines.length).toBe(4)
  expect(new Set(lines.map(line => [...line].length)).size).toBe(1)
  expect(lines[0]).toContain('MEMORY')
  expect(lines.join('\n')).not.toContain('CLEAN')
  expect(lines.join('\n')).not.toContain('OPEN')
  expect(lines[1]).toContain('60%')
  expect(lines[2]).toContain('Mac')
  expect(lines[1]).toContain('144M')
  // 26 + 16 + 118 + 144 + 100 + 108: not the desktop app, its helpers, or another program.
  expect(lines[1]).toContain('512M')
  expect(await band.find({ type: 'Button' })).toBeUndefined()
  // Only what macOS ships, by its full path; nothing of Windows.
  expect(here.asked.every(argv => ['/bin/sh', '/usr/bin/footprint'].includes(argv[0] ?? ''))).toBe(true)
  await band.unmount()

  const narrow = await here.mount(30)
  const one = await linesOf(narrow)
  expect(one).toEqual(['context 44%  5h 16%  Mac 60%'])
  await narrow.unmount()
})

test('macOS: the quick question asks this Claude and new ones only; the rest once a minute', async ($, on) => {
  let ps = PS
  const sizes = { ...SIZES }
  const here = await world($, on, 'macos', mac({ ps: () => ({ exitCode: 0, stdout: ps }), sizes }))
  const ids = () => here.asked.filter(argv => argv[0] === '/usr/bin/footprint').map(argv => argv.filter((_, at) => argv[at - 1] === '-p').map(Number))
  const figures = async () => {
    const band = await here.mount()
    const line = (await linesOf(band))[1] ?? ''
    await band.unmount()
    return line
  }
  expect(ids()).toEqual([[11562, 13484, 13495, 28834, 601, 602]])

  // Fifteen seconds on: one ended, one is new, this one grew.
  ps = PS.replace('  601     1 /Users/someone/.local/share/claude/versions/2.1.352\n', '  700     1 claude\n')
  sizes[700] = 60 * MB
  sizes[28834] = 154 * MB
  await here.tick(15)
  expect(ids()).toEqual([[28834, 700]])
  expect(here.asked.some(argv => argv[2]?.includes('vm_stat') === true)).toBe(false)
  expect(await figures()).toContain('154M')
  expect(await figures()).toContain('482M')

  await here.tick(45)
  expect(ids()).toEqual([[11562, 13484, 13495, 28834, 700, 602]])
  expect(here.asked.some(argv => argv[2]?.includes('vm_stat') === true)).toBe(true)
})

test('macOS: one that gives no figure leaves the sum out, unless it has ended', async ($, on) => {
  let calls = 0
  let after = PS
  const sizes = { ...SIZES }
  delete sizes[601]
  const here = await world($, on, 'macos', mac({ sizes, ps: () => ({ exitCode: 0, stdout: calls++ % 2 === 0 ? PS : after }) }))
  const band = await here.mount()
  const lines = await linesOf(band)
  expect(lines[1]).toContain('144M')
  expect(lines[2]).not.toContain('all sessions')
  await band.unmount()

  // The second look no longer lists it: the sum is whole without it.
  after = PS.replace(/^ {2}601.*\n/m, '')
  await here.tick(60)
  const then = await here.mount()
  expect((await linesOf(then))[1]).toContain('412M')
  await then.unmount()
})

for (const [name, answer] of [
  ['every command fails', () => ({ exitCode: 1, stdout: '' })],
  ['no command can start', () => undefined],
  ['what they write is something else', () => ({ exitCode: 0, stdout: 'usage: 12 apples\n42\n' })],
  ['they write nothing', () => ({ exitCode: 0, stdout: '' })],
] as [string, () => Ran | undefined][]) {
  for (const platform of ['macos', 'windows']) {
    test(`${platform}: ${name}: no MEMORY panel, and the rest is drawn`, async ($, on) => {
      const here = await world($, on, platform, answer)
      const band = await here.mount()
      const all = (await linesOf(band)).join('\n')
      expect(all).toContain('TOKEN USAGE')
      expect(all).not.toContain('MEMORY')
      expect(all).not.toContain('CLEAN')
      await band.unmount()
    })
  }
}

test('macOS: a question that fails later takes its figure away, never leaves an old one', async ($, on) => {
  let isBroken = false
  const good = mac()
  const here = await world($, on, 'macos', argv => (isBroken ? { exitCode: 1, stdout: '' } : good(argv)))
  isBroken = true
  await here.tick(60)
  const band = await here.mount()
  expect((await linesOf(band)).join('\n')).not.toContain('MEMORY')
  await band.unmount()
})

test("the Mac's figure is app memory, wired and compressed; anything missing or out of range is no figure", () => {
  // (969052 - 141227 + 952251 + 730294) pages of 4 KB, of 16 GB
  expect(Math.abs((macPercentOf(VM_STAT) ?? 0) - 59.85)).toBeLessThan(0.01)
  // 16 KB pages, as on Apple silicon
  expect(Math.abs((macPercentOf(VM_STAT.replace('page size of 4096', 'page size of 16384').replace('17179869184', '68719476736')) ?? 0) - 59.85)).toBeLessThan(0.01)
  for (const name of ['Anonymous pages', 'Pages purgeable', 'Pages wired down', 'Pages occupied by compressor']) expect(macPercentOf(VM_STAT.replace(name, 'Something else'))).toBeUndefined()
  expect(macPercentOf(VM_STAT.replace('page size of', 'pages'))).toBeUndefined()
  expect(macPercentOf(VM_STAT.replace('17179869184\n', ''))).toBeUndefined()
  expect(macPercentOf(VM_STAT.replace('17179869184', '4294967296'))).toBeUndefined()
  expect(macPercentOf(VM_STAT.replace('17179869184', '0'))).toBeUndefined()
  expect(macPercentOf(undefined)).toBeUndefined()
})

const TRACK = '#4a5060'
test('a gauge at every level: the same fill as ever, and no cell shows the terminal\'s own ground', () => {
  for (let percent = 0; percent <= 100; percent++) {
    const color = percent > 80 ? '#e5534b' : percent >= 50 ? '#e0af4f' : '#4ec98a'
    const filled = Math.round((percent / 100) * 16)
    const rows = bar(percent)
    rows.forEach((cell, at) => {
      const eighths = Math.max(0, Math.min(8, at === 0 ? filled - 8 : filled))
      expect([...cell.text].length).toBe(2)
      expect(cell.back).toBe(eighths === 8 ? color : TRACK)
      expect(cell.text).toBe(eighths === 0 || eighths === 8 ? '  ' : String.fromCharCode(0x2580 + eighths).repeat(2))
      if (eighths > 0 && eighths < 8) expect(cell.color).toBe(color)
    })
  }
  // The turning points: upper row, lower row.
  const at = (percent: number) => bar(percent).map(cell => `${cell.text}${cell.back === TRACK ? '' : cell.back}`)
  expect(at(0)).toEqual(['  ', '  '])
  expect(at(49)).toEqual(['  ', '  #4ec98a'])
  expect(at(50)).toEqual(['  ', '  #e0af4f'])
  expect(at(51)).toEqual(['  ', '  #e0af4f'])
  expect(at(71)).toEqual(['\u2583\u2583', '  #e0af4f'])
  expect(at(96)).toEqual(['\u2587\u2587', '  #e5534b'])
  expect(at(99)).toEqual(['  #e5534b', '  #e5534b'])
  expect(at(100)).toEqual(['  #e5534b', '  #e5534b'])
})

for (const platform of ['macos', 'windows']) {
  for (const percent of [0, 34, 49, 50, 51, 71, 99, 100]) {
    test(`${platform}: at ${percent}% the band draws its titles in the fixed colour and its gauges whole`, async ($, on) => {
      const here = await world($, on, platform, platform === 'macos' ? mac() : windows, percent)
      const band = await here.mount()
      const texts = await band.findAll({ type: 'Text' })
      for (const title of ['TOKEN USAGE \u00b7 Opus 5.5', 'MEMORY', ...(platform === 'macos' ? [] : ['CLEAN'])]) {
        expect(texts.find(one => one.text === title)?.props.color).toBe('#4078e0')
      }
      expect(texts.some(one => one.text?.includes('\u2588') === true)).toBe(false)
      const cells = texts.filter(one => one.props.backgroundColor !== undefined)
      // context, 5 hours, the machine: two rows each, the same on both systems.
      expect(cells.length).toBe(6)
      const expected = [bar(percent), bar(16), bar(60)]
      const drawn = cells.map(one => [one.text, one.props.backgroundColor])
      expect(drawn).toEqual([0, 1].flatMap(row => expected.map(one => [one[row]?.text, one[row]?.back])))
      await band.unmount()
    })
  }
}
