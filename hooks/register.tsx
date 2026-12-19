import type { EngineInterface, Register, SessionRateLimit } from 'claude-code'

// A small dashboard in the band above the prompt: one row of framed boxes,
// two panels of figures (one a topic) and a CLEAN key just before MEMORY.
//
//   ╭─ TOKEN USAGE · Opus 5.5 ──────────────────╮ ╭─ CLEAN ─╮ ╭─ MEMORY ────────────────────────────╮
//   │ ██ 44%       ██ 16%       ██ 91%   $94.38 │ │ ✧ OPEN  │ │ ██ 61%   518M          2.5G         │
//   │ ██ context   ██ 5 hours   ██ 7 days cost  │ │         │ │ ██ PC    this Claude   all sessions │
//   ╰───────────────────────────────────────────╯ ╰─────────╯ ╰─────────────────────────────────────╯
//
// A gauge is an upright bar two rows tall that fills from the bottom: green
// under 50%, amber from 50%, red above 80%.
//
// The token figures are Claude Code's own ($.session.usage, and the
// session.measure event whenever one moves). The memory figures are asked of
// Windows or macOS (Claude's every fifteen seconds, the machine's once a
// minute), away from the drawing: a slow answer never holds
// the screen. Where a figure is not to be had, it is left out.
//
//   /dashboard   hides the dashboard, or shows it again
//
// One of a series with the hand-off mod. Each works alone; where both are
// installed they show as one: that mod leaves its own button out and this one
// draws a HAND-OFF box first in the row, framed as the panels are, with two
// keys: ► RUN (that mod's /handoff) over ≡ SETTING (/handoff setup).
// (It is known to be there by its command being listed.)
//
//   ╭─ HAND-OFF ─╮ ╭─ TOKEN USAGE · … ─╮ ╭─ CLEAN ─╮ ╭─ MEMORY ─╮
//   │ ► RUN      │ │ …                 │ │ ✧ OPEN  │ │ …        │
//   │ ≡ SETTING  │ │ …                 │ │         │ │ …        │
//   ╰────────────╯ ╰───────────────────╯ ╰─────────╯ ╰──────────╯
//
// A CLEAN box sits just before MEMORY the same way: ✧ OPEN opens a window
// (scripts/clean.ps1) that lists what holds this PC's memory and frees what
// the programs picked there hold but do not use. It frees nothing by itself.
// Windows only: macOS has no call that trims another program's memory.

const GREEN = '#4ec98a'
const AMBER = '#e0af4f'
const RED = '#e5534b'
const TRACK = '#4a5060'
const MEMORY_EVERY_MS = 15_000
/** The HAND-OFF button: its color while the context is under half full, and its label's width in cells. */
const CALM = '#7aa2f7'
/** The boxes' titles: a blue about as far from black as from white, so it reads on either ground. */
const TITLE = '#4078e0'
/** The button's own fill inside its frame, and its label's color under the pointer (on the tint). */
/**
 * The keys' icons, one per key. Each must be ONE cell wide in the terminal:
 * plain symbols with no emoji form (an emoji is drawn two cells wide and
 * would push the frame's right edge out). Swap them here.
 */
const RUN_ICON = '\u25ba' // U+25BA, black right-pointing pointer
const SETTING_ICON = '\u2261' // U+2261, three bars
const CLEAN_ICON = '\u2727' // U+2727, white four-pointed star
const RUN_LABEL = `${RUN_ICON} RUN`
const SETTING_LABEL = `${SETTING_ICON} SETTING`
const CLEAN_LABEL = `${CLEAN_ICON} OPEN`

/** A stretch of one row's text, with how it is drawn; with `press`, it is a key. */
type Piece = { text: string; color?: string; back?: string; isBold?: boolean; isDim?: boolean; press?: () => void; name?: string; key?: string }
type Row = Piece[]
/** One figure of a panel: its top row (the value) and its bottom row (the name). */
type Item = [Row, Row]
type Memory = { pc?: number; mineKb?: number; allKb?: number }

