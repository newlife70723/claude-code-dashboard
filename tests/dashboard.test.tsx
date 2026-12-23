import { expect, test } from 'claude-code/testing'
import { bar, macPercentOf } from '../hooks/register'

/** A window too low for the panels: the one-row form. */
const LOW = 29
const BAND = { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 20, bodyColumns: 155, scroll: { offset: 0, bodyRows: 20 }, view: {} }

test('the band shows usage and memory with the figures Claude Code and Windows gave', async ($, on) => {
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
    viewport: { columns: 160, rows: LOW },
    props: BAND,
  })
  const all = (await linesOf(band)).join('\n')
  expect(all).toContain('Fable 5.2')
  expect(all).toContain('44%')
  expect(all).toContain('5 hours')
  expect(all).toContain('91%')
  expect(all).toContain('$3.50')
  expect(all).toContain('75%')
  expect(all).toContain('512M')
  expect(all).toContain('2.0G')
  // No CLEAN key (0.4.3); HAND-OFF only with the hand-off mod.
  expect(all).not.toContain('CLEAN')
  expect(all).not.toContain('HAND-OFF')
  await band.unmount()

  // Hidden by its command: the band is left to whatever else draws there.
  await $.command.run({ command: 'dashboard', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: true, columns: 160 } })
  const hidden = await $.ui.mount({
    plugin: 'dashboard',
    surface: 'terminal',
    component: 'AbovePrompt',
    viewport: { columns: 160, rows: LOW },
    props: BAND,
  })
  expect(await hidden.find({ type: 'Text', text: /5 hours/ })).toBeUndefined()
  await hidden.unmount()
})

test('with the hand-off mod installed too, its keys are drawn with the figures', async ($, on) => {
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
  const band = await $.ui.mount({ plugin: 'dashboard', surface: 'terminal', component: 'AbovePrompt', viewport: { columns: 160, rows: LOW }, props: BAND })
  expect((await linesOf(band))[0]).toContain('context')
  expect(await band.find({ type: 'Button' })).toBeDefined()
  expect(await band.find({ type: 'Text', text: /HAND-OFF/ })).toBeDefined()
  await band.unmount()

  // Hidden, the HAND-OFF keys stay alone (the hand-off mod left its own button out).
  await $.command.run({ command: 'dashboard', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: true, columns: 160 } })
  const hidden = await $.ui.mount({ plugin: 'dashboard', surface: 'terminal', component: 'AbovePrompt', viewport: { columns: 160, rows: LOW }, props: BAND })
  const lines = await linesOf(hidden)
  expect(lines).toEqual([' \u25ba HAND-OFF   \u2261 SETTING '])
  expect(await hidden.find({ type: 'Button' })).toBeDefined()
  await hidden.unmount()
})

/** The band's lines as they read, one string per line (a line's pieces joined). */
async function linesOf(band: { findAll: (query: { type: 'Box' }) => Promise<{ key?: string; text?: string }[]> }): Promise<string[]> {
  const boxes = await band.findAll({ type: 'Box' })
  return boxes.filter(one => one.key?.startsWith('dashboard-')).map(one => one.text ?? '')
}

