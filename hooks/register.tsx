import type { EngineInterface, Register, SessionRateLimit } from 'claude-code'

// A small dashboard in the band above the prompt: one row of solid chips and
// bars in three joined blocks (keys, usage, memory), a small gap between them
// and no frames.
//
//    ► HAND-OFF   ≡ SETTING    context 44%   5 hours 16%   7 days 91%   $94.38   Opus 5.5    Mac 61%   Claude 518M   all 2.5G
//
// A figure with a limit (context, 5 hours, 7 days, the machine's memory) is a
// bar: its name and percentage stand on it, and its fill grows from the left
// over a dark ground. Green under 50% and amber from 50%, both muted; bright
// red above 80%. The others are quiet chips without a fill. All of it is
// grounds and text, no block glyphs: the same in every terminal and font.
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
// draws two keys first in the row: ► HAND-OFF (that mod's /handoff) and
// ≡ SETTING (/handoff setup). (It is known to be there by its command being
// listed.)
//
// On Windows a third key, ✧ CLEAN, opens a window (scripts/clean.ps1) that
// lists what holds this PC's memory and frees what the programs picked there
// hold but do not use. It frees nothing by itself. Windows only: macOS has no
// call that trims another program's memory.

const GREEN = '#4ec98a'
const AMBER = '#e0af4f'
const RED = '#e5534b'
/** A bar's fill under the red level: green and amber half way to the dark ink, so the bright red stands out. */
const FILLS: Record<string, string> = { [GREEN]: '#347458', [AMBER]: '#7e673b', [RED]: RED }
/**
 * A bar's ground where it is not filled; and the ground of a group, darker, so a
 * bar's two ends show on it, full or empty: the chips without a fill lie on it,
 * and it joins one item to the next.
 */
const TRACK = '#434c61'
const QUIET = '#2a3140'
/** The dark ink on a key, a darker one on a bar's bright red, and the light ones: on a ground, on a muted fill, for a chip's name. */
const INK = '#1b1f27'
const RED_INK = '#12141a'
const LIGHT = '#d6dae4'
const WHITE = '#ffffff'
const MUTED = '#a0a7b8'
/** The red of a figure's text on the quiet ground, where RED itself is too dark to read well. */
const RED_TEXT = '#ee7a72'
const MEMORY_EVERY_MS = 15_000
/** The HAND-OFF keys' color while the context is under half full. */
const CALM = '#7aa2f7'
/** The seam between two keys: the left one's color half way to the group's ground, so they read as one block and still as two keys. */
const SEAMS: Record<string, string> = { [CALM]: '#526a9c', [AMBER]: '#857048', [RED]: '#884246' }
/**
 * The keys' icons, one per key. Each must be ONE cell wide in the terminal:
 * plain symbols with no emoji form (an emoji is drawn two cells wide, and
 * the row would be wider than it is counted). Swap them here.
 */
const RUN_ICON = '\u25ba' // U+25BA, black right-pointing pointer
const SETTING_ICON = '\u2261' // U+2261, three bars
const CLEAN_ICON = '\u2727' // U+2727, white four-pointed star
const RUN_LABEL = ` ${RUN_ICON} HAND-OFF `
const SETTING_LABEL = ` ${SETTING_ICON} SETTING `
const CLEAN_LABEL = ` ${CLEAN_ICON} CLEAN `

/** A stretch of one row's text, with how it is drawn; with `press`, it is a key. */
type Piece = { text: string; color?: string; back?: string; isBold?: boolean; press?: () => void; name?: string; key?: string }
type Row = Piece[]
/** A chip and the cells kept for it: a figure that grows a digit must not move the others. */
type Chip = { row: Row; cells: number }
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
 * A bar `cells` wide: its name at the left and its percentage at the right, a
 * cell in from each end, over a fill that grows from the left. What is used at
 * all fills one cell at least, and only 100% (as it is written) fills them all.
 * Each letter takes the ink that reads on its own cell.
 */
