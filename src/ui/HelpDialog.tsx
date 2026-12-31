import { desktop } from '../desktop'
import { Dialog } from './fields'

const KEYS: [string, string][] = [
  ['Ctrl+F', 'Find anything'], ['Space', 'Play or pause'], ['← →', 'One frame back or forward (Shift: 10)'], ['Home / End', 'Start or end'], ['T', 'Add text'], ['P / D', 'Pen / draw freehand'], ['E', 'Edit letters or points'], ['S', 'Split at the playhead'], ['[ / ]', 'Cut off the start / end up to the playhead'], ['Shift+Delete', 'Delete and close the gap'], ['B / Shift+B', 'Set the beat / change it at the playhead'], ['Q', 'Move the selection to the beat'], [', / .', 'Previous / next beat'], ['M', 'Set or remove a marker'], ['C', 'Select the camera'], ['F', 'Camera: show the selection at the playhead'], ['K', 'Camera: keyframe the position'], ['J / L', 'Previous / next keyframe'], ['I / O', 'Start / end of the part to repeat'], ['Alt+arrows', 'Nudge by 1 px (Shift: 10)'], ['Ctrl+Alt+C / V', 'Copy / paste style'],
  ['Ctrl+Z / Ctrl+Shift+Z', 'Undo / redo'], ['Ctrl+C / V / D', 'Copy / paste / duplicate (also selected keyframes)'], ['Delete', 'Delete the layer or keyframes'], ['Ctrl+click', 'Select several keyframes'], ['Ctrl+] / Ctrl+[', 'Move the layer up or down'], ['Ctrl+S / O / E', 'Save / open / export'], ['Wheel', 'Zoom the timeline (Shift: sideways, Alt: up and down)'], ['Ctrl+wheel', 'Zoom the preview'],
]
export const HelpDialog = ({ onClose }: { onClose: () => void }) => (
  <Dialog title="Quick help" onClose={onClose}>
    <div className="dbody help">
      <p><a href="./guide.html" target="_blank" rel="noopener">Open the full guide ↗</a></p>
      <section><h4>Find anything</h4><p>Press Ctrl+F and type what you want to do, for example glow, curved or speed. Point at a setting to read what it does.</p></section>
      <section><h4>Fast</h4><p>Pick a template or click a preset, change the text on the right, press Export.</p></section>
      <section><h4>By hand</h4><p>Move the playhead and press ◆ next to a property to set a keyframe. Move the playhead again and change the value: the next keyframe is made for you. Click a keyframe in the timeline to edit its curve. Drag a frame around several to move, stretch or reverse them together.</p></section>
      <section><h4>Letters and drawings</h4><p>Press E on a text to move, turn and size single letters, or on a shape to edit its points. P is the pen, D draws freehand. Shift+click a preset to add a motion on top of the ones a layer has.</p></section>
      <section><h4>Effects, numbers, masks</h4><p>Presets &gt; Effects has depth, color split, copies, markers and more. Add &gt; Counting number counts up or down. "Show only inside" under Shadow, blend and mask puts a layer into the letters of another. Patterns and film grain are in the project settings: click an empty place in the timeline.</p></section>
      <section><h4>Video</h4><p>Drop a video onto the window. S splits it, [ and ] cut off its start and end, Shift+Delete removes a part and closes the gap. Speed, sound and colors are under Properties; everything else, such as motions, effects and text on top, works as with other layers.</p></section>
      <section><h4>Curved text</h4><p>Select a text and choose Arc, Circle, Wave or Free curve under Curve. Keyframe Bend or Along the curve with ◆ to animate it. Close the circle sets the radius so that the text goes around once.</p></section>
      <section><h4>Squash, stretch and code</h4><p>Drag the side handles of a layer to stretch it, and keyframe Stretch X and Y. For more, click a motion under Presets &gt; Code and change its sliders, or its text in the Code tab. Add to workspace keeps it for every project.</p></section>
      <section><h4>Camera</h4><p>Press C, then drag the preview to pan and turn the wheel to zoom; ◆ keyframes it. F moves the camera to the selected layer. "Fly through layers" builds a whole flight at once: write a sentence, use Edit &gt; Split into words, then build. Whole scene shows everything from outside. Layers with a larger Depth lie farther away and move less.</p></section>
      {desktop && <section><h4>Library</h4><p>Ctrl+L shows your projects as a folder on this computer. Ctrl+S saves there, and always to the same file. Drag projects onto folders, right-click for more.</p></section>}
      {desktop && <section><h4>AI</h4><p>File &gt; Connect an AI lets Claude and other programs work in the open project. It can also listen to the music and add the lyrics in time. Ctrl+Z takes back what they do. Lock a layer to protect it.</p></section>}
      <section><h4>Menus</h4><p>Right-click anything, or hold a finger on it, to see what can be done with it: layers, canvas, keyframes, ruler, music, presets.</p></section>
      <section><h4>Beat</h4><p>Press B and enter BPM and time signature: everything snaps to it. Shift+B changes the beat at the playhead. Snap to, Swing and Rhythm choose which steps count.</p></section>
      <section><h4>To music</h4><p>Audio &gt; Add music, then Detect beats. Layers and keyframes snap to the markers (hold Alt to switch snapping off). Audio &gt; Lyrics adds timed lines: paste, import, or tap along.</p></section>
      <table><tbody>{KEYS.map(([k, v]) => <tr key={k}><th><kbd>{k}</kbd></th><td>{v}</td></tr>)}</tbody></table>
    </div>
  </Dialog>
)