test('one row, no frames: HAND-OFF and SETTING (no CLEAN since 0.4.3), then usage, then memory; keys keep their work; narrow, memory goes first, then two rows, the usage bars to the last', async ($, on) => {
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
    $.ui.mount({ plugin: 'dashboard', surface: 'terminal', component: 'AbovePrompt', viewport: { columns: columns + 5, rows: LOW }, props: { ...BAND, bodyColumns: columns } })

  const band = await mount(155)
  const lines = await linesOf(band)
  expect(lines.length).toBe(1)
  const top = lines[0] ?? ''
  expect(top.startsWith(' \u25ba HAND-OFF   \u2261 SETTING   ')).toBe(true)
  expect(top).not.toContain('CLEAN')
  const order = ['HAND-OFF', 'SETTING', 'context', '5 hours', 'Fable 5.2', 'PC', 'Claude', 'all'].map(word => top.indexOf(word))
  expect(order.every((at, nth) => at >= 0 && (nth === 0 || at > (order[nth - 1] ?? 0)))).toBe(true)
  // No frame, no block glyph; each key one chip, its own ground under all of its label, dark ink on it.
  expect(/[\u2500-\u259f]/.test(top)).toBe(false)
  for (const label of [' \u25ba HAND-OFF ', ' \u2261 SETTING ']) {
    expect((await band.find({ type: 'Text', text: label }))?.props).toMatchObject({ backgroundColor: '#7aa2f7', color: '#1b1f27', weight: 'bold' })
  }

  await band.press({ key: 'hand-off' })
  await band.press({ key: 'hand-off-setup' })
  for (let turn = 0; turn < 50; turn++) await Promise.resolve()
  expect(commands).toEqual(['handoff', 'handoff setup'])
  // No CLEAN key, and nothing ever starts a cleaning window.
  expect(await band.find({ type: 'Button', key: 'clean' })).toBeUndefined()
  expect(processes.some(one => one.includes('Start-Process') || one.includes('clean.ps1'))).toBe(false)
  await band.unmount()

  const at = async (columns: number): Promise<string[]> => {
    const one = await mount(columns)
    const drawn = await linesOf(one)
    await one.unmount()
    expect(Math.max(...drawn.map(line => [...line].length))).toBeLessThanOrEqual(columns)

    return drawn
  }
  // Without room for all: memory goes, the rest stays on one row.
  const two = await at(80)
  expect(two.length).toBe(1)
  for (const word of ['HAND-OFF', 'SETTING', 'context', '5 hours']) expect(two[0]).toContain(word)
  for (const word of ['CLEAN', 'PC', 'Claude']) expect(two[0]).not.toContain(word)

  // Narrower still: the keys on a row of their own, the bars under them.
  expect(await at(40)).toEqual([' \u25ba HAND-OFF   \u2261 SETTING ', expect.stringMatching(/^ context +44%   5 hours +16% $/)])
  await at(24)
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
  const band = await $.ui.mount({ plugin: 'dashboard', surface: 'terminal', component: 'AbovePrompt', viewport: { columns: 160, rows: LOW }, props: BAND })
  expect((await linesOf(band))[0]).toContain('context')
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

/** A session whose commands are answered by `answer` (with `more` limits, also the hand-off mod's); `tick` is the next measuring, `seconds` later. */
async function world($: Parameters<TestBody>[0], on: Parameters<TestBody>[1], platform: string, answer: (argv: readonly string[]) => Ran | undefined, percent = 44, more: { kind: string; percentUsed: number }[] = []) {
  const asked: string[][] = []
  let now = 1_000_000_000
  let measure: () => void = () => undefined
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('command.list', () => ({ value: more.length === 0 ? [] : [{ name: 'handoff', description: 'Compact by hand-off', source: 'plugin' as const }] }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.info', () => ({ value: { transcriptPath: '', platform } }) as never)
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 200_000, tokens: 88_000, percent }, rateLimits: [{ kind: 'five_hour', percentUsed: 16 }, ...more], cost: { usd: 0.5 } } }) as never)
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
    mount: (columns = 155, rows = LOW, maxRows = 20) => $.ui.mount({ plugin: 'dashboard', surface: 'terminal', component: 'AbovePrompt', viewport: { columns: columns + 5, rows }, props: { ...BAND, maxRows, bodyColumns: columns } }),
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

test('macOS: the memory figures are the Mac, this Claude and all Claudes, by their footprint; no CLEAN', async ($, on) => {
  const here = await world($, on, 'macos', mac())
  const band = await here.mount()
  const lines = await linesOf(band)
  expect(lines.length).toBe(1)
  expect(lines[0]).not.toContain('CLEAN')
  expect(lines[0]).toMatch(/ Mac +60% /)
  expect(lines[0]).toContain('this Claude 144M')
  // 26 + 16 + 118 + 144 + 100 + 108: not the desktop app, its helpers, or another program.
  expect(lines[0]).toContain('all sessions 512M')
  expect(await band.find({ type: 'Button' })).toBeUndefined()
  // Only what macOS ships, by its full path; nothing of Windows.
  expect(here.asked.every(argv => ['/bin/sh', '/usr/bin/footprint'].includes(argv[0] ?? ''))).toBe(true)
  await band.unmount()

  const narrow = await here.mount(30)
  const one = await linesOf(narrow)
  expect(one).toEqual([' ctx  44%   5h   16%   $0.50 '])
  await narrow.unmount()
})

