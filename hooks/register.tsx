import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { PotetoMode } from '../types'

const isOn = atom({ plugin: 'poteto-mode-pin', key: 'isOn' } as const, true)
const skillPath = atom({ plugin: 'poteto-mode-pin', key: 'skillPath' } as const, null)

// A missing file means on. Other tools may read this file too, so it stays plain text.
async function flagPath($: EngineInterface) {
  return `${await $.env.get('HOME')}/.claude/poteto-mode/${await $.session.id()}`
}

async function readMode($: EngineInterface) {
  const text = await $.fs.read(await flagPath($)).catch(() => 'on')
  return text.trim() !== 'off'
}

function newerVersion(a: string, b: string) {
  const pa = a.split('.').map(Number)
  const pb = b.split('.').map(Number)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (d) return d > 0
  }
  return false
}

// Newest installed pstack's poteto-mode skill, from any marketplace in the plugin cache.
async function findSkill($: EngineInterface) {
  const cache = `${await $.env.get('HOME')}/.claude/plugins/cache`
  let best: { version: string; path: string } | null = null
  for (const market of await $.fs.list(cache).catch(() => [])) {
    if (market.kind !== 'dir') continue
    for (const version of await $.fs.list(`${cache}/${market.name}/pstack`).catch(() => [])) {
      const path = `${cache}/${market.name}/pstack/${version.name}/skills/poteto-mode/SKILL.md`
      if (version.kind !== 'dir' || !(await $.fs.exists(path))) continue
      if (!best || newerVersion(version.name, best.version)) best = { version: version.name, path }
    }
  }
  return best?.path ?? null
}

async function refreshSkill($: EngineInterface) {
  const path = await findSkill($)
  await update($, skillPath, () => path)
  return path
}

// /clear starts a session with empty state and no session.start, so an unset path is looked up, not taken as missing.
async function currentSkill($: EngineInterface) {
  return (await read($, skillPath)) ?? (await refreshSkill($))
}

async function setMode($: EngineInterface, on: boolean) {
  const mode: PotetoMode = on ? 'on' : 'off'
  await $.fs.write(await flagPath($), `${mode}\n`)
  await update($, isOn, () => on)
  const text = on
    ? 'Poteto mode is back on for this session. Read the poteto-mode SKILL.md the next prompt names if it is not already in context, and follow it.'
    : 'Poteto mode is now off for this session. Stop applying the poteto-mode skill and its playbooks until it is switched back on.'
  await $.session.append({ message: { type: 'user', content: [{ type: 'text', text }] } })
  $.ui.toast(`Poteto mode ${mode} for this session`)
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await refreshSkill($)
    const mode = await readMode($)
    await update($, isOn, () => mode)
    await $.command.register({
      name: 'poteto',
      description: 'Turn poteto mode on or off for this session (on, off, status, or no argument to toggle)',
    })

    return next(e)
  })

  // pstack can be installed or upgraded mid-session.
  on('turn.complete', async ($, e, next) => {
    await refreshSkill($)
    return next(e)
  })

  on('prompt.submit', async ($, e, next) => {
    const path = await currentSkill($)
    if (!path || !(await read($, isOn))) return next(e)
    const reminder = `Poteto mode is on for this session. If ${path} is not already in context, Read it in full before acting, then follow it.`
    return next({ ...e, context: [...(e.context ?? []), reminder] })
  })

  on('command.run', { command: 'poteto' }, async ($, e) => {
    const arg = e.args.trim().toLowerCase()
    if (arg && !['on', 'off', 'status'].includes(arg)) {
      return { text: 'Usage: /poteto [on|off|status]. With no argument it toggles.' }
    }
    const current = await read($, isOn)
    const target = arg === 'status' ? current : arg ? arg === 'on' : !current
    if (target !== current) await setMode($, target)
    const missing = (await currentSkill($)) ? '' : ' pstack is not installed, so there is no poteto-mode skill to load.'
    return { text: `Poteto mode is ${target ? 'on' : 'off'} for this session.${missing}` }
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const { Box, Button, Text } = $.ui.resolve(e)

    // A render hook can't write state, so it looks pstack up without storing it.
    if (!((await read($, skillPath)) ?? (await findSkill($)))) {
      return (
        <Box>
          <Text dimColor>Poteto mode needs pstack, which isn't installed</Text>
        </Box>
      )
    }

    const mode = await read($, isOn)
    return (
      <Box>
        <Text color={mode ? 'yellow' : undefined} dimColor={!mode}>
          {mode ? '● Poteto mode on ' : '○ Poteto mode off '}
        </Text>
        <Button key="toggle" label={mode ? 'Turn off' : 'Turn on'} onPress={() => setMode($, !mode)} />
      </Box>
    )
  })
}