const board = {
  isShown: true,
  /** True where the hand-off mod is installed too: its /handoff is listed. */
  hasHandoff: false,
  pressedAt: 0,
  cleanAt: 0,
  isRunning: false,
  isMeasuring: false,
  model: '',
  context: undefined as number | undefined,
  limits: [] as SessionRateLimit[],
  usd: undefined as number | undefined,
  memory: {} as Memory,
  /** True on macOS: its own questions, its gauge named Mac, and no CLEAN. */
  isMac: false,
}

const tone = (percent: number): string => (percent > 80 ? RED : percent >= 50 ? AMBER : GREEN)
const widthOf = (row: Row): number => row.reduce((sum, piece) => sum + [...piece.text].length, 0)

/**
 * The upright bar: two cells wide, two rows tall, sixteen steps from the bottom.
 * Every cell has a ground of the bar's own: a font's block glyphs can be lower
 * than the cell (Menlo's end 2.5 px short of the top at 16), and what shows there must not
 * be the terminal's ground. So a full cell is ground alone, with no glyph. A
 * partly filled one is a glyph from the bottom (those reach the bottom edge, so it
 * joins the full cell under it) on the track; one from the top would leave a line.
 */
export function bar(percent: number): [Piece, Piece] {
  const filled = Math.round((Math.max(0, Math.min(100, percent)) / 100) * 16)
  const color = tone(percent)
  const row = (eighths: number): Piece => {
    if (eighths <= 0) return { text: '  ', back: TRACK }
    if (eighths >= 8) return { text: '  ', back: color }
    const glyph = String.fromCharCode(0x2580 + eighths)

    return { text: glyph + glyph, color, back: TRACK }
  }

  return [row(filled - 8), row(Math.min(8, filled))]
}

function gauge(name: string, value: number | undefined): Item | undefined {
  if (value === undefined || !Number.isFinite(value)) return undefined
  const percent = Math.max(0, Math.min(100, value))
  const [top, bottom] = bar(percent)

  return [
    [top, { text: ` ${Math.round(percent)}%`, color: tone(percent), isBold: true }],
    [bottom, { text: ` ${name}`, isDim: true }],
  ]
}

function figure(name: string, value: string, color: string): Item {
  return [[{ text: value, color, isBold: true }], [{ text: name, isDim: true }]]
}

const sizeOf = (kb: number): string => (kb >= 1024 * 1024 ? `${(kb / 1024 / 1024).toFixed(1)}G` : `${Math.round(kb / 1024)}M`)
const weightOf = (kb: number): string => (kb >= 2 * 1024 * 1024 ? RED : kb >= 1024 * 1024 ? AMBER : GREEN)

/**
 * A panel: a frame with its topic in the top edge and two rows inside. Given
 * more room than it needs (`wide`, the cells inside the frame), its figures
 * are spread over it.
 */
function panel(title: string, items: readonly (Item | undefined)[], wide = 0): Row[] | undefined {
  const shown = items.filter((item): item is Item => item !== undefined)
  if (shown.length === 0) return undefined
  const top: Row = []
  const bottom: Row = []
  const needed = shown.reduce((sum, item) => sum + Math.max(widthOf(item[0]), widthOf(item[1])), 0)
  const gap = shown.length < 2 ? 0 : Math.max(3, Math.floor((wide - needed) / (shown.length - 1)))
  shown.forEach((item, at) => {
    const width = Math.max(widthOf(item[0]), widthOf(item[1])) + (at === shown.length - 1 ? 0 : gap)
    top.push(...item[0], { text: ' '.repeat(width - widthOf(item[0])) })
    bottom.push(...item[1], { text: ' '.repeat(width - widthOf(item[1])) })
  })
  return frame(title, top, bottom, wide)
}

/** The frame every box of the band shares: its topic in the top edge, two rows inside; four rows in all. */
function frame(title: string, top: Row, bottom: Row, wide = 0): Row[] {
  const inner = Math.max(widthOf(top), widthOf(bottom), [...title].length + 2, wide)
  const edge = (text: string): Piece => ({ text, isDim: true })
  // A row ending in a key: the key takes the row's free room, so all of the line is pressable.
  const fill = (row: Row): Row => {
    const room = inner - widthOf(row)
    const last = row[row.length - 1]
    if (room <= 0) return row
    if (last?.press !== undefined) return [...row.slice(0, -1), { ...last, text: last.text + ' '.repeat(room) }]

    return [...row, { text: ' '.repeat(room) }]
  }

  return [
    [edge('╭─ '), { text: title, color: TITLE, isBold: true }, edge(` ${'─'.repeat(Math.max(0, inner - [...title].length - 1))}╮`)],
    [edge('│ '), ...fill(top), edge(' │')],
    [edge('│ '), ...fill(bottom), edge(' │')],
    [edge(`╰${'─'.repeat(inner + 2)}╯`)],
  ]
}