export function bar(name: string, value: number, cells: number): Row {
  const percent = Math.max(0, Math.min(100, value))
  const written = `${Math.round(percent)}%`
  const filled = percent === 0 ? 0 : Math.round(percent) === 100 ? cells : Math.max(1, Math.min(cells - 1, Math.round((percent / 100) * cells)))
  const text = [...` ${name}${written.padStart(Math.max(written.length, cells - 2 - [...name].length))} `]
  const color = tone(percent)
  const numberAt = text.length - 1 - written.length
  const row: Row = []
  text.forEach((letter, at) => {
    const isFilled = at < filled
    const look: Piece = {
      text: letter,
      color: !isFilled ? LIGHT : color === RED ? RED_INK : WHITE,
      back: isFilled ? FILLS[color] : TRACK,
      ...(at >= numberAt ? { isBold: true } : {}),
    }
    const last = row[row.length - 1]
    if (last !== undefined && last.back === look.back && last.isBold === look.isBold) last.text += letter
    else row.push(look)
  })

  return row
}

/** A quiet chip without a fill: a figure (in its level's colour once it is high) after its name. `kept`: the least cells kept for the figure. */
function figure(name: string, value: string, color: string, kept: number): Chip {
  const ink = color === RED ? RED_TEXT : color === AMBER ? AMBER : LIGHT
  const row: Row = [{ text: name === '' ? ' ' : ` ${name} `, color: MUTED, back: QUIET }, { text: `${value} `, color: ink, back: QUIET, isBold: true }]

  return { row, cells: widthOf(row) + Math.max(0, kept - value.length) }
}

const sizeOf = (kb: number): string => (kb >= 1024 * 1024 ? `${(kb / 1024 / 1024).toFixed(1)}G` : `${Math.round(kb / 1024)}M`)
const weightOf = (kb: number): string => (kb >= 2 * 1024 * 1024 ? RED : kb >= 1024 * 1024 ? AMBER : GREEN)

/** A key: a solid chip of its color, the whole of it pressable. */
const keyOf = (key: string, name: string, label: string, color: string, press: () => void): Piece => ({ text: label, color: INK, back: color, isBold: true, press, name, key })

/** The keys the band may hold; each is drawn only where it is given. */
export type Keys = {
  handoff?: { color: string; run: () => void; setting: () => void }
  clean?: { color: string; press: () => void }
}

const limitOf = (kind: string): number | undefined => board.limits.find(one => one.kind === kind)?.percentUsed

/** The cells between two items of a group, on the group's ground, and between two groups, with none. */
const GAP = 1
const GROUP_GAP = 2
/** A bar's narrowest and widest, with its full name and with its short one ("context 100%" and "ctx 100%", a cell each side). */
const FULL_BAR = [14, 22] as const
const SHORT_BAR = [10, 13] as const

/**
 * What the band shows, from the fullest: the first that fits is drawn. The
 * names get short before anything goes; then memory goes (and CLEAN with it),
 * then the keys get a row of their own, and the usage bars stay to the last.
 * The model's name is there only where it has room.
 */
type Form = { isShort?: boolean; memory?: 'full' | 'short'; hasModel?: boolean; hasCost: boolean; isSplit?: boolean }
const FORMS: readonly Form[] = [
  { memory: 'full', hasModel: true, hasCost: true },
  { memory: 'short', hasModel: true, hasCost: true },
  { memory: 'short', hasCost: true },
  { isShort: true, memory: 'short', hasCost: true },
  { hasModel: true, hasCost: true },
  { hasCost: true },
  { isShort: true, hasCost: true },
  { hasModel: true, hasCost: true, isSplit: true },
  { hasCost: true, isSplit: true },
  { isShort: true, hasCost: true, isSplit: true },
  { isShort: true, hasCost: false, isSplit: true },
]

