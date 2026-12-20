# Claude Code dashboard

A small dashboard for the Claude Code terminal, drawn just above the prompt: three panels, side by side, with the keys, token usage and memory.

```
                                                                                       
   ✧ CLEAN       context      44%    5 hours      16%    7 days       91%       PC                              61%
                 cost $94.38                                     Opus 5.5       this Claude 518M  all sessions 2.5G
                                                                                       
```

(A sketch: each panel is a ground of its own, with a row of it above and below the items and two cells at each side. There are no frames.)

- **Token usage:** how full the context window is, how much of the 5-hour and 7-day limits is used, what the session has cost so far, and the model in use.
- **Clean:** `✧ CLEAN` opens a window that frees memory programs hold but do not use (see below). Windows only.
- **Memory:** this PC's (or Mac's) memory in use, this Claude Code process's memory, and all Claude Code processes' together.

A figure with a limit is a bar, its name and percentage on it, that fills from the left over a dark ground: muted green under 50%, muted amber from 50%, bright red above 80%. The bars are equally wide, so their lengths compare. What is used at all fills one cell at least; only 100% fills the whole bar. The letters change colour where the fill ends, so they read on both. The cost and Claude's memory have no limit, so they are plain figures on the panel's ground; a high figure takes amber or red. The colours are fixed, not the terminal profile's, and the same on Windows and macOS.

This is an unofficial mod, not made or supported by Anthropic.

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install dashboard --marketplace newlife70723/claude-code-dashboard
```

Answer `y` to add the marketplace, then choose a scope (the user scope makes it load in every session).

From a shell:

```
claude plugin install dashboard --marketplace newlife70723/claude-code-dashboard
```

## Use

The dashboard shows by itself once the mod is loaded.

- `/dashboard` hides it, or shows it again.
- The model's name follows `/model` at once.
- The `✧ CLEAN` key comes before the figures and shows wherever the memory figures do. It opens a window of its own, "Clean memory", which lists the 15 programs holding the most memory. Type their numbers (or `A` for all) to free what they hold but do not use. Nothing is closed and nothing is freed until you choose; a program may take some memory back when you use it again. Windows only: macOS has no way to trim what another program holds (its `purge` only empties the disk cache, and needs an administrator), so the key is not drawn there.

The bars are as wide as the window allows, from 14 to 30 cells. Where the terminal is too narrow for all of it, the names get short (`Claude`, `all`, then `ctx`, `5h`, `7d`). Then the memory panel goes, and CLEAN with it. With the HAND-OFF keys and all three limits known:

| | macOS | Windows |
|---|---|---|
| everything, with its full name | from 113 columns | from 123 |
| the memory panel | from 87 | from 97 |
| the panels | from 56 | from 56 |

(The columns are those of the chat, without a pane beside it and the five at its right end.)

The panels take four rows. In a window with fewer than 30 rows, where the band has fewer than 6 rows left, or under 56 columns, the same items stand on one row instead, each group a joined block. On that row the model's name goes and the names get short first, then the memory figures go; under 67 columns the keys get a row of their own; then the cost goes. The usage bars stay to the last.

The keys' icons are plain one-cell symbols (no emoji, which a terminal draws two cells wide). They are constants at the top of `hooks/register.tsx` (`RUN_ICON`, `SETTING_ICON`, `CLEAN_ICON`).

## With the hand-off mod

The dashboard is one of a series with [claude-code-hand-off](https://github.com/newlife70723/claude-code-hand-off) (`/handoff`: it writes a short note of the work in hand and starts a fresh conversation from it). Each works alone. Where both are installed, they show as one: two keys of the same width come first, in a panel of their own (with CLEAN at their right on Windows). `► HAND-OFF` runs `/handoff`; `≡ SETTING`, under it and a shade darker, opens the hand-off settings. They are blue, and turn amber and red with the context. With the dashboard hidden (`/dashboard`), they stay.

```
   ► HAND-OFF   ✧ CLEAN       context      44%    5 hours      16%    7 days       91%       PC                              61%
   ≡ SETTING                  cost $94.38                                     Opus 5.5       this Claude 518M  all sessions 2.5G
```

The dashboard knows the hand-off mod is there by its `/handoff` command; it holds none of its code. Without it, neither key is drawn.

## What it needs

- Claude Code with mods (function-hooks plugins), in a terminal.
- For the memory figures: Windows or macOS, with what the system ships. It is asked in the background. On other systems they are left out and token usage still shows. Where a question fails, its figure is left out; with none, so is the group.
  - **Windows:** Claude's memory is asked of `tasklist` every 15 seconds and the PC's of PowerShell once a minute.
  - **macOS:** the figures are Activity Monitor's. `Mac` is its "Memory Used" (app memory, wired and compressed, of all the memory), from `vm_stat` once a minute. Claude's is its "Memory" column, from `footprint`: this Claude and new ones every 15 seconds, all of them once a minute.

On macOS "all sessions" counts every Claude Code process of yours, also the background ones (the service, the sessions it runs and the spare one it keeps ready) and the Claude Code the desktop app runs. The desktop app itself and its helpers are not counted.

It calls no model and adds nothing to the conversation, so it uses no tokens.
