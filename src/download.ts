import '@fontsource/ibm-plex-sans/400.css'
import '@fontsource/ibm-plex-sans/700.css'
import './download.css'
import { newestFiles, REPO, systemOf, type System } from './releases'

const $ = (id: string) => document.getElementById(id)!
const RELEASES = `https://github.com/${REPO}/releases`, NAMES: Record<System, string> = { win: 'Windows', mac: 'macOS', linux: 'Linux' }, SYSTEMS = Object.keys(NAMES) as System[]
const mine = systemOf(navigator.userAgent, navigator.maxTouchPoints), own = mine && mine !== 'mobile' ? mine : null
const mb = (n: number) => `${Math.round(n / 1048576)} MB`

function hero(text: string, href?: string, icon = 'down') {
  $('hero-text').textContent = text
  $('hero-icon').setAttribute('href', `#i-${icon}`)
  const b = $('hero') as HTMLAnchorElement
  if (href) { b.href = href; b.removeAttribute('aria-disabled') }
}

/** Shows the steps for one system. */
function tab(k: System, focus = false) {
  for (const s of SYSTEMS) {
    const b = $(`t-${s}`)
    b.setAttribute('aria-selected', String(s === k))
    b.tabIndex = s === k ? 0 : -1
    $(`p-${s}`).hidden = s !== k
    if (focus && s === k) b.focus()
  }
}
SYSTEMS.forEach((s, i) => {
  $(`t-${s}`).onclick = () => tab(s)
  $(`t-${s}`).onkeydown = (e) => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? 2 : 0; if (d) { e.preventDefault(); tab(SYSTEMS[(i + d) % 3], true) } }
  // Whoever downloads a file needs its steps next.
  $(`b-${s}`).addEventListener('click', () => tab(s))
})
tab(own ?? 'win')
if (own) $(`c-${own}`).classList.add('rec')
if (mine === 'mobile') { hero('Open the website', './index.html', 'web'); $('other').hidden = false }

async function look() {
  const r = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=20`, { headers: { Accept: 'application/vnd.github+json' } })
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  const found = newestFiles(await r.json())
  if (!found) throw new Error('No release')
  $('ver').textContent = `Newest version ${found.version} · ${found.date}`
  for (const s of SYSTEMS) {
    const f = found.files[s], b = $(`b-${s}`) as HTMLAnchorElement
    if (!f) { $(`m-${s}`).textContent = 'Not ready yet. See the releases page.'; continue }
    b.href = f.url
    $(`m-${s}`).textContent = `${f.name} · ${mb(f.size)}`
    if (f.version !== found.version) $(`m-${s}`).textContent += `. Version ${found.version} follows.`
  }
  const f = own && found.files[own]
  if (f) hero(`Download for ${NAMES[own]} · ${mb(f.size)}`, f.url, own)
  else if (mine !== 'mobile') hero(own ? 'See all downloads' : 'Choose your system', '#get')
}
look().catch(() => {
  // The links of the cards already lead to the releases page.
  $('ver').textContent = 'The newest version could not be looked up. The buttons open the releases page: pick the file for your system there.'
  if (mine !== 'mobile') hero('Open the releases page', `${RELEASES}/latest`)
})
$('hero').addEventListener('click', () => { if (own) tab(own) })
