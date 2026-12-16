import {html, pole} from './lib.js'

const ui = {who: 'claude', model: ''}
const names = {claude: 'Claude Code', codex: 'Codex', other: 'Another agent'}

const line = text => html`<div class="code"><pre>${text}</pre><button data-do="copy">Copy</button></div>`

export function connect({url, prompt}) {
  const [origin, rest] = url.split('/r/'), token = rest.replace('/', '')
  const curl = /win/i.test(navigator.platform) ? 'curl.exe' : 'curl'
  const tabs = html`<div class="choice" role="group" aria-label="Agent">
    ${Object.entries(names).map(([k, v]) => html`<button type="button" data-do="who ${k}" aria-pressed="${ui.who == k}">${v}</button>`)}
  </div>`
  if (ui.who == 'other') return html`${tabs}
    <ol class="way" data-key="other">
      <li><b>Send your agent this message</b>${line(prompt)}</li>
      <li><b>Route its model calls through the platform</b>
        <p>This is how tokens and cost get recorded. Set the model address of your provider and keep the agent's own login.</p>
        ${line(`${url}llm/anthropic`)}${line(`${url}llm/openai/v1`)}
        <p>To spend the platform's keys instead, use one of these with the key below.</p>
        ${line(`${origin}/llm/anthropic`)}${line(`${origin}/llm/openai/v1`)}${line(`${origin}/llm/deepseek`)}
        <p>Key</p>${line(token)}</li>
    </ol>`
  return html`${tabs}
    <ol class="way" data-key="runner">
      <li><b>Get the runner, once per machine</b>${line(`${curl} -O ${origin}/runner.py`)}</li>
      <li><b>Start ${names[ui.who]} on the machine it should work from</b>
        <label class="field">Model, if you want a specific one<input data-in="model" name="model" autocomplete="off" spellcheck="false"></label>
        ${line(`python runner.py ${url} ${ui.who}${ui.model ? ' ' + ui.model : ''}`)}
        <p>It uses the agent's own login, so a subscription is enough. Add --keys to spend the platform's keys instead.</p></li>
    </ol>`
}

export const waiting = () => html`<p class="hold">${pole('web', 'running')}Waiting for the first call. This switches by itself.</p>`

export const input = {model: v => ui.model = v.trim()}
export const acts = {who: k => ui.who = k}
