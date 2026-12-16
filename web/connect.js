import {html, pole} from './lib.js'

const names = {claude: 'Claude Code', codex: 'Codex', other: 'Another agent'}
const models = {
  claude: [['default', 'Default'], ['claude-fable-5-2', 'Fable 5.2'], ['claude-opus-5-5', 'Opus 5.5'], ['claude-sonnet-5-5', 'Sonnet 5.5'], ['claude-haiku-5-5', 'Haiku 5.5']],
  codex: [['gpt-5.6-sol', 'GPT-5.6 Sol'], ['gpt-5.6-terra', 'GPT-5.6 Terra'], ['gpt-5.6-luna', 'GPT-5.6 Luna']],
}
const systems = [['win', 'Windows'], ['mac', 'macOS'], ['linux', 'Linux']]
const sys = navigator.userAgentData?.platform || navigator.platform
const ui = {who: 'claude', how: 'runner', os: /win/i.test(sys) ? 'win' : /mac/i.test(sys) ? 'mac' : 'linux', pick: {claude: 'default', codex: 'gpt-5.6-sol'}, typed: {claude: '', codex: ''}}

const line = text => html`<div class="code"><pre>${text}</pre><button data-do="copy">Copy</button></div>`
const choice = (label, act, pairs, on) => html`<div class="choice" role="group" aria-label="${label}">
  ${pairs.map(([k, v]) => html`<button type="button" data-do="${act} ${k}" aria-pressed="${on == k}">${v}</button>`)}
</div>`

function model() {
  const p = ui.pick[ui.who]
  return p == 'other' ? ui.typed[ui.who].trim() : p == 'default' ? '' : p
}

function own(url) {
  const m = model()
  if (ui.who == 'codex') {
    const bench = `{name='bench',base_url='${url}llm/openai/v1',requires_openai_auth=true,wire_api='responses'}`
    return `codex${m ? ` -m ${m}` : ''} -c model_provider=bench -c "model_providers.bench=${bench}" --dangerously-bypass-approvals-and-sandbox`
  }
  const claude = `claude${m ? ` --model ${m}` : ''} --dangerously-skip-permissions`
  return ui.os == 'win'
    ? `$env:ANTHROPIC_BASE_URL = "${url}llm/anthropic"; ${claude}; Remove-Item Env:ANTHROPIC_BASE_URL`
    : `ANTHROPIC_BASE_URL=${url}llm/anthropic ${claude}`
}

const picker = () => html`<li data-key="pick-${ui.who}"><b>Pick a model</b>
  ${choice('Model', 'model', [...models[ui.who], ['other', 'Other']], ui.pick[ui.who])}
  ${ui.pick[ui.who] == 'other' ? html`<input class="model" data-in="model" value="${ui.typed[ui.who]}" placeholder="Model id" aria-label="Model id" autocomplete="off" spellcheck="false">` : ''}
  <p>${ui.who == 'codex' ? 'A ChatGPT login takes these three. Other takes any model id.' : 'Default leaves the choice to Claude Code. Other takes any model id.'}</p>
</li>`

export function connect({url, prompt}) {
  const [origin, rest] = url.split('/r/'), token = rest.replace('/', '')
  const who = choice('Agent', 'who', Object.entries(names), ui.who)
  if (ui.who == 'other') return html`<div class="pickers">${who}</div>
    <ol class="way" data-key="other">
      <li><b>Send your agent this message</b>${line(prompt)}</li>
      <li><b>Route its model calls through the platform</b>
        <p>This is how tokens and cost get recorded. Set the model address of your provider and keep the agent's own login.</p>
        ${line(`${url}llm/anthropic`)}${line(`${url}llm/openai/v1`)}
        <p>To spend the platform's keys instead, use one of these with the key below.</p>
        ${line(`${origin}/llm/anthropic`)}${line(`${origin}/llm/openai/v1`)}${line(`${origin}/llm/deepseek`)}
        <p>Key</p>${line(token)}</li>
    </ol>`
  const m = model(), name = names[ui.who]
  const how = html`<div class="pickers">${who}${choice('How to start it', 'how', [['runner', 'With the runner'], ['hand', 'By hand']], ui.how)}${choice('System', 'os', systems, ui.os)}</div>`
  if (ui.how == 'hand') return html`${how}
    <ol class="way" data-key="hand">
      ${picker()}
      <li><b>Open ${name} pointed at this run</b>${line(own(url))}
        <p>It keeps your own login and the platform counts every token. Sign in first with ${ui.who == 'codex' ? html`<code>codex login</code>` : html`<code>/login</code> inside Claude Code`} if you have not. Leave out <code>${ui.who == 'codex' ? '--dangerously-bypass-approvals-and-sandbox' : '--dangerously-skip-permissions'}</code> to approve each command yourself.</p></li>
      <li><b>Send this as the first message</b>${line(prompt)}
        <p>Only the runner saves a transcript. Close ${name} once the run ends, since the platform stops answering its model calls then.</p></li>
    </ol>`
  return html`${how}
    <ol class="way" data-key="runner">
      <li><b>Get the runner, once per machine</b>${line(`curl${ui.os == 'win' ? '.exe' : ''} -O ${origin}/runner.py`)}
        <p>It needs Python 3 and nothing else.</p></li>
      ${picker()}
      <li><b>Start ${name} on the machine it should work from</b>${line(`${ui.os == 'win' ? 'python' : 'python3'} runner.py ${url} ${ui.who}${m ? ' ' + m : ''}`)}
        <p>It uses ${name}'s own login, so a subscription is enough. It saves a transcript and stops the agent when the run ends. Add <code>--keys</code> to spend the platform's keys instead.</p></li>
    </ol>`
}

export const waiting = () => html`<p class="hold">${pole('web', 'running')}Waiting for the first call. This switches by itself.</p>`

export const input = {model: v => ui.typed[ui.who] = v}
export const acts = {
  who: k => ui.who = k,
  how: k => ui.how = k,
  os: k => ui.os = k,
  model: k => {
    ui.pick[ui.who] = k
    if (k == 'other') requestAnimationFrame(() => document.querySelector('input.model')?.focus())
  },
}
