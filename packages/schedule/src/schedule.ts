/**
 * A Schedule (ADR-0020 decision 6; GLOSSARY Schedule): the file `~/.system/schedules/<name>.yaml` that says
 * when a Scheduled session starts and what it carries. `kind: items` carries the Ready Items of named
 * repositories; `kind: work` asks named questions of one Workflow (`workflow`, `repository`, `questions`, `at`); `system items carry --schedule` fires it (i-198).
 * Times are systemd calendar expressions, checked with `systemd-analyze calendar` when it is on the PATH.
 */
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { isWorkflowName } from '@system/workflows'
import { parse } from 'yaml'

export interface ItemsSchedule {
  kind: 'items'
  repositories: string[]
  at: string[]
  maxParallel?: number
  checkAt?: string
}

export interface WorkSchedule {
  kind: 'work'
  workflow: string
  repository?: string
  questions: string[]
  at: string[]
}

export interface ScheduleOptions {
  /** Check one calendar expression: undefined when it is fine (or cannot be checked), else the complaint. */
  calendar?: (expression: string) => string | undefined
}

/** `systemd-analyze calendar -- <expression>`; nothing is said when the tool is not installed. */
function checkCalendar(expression: string): string | undefined {
  const ran = spawnSync('systemd-analyze', ['calendar', '--', expression], { encoding: 'utf8' })
  if (ran.error) return (ran.error as NodeJS.ErrnoException).code === 'ENOENT' ? undefined : ran.error.message
  if (ran.status === 0) return undefined
  return (ran.stderr || ran.stdout).trim().split('\n')[0] || `exit ${ran.status}`
}

const KEYS = new Set(['kind', 'repositories', 'at', 'maxParallel', 'checkAt'])
const WORK_KEYS = new Set(['kind', 'workflow', 'repository', 'questions', 'at'])

function home(path: string): string {
  return path === '~' || path.startsWith('~/') ? join(homedir(), path.slice(1)) : path
}

function times(value: unknown, calendar: (e: string) => string | undefined): string[] {
  const list = typeof value === 'string' ? [value] : value
  if (!Array.isArray(list) || list.length === 0) throw new Error('at is one or more systemd calendar expressions')
  return list.map((entry) => expression(entry, 'at', calendar))
}

function parseWork(map: Record<string, unknown>, calendar: (e: string) => string | undefined): WorkSchedule {
  for (const key of Object.keys(map)) if (!WORK_KEYS.has(key)) throw new Error(`unknown key ${key}`)
  if (typeof map.workflow !== 'string' || !isWorkflowName(map.workflow)) throw new Error('workflow must be a bare bundled Workflow name, not a file path')
  const q = map.questions
  if (!Array.isArray(q) || q.length === 0 || q.some((x) => typeof x !== 'string' || !x.trim()))
    throw new Error('questions is a non-empty list of non-empty strings')
  const schedule: WorkSchedule = { kind: 'work', workflow: map.workflow, questions: (q as string[]).map((x) => x.trim()), at: [] }
  if (map.repository !== undefined) {
    if (typeof map.repository !== 'string' || !map.repository) throw new Error('repository is a path (a non-empty string)')
    const path = home(map.repository)
    if (!isAbsolute(path)) throw new Error(`repository: "${path}" is not an absolute path (or ~/...)`)
    schedule.repository = path
  }
  if (!schedule.repository && schedule.questions.some((x) => x.includes('{base}')))
    throw new Error("questions use {base}, the commit of the Task's base, so the Schedule needs a repository")
  schedule.at = times(map.at, calendar)
  return schedule
}

function expression(value: unknown, field: string, calendar: (e: string) => string | undefined): string {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${field} is a systemd calendar expression (a non-empty string)`)
  const complaint = calendar(value)
  if (complaint) throw new Error(`${field}: "${value}": ${complaint}`)
  return value
}

/** Parse the text of a Schedule file; throws an Error that says what is wrong. */
export function parseSchedule(text: string, options: ScheduleOptions = {}): ItemsSchedule | WorkSchedule {
  const calendar = options.calendar ?? checkCalendar
  let data: unknown
  try {
    data = parse(text)
  } catch (error) {
    throw new Error(`not YAML: ${(error as Error).message.split('\n')[0]}`)
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) throw new Error('a Schedule is a YAML mapping')
  const map = data as Record<string, unknown>
  if (map.kind === 'work') return parseWork(map, calendar)
  if (map.kind !== 'items') throw new Error('kind is `items` or `work`')
  for (const key of Object.keys(map)) if (!KEYS.has(key)) throw new Error(`unknown key ${key}`)
  const repos = map.repositories
  if (!Array.isArray(repos) || repos.length === 0 || repos.some((r) => typeof r !== 'string' || !r)) {
    throw new Error('repositories is a non-empty list of paths')
  }
  const repositories = (repos as string[]).map(home)
  for (const path of repositories) if (!isAbsolute(path)) throw new Error(`repositories: "${path}" is not an absolute path (or ~/...)`)
  const at = times(map.at, calendar)
  const schedule: ItemsSchedule = { kind: 'items', repositories, at }
  if (map.maxParallel !== undefined) {
    if (typeof map.maxParallel !== 'number' || !Number.isInteger(map.maxParallel) || map.maxParallel < 1) throw new Error('maxParallel is a positive integer')
    schedule.maxParallel = map.maxParallel
  }
  if (map.checkAt !== undefined) schedule.checkAt = expression(map.checkAt, 'checkAt', calendar)
  return schedule
}

/** Read and parse a Schedule file; an error names the file. */
export function readSchedule(file: string, options: ScheduleOptions = {}): ItemsSchedule | WorkSchedule {
  const expanded = home(file)
  let text: string
  try {
    text = readFileSync(expanded, 'utf8')
  } catch (error) {
    throw new Error(`${expanded}: ${(error as Error).message}`)
  }
  try {
    return parseSchedule(text, options)
  } catch (error) {
    throw new Error(`${expanded}: ${(error as Error).message}`)
  }
}