/** A key on a box's row. */
const keyPiece = (key: string, name: string, label: string, color: string, press: () => void): Piece => ({
  text: label,
  color,
  isBold: true,
  press,
  name,
  key,
})

/** The keys the band may hold; each is drawn only where it is given. */
export type Keys = {
  handoff?: { color: string; run: () => void; setting: () => void }
  clean?: { color: string; press: () => void }
}

const limitOf = (kind: string): number | undefined => board.limits.find(one => one.kind === kind)?.percentUsed

/**
 * The dashboard's rows for a band this many columns wide: one row of framed
 * boxes, HAND-OFF · TOKEN USAGE · CLEAN · MEMORY, each four rows tall. Where
 * they do not all fit, CLEAN and MEMORY go first, then TOKEN USAGE (its
 * figures then show as one plain line); HAND-OFF stays.
 */
export function rowsOf(columns: number | undefined, keys: Keys = {}): Row[] {
  const usageOf = (wide = 0): Row[] | undefined =>
    panel(board.model === '' ? 'TOKEN USAGE' : `TOKEN USAGE · ${board.model}`, [
    gauge('context', board.context),
    gauge('5 hours', limitOf('five_hour')),
    gauge('7 days', limitOf('seven_day')),
    board.usd === undefined ? undefined : figure('cost', `$${board.usd.toFixed(2)}`, board.usd >= 5 ? RED : board.usd >= 1 ? AMBER : GREEN),
  ], wide)
  const { pc, mineKb, allKb } = board.memory
  const memoryOf = (wide = 0): Row[] | undefined =>
    panel('MEMORY', [
    gauge(board.isMac ? 'Mac' : 'PC', pc),
    mineKb === undefined ? undefined : figure('this Claude', sizeOf(mineKb), weightOf(mineKb)),
    allKb === undefined ? undefined : figure('all sessions', sizeOf(allKb), weightOf(allKb)),
  ], wide)
  const usage = board.isShown ? usageOf() : undefined
  const memory = board.isShown ? memoryOf() : undefined
  const handoff =
    keys.handoff === undefined
      ? undefined
      : frame(
          'HAND-OFF',
          [keyPiece('hand-off', 'Hand-off', RUN_LABEL, keys.handoff.color, keys.handoff.run)],
          [keyPiece('hand-off-setup', 'Hand-off settings', SETTING_LABEL, keys.handoff.color, keys.handoff.setting)],
        )
  // CLEAN goes with MEMORY: shown only where that panel is (and never on macOS, where no key is given).
  const clean =
    keys.clean === undefined || memory === undefined
      ? undefined
      : frame('CLEAN', [keyPiece('clean', 'Clean', CLEAN_LABEL, keys.clean.color, keys.clean.press)], [])
  const room = columns === undefined ? Infinity : columns
  const widthOfBoxes = (boxes: Row[][]): number => boxes.reduce((sum, one) => sum + widthOf(one[0] ?? []) + 1, -1)
  const present = (boxes: (Row[] | undefined)[]): Row[][] => boxes.filter((one): one is Row[] => one !== undefined)
  const side = (boxes: Row[][]): Row[] =>
    [0, 1, 2, 3].map(row => boxes.flatMap((one, at) => [...(at === 0 ? [] : [{ text: ' ' }]), ...(one[row] ?? [])]))
  const all = present([handoff, usage, clean, memory])
  if (all.length === 0) return []
  if (widthOfBoxes(all) <= room) return side(all)
  const some = present([handoff, usage])
  if (usage !== undefined && widthOfBoxes(some) <= room) return side(some)
  // Too narrow for the figures' boxes: HAND-OFF alone, and the figures as one plain line.
  const parts = [
    board.context === undefined ? '' : `context ${Math.round(board.context)}%`,
    limitOf('five_hour') === undefined ? '' : `5h ${Math.round(limitOf('five_hour') ?? 0)}%`,
    limitOf('seven_day') === undefined ? '' : `7d ${Math.round(limitOf('seven_day') ?? 0)}%`,
    pc === undefined ? '' : `${board.isMac ? 'Mac' : 'PC'} ${Math.round(pc)}%`,
  ].filter(part => part !== '')
  const line: Row[] = !board.isShown || parts.length === 0 ? [] : [[{ text: parts.join('  '), isDim: true }]]

  return [...(handoff === undefined ? [] : handoff), ...line]
}