/** The dashboard's rows for a band this many columns wide: one, or two where it is narrow. */
export function rowsOf(columns: number | undefined, keys: Keys = {}): Row[] {
  const room = columns ?? Infinity
  const { pc, mineKb, allKb } = board.memory
  const { usd } = board
  const given = (value: number | undefined): value is number => value !== undefined && Number.isFinite(value)
  const usageBars = ([['context', 'ctx', board.context], ['5 hours', '5h', limitOf('five_hour')], ['7 days', '7d', limitOf('seven_day')]] as const).filter(one => given(one[2]))
  const hasMemory = board.isShown && [pc, mineKb, allKb].some(given)

  /** The band's groups in this form, its bars `cells` wide; a group with nothing in it is left out. */
  const groupsOf = (form: Form, cells: number): Chip[][] => {
    const barOf = (name: string, value: number): Chip => ({ row: bar(name, value, cells), cells })
    const usage: Chip[] = usageBars.map(([name, short, value]) => barOf(form.isShort === true ? short : name, value ?? 0))
    if (form.hasCost && given(usd)) usage.push(figure('', `$${usd.toFixed(2)}`, usd >= 5 ? RED : usd >= 1 ? AMBER : GREEN, 6))
    if (form.hasModel === true && board.model !== '' && usage.length > 0) {
      const row: Row = [{ text: ` ${board.model} `, color: MUTED, back: QUIET }]
      usage.push({ row, cells: widthOf(row) })
    }
    const memory: Chip[] = []
    if (form.memory !== undefined) {
      const isFull = form.memory === 'full'
      if (given(pc)) memory.push(barOf(board.isMac ? 'Mac' : 'PC', pc))
      if (given(mineKb)) memory.push(figure(isFull ? 'this Claude' : 'Claude', sizeOf(mineKb), weightOf(mineKb), 5))
      if (given(allKb)) memory.push(figure(isFull ? 'all sessions' : 'all', sizeOf(allKb), weightOf(allKb), 5))
    }
    const press: Piece[] = []
    if (keys.handoff !== undefined) {
      press.push(keyOf('hand-off', 'Hand-off', RUN_LABEL, keys.handoff.color, keys.handoff.run))
      press.push(keyOf('hand-off-setup', 'Hand-off settings', SETTING_LABEL, keys.handoff.color, keys.handoff.setting))
    }
    // CLEAN goes with the memory figures: shown only where they are (and never on macOS, where no key is given).
    if (keys.clean !== undefined && hasMemory && form.memory !== undefined) press.push(keyOf('clean', 'Clean', CLEAN_LABEL, keys.clean.color, keys.clean.press))

    return [press.map(piece => ({ row: [piece], cells: widthOf([piece]) })), board.isShown ? usage : [], hasMemory ? memory : []]
  }
  // A group is one block: nothing of the terminal's own ground shows inside it.
  const blockOf = (group: Chip[]): Row =>
    group.flatMap(({ row }, at) => {
      const last = group[at - 1]?.row[0]
      if (last === undefined) return row

      return [{ text: ' '.repeat(GAP), back: last.press === undefined ? QUIET : (SEAMS[last.back ?? ''] ?? QUIET) }, ...row]
    })
  const lineOf = (groups: Chip[][]): Row => groups.filter(one => one.length > 0).map(blockOf).flatMap((one, at) => (at === 0 ? one : [{ text: ' '.repeat(GROUP_GAP) }, ...one]))
  const cellsOf = (groups: Chip[][]): number => {
    const shown = groups.filter(one => one.length > 0)

    return shown.reduce((sum, one) => sum + one.reduce((all, chip) => all + chip.cells + GAP, -GAP) + GROUP_GAP, -GROUP_GAP)
  }
  const isFitting = (groups: Chip[][], isSplit: boolean): boolean => (isSplit ? groups.slice(1).every(one => cellsOf([one]) <= room) : cellsOf(groups) <= room)
  const drawn = (groups: Chip[][], isSplit: boolean): Row[] => {
    const [press = [], ...others] = groups
    if (!isSplit) return [lineOf(groups)].filter(row => row.length > 0)
    const keyRows = cellsOf([press]) <= room ? [lineOf([press])] : press.map(one => one.row)

    return [...keyRows, lineOf(others)].filter(row => row.length > 0)
  }

  for (const form of FORMS) {
    const [least, most] = form.isShort === true ? SHORT_BAR : FULL_BAR
    const isSplit = form.isSplit === true
    for (let cells = most; cells >= least; cells--) {
      const groups = groupsOf(form, cells)
      if (isFitting(groups, isSplit)) return drawn(groups, isSplit)
    }
  }
  // Narrower than the three bars: as many as there is room for, the context first.
  const [press = [], usage = []] = groupsOf({ isShort: true, hasCost: false }, SHORT_BAR[0])

  return drawn([press, usage.slice(0, Math.max(1, Math.floor((room + GAP) / (SHORT_BAR[0] + GAP))))], true)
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
    // The keys. HAND-OFF only with the hand-off mod, whose /handoff it runs
    // (a second press within ten seconds is the same press), and SETTING, which
    // opens that mod's setup; drawn even while the dashboard is hidden, since
    // that mod then leaves its own button out. Colored by the context's level.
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
    // CLEAN, shown with the memory figures: it opens the cleaning window in a console of its own. Not on macOS.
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
      <Text key={key} color={piece.color} backgroundColor={piece.back} weight={piece.isBold === true ? 'bold' : undefined}>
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
