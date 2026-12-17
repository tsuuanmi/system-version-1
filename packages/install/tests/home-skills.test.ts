// ADR-0053: `system init` links the skills System ships (HOME_SKILLS) into the user's `.claude/skills` and `.agents/skills` through
// `current`, only over nothing or a link into the install; run against real temporary homes and installs, never the operator's.
import assert from 'node:assert/strict'
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { test } from 'node:test'
import { parse } from 'yaml'
import { HOME_SKILLS, switchLink } from '../bin/service.mjs'
import { initInstall } from '../src/init.ts'

const DIRS = [join('.claude', 'skills'), join('.agents', 'skills')]
const REPO = resolve(import.meta.dirname, '..', '..', '..')

/** An install (with a space in its path) holding releases `old` and `new`, each with every skill saying which release it is; `current` is `new`. */
function installAt(root: string) {
  const install = join(root, 'my install')
  for (const release of ['old', 'new']) {
    const dir = join(install, 'releases', release)
    mkdirSync(join(dir, 'packages', 'cli', 'lib'), { recursive: true })
    writeFileSync(join(dir, 'packages', 'cli', 'package.json'), '{"bin":{"system":"./lib/bin.js"}}')
    writeFileSync(join(dir, 'packages', 'cli', 'lib', 'bin.js'), '')
    for (const name of HOME_SKILLS) {
      mkdirSync(join(dir, '.agents', 'skills', name), { recursive: true })
      writeFileSync(join(dir, '.agents', 'skills', name, 'SKILL.md'), `release ${release}`)
    }
  }
  mkdirSync(join(install, 'packages', 'bundle'), { recursive: true })
  symlinkSync('releases/new', join(install, 'current'))
  return install
}

/** `system init --no-service` with HOME set to `home` (unset when undefined); resolves its status and the lines it wrote to stderr. */
async function init(root: string, install: string, home: string | undefined) {
  const prevHome = process.env.HOME
  const write = process.stderr.write.bind(process.stderr)
  const lines: string[] = []
  if (home === undefined) delete process.env.HOME
  else process.env.HOME = home
  process.stderr.write = ((chunk: string | Uint8Array) => {
    lines.push(String(chunk))
    return true
  }) as typeof process.stderr.write
  try {
    const status = await initInstall({
      repo: join(install, 'releases', 'new'),
      install,
      entry: join(install, 'bin', 'system'),
      home: join(root, 'dsh'),
      args: ['--no-service'],
      profile: 'system',
      dsh: async () => 0,
      readSchedule: () => ({ at: [] }),
    })
    return { status, log: lines.join('') }
  } finally {
    process.stderr.write = write
    if (prevHome === undefined) delete process.env.HOME
    else process.env.HOME = prevHome
  }
}

function withRoot(fn: (root: string) => Promise<void>) {
  return async () => {
    const root = mkdtempSync(join(tmpdir(), 'home-skills-'))
    try {
      await fn(root)
    } finally {
      chmodSync(root, 0o700)
      rmSync(root, { recursive: true, force: true })
    }
  }
}

const target = (install: string, name: string) => join(install, 'current', '.agents', 'skills', name)

test(
  'ADR-0053: init links every skill into both skill directories of an empty home through current, with spaces in the paths',
  withRoot(async (root) => {
    const install = installAt(root)
    const home = join(root, 'user home')
    mkdirSync(home)
    assert.equal((await init(root, install, home)).status, 0)
    for (const dir of DIRS)
      for (const name of HOME_SKILLS) {
        assert.equal(readlinkSync(join(home, dir, name)), target(install, name))
        assert.equal(readFileSync(join(home, dir, name, 'SKILL.md'), 'utf8'), 'release new')
      }
  }),
)

test(
  'ADR-0053: a second init leaves every link as it is and nothing beside it',
  withRoot(async (root) => {
    const install = installAt(root)
    const home = join(root, 'home')
    mkdirSync(home)
    await init(root, install, home)
    const before = DIRS.flatMap((dir) => HOME_SKILLS.map((name) => lstatSync(join(home, dir, name)).ino))
    assert.equal((await init(root, install, home)).status, 0)
    assert.deepEqual(
      DIRS.flatMap((dir) => HOME_SKILLS.map((name) => lstatSync(join(home, dir, name)).ino)),
      before,
    )
    for (const dir of DIRS) assert.deepEqual(readdirSync(join(home, dir)).sort(), [...HOME_SKILLS].sort())
  }),
)

test(
  "ADR-0053: the user's directory, file or foreign link (broken too) with a skill's name is kept and named; the other links are made",
  withRoot(async (root) => {
    const install = installAt(root)
    const home = join(root, 'home')
    const [claude, agents] = DIRS.map((dir) => join(home, dir))
    mkdirSync(join(claude!, 'lean-change'), { recursive: true })
    writeFileSync(join(claude!, 'lean-change', 'SKILL.md'), 'mine')
    mkdirSync(agents!, { recursive: true })
    symlinkSync('/elsewhere/item-line', join(agents!, 'item-line'))
    symlinkSync(join(root, 'nowhere'), join(agents!, 'lean-change'))
    const { status, log } = await init(root, install, home)
    assert.equal(status, 0)
    assert.equal(readFileSync(join(claude!, 'lean-change', 'SKILL.md'), 'utf8'), 'mine')
    assert.equal(readlinkSync(join(agents!, 'item-line')), '/elsewhere/item-line')
    assert.equal(readlinkSync(join(agents!, 'lean-change')), join(root, 'nowhere'))
    for (const kept of [join(claude!, 'lean-change'), join(agents!, 'item-line'), join(agents!, 'lean-change')]) assert.ok(log.includes(kept), log)
    assert.equal(readlinkSync(join(claude!, 'item-line')), target(install, 'item-line'))
  }),
)

