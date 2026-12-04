import type { EngineInterface, Register, SessionRateLimit } from 'claude-code'

// A small dashboard in the band above the prompt: two framed panels, one a
// topic.
//
//   ╭─ TOKEN USAGE · claude-fable-5-2 ───────────────╮ ╭─ MEMORY ──────────────────────────╮
//   │ ██ 44%       ██ 16%       ██ 91%      $94.38   │ │ ██ 61%   518M          2.5G         │
//   │ ██ context   ██ 5 hours   ██ 7 days   cost     │ │ ██ PC    this Claude   all sessions │
//   ╰────────────────────────────────────────────────╯ ╰───────────────────────────────────╯
//
// A gauge is an upright bar two rows tall that fills from the bottom: green
// under 50%, amber from 50%, red above 80%.
//
// The token figures are Claude Code's own ($.session.usage, and the
// session.measure event whenever one moves). The memory figures are asked of
// Windows (Claude's every fifteen seconds, the PC's once a minute), away from
// the drawing: a slow answer never holds
// the screen. Where a figure is not to be had, it is left out.
//
//   /dashboard   hides the dashboard, or shows it again
//
// One of a series with the hand-off mod. Each works alone; where both are
// installed they show as one: that mod leaves its own button out and this one
// draws a framed HAND-OFF button above the panels, which presses that mod's /handoff.
// (It is known to be there by its command being listed.)
//
// A CLEAN tab sits on the MEMORY panel the same way: pressing it opens a
// window (scripts/clean.ps1) that lists what holds this PC's memory and frees
// what the programs picked there hold but do not use. It frees nothing by
// itself.

const GREEN = '#4ec98a'
const AMBER = '#e0af4f'
const RED = '#e5534b'
const TRACK = '#4a5060'
const MEMORY_EVERY_MS = 15_000
/** The HAND-OFF button: its color while the context is under half full, and its label's width in cells. */
const CALM = '#7aa2f7'
/** The button's own fill inside its frame, and its label's color under the pointer (on the tint). */
const KEY_FILL = '#2b3345'
const KEY_INK = '#1b1f27'
const BUTTON_CELLS = 12
const HANDOFF_LABEL = ' HAND-OFF  '
/** The hand-off tab's other part, in the same area in front of its label: three bars for its settings. */
const SETUP_LABEL = ' \u2261 '
/** The settings mark's cells: a space and the three bars (no emoji: one cell, in the label's color). */
const SETUP_CELLS = 3
const CLEAN_LABEL = '  CLEAN  '

/** A stretch of one row's text, with how it is drawn. */
type Piece = { text: string; color?: string; back?: string; isBold?: boolean; isDim?: boolean }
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
  model: '',
  context: undefined as number | undefined,
  limits: [] as SessionRateLimit[],
  usd: undefined as number | undefined,
  memory: {} as Memory,
}

const tone = (percent: number): string => (percent > 80 ? RED : percent >= 50 ? AMBER : GREEN)
const widthOf = (row: Row): number => row.reduce((sum, piece) => sum + [...piece.text].length, 0)

/** The upright bar: two cells wide, two rows tall, sixteen steps from the bottom. */
function bar(percent: number): [Piece, Piece] {
  const filled = Math.round((Math.max(0, Math.min(100, percent)) / 100) * 16)
  const color = tone(percent)
  const row = (eighths: number): Piece => {
    if (eighths <= 0) return { text: '  ', back: TRACK }
    if (eighths >= 8) return { text: '██', color }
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
  const inner = Math.max(widthOf(top), [...title].length + 2, wide)
  const edge = (text: string): Piece => ({ text, isDim: true })

  return [
    [edge('╭─ '), { text: title, isBold: true }, edge(` ${'─'.repeat(Math.max(0, inner - [...title].length - 1))}╮`)],
    [edge('│ '), ...top, { text: ' '.repeat(inner - widthOf(top)) }, edge(' │')],
    [edge('│ '), ...bottom, { text: ' '.repeat(inner - widthOf(bottom)) }, edge(' │')],
    [edge(`╰${'─'.repeat(inner + 2)}╯`)],
  ]
}

const limitOf = (kind: string): number | undefined => board.limits.find(one => one.kind === kind)?.percentUsed

/** The dashboard's rows for a band this many columns wide. */
export function rowsOf(columns: number | undefined): Row[] {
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
    gauge('PC', pc),
    mineKb === undefined ? undefined : figure('this Claude', sizeOf(mineKb), weightOf(mineKb)),
    allKb === undefined ? undefined : figure('all sessions', sizeOf(allKb), weightOf(allKb)),
  ], wide)
  const usage = usageOf()
  const memory = memoryOf()
  const panels = [usage, memory].filter((one): one is Row[] => one !== undefined)
  if (panels.length === 0) return []
  const room = columns === undefined ? Infinity : columns
  // Side by side where both fit; else the first alone; else one plain line.
  const fitting = panels.reduce((sum, one) => sum + widthOf(one[0] ?? []) + 1, -1) <= room ? panels : panels.slice(0, 1)
  if (widthOf(fitting[0]?.[0] ?? []) > room) {
    const parts = [
      board.context === undefined ? '' : `context ${Math.round(board.context)}%`,
      limitOf('five_hour') === undefined ? '' : `5h ${Math.round(limitOf('five_hour') ?? 0)}%`,
      limitOf('seven_day') === undefined ? '' : `7d ${Math.round(limitOf('seven_day') ?? 0)}%`,
      pc === undefined ? '' : `PC ${Math.round(pc)}%`,
    ].filter(part => part !== '')

    return [[{ text: parts.join('  '), isDim: true }]]
  }

  return [0, 1, 2, 3].map(row => fitting.flatMap((one, at) => [...(at === 0 ? [] : [{ text: ' ' }]), ...(one[row] ?? [])]))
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

