# Claude Code dashboard

A small dashboard for the Claude Code terminal, drawn just above the prompt: two framed panels, one per topic.

```
╭─ TOKEN USAGE · Opus 5.5 ────────────────────────╮ ╭─ MEMORY ──────────────────────────╮
│ ██ 44%       ██ 16%       ██ 91%      $94.38   │ │ ██ 61%   518M          2.5G         │
│ ██ context   ██ 5 hours   ██ 7 days   cost     │ │ ██ PC    this Claude   all sessions │
╰────────────────────────────────────────────────╯ ╰───────────────────────────────────╯
```

- **Token usage:** how full the context window is, how much of the 5-hour and 7-day limits is used, and what the session has cost so far.
- **Memory:** this PC's memory in use, this Claude Code process's memory, and all Claude Code processes' together.

A gauge is an upright bar that fills from the bottom: green under 50%, amber from 50%, red above 80%.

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
- The title names the model in use, and follows `/model` at once.
- A CLEAN tab sits on top of the memory panel. Pressing it opens a window of its own, "Clean memory", which lists the 15 programs holding the most memory. Type their numbers (or `A` for all) to free what they hold but do not use. Nothing is closed and nothing is freed until you choose; a program may take some memory back when you use it again. Windows only.

```
                                 ╭─────────╮
                                 │  CLEAN  │
──────────────────────────────╮ ╭─ MEMORY ─────────────────╮
```

Where the terminal is too narrow for both panels, only token usage shows; narrower still, it becomes one plain line.

## With the hand-off mod

The dashboard is one of a series with [claude-code-hand-off](https://github.com/newlife70723/claude-code-hand-off) (`/handoff`: it writes a short note of the work in hand and starts a fresh conversation from it). Each works alone. Where both are installed, they show as one: a HAND-OFF tab sits on top of the token usage panel: its word runs `/handoff`, its `≡` opens the hand-off settings.

```
╭──────────────╮
│ ≡ HAND-OFF   │
╭─ TOKEN USAGE · Opus 5.5 ──────╮
```

The dashboard knows the hand-off mod is there by its `/handoff` command; it holds none of its code. Without it, no tab is drawn.

## What it needs

- Claude Code with mods (function-hooks plugins), in a terminal.
- For the memory panel: Windows. Claude's memory is asked of `tasklist` every 15 seconds and the PC's of PowerShell once a minute, both in the background. On other systems the memory panel is left out and token usage still shows.

It calls no model and adds nothing to the conversation, so it uses no tokens.
