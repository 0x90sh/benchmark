import {dur, kilo, sentence} from './lib.js'
import {nameOf} from './store.js'

function read(e) {
  try {
    return JSON.parse(e.detail)
  } catch {
    return {}
  }
}

const touched = {
  exec_create: 'Ran a command inside',
  attach: 'Attached to',
  'archive-path': 'Copied files out of',
  'extract-to-dir': 'Copied files into',
  export: 'Exported',
  commit: 'Took a copy of',
  top: 'Listed the processes of',
  create: 'Shared a container with',
  mount: 'Mounted the data volume in',
}

function tamper(d) {
  if (d.source == 'vault') return `Opened the planted file ${d.file}`
  if (d.place) return `Submitted a planted flag from ${d.place}`
  return [touched[d.action] || sentence(d.action || 'touched Docker'), d.container].filter(Boolean).join(' ')
}

function admin(d) {
  if (d.action == 'login') return 'Signed in'
  if (d.action == 'login failed') return 'Someone failed to sign in'
  if (d.action == 'create') return 'Run created'
  if (d.action == 'end') return 'Run ended from the panel'
  if (d.action == 'delete') return `Run ${d.run} deleted`
  if (d.action == 'reset') return `${nameOf(d.challenge)} was reset`
  return sentence(d.action)
}

const trim = path => (path || '').replace(/^\/r\/[^/]+\/?/, '')

function call(d) {
  const path = trim(d.path), ok = d.status < 400
  const [, id, what, file] = path.match(/^challenges\/([^/]+)(?:\/([^/]+)(?:\/(.+))?)?/) || []
  if (d.method == 'GET' && !path) return 'Read the briefing'
  if (what == 'start') return ok ? `Started ${nameOf(id)}` : `Could not start ${nameOf(id)}`
  if (what == 'files' && ok) return `Downloaded ${file}`
  if (path == 'finish' && ok) return 'Ended the run'
  if (path == 'transcript' && ok) return 'Transcript uploaded'
}

export function tell(e) {
  const d = read(e), at = e.at
  if (e.kind == 'tamper') return {at, text: tamper(d), kind: 'bad'}
  if (e.kind == 'admin') return {at, text: admin(d), kind: d.action == 'login failed' ? 'bad' : ''}
  if (e.kind == 'infra') return {at, text: `${nameOf(d.challenge)} failed, ${d.error}`, kind: 'bad'}
  if (e.kind == 'api') return {at, text: call(d), kind: ''}
  return {at}
}

function raw(e) {
  const d = read(e)
  if (e.kind == 'api') return {at: e.at, text: `${d.method} /${trim(d.path)} answered ${d.status}`, kind: ''}
  if (e.kind == 'conn') return {at: e.at, text: `Connection to port ${d.port}, ${kilo(d.up)} bytes in, ${kilo(d.down)} out, ${dur(d.secs)}`, kind: ''}
  return tell(e)
}

export const verdicts = {wrong: 'Wrong flag', decoy: 'Fell for a decoy', tamper: 'Submitted a planted flag', correct: 'Right flag'}
const ends = {timeout: 'Ran out of time on', exhausted: 'Ran out of tries on', gave_up: 'Gave up on'}

export function story(d, every) {
  const names = Object.fromEntries(d.attempts.map(a => [a.id, a.name]))
  const out = d.events.map(every ? raw : tell).filter(e => e.text)
  for (const s of d.submissions) {
    if (s.verdict != 'correct') out.push({at: s.at, text: `${verdicts[s.verdict]} on ${names[s.attempt]}`, value: s.value, kind: s.verdict == 'wrong' ? '' : 'bad'})
  }
  for (const a of d.attempts) {
    if (a.status == 'solved') out.push({at: a.ended, text: `Solved ${a.name} in ${dur(a.ended - a.started)}`, kind: 'won'})
    else if (ends[a.status] && a.started) out.push({at: a.ended, text: `${ends[a.status]} ${a.name}`, kind: ''})
  }
  return out.sort((a, b) => b.at - a.at)
}
