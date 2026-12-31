import { useEffect, useState } from 'react'
import { fail, say } from '../actions'
import { newAiKey, refreshAi, switchAi, useAi } from '../ai'
import { desktop, type AiState } from '../desktop'
import { refreshListening, STEPS, useListening } from '../listen'
import { Check, Dialog, Seg } from './fields'

type App = 'desktop' | 'code' | 'other'
const forDesktop = (s: AiState) => JSON.stringify({ mcpServers: { kinetype: { command: s.command, args: s.args, env: { ELECTRON_RUN_AS_NODE: '1' } } } }, null, 2)
const forCode = (s: AiState, key = s.key) => `claude mcp add --scope user --transport http kinetype ${s.url} --header "Authorization: Bearer ${key}"`
const HIDDEN = '••••••••'

function Copy({ label, text, shown = text }: { label: string; text: string; shown?: string }) {
  const [done, setDone] = useState(false)
  useEffect(() => { if (!done) return; const t = setTimeout(() => setDone(false), 1600); return () => clearTimeout(t) }, [done])
  return (
    <div className="copy">
      <pre aria-label={label}>{shown}</pre>
      <button type="button" className="dbtn" onClick={() => void navigator.clipboard.writeText(text).then(() => setDone(true), fail)}>{done ? 'Copied' : 'Copy'}</button>
    </div>
  )
}

/** What reading lyrics from music needs. It is also asked for when an AI wants to listen. */
function Listening() {
  const s = useListening(), [error, setError] = useState('')
  useEffect(() => { void refreshListening(); const t = setInterval(() => void refreshListening(), 700); return () => clearInterval(t) }, [])
  if (!s) return null
  const get = (better: boolean) => { setError(''); void desktop!.listenGet(better).catch((e: Error) => setError(e.message)).finally(() => void refreshListening()) }
  return (
    <>
      <h4>Listening to music</h4>
      <p>An AI can read the lyrics from the music of the project and place them in time. This happens on your computer. {s.base ? 'Ready.' : 'The files for it are fetched from github.com once.'}{s.better && ' Best quality is installed.'}</p>
      {s.busy ? <div className="get"><span role="status">{STEPS[s.busy.step]}{s.busy.step !== 'ask' && ` ${Math.round(s.busy.done * 100)}%`}</span>{s.busy.step !== 'ask' && <button type="button" className="dbtn ghost" onClick={() => void desktop!.listenStop()}>Stop</button>}</div>
        : <div className="get">
          {!s.base && <button type="button" className="dbtn ghost" title="Korean, English, Japanese and Chinese" onClick={() => get(false)}>Standard, {s.sizes.base} MB</button>}
          {!s.better && <button type="button" className="dbtn ghost" title="Understands words better, and other languages. Takes longer and needs about 4 GB of free memory" onClick={() => get(true)}>{s.base ? `Better words, ${s.sizes.better} MB` : `Best, ${s.sizes.base + s.sizes.better} MB`}</button>}
          {(s.base || s.better) && <button type="button" className="dbtn ghost" onClick={() => void desktop!.listenRemove().then(refreshListening, fail)}>Remove</button>}
        </div>}
      {error && <p className="note bad" role="alert">{error}</p>}
    </>
  )
}

/** Desktop only: lets AI programs work in the open project over the Model Context Protocol. */
export function AiDialog({ onClose }: { onClose: () => void }) {
  const ai = useAi(), [app, setApp] = useState<App>('desktop'), [busy, setBusy] = useState(false), [saved, setSaved] = useState('')
  useEffect(() => { void refreshAi().catch(fail) }, [])
  const turn = async (on: boolean) => { setBusy(true); try { await switchAi(on) } catch (e) { fail(e) } finally { setBusy(false) } }
  return (
    <Dialog title="Connect an AI" className="ai" onClose={onClose} busy={busy}>
      <div className="dbody">
        <p>An AI such as Claude can work in the open project: write and place text, animate it, move the camera, look at the result and export it. You see every change at once, and Ctrl+Z takes it back.</p>
        <Check label="Let AI programs on this computer use Kinetype" value={!!ai?.on} onChange={(v) => void turn(v)} />
        {ai?.error && <p className="note bad" role="alert">It could not be switched on: {ai.error}</p>}
        {ai?.on && <>
          <h4>Which program?</h4>
          <Seg<App> label="Program" value={app} onChange={setApp} options={[['desktop', 'Claude Desktop'], ['code', 'Claude Code'], ['other', 'Other']]} />
          {app === 'desktop' && <>
            <ol>
              <li>Save the extension. It is one file, <b>kinetype.mcpb</b>, and goes into your downloads.
                <div className="get"><button type="button" className="dbtn" onClick={() => void desktop!.aiBundle().then(setSaved, fail)}>Save extension</button>{saved && <span role="status">Saved: {saved}</span>}</div></li>
              <li>In Claude Desktop, open Settings &gt; Desktop app &gt; Extensions &gt; Manage &gt; Advanced settings. In older versions it is Settings &gt; Extensions &gt; Advanced settings. Click <b>Install Extension…</b> and choose that file. Confirm the installation. Do this once: later it updates itself with Kinetype. Only an extension from before version 0.17.1 has to be installed again.</li>
              <li>Keep Kinetype open and ask, for example: "Make a 5 second title in Kinetype that says HELLO."</li>
            </ol>
            <details>
              <summary>Without the extension</summary>
              <ol>
                <li>In Claude Desktop, open Settings &gt; Developer and click Edit Config. A folder opens with the file <b>claude_desktop_config.json</b>.</li>
                <li>Open that file with a text editor such as Notepad and paste the text below. If the file already lists programs under "mcpServers", add only the part from "kinetype" on, after a comma.</li>
                <li>Save the file. Quit Claude Desktop completely and start it again.</li>
              </ol>
              <Copy label="Settings for Claude Desktop" text={forDesktop(ai)} />
              <p className="note">If you did this before and now install the extension, remove "kinetype" from the file. Otherwise Claude has every tool twice.</p>
            </details>
          </>}
          {app === 'code' && <>
            <ol>
              <li>Open a terminal on this computer (Windows: PowerShell, macOS: Terminal).</li>
              <li>Paste the line below and press Enter. It is needed only once.</li>
              <li>Keep Kinetype open, start <b>claude</b> and ask for what you want.</li>
            </ol>
            <Copy label="Command for Claude Code" text={forCode(ai)} shown={forCode(ai, HIDDEN)} />
          </>}
          {app === 'other' && <>
            <p className="note">For programs that connect to an address (Streamable HTTP):</p>
            <Copy label="Address" text={ai.url} />
            <Copy label="Header" text={`Authorization: Bearer ${ai.key}`} shown={`Authorization: Bearer ${HIDDEN}`} />
            <p className="note">Programs that start a command take the text under Claude Desktop &gt; Without the extension.</p>
          </>}
          <Listening />
          <p className="note">{ai.used ? `Last used: ${ai.used.name}, ${new Date(ai.used.time).toLocaleTimeString()}` : 'Not used yet.'} Only programs on this computer that have the key can connect.</p>
        </>}
      </div>
      <div className="dfoot">
        {ai?.on && <button type="button" className="dbtn ghost" title="Programs that have the old key can no longer connect" onClick={() => void newAiKey().then(() => say('New key made. Connect Claude Code and other programs again.'), fail)}>New key</button>}
        <button type="button" className="dbtn" onClick={onClose}>Close</button>
      </div>
    </Dialog>
  )
}