// The slow question, once a minute (PowerShell takes a second or two to
// start): one line of this PC's memory in KB (all, free) and the process id of
// this Claude, found by walking up from the asking process to the first
// claude.exe above it.
const ASK_PC = [
  '$o = Get-CimInstance Win32_OperatingSystem',
  '$at = $PID; $mine = 0',
  'for ($i = 0; $i -lt 6; $i++) { $p = Get-CimInstance Win32_Process -Filter "ProcessId=$at"; if (-not $p) { break }; if ($p.Name -eq "claude.exe") { $mine = $at; break }; $at = $p.ParentProcessId }',
  'Write-Output "$($o.TotalVisibleMemorySize) $($o.FreePhysicalMemory) $mine"',
].join('; ')
const PC_EVERY_MS = 60_000

const pc = { askedAt: 0, percent: undefined as number | undefined, minePid: 0 }

async function askPc($: EngineInterface): Promise<void> {
  const ran = await $.process
    .run(['powershell.exe', '-NoProfile', '-NonInteractive', '-Command', ASK_PC], { timeoutMs: 8000 })
    .catch(() => undefined)
  const found = ran !== undefined && ran.exitCode === 0 ? /(\d+)\s+(\d+)\s+(\d+)/.exec(ran.stdout) : null
  if (found === null) return
  const [total, free] = [Number(found[1]), Number(found[2])]
  pc.percent = total > 0 ? ((total - free) / total) * 100 : undefined
  pc.minePid = Number(found[3])
}

/** The quick question, every fifteen seconds: each Claude process, its id and its memory in KB. */
async function askClaude($: EngineInterface): Promise<[number, number][]> {
  const ran = await $.process
    .run(['tasklist', '/FI', 'IMAGENAME eq claude.exe', '/FO', 'CSV', '/NH'], { timeoutMs: 5000 })
    .catch(() => undefined)
  if (ran === undefined || ran.exitCode !== 0) return []

  // "claude.exe","19612","Console","1","517,224 K"
  return ran.stdout
    .split(/\r?\n/)
    .map(line => /^"[^"]*","(\d+)","[^"]*","[^"]*","([\d.,\s]+)K"/.exec(line))
    .filter(found => found !== null)
    .map(found => [Number(found[1]), Number((found[2] ?? '').replace(/[^\d]/g, ''))])
}

// macOS. The figures are Activity Monitor's own: "Memory Used" for the Mac,
// and the "Memory" column (the footprint) for a process. `ps` has only the
// resident size, which counts the program file all Claudes share once for
// each of them, and comes to about twice as much.
const MAC_PC = '/usr/bin/vm_stat && /usr/sbin/sysctl -n hw.memsize'
// The shell's parent is this Claude, or something this Claude started.
const MAC_LIST = 'echo "from $PPID"; exec /bin/ps -xwwo pid=,ppid=,comm='

/** The last figure in KB of each Claude process, by its id. */
const footprints = new Map<number, number>()

/** What a command wrote, or undefined where it failed in any way. */
async function outputOf($: EngineInterface, argv: string[], timeoutMs: number): Promise<string | undefined> {
  const ran = await $.process.run(argv, { timeoutMs }).catch(() => undefined)

  return ran !== undefined && ran.exitCode === 0 && !ran.isStdoutTruncated ? ran.stdout : undefined
}

