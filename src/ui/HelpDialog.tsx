import { Dialog } from './fields'

const KEYS: [string, string][] = [
  ['Space', 'Play or pause'], ['← →', 'One frame back or forward (Shift: 10)'], ['Home / End', 'Start or end'], ['T', 'Add text'], ['S', 'Split the selected layers at the playhead'], ['M', 'Set or remove a marker'],
  ['Ctrl+Z / Ctrl+Shift+Z', 'Undo / redo'], ['Ctrl+C / V / D', 'Copy / paste / duplicate'], ['Delete', 'Delete the layer or keyframe'], ['Ctrl+] / Ctrl+[', 'Move the layer up or down'], ['Ctrl+S / O / E', 'Save / open / export'], ['Ctrl+wheel', 'Zoom the timeline'],
]
export const HelpDialog = ({ onClose }: { onClose: () => void }) => (
  <Dialog title="Quick help" onClose={onClose}>
    <div className="dbody help">
      <section><h4>Fast</h4><p>Pick a template or click a preset, change the text on the right, press Export.</p></section>
      <section><h4>By hand</h4><p>Move the playhead and press ◆ next to a property to set a keyframe. Move the playhead again and change the value: the next keyframe is made for you. Click a keyframe in the timeline to edit its curve.</p></section>
      <section><h4>To music</h4><p>Audio &gt; Add music, then Detect beats. Layers and keyframes snap to the markers (hold Alt to switch snapping off). Audio &gt; Lyrics adds timed lines: paste, import, or tap along.</p></section>
      <table><tbody>{KEYS.map(([k, v]) => <tr key={k}><th><kbd>{k}</kbd></th><td>{v}</td></tr>)}</tbody></table>
    </div>
  </Dialog>
)