async function measureMemory($: EngineInterface): Promise<void> {
  if (!board.isShown) return
  const now = await $.clock.now()
  if (now - pc.askedAt >= PC_EVERY_MS) {
    pc.askedAt = now
    await askPc($)
  }
  const claudes = await askClaude($)
  const mine = claudes.find(one => one[0] === pc.minePid)?.[1] ?? 0
  const all = claudes.reduce((sum, one) => sum + one[1], 0)
  const next: Memory = {
    pc: pc.percent,
    mineKb: mine > 0 ? mine : undefined,
    allKb: all > 0 ? all : undefined,
  }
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
    // Hidden, the dashboard still shows the series' button: the other mod left its own out.
    const rows = board.isShown ? rowsOf(e.props.bodyColumns) : []
    if (rows.length === 0 && !board.hasHandoff) return rest
    const { Box, Button, Text } = $.ui.resolve(e)
    const panels = rows.map((row, at) => (
      <Text key={`dashboard-${at}`}>
        {row.map((piece, nth) => (
          <Text
            key={`piece-${nth}`}
            color={piece.color}
            backgroundColor={piece.back}
            dimColor={piece.isDim}
            weight={piece.isBold === true ? 'bold' : undefined}
          >
            {piece.text}
          </Text>
        ))}
      </Text>
    ))
    // A tab: a button in a small frame drawn as the panels are (the same dim,
    // round border), its label on a fill of its own and colored by its gauge.
    // Over a panel it has no bottom edge: the panel's top edge covers it, as a
    // card laid over a tab; with nothing under it, it is closed.
    // A tab may hold a second, smaller part in front of the first, on the same
    // fill with no rule between (the hand-off's settings mark): one area, two buttons.
    type Part = { key: string; label: string; name: string; press: () => void }
    const tab = (key: string, label: string, tint: string, press: () => void, second?: Part): { top: string; width: number; bottom: string; side: JSX.Element } => ({
      top: `\u256d${'\u2500'.repeat(label.length + (second === undefined ? 0 : SETUP_CELLS))}\u256e`,
      bottom: `\u2570${'\u2500'.repeat(label.length + (second === undefined ? 0 : SETUP_CELLS))}\u256f`,
      width: label.length + 2 + (second === undefined ? 0 : SETUP_CELLS),
      side: (
        <Box key={`${key}-side`} flexDirection="row">
          <Text dimColor>{'\u2502'}</Text>
          {second === undefined ? null : (
            <Button key={second.key} plain label={second.name} onPress={second.press}>
              <Text color={tint}>
                {second.label}
              </Text>
            </Button>
          )}
          <Button key={key} plain label={key === 'clean' ? 'Clean' : 'Hand-off'} onPress={press}>
            <Text color={tint} weight="bold">
              {label}
            </Text>
          </Button>
          <Text dimColor>{'\u2502'}</Text>
        </Box>
      ),
    })

    // HAND-OFF, over the TOKEN USAGE panel: only with the hand-off mod, whose
    // /handoff it presses. A second press within ten seconds is the same press.
    const full = board.context
    const handoffTab = board.hasHandoff
      ? tab('hand-off', HANDOFF_LABEL, full === undefined || full < 50 ? CALM : tone(full), () => {
          void (async () => {
            const now = await $.clock.now()
            if (now - board.pressedAt < 10_000) return
            board.pressedAt = now
            await $.command.run({ command: 'handoff' })
          })().catch(() => undefined)
        }, {
          // Its settings, in the same tab: the hand-off mod's setup dialog.
          key: 'hand-off-setup',
          label: SETUP_LABEL,
          name: 'Hand-off settings',
          press: () => void $.command.run({ command: 'handoff', args: 'setup' }).catch(() => undefined),
        })
      : undefined

    // CLEAN, over the MEMORY panel, wherever that panel shows: it opens the
    // cleaning window in a console of its own.
    const memoryAt = rows.length === 0 ? -1 : (rows[0] ?? []).map(piece => piece.text).join('').indexOf('\u256d\u2500 MEMORY')
    const pcUsed = board.memory.pc
    const cleanTab =
      memoryAt < 0
        ? undefined
        : tab('clean', CLEAN_LABEL, pcUsed === undefined || pcUsed < 50 ? CALM : tone(pcUsed), () => {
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
          })

    if (handoffTab === undefined && cleanTab === undefined) {
      return (
        <Box flexDirection="column">
          {rest}
          <Box key="dashboard" flexDirection="column" marginTop={1}>
            {panels}
          </Box>
        </Box>
      )
    }
    // The tabs' two rows: HAND-OFF at the left edge, CLEAN where MEMORY starts.
    const lead = handoffTab === undefined ? 0 : handoffTab.width
    const gap = cleanTab === undefined ? 0 : Math.max(1, memoryAt - lead)
    const tops = `${handoffTab?.top ?? ''}${cleanTab === undefined ? '' : `${' '.repeat(gap)}${cleanTab.top}`}`

    return (
      <Box flexDirection="column">
        {rest}
        <Box key="dashboard" flexDirection="column" marginTop={1}>
          <Text dimColor>{tops}</Text>
          <Box flexDirection="row">
            {handoffTab?.side}
            {cleanTab === undefined ? null : <Text>{' '.repeat(gap)}</Text>}
            {cleanTab?.side}
          </Box>
          {rows.length === 0 && handoffTab !== undefined ? <Text dimColor>{handoffTab.bottom}</Text> : null}
          {panels}
        </Box>
      </Box>
    )
  })
}