/** This Mac's memory in use, in percent: app memory, wired and compressed, as in Activity Monitor. */
export function macPercentOf(text: string | undefined): number | undefined {
  if (text === undefined) return undefined
  const numberAt = (pattern: RegExp): number => Number(pattern.exec(text)?.[1] ?? NaN)
  const pages = (name: string): number => numberAt(new RegExp(`^${name}:\\s+(\\d+)\\.?\\s*$`, 'm'))
  const app = pages('Anonymous pages') - pages('Pages purgeable')
  const used = (app + pages('Pages wired down') + pages('Pages occupied by compressor')) * numberAt(/page size of (\d+) bytes/)
  const percent = (used / numberAt(/^(\d+)\s*$/m)) * 100

  // A name that is missing makes it NaN, which is no figure either.
  return app >= 0 && percent > 0 && percent <= 100 ? percent : undefined
}

/**
 * True for a Claude Code process by the name `ps` gives: `claude`, a path to
 * it (a version's own file too), or the title a background one gives itself
 * (`claude bg-spare`). The desktop app is `Claude`, its helpers `Claude Helper`.
 */
const isClaude = (name: string): boolean => /^claude( |$)|\/claude(\.exe)?$|\/claude\/versions\/\d[^/]*$/.test(name)

/** This person's Claude Code processes, and which of them is this one (0 where it is not found). */
async function listMac($: EngineInterface): Promise<{ ids: number[]; mine: number } | undefined> {
  const text = await outputOf($, ['/bin/sh', '-c', MAC_LIST], 5000)
  const from = /^from (\d+)$/m.exec(text ?? '')
  if (text === undefined || from === null) return undefined
  const parents = new Map<number, number>()
  const ids: number[] = []
  for (const line of text.split('\n')) {
    const found = /^\s*(\d+)\s+(\d+)\s+(\S.*?)\s*$/.exec(line)
    if (found === null) continue
    parents.set(Number(found[1]), Number(found[2]))
    if (isClaude(found[3] ?? '')) ids.push(Number(found[1]))
  }
  let at = Number(from[1])
  for (let step = 0; step < 6 && !ids.includes(at); step++) at = parents.get(at) ?? 0

  return { ids, mine: ids.includes(at) ? at : 0 }
}

/** Asks the footprint of these processes; one that gives none has no figure afterwards. */
async function askFootprints($: EngineInterface, ids: readonly number[]): Promise<void> {
  if (ids.length === 0) return
  for (const id of ids) footprints.delete(id)
  const text = await outputOf($, ['/usr/bin/footprint', '--noCategories', '-f', 'bytes', ...ids.flatMap(id => ['-p', String(id)])], 8000)
  let id = 0
  for (const line of (text ?? '').split('\n')) {
    // claude [4242]: 64-bit    Footprint: 150437888 B (4096 bytes per page)
    //     phys_footprint: 152174592 B
    const head = /^\S.* \[(\d+)\]: .*Footprint:/.exec(line)
    if (head !== null) id = Number(head[1])
    const size = /^\s+phys_footprint: (\d+) B\s*$/.exec(line)
    if (size !== null && ids.includes(id)) footprints.set(id, Number(size[1]) / 1024)
  }
}

/**
 * The memory figures on macOS. Every fifteen seconds: which Claudes there are,
 * and the footprint of this one and of any that is new. Once a minute: the
 * Mac's own figure and the footprints of all.
 */
async function askMac($: EngineInterface, isFull: boolean): Promise<Memory> {
  if (isFull) pc.percent = macPercentOf(await outputOf($, ['/bin/sh', '-c', MAC_PC], 5000))
  const listed = await listMac($)
  if (listed === undefined) return { pc: pc.percent }
  const { ids, mine } = listed
  for (const id of [...footprints.keys()]) if (!ids.includes(id)) footprints.delete(id)
  await askFootprints($, isFull ? ids : ids.filter(id => id === mine || !footprints.has(id)))
  // No figure for one: it ended meanwhile, or macOS gave none. A sum without one still there would be wrong.
  const without = ids.filter(id => !footprints.has(id))
  const still = without.length === 0 ? [] : (await listMac($))?.ids
  const isWhole = still !== undefined && !without.some(id => still.includes(id))
  const all = ids.reduce((sum, id) => sum + (footprints.get(id) ?? 0), 0)

  return { pc: pc.percent, mineKb: footprints.get(mine), allKb: isWhole && all > 0 ? all : undefined }
}

