# poteto-mode-pin

A pinnable switch for [pstack](https://github.com/cursor/plugins/tree/main/pstack)'s poteto mode in Claude Code, the way Cursor pins a custom mode to a chat.

While it is on, every prompt you send carries a short note telling the agent to read pstack's `poteto-mode` skill and follow it. A band above the prompt shows the state with a button to flip it:

```
● Poteto mode on  [ Turn off ]
```

The switch is per session. A new session starts on.

## Install

pstack first, if you don't have it:

```
/plugin marketplace add cursor/plugins
/plugin install pstack@cursor-plugins
```

Then this mod:

```
/plugin install poteto-mode-pin --marketplace pear25/poteto-mode-pin
```

Answer `y` to add the marketplace, then pick a scope.

## Use

- Press the band's button, or run `/poteto` with `on`, `off` or `status`. With no argument it toggles.
- Each switch also adds a note to the conversation, so the agent stops (or resumes) following a skill it has already read.
- With pstack missing, the band reads "Poteto mode needs pstack, which isn't installed" and nothing is added to prompts.

## Where it works

The band draws in the interactive terminal and the desktop app's Code tab. VS Code and mobile don't draw it, though the per-prompt note still applies wherever the mod is installed, `claude -p` included.

## The flag file

The switch is stored as `on` or `off` in `~/.claude/poteto-mode/<session id>`, and a missing file means on. A repo that wants the same switch without the mod can read that file from its own `UserPromptSubmit` hook, which gets the session id on stdin.

## Develop

```
claude plugin validate .
claude plugin test .
claude --plugin-dir .
```

## License

MIT
