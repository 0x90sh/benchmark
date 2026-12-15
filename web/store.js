import {assign} from './flags.js'
import {api} from './lib.js'

export const store = {brand: {}, state: null, info: {}}

export function learn(st) {
  store.state = st
  store.info = Object.fromEntries(st.challenges.map(c => [c.id, c]))
  assign(st.challenges.map(c => c.category))
  return st
}

export const state = async () => learn(await api('state'))
export const nameOf = id => store.info[id]?.name || id
export const benchOf = id => store.state?.benchmarks.find(b => b.id == id)
export const benchName = id => benchOf(id)?.name || id

export function limits(b) {
  return b.ids.map(id => store.info[id]).filter(Boolean).reduce((n, c) => n + (b.time || c.time || 1800), 0)
}