/** The memory figures on Windows (elsewhere its commands fail, and there are none). */
async function askWindows($: EngineInterface, isFull: boolean): Promise<Memory> {
  if (isFull) await askPc($)
  const claudes = await askClaude($)
  const mine = claudes.find(one => one[0] === pc.minePid)?.[1] ?? 0
  const all = claudes.reduce((sum, one) => sum + one[1], 0)

  return { pc: pc.percent, mineKb: mine > 0 ? mine : undefined, allKb: all > 0 ? all : undefined }
}

/** Measures once; a measuring asked for while one is under way is that one (every command has its time limit). */
async function measureMemory($: EngineInterface): Promise<void> {
  if (!board.isShown || board.isMeasuring) return
  board.isMeasuring = true
  try {
    await measure($)
  } finally {
    board.isMeasuring = false
  }
}

async function measure($: EngineInterface): Promise<void> {
  const now = await $.clock.now()
  const isFull = now - pc.askedAt >= PC_EVERY_MS
  if (isFull) pc.askedAt = now
  board.isMac = await $.session.info().then(info => info.platform === 'macos', () => false)
  const next = await (board.isMac ? askMac($, isFull) : askWindows($, isFull))
  const was = board.memory
  board.memory = next
  // Drawn again only where a figure on screen reads differently.
  const reads = (one: Memory): string =>
    `${Math.round(one.pc ?? -1)} ${one.mineKb === undefined ? '' : sizeOf(one.mineKb)} ${one.allKb === undefined ? '' : sizeOf(one.allKb)}`
  if (reads(was) !== reads(next)) $.ui.invalidate('ui.render')
}

async function readUsage($: EngineInterface): Promise<void> {
  const usage = await $.session.usage().catch(() => undefined)
  if (usage !== undefined) {
    board.context = usage.context.percent
    board.limits = usage.rateLimits
    board.usd = usage.cost?.usd
  }
  board.model = nameOf(await $.session.model().catch(() => '')) || board.model
}


/** Looks whether the hand-off mod is there, and draws again where that changed. */
async function findHandoff($: EngineInterface): Promise<void> {
  const commands = await $.command.list().catch(() => [])
  const has = commands.some(one => one.name === 'handoff' || one.name.endsWith(':handoff'))
  if (has === board.hasHandoff) return
  board.hasHandoff = has
  $.ui.invalidate('ui.render')
}

/** The model's name as a person reads it: `claude-opus-5-5` is Opus 5.5. */
export function nameOf(model: string): string {
  const found = /^claude-([a-z]+)-(\d+)-(\d+)/.exec(model)
  if (found === null) return model

  return `${(found[1] ?? '').charAt(0).toUpperCase()}${(found[1] ?? '').slice(1)} ${found[2]}.${found[3]}`
}

/** Reads the session's model, and draws again where it changed. */
async function readModel($: EngineInterface): Promise<void> {
  const model = nameOf(await $.session.model())
  if (model === '' || model === board.model) return
  board.model = model
  $.ui.invalidate('ui.render')
}