test(
  'ADR-0053: a link into the install is replaced by one through current, a broken one too',
  withRoot(async (root) => {
    const install = installAt(root)
    const home = join(root, 'home')
    const claude = join(home, DIRS[0]!)
    mkdirSync(claude, { recursive: true })
    symlinkSync(join(install, 'releases', 'old', '.agents', 'skills', 'item-line'), join(claude, 'item-line'))
    symlinkSync(join(install, 'releases', 'gone', '.agents', 'skills', 'lean-change'), join(claude, 'lean-change'))
    assert.equal((await init(root, install, home)).status, 0)
    for (const name of HOME_SKILLS) assert.equal(readlinkSync(join(claude, name)), target(install, name))
  }),
)

test(
  'ADR-0053: a switch of current and a revert change the skill read through the link, and init then leaves the links as they are',
  withRoot(async (root) => {
    const install = installAt(root)
    const home = join(root, 'home')
    mkdirSync(home)
    await init(root, install, home)
    switchLink(join(install, 'current'), 'releases/old')
    for (const dir of DIRS) for (const name of HOME_SKILLS) assert.equal(readFileSync(join(home, dir, name, 'SKILL.md'), 'utf8'), 'release old')
    const before = lstatSync(join(home, DIRS[0]!, 'item-line')).ino
    await init(root, install, home)
    assert.equal(lstatSync(join(home, DIRS[0]!, 'item-line')).ino, before)
    switchLink(join(install, 'current'), 'releases/new')
    for (const dir of DIRS) for (const name of HOME_SKILLS) assert.equal(readFileSync(join(home, dir, name, 'SKILL.md'), 'utf8'), 'release new')
  }),
)

test(
  'ADR-0053: a skill the current release lacks is not linked and is named; the others are',
  withRoot(async (root) => {
    const install = installAt(root)
    rmSync(join(install, 'releases', 'new', '.agents', 'skills', 'lean-change'), { recursive: true })
    const home = join(root, 'home')
    mkdirSync(home)
    const { status, log } = await init(root, install, home)
    assert.equal(status, 0)
    for (const dir of DIRS) {
      assert.equal(existsSync(join(home, dir, 'lean-change')), false)
      assert.equal(lstatSync(join(home, dir, 'item-line')).isSymbolicLink(), true)
    }
    assert.match(log, /lean-change/)
  }),
)

test(
  "ADR-0053: a link into another install whose path starts with this install's is kept",
  withRoot(async (root) => {
    const install = installAt(root)
    const home = join(root, 'home')
    const claude = join(home, DIRS[0]!)
    mkdirSync(claude, { recursive: true })
    const other = `${install}2/current/.agents/skills/item-line`
    symlinkSync(other, join(claude, 'item-line'))
    const { log } = await init(root, install, home)
    assert.equal(readlinkSync(join(claude, 'item-line')), other)
    assert.ok(log.includes(join(claude, 'item-line')), log)
  }),
)

test(
  'ADR-0053: without HOME, or with a home that cannot be written, init succeeds, writes nothing there and says why',
  // root writes through a mode of 0500, so the locked home is no test there.
  { skip: process.getuid?.() === 0 },
  withRoot(async (root) => {
    const install = installAt(root)
    assert.equal((await init(root, install, undefined)).status, 0)

    const locked = join(root, 'locked home')
    mkdirSync(locked, { mode: 0o500 })
    const { status, log } = await init(root, install, locked)
    chmodSync(locked, 0o700)
    assert.equal(status, 0)
    assert.deepEqual(readdirSync(locked), [])
    for (const dir of DIRS) assert.ok(log.includes(join(locked, dir)), log)
  }),
)

test('ADR-0053: every linked skill of this repository has the frontmatter skill discovery needs, and its relative links resolve', () => {
  for (const name of HOME_SKILLS) {
    const file = join(REPO, '.agents', 'skills', name, 'SKILL.md')
    const text = readFileSync(file, 'utf8')
    const front = /^---\n([\s\S]*?)\n---\n/.exec(text)
    assert.ok(front, `${file} starts with YAML frontmatter`)
    const meta = parse(front[1]!) as { name?: unknown; description?: unknown }
    assert.equal(meta.name, name, `${file}: name is the directory's name`)
    assert.match(name, /^[a-z0-9]+(-[a-z0-9]+)*$/)
    assert.equal(typeof meta.description, 'string')
    const description = meta.description as string
    assert.ok(description.length > 0 && description.length <= 1024, `${file}: description of 1 to 1024 characters`)
    assert.match(description, /\bUse (before|when)\b/, `${file}: the description says when to use it`)
    for (const [, link] of text.matchAll(/\]\(([^)#\s]+)(?:#[^)]*)?\)/g))
      if (!/^[a-z]+:/.test(link!)) assert.ok(existsSync(join(dirname(file), link!)), `${file}: ${link} resolves`)
  }
})
