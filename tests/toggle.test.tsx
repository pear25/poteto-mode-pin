import { expect, mock, test } from 'claude-code/testing'
import type { FsEntry, On } from 'claude-code'

const HOME = '/home/t'
const FLAG = `${HOME}/.claude/poteto-mode/sess-1`
const CACHE = `${HOME}/.claude/plugins/cache`
const skillAt = (market: string, version: string) => `${CACHE}/${market}/pstack/${version}/skills/poteto-mode/SKILL.md`
const BAND = {
  plugin: 'poteto-mode-pin',
  component: 'AbovePrompt',
  props: { hasSurvey: false, isWorking: false, maxRows: 3, bodyColumns: 80 },
} as const
const dir = (name: string): FsEntry => ({ name, kind: 'dir', size: 0, mtimeMs: 0, isLink: false })

// `installed` lists pstack versions per marketplace, mutable so a test can install mid-session.
function engine(on: On, installed: Record<string, string[]>) {
  const files: Record<string, string> = {}
  mock.env(on, { HOME })
  on('session.id', () => ({ value: 'sess-1' }))
  on('command.register', () => ({ value: { command: 'poteto' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('turn.complete', () => ({ text: '' }))
  on('ui.toast', () => ({ value: undefined }))
  on('prompt.submit', (_, e) => ({ text: e.text, context: e.context }))
  on('fs.list', (_, e) => {
    if (e.path === CACHE) return { value: Object.keys(installed).map(dir) }
    const market = Object.keys(installed).find(m => e.path === `${CACHE}/${m}/pstack`)
    if (!market) throw new Error(`ENOENT ${e.path}`)
    return { value: (installed[market] ?? []).map(dir) }
  })
  on('fs.exists', (_, e) => ({
    value: Object.entries(installed).some(([m, versions]) => versions.some(v => e.path === skillAt(m, v))),
  }))
  on('fs.read', (_, e) => {
    const text = files[e.path]
    if (text === undefined) throw new Error(`ENOENT ${e.path}`)
    return { value: text }
  })
  on('fs.write', (_, e) => {
    files[e.path] = e.text
    return { value: undefined }
  })
  return { files, session: mock.session(on) }
}

// The context the model would get beside a prompt the person types now.
async function reminder($: Parameters<Parameters<typeof test>[1]>[0]) {
  const entered = await $.prompt.submit({ text: 'hi' })
  return 'context' in entered ? entered.context?.find(c => c.startsWith('Poteto mode is on')) : undefined
}

test('while on, each prompt carries the newest installed poteto-mode skill', async ($, on) => {
  engine(on, { 'cursor-plugins': ['0.9.1', '0.15.32'], other: [] })
  await $.session.start({ cwd: '/anywhere', surface: 'terminal', isInteractive: true })

  const attached = await reminder($)
  
  expect(attached).toContain(skillAt('cursor-plugins', '0.15.32'))
})

for (const surface of ['terminal', 'desktop'] as const) {
  test(`${surface}: the band's button turns it off, which drops the reminder`, async ($, on) => {
    const { files, session } = engine(on, { 'cursor-plugins': ['0.15.32'] })
    await $.session.start({ cwd: '/anywhere', surface, isInteractive: true })

    const ui = await $.ui.mount({ ...BAND, surface })
    expect(await ui.find({ type: 'Text', text: /Poteto mode on/ })).toBeDefined()
    await ui.press({ key: 'toggle' })

    expect(files[FLAG]).toBe('off\n')
    expect(await ui.find({ type: 'Text', text: /Poteto mode off/ })).toBeDefined()
    expect(await reminder($)).toBeUndefined()
    const note = session.appended().at(-1)?.message.content[0]
    expect(note?.type === 'text' && note.text).toMatch(/now off for this session/)
    await ui.unmount()
  })

  test(`${surface}: with no pstack, the band says so and nothing is injected`, async ($, on) => {
    engine(on, {})
    await $.session.start({ cwd: '/anywhere', surface, isInteractive: true })

    const ui = await $.ui.mount({ ...BAND, surface })
    expect(await ui.find({ type: 'Text', text: /needs pstack/ })).toBeDefined()
    expect(await reminder($)).toBeUndefined()
    await ui.unmount()
  })
}

test('pstack installed mid-session is picked up after the turn', async ($, on) => {
  const installed: Record<string, string[]> = {}
  engine(on, installed)
  await $.session.start({ cwd: '/anywhere', surface: 'terminal', isInteractive: true })
  expect(await reminder($)).toBeUndefined()

  installed['cursor-plugins'] = ['0.15.32']
  await $.turn.complete({ reason: 'answer', answer: '', durationMs: 1, isAborted: false, turnId: 't1' })
  expect(await reminder($)).toContain(skillAt('cursor-plugins', '0.15.32'))
})

// /clear raises session.end and no session.start after it, so the new session's state starts empty.
for (const surface of ['terminal', 'desktop'] as const) {
  test(`${surface}: after a /clear, the band and the first prompt still find pstack`, async ($, on) => {
    engine(on, { 'cursor-plugins': ['0.15.32'] })

    const ui = await $.ui.mount({ ...BAND, surface })
    expect(await ui.find({ type: 'Text', text: /Poteto mode on/ })).toBeDefined()
    expect(await reminder($)).toContain(skillAt('cursor-plugins', '0.15.32'))
    await ui.unmount()
  })
}

test('/poteto takes off, on, status and toggles with no argument', async ($, on) => {
  const { files } = engine(on, { 'cursor-plugins': ['0.15.32'] })
  await $.session.start({ cwd: '/anywhere', surface: 'terminal', isInteractive: true })

  expect((await $.command.run({ command: 'poteto', args: 'off' })).text).toMatch(/is off/)
  expect(files[FLAG]).toBe('off\n')
  expect((await $.command.run({ command: 'poteto', args: 'status' })).text).toMatch(/is off/)
  expect((await $.command.run({ command: 'poteto', args: '' })).text).toMatch(/is on/)
  expect(files[FLAG]).toBe('on\n')
  expect((await $.command.run({ command: 'poteto', args: 'maybe' })).text).toMatch(/^Usage/)
})

test('a session that wrote off before a reload starts off', async ($, on) => {
  const { files } = engine(on, { 'cursor-plugins': ['0.15.32'] })
  files[FLAG] = 'off\n'
  await $.session.start({ cwd: '/anywhere', surface: 'terminal', isInteractive: true })

  expect((await $.command.run({ command: 'poteto', args: 'status' })).text).toMatch(/is off/)
  expect(await reminder($)).toBeUndefined()
})