/** Starts the measuring once: at the session's start, or at the first drawing after a reload. */
function run($: EngineInterface): void {
  if (board.isRunning) return
  board.isRunning = true
  void findHandoff($).catch(() => undefined)
  void readUsage($)
    .then(() => $.ui.invalidate('ui.render'))
    .catch(() => undefined)
  void measureMemory($).catch(() => undefined)
  try {
    $.clock.every(MEMORY_EVERY_MS, () => void measureMemory($).catch(() => undefined))
  } catch {
    // no clock: the memory figures stay as first measured
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    run($)
    await $.command
      .register({ name: 'dashboard', description: 'Hide the dashboard above the prompt, or show it again' })
      .catch(() => undefined)
    // The hand-off mod may register /handoff after this mod first looked:
    // look again now, and once more a moment later, so its tab is never left undrawn.
    void findHandoff($).catch(() => undefined)
    try {
      $.clock.after(1000, () => void findHandoff($).catch(() => undefined))
    } catch {
      // no clock: the next turn looks again
    }

    return next(e)
  })

  on('command.run', { command: 'dashboard' }, $ => {
    board.isShown = !board.isShown
    $.ui.invalidate('ui.render')
    if (board.isShown) void measureMemory($).catch(() => undefined)

    return { text: board.isShown ? 'The dashboard is shown.' : 'The dashboard is hidden. /dashboard shows it again.' }
  })

  on('session.measure', ($, e, next) => {
    board.context = e.context.percent
    board.limits = e.rateLimits
    board.usd = e.cost?.usd
    $.ui.invalidate('ui.render')

    return next(e)
  })

  // The other mod may be installed or removed between turns; the model changed.
  on('turn.start', ($, e, next) => {
    void findHandoff($).catch(() => undefined)
    void readModel($).catch(() => undefined)

    return next(e)
  })

  // /model switches the model at once, with no turn: read it again as it ends.
  on('command.run', { command: 'model' }, async ($, e, next) => {
    const done = await next(e)
    void readModel($).catch(() => undefined)

    return done
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    // What else is in the band (a survey, another mod's row) stays, above the dashboard.
    const rest = await next(e)
    if (e.surface !== 'terminal' || e.props.hasSurvey) return rest
    run($)
    // The keys. HAND-OFF only with the hand-off mod, whose /handoff its RUN
    // presses (a second press within ten seconds is the same press) and whose
    // setup its SETTING opens; drawn even while the dashboard is hidden, since
    // that mod then leaves its own button out. Colored by the context's gauge.
    const full = board.context
    const handoff: Keys['handoff'] = board.hasHandoff
      ? {
          color: full === undefined || full < 50 ? CALM : tone(full),
          run: () => {
            void (async () => {
              const now = await $.clock.now()
              if (now - board.pressedAt < 10_000) return
              board.pressedAt = now
              await $.command.run({ command: 'handoff' })
            })().catch(() => undefined)
          },
          setting: () => void $.command.run({ command: 'handoff', args: 'setup' }).catch(() => undefined),
        }
      : undefined
    // CLEAN, just before MEMORY: it opens the cleaning window in a console of its own. Not on macOS.
    const pcUsed = board.memory.pc
    const clean: Keys['clean'] = {
      color: pcUsed === undefined || pcUsed < 50 ? CALM : tone(pcUsed),
      press: () => {
        void (async () => {
          const now = await $.clock.now()
          if (now - board.cleanAt < 3000) return
          board.cleanAt = now
          const script = `${$.plugin.root}/scripts/clean.ps1`.replace(/\//g, '\\')
          await $.process.run(
            [
              'powershell.exe',
              '-NoProfile',
              '-NonInteractive',
              '-Command',
              `Start-Process powershell.exe -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File','"${script}"'`,
            ],
            { timeoutMs: 15_000 },
          )
          // The PC's figure is asked again at the next measuring, a minute early.
          pc.askedAt = 0
        })().catch(() => undefined)
      },
    }
    const rows = rowsOf(e.props.bodyColumns, { handoff, clean: board.isMac ? undefined : clean })
    if (rows.length === 0) return rest
    const { Box, Button, Text } = $.ui.resolve(e)
    const textOf = (piece: Piece, key: string): JSX.Element => (
      <Text key={key} color={piece.color} backgroundColor={piece.back} dimColor={piece.isDim} weight={piece.isBold === true ? 'bold' : undefined}>
        {piece.text}
      </Text>
    )
    // A row with keys is laid out piece by piece, each key a button; a row
    // without is one line of text, as before.
    const lines = rows.map((row, at) =>
      row.some(piece => piece.press !== undefined) ? (
        <Box key={`dashboard-${at}`} flexDirection="row">
          {row.map((piece, nth) =>
            piece.press === undefined ? (
              textOf(piece, `piece-${nth}`)
            ) : (
              <Button key={piece.key ?? `key-${nth}`} plain label={piece.name ?? piece.text} onPress={piece.press}>
                {textOf(piece, `label-${nth}`)}
              </Button>
            ),
          )}
        </Box>
      ) : (
        <Box key={`dashboard-${at}`} flexDirection="row">
          <Text>{row.map((piece, nth) => textOf(piece, `piece-${nth}`))}</Text>
        </Box>
      ),
    )

    return (
      <Box flexDirection="column">
        {rest}
        <Box key="dashboard" flexDirection="column" marginTop={1}>
          {lines}
        </Box>
      </Box>
    )
  })
}