test('macOS: the quick question asks this Claude and new ones only; the rest once a minute', async ($, on) => {
  let ps = PS
  const sizes = { ...SIZES }
  const here = await world($, on, 'macos', mac({ ps: () => ({ exitCode: 0, stdout: ps }), sizes }))
  const ids = () => here.asked.filter(argv => argv[0] === '/usr/bin/footprint').map(argv => argv.filter((_, at) => argv[at - 1] === '-p').map(Number))
  const figures = async () => {
    const band = await here.mount()
    const line = (await linesOf(band))[0] ?? ''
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
  expect(lines[0]).toContain('144M')
  expect(lines[0]).not.toContain('all')
  await band.unmount()

  // The second look no longer lists it: the sum is whole without it.
  after = PS.replace(/^ {2}601.*\n/m, '')
  await here.tick(60)
  const then = await here.mount()
  expect((await linesOf(then))[0]).toContain('412M')
  await then.unmount()
})

for (const [name, answer] of [
  ['every command fails', () => ({ exitCode: 1, stdout: '' })],
  ['no command can start', () => undefined],
  ['what they write is something else', () => ({ exitCode: 0, stdout: 'usage: 12 apples\n42\n' })],
  ['they write nothing', () => ({ exitCode: 0, stdout: '' })],
] as [string, () => Ran | undefined][]) {
  for (const platform of ['macos', 'windows']) {
    test(`${platform}: ${name}: no memory figures, and the rest is drawn`, async ($, on) => {
      const here = await world($, on, platform, answer)
      const band = await here.mount()
      const all = (await linesOf(band)).join('\n')
      expect(all).toContain('context')
      expect(all).not.toMatch(/Mac|PC|Claude|all/)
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
  expect((await linesOf(band)).join('\n')).not.toMatch(/Mac|Claude|all/)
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

const TRACK = '#434c61'
const QUIET = '#2a3140'
type Drawn = { text: string; color?: string; back?: string }
const textOf = (row: readonly Drawn[]): string => row.map(one => one.text).join('')
const filledOf = (row: readonly Drawn[]): number => [...textOf(row.filter(one => one.back !== TRACK))].length
/** WCAG contrast of two colours. */
const contrastOf = (a: string, b: string): number => {
  const light = (hex: string): number => {
    const [red = 0, green = 0, blue = 0] = [1, 3, 5].map(at => Number.parseInt(hex.slice(at, at + 2), 16) / 255).map(one => (one <= 0.03928 ? one / 12.92 : ((one + 0.055) / 1.055) ** 2.4))

    return 0.2126 * red + 0.7152 * green + 0.0722 * blue
  }
  const [low = 0, high = 0] = [light(a), light(b)].sort((x, y) => x - y)

  return (high + 0.05) / (low + 0.05)
}

test('a bar at every level and width: its colour, its fill, its name and number whole, and ink that reads on every cell', () => {
  for (const cells of [10, 13, 14, 18, 22]) {
    let before = 0
    for (let tenth = 0; tenth <= 1000; tenth++) {
      const percent = tenth / 10
      const row = bar(cells < 14 ? 'ctx' : 'context', percent, cells)
      const text = textOf(row)
      expect([...text].length).toBe(cells)
      expect(text).toMatch(cells < 14 ? /^ ctx +\d+% $/ : /^ context +\d+% $/)
      expect(text).toContain(` ${Math.round(percent)}% `)
      const fill = percent > 80 ? '#e5534b' : percent >= 50 ? '#7e673b' : '#347458'
      // The fill is one stretch from the left, then the dark ground.
      const grounds = row.map(one => one.back).filter((one, at, all) => one !== all[at - 1])
      const filled = filledOf(row)
      expect(grounds).toEqual(filled === 0 ? [TRACK] : filled === cells ? [fill] : [fill, TRACK])
      expect(filled === 0).toBe(percent === 0)
      expect(filled === cells).toBe(Math.round(percent) === 100)
      expect(filled).toBeGreaterThanOrEqual(before)
      before = filled
      for (const one of row) expect(contrastOf(one.color ?? '', one.back ?? '')).toBeGreaterThanOrEqual(4.5)
    }
  }
  const at = (percent: number) => filledOf(bar('context', percent, 20))
  expect([0, 0.4, 1, 5, 34, 49, 50, 80, 81, 99, 100].map(at)).toEqual([0, 1, 1, 1, 7, 10, 10, 16, 16, 19, 20])
  // Out of range is drawn as the nearest end.
  expect(textOf(bar('context', 140, 20))).toContain('100%')
  expect(at(-5)).toBe(0)
})

for (const platform of ['macos', 'windows']) {
  for (const percent of [0, 1, 34, 49, 50, 80, 81, 99, 100]) {
    test(`${platform}: at ${percent}% the band draws the bars, equally wide, and every cell but the gaps on a ground of its own`, async ($, on) => {
      const here = await world($, on, platform, platform === 'macos' ? mac() : windows, percent)
      const band = await here.mount()
      const texts = await band.findAll({ type: 'Text' })
      const cells = texts.filter(one => one.props.backgroundColor !== undefined).map(one => ({ text: one.text ?? '', back: one.props.backgroundColor }))
      const line = (await linesOf(band))[0] ?? ''
      const width = (/ context +\d+% /.exec(line)?.[0] ?? '').length
      expect(width).toBe(22)
      const name = platform === 'macos' ? 'Mac' : 'PC'
      const bars = [bar('context', percent, width), bar('5 hours', 16, width), bar(name, 60, width)].map(row => row.map(one => [one.text, one.back]))
      const drawn = cells.map(one => [one.text, one.back])
      const from = drawn.findIndex(one => one[0]?.includes(' context') || JSON.stringify(one) === JSON.stringify(bars[0]?.[0]))
      expect(drawn.slice(from, from + (bars[0]?.length ?? 0) + 1 + (bars[1]?.length ?? 0))).toEqual([...(bars[0] ?? []), [' ', QUIET], ...(bars[1] ?? [])])
      expect(JSON.stringify(drawn)).toContain(JSON.stringify(bars[2]).slice(1, -1))
      // What has no ground is a gap, and nothing is drawn with a frame or a block glyph.
      expect(texts.filter(one => one.props.backgroundColor === undefined && one.props.color === undefined && /\S/.test(one.text ?? '') && one.text !== line)).toEqual([])
      expect(/[\u2500-\u259f]/.test(line)).toBe(false)
      await band.unmount()
    })
  }
}

for (const platform of ['macos', 'windows']) {
  for (const percent of [0, 34, 60, 100]) {
    test(`${platform}: at ${percent}% the band is three joined blocks: ground on every cell but the two gaps, a seam between any two items`, async ($, on) => {
      const here = await world($, on, platform, platform === 'macos' ? mac() : windows, percent, [{ kind: 'seven_day', percentUsed: 100 }])
      for (const columns of [175, 120]) {
        const band = await here.mount(columns)
        const line = (await linesOf(band))[0] ?? ''
        // The pieces in order; a text that holds others' is not one of them.
        const pieces = (await band.findAll({ type: 'Text' })).filter(one => one.text !== line).map(one => ({ text: one.text ?? '', back: one.props.backgroundColor as string | undefined }))
        expect(pieces.map(one => one.text).join('')).toBe(line)
        expect(pieces.filter(one => one.back === undefined).map(one => one.text)).toEqual(['  ', '  '])
        expect(pieces[0]?.back).toBeDefined()
        expect(pieces[pieces.length - 1]?.back).toBe(QUIET)
        // Keys: a seam of their own colour, neither key's ground nor the terminal's.
        const key = percent >= 50 ? (percent > 80 ? '#e5534b' : '#e0af4f') : '#7aa2f7'
        const seam = pieces[pieces.findIndex(one => one.text.includes('HAND-OFF')) + 1]
        expect(seam?.text).toBe(' ')
        expect([undefined, key, QUIET]).not.toContain(seam?.back)
        // Bars: the group's ground right after each, whatever it ends in and the next starts with.
        for (const [at, one] of pieces.entries()) {
          if (/% $/.test(one.text)) expect(pieces[at + 1]).toEqual({ text: ' ', back: QUIET })
        }
        await band.unmount()
      }
    })
  }
}

// In parts, so that no test runs long on a busy machine; each part starts on the last one's end.
for (const [platform, from, to] of ['macos', 'windows'].flatMap(one => [[one, 25, 55], [one, 55, 85], [one, 85, 115], [one, 115, 145], [one, 145, 175]] as [string, number, number][])) {
  test(`${platform}: every width from ${from} to ${to}: never wider than the band, the bars equal, memory gone first, then two rows, the usage bars to the last`, async ($, on) => {
    const here = await world($, on, platform, platform === 'macos' ? mac() : windows, 44, [{ kind: 'seven_day', percentUsed: 91 }])
    const linesAt = async (columns: number): Promise<string[]> => {
      const band = await here.mount(columns)
      const lines = await linesOf(band)
      await band.unmount()

      return lines
    }
    let before = { rows: 9, hasMemory: false }
    // Where each form starts (README): one row, memory on it, every name in full.
    const [row, memory, full] = [67, 106, 147]
    for (let columns = from; columns <= to; columns++) {
      const lines = await linesAt(columns)
      const all = lines.join('\n')
      for (const line of lines) expect([...line].length).toBeLessThanOrEqual(columns)
      const bars = all.match(/ (?:context|ctx|5 hours|5h|7 days|7d|PC|Mac) +\d+% /g) ?? []
      expect(new Set(bars.map(one => one.length)).size).toBe(1)
      expect(all).toContain('\u25ba HAND-OFF   \u2261 SETTING')
      const hasMemory = /PC|Mac/.test(all)
      expect(bars.length).toBe(hasMemory ? 4 : columns >= 32 ? 3 : 2)
      expect(all.includes('Claude')).toBe(hasMemory)
      expect(all.includes('CLEAN')).toBe(false)
      if (hasMemory) expect(lines.length).toBe(1)
      // Wider, nothing that was there goes: not the one row, nor memory.
      expect(lines.length).toBeLessThanOrEqual(before.rows)
      if (before.hasMemory) expect(hasMemory).toBe(true)
      before = { rows: lines.length, hasMemory }
      expect([lines.length === 1, hasMemory, all.includes('this Claude')]).toEqual([columns >= row, columns >= memory, columns >= full])
    }
    if (from !== 25) return
    expect((await linesAt(175))[0]).toContain('Opus 5.5')
    // Too narrow for both keys side by side: one under the other, and the context's bar.
    expect(await linesAt(20)).toEqual([' \u25ba HAND-OFF ', ' \u2261 SETTING ', ' ctx  44% '])
  })
}

/** A drawn band's rows, each its pieces in order. */
async function piecesOf(band: { findAll: (query: { type: 'Text' }) => Promise<{ text?: string; props: Record<string, unknown> }[]> }, lines: string[]): Promise<{ text: string; back?: string; color?: string }[][]> {
  const texts = (await band.findAll({ type: 'Text' })).map(one => ({ text: one.text ?? '', back: one.props.backgroundColor as string | undefined, color: one.props.color as string | undefined }))
  let at = 0

  return lines.map(line => {
    const row: { text: string; back?: string; color?: string }[] = []
    // A text without a ground that is the whole line only holds the others.
    if (texts[at]?.back === undefined && texts[at]?.text === line) at++
    for (let cells = 0; cells < [...line].length; at++) {
      const one = texts[at]
      if (one === undefined) throw new Error(`no piece at ${cells} of "${line}"`)
      row.push(one)
      cells += [...one.text].length
    }

    return row
  })
}
const HIGH = 30

for (const platform of ['macos', 'windows']) {
  for (const percent of [0, 34, 60, 100]) {
    test(`${platform}: at ${percent}% in a high window: panels, two rows of items in a row of ground above and below and two cells at the sides`, async ($, on) => {
      const here = await world($, on, platform, platform === 'macos' ? mac() : windows, percent, [{ kind: 'seven_day', percentUsed: 100 }])
      for (const columns of [175, 130, 100]) {
        const band = await here.mount(columns, HIGH)
        const lines = await linesOf(band)
        expect(lines.length).toBe(4)
        expect(new Set(lines.map(line => [...line].length)).size).toBe(1)
        const rows = await piecesOf(band, lines)
        expect(rows.map(row => row.map(one => one.text).join(''))).toEqual(lines)
        // Three panels: in every row the same two gaps, all else on a ground.
        const gapsOf = (row: { text: string; back?: string }[]): number[] => row.flatMap((one, at) => (one.back === undefined ? [row.slice(0, at).reduce((sum, before) => sum + [...before.text].length, 0)] : []))
        const gaps = gapsOf(rows[0] ?? [])
        expect(gaps.length).toBe(2)
        for (const row of rows) {
          expect(gapsOf(row)).toEqual(gaps)
          expect(row.filter(one => one.back === undefined).every(one => one.text === '  ')).toBe(true)
        }
        // The outer rows are the panels' ground alone; the inner ones start and end with two cells of it.
        for (const row of [rows[0] ?? [], rows[3] ?? []]) expect(row.every(one => one.text.trim() === '' && (one.back === QUIET || one.back === undefined))).toBe(true)
        for (const row of [rows[1] ?? [], rows[2] ?? []]) {
          row.forEach((one, at) => {
            if (at === 0 || row[at - 1]?.back === undefined) expect(one).toMatchObject({ text: '  ', back: QUIET })
            if (at === row.length - 1 || row[at + 1]?.back === undefined) if (one.back !== undefined) expect(one).toMatchObject({ text: '  ', back: QUIET })
          })
        }
        // HAND-OFF over SETTING, equally wide, at one place, each on its own ground.
        const [run, setting] = [rows[1]?.[1], rows[2]?.[1]]
        expect([run?.text, setting?.text]).toEqual([' \u25ba HAND-OFF ', ' \u2261 SETTING  '])
        expect(run?.back).toBe(percent > 80 ? '#e5534b' : percent >= 50 ? '#e0af4f' : '#7aa2f7')
        expect([undefined, QUIET, run?.back]).not.toContain(setting?.back)
        expect(contrastOf(setting?.color ?? '', setting?.back ?? '')).toBeGreaterThanOrEqual(4.5)
        // Bars on the first row, the figures under them.
        const [, top = '', under = ''] = lines
        for (const name of [/ (context|ctx) +\d+% /, / (5 hours|5h) +16% /, / (7 days|7d) +100% /, / (Mac|PC) +60% /]) expect(top).toMatch(name)
        const widths = (top.match(/ (?:context|ctx|5 hours|5h|7 days|7d) +\d+% /g) ?? []).map(one => one.length)
        expect([widths.length, new Set(widths).size]).toEqual([3, 1])
        for (const text of ['cost $0.50', 'Opus 5.5', 'Claude 144M', '512M']) expect(under).toContain(text)
        expect(under.indexOf('cost')).toBe(top.search(/context|ctx/))
        expect(under.search(/(this )?Claude/)).toBe(top.search(/Mac|PC/))
        expect(/[\u2500-\u259f]/.test(lines.join(''))).toBe(false)
        // No CLEAN (0.4.3), on Windows either.
        expect(top.includes('CLEAN')).toBe(false)
        await band.unmount()
      }
    })
  }
}

for (const [platform, from, to] of ['macos', 'windows'].flatMap(one => [[one, 25, 70], [one, 70, 115], [one, 115, 190]] as [string, number, number][])) {
  test(`${platform}: the panels at every width from ${from} to ${to}: never wider than the band; memory goes first, then the one-row form`, async ($, on) => {
    const here = await world($, on, platform, platform === 'macos' ? mac() : windows, 44, [{ kind: 'seven_day', percentUsed: 91 }])
    // Where each form starts (README): the panels, memory in them, everything with its full name.
    const [panels, memory, full] = [56, 87, 113]
    let before = 0
    for (let columns = from; columns <= to; columns++) {
      const band = await here.mount(columns, HIGH)
      const lines = await linesOf(band)
      await band.unmount()
      const all = lines.join('\n')
      for (const line of lines) expect([...line].length).toBeLessThanOrEqual(columns)
      expect([columns, lines.length === 4, /Mac|PC/.test(all), all.includes('this Claude')]).toEqual([columns, columns >= panels, columns >= memory, columns >= full])
      expect(all).toContain('HAND-OFF')
      expect(all).toContain('SETTING')
      expect(all.includes('CLEAN')).toBe(false)
      if (columns >= full) {
        // Wider: wider bars, up to 30 cells.
        const cells = (/ context +44% /.exec(all)?.[0] ?? '').length
        expect(cells).toBeGreaterThanOrEqual(before)
        expect(cells).toBe(Math.min(30, 14 + Math.floor((columns - full) / 3)))
        before = cells
      }
    }
  })
}

test('the one-row form in a low window, and where the band has few rows; the panels from 30 rows and 6', async ($, on) => {
  const here = await world($, on, 'macos', mac())
  for (const [rows, maxRows, height] of [[24, 20, 1], [29, 20, 1], [30, 20, 4], [30, 5, 1], [30, 6, 4], [60, 20, 4]] as const) {
    const band = await here.mount(155, rows, maxRows)
    expect([rows, maxRows, (await linesOf(band)).length]).toEqual([rows, maxRows, height])
    await band.unmount()
  }
})

test('in the panels every key keeps its work; on Windows no CLEAN key (0.4.3) and no cleaning window ever started', async ($, on) => {
  const commands: string[] = []
  on('command.run', { command: 'handoff' }, (_, e) => {
    commands.push(`${e.command} ${e.args ?? ''}`.trim())
    return { text: '' }
  })
  const here = await world($, on, 'windows', windows, 44, [{ kind: 'seven_day', percentUsed: 91 }])
  const band = await here.mount(155, HIGH)
  await band.press({ key: 'hand-off' })
  await band.press({ key: 'hand-off-setup' })
  for (let turn = 0; turn < 50; turn++) await Promise.resolve()
  expect(commands).toEqual(['handoff', 'handoff setup'])
  const keys = ((await band.findAll({ type: 'Button' })) as unknown as { key?: string; props?: { key?: string } }[]).map(one => String(one.key ?? one.props?.key ?? ''))
  expect(keys.filter(key => key.startsWith('clean'))).toEqual([])
  expect(new Set(keys)).toEqual(new Set(['hand-off', 'hand-off-setup']))
  await here.tick(60)
  expect(here.asked.filter(argv => argv.some(one => one.includes('clean.ps1') || one.includes('Start-Process')))).toEqual([])
  await band.unmount()
})

test('alone and without memory figures: one panel, usage, with no key', async ($, on) => {
  const here = await world($, on, 'macos', () => undefined)
  const band = await here.mount(60, HIGH)
  const lines = await linesOf(band)
  expect(lines.length).toBe(4)
  expect(lines[1]).toMatch(/^ {3}context +44% {4}5 hours +16% {3}$/)
  expect(lines[2]).toMatch(/^ {3}cost \$0\.50 +Opus 5\.5 {3}$/)
  expect(await band.find({ type: 'Button' })).toBeUndefined()
  await band.unmount()
})
