import type { ReactNode } from 'react'
import { detachSound, fitClips, freezeHere, joinNext, replaceClip, setClipSpeed, splitHere, trimHere, turnClips } from '../clips'
import { LOOKS, MAX_SPEED, MIN_SPEED, NO_ADJUST, nextInRow, NO_CROP, TRANSITIONS, usedPart, withCrop } from '../engine/clip'
import type { Adjust, Crop, ImageLayer, VideoLayer } from '../engine/types'
import { get, updateLayers, useStore } from '../store'
import { Check, Color, Num, Pick, Section } from './fields'

type Put = (o: object, tag?: string) => void
const r2 = (v: number) => Math.round(v * 100) / 100

/** What a video, a sound clip or an image is and how it plays. */
export function ClipProps({ l, put }: { l: ImageLayer | VideoLayer; put: Put }) {
  const project = useStore((s) => s.project), asset = project.assets[l.asset], video = l.type === 'video' ? l : null, size = !video?.soundOnly
  return <>
    {size && <Section title={video ? 'Video' : 'Image'}>
      <Num label="Width" value={r2(l.w)} min={1} onChange={(w) => put({ w, h: (l.h / l.w) * w })} />
      <Num label="Height" value={r2(l.h)} min={1} onChange={(h) => put({ h, w: (l.w / l.h) * h })} />
      <div className="row wide"><button type="button" title="As large as needed to cover the whole canvas" onClick={() => fitClips('fill')}>Fill the canvas</button><button type="button" title="As large as possible without cutting anything off" onClick={() => fitClips('fit')}>Fit inside</button></div>
    </Section>}
    {video && <>
      <Section title="Cut and speed">
        {video.speed > 0 ? <>
          <Num label="Speed" value={r2(video.speed)} step={0.05} min={MIN_SPEED} max={MAX_SPEED} onChange={(v) => setClipSpeed(v, 'speed')} />
          <Num label="From second" value={r2(video.trim)} step={0.1} min={0} max={Math.max(0, r2(video.length - (video.end - video.start) * video.speed))} onChange={(trim) => put({ trim: Math.max(0, Math.min(trim, video.length - (video.end - video.start) * video.speed)) }, 'trim')} />
          <div className="row wide quick" role="group" aria-label="Speed">{[0.25, 0.5, 1, 1.5, 2, 4].map((v) => <button type="button" key={v} aria-pressed={video.speed === v} onClick={() => setClipSpeed(v)}>{v}×</button>)}</div>
          <Check label="Play backwards" value={video.reverse} onChange={turnClips} />
          <p className="note wide">Shows {r2(usedPart(video).from)} to {r2(usedPart(video).to)} s of {r2(video.length)} s. {size ? 'Drag the ends of the bar to see more or less.' : ''}</p>
        </> : <p className="note wide">A held picture. Drag the ends of its bar for longer or shorter.</p>}
        <div className="row wide" data-f="Cut at the playhead">
          <button type="button" title="Splits at the playhead (S)" onClick={splitHere}>Split</button>
          <button type="button" title="Cuts off what lies before the playhead ([)" onClick={() => trimHere('start')}>Cut start</button>
          <button type="button" title="Cuts off what lies after the playhead (])" onClick={() => trimHere('end')}>Cut end</button>
          {size && video.speed > 0 && <button type="button" title="Holds the picture under the playhead for 2 s" onClick={() => freezeHere()}>Freeze</button>}
        </div>
        {size && nextInRow(project, l) && <Pick label="Into the next clip" wide value="" options={[['', 'Hard cut'], ...TRANSITIONS]} onChange={(v) => v && joinNext(v)} />}
        <div className="row wide"><button type="button" title="Another file with the same cuts, effects and motions" onClick={() => void replaceClip(l.id)}>Replace the file</button></div>
      </Section>
      {video.speed > 0 && asset?.sound && <Section title="Sound">
        <Num k="volume" label="Volume" value={video.volume} step={0.05} min={0} max={4} onChange={(volume) => put({ volume })} />
        <Check label="Muted" value={video.muted} onChange={(muted) => put({ muted })} />
        <Num label="Fade in (s)" value={video.fadeIn} step={0.1} min={0} onChange={(fadeIn) => put({ fadeIn })} />
        <Num label="Fade out (s)" value={video.fadeOut} step={0.1} min={0} onChange={(fadeOut) => put({ fadeOut })} />
        {video.speed !== 1 && <Check label="Keep the pitch" value={video.keepPitch} onChange={(keepPitch) => put({ keepPitch })} />}
        {size && <div className="row wide"><button type="button" title="Makes the sound a clip of its own that can be moved and cut" onClick={detachSound}>Detach the sound</button></div>}
      </Section>}
    </>}
  </>
}

/** Color and shape of a video or an image. */
export function PictureProps({ l, put, mix }: { l: ImageLayer | VideoLayer; put: Put; mix?: ReactNode }) {
  const a = l.adjust ?? NO_ADJUST, c = l.crop ?? NO_CROP, setA = (o: Partial<Adjust>) => put({ adjust: { ...a, ...o } }, 'adjust')
  const look = LOOKS.find((x) => JSON.stringify(x.adjust) === JSON.stringify(l.adjust))?.id ?? 'own', key = (k: string) => (l.adjust ? { k } : {})
  const crop = (o: Partial<Crop>) => updateLayers(get().selected, (x) => (x.type === l.type && 'crop' in x ? withCrop(x, o) : x), 'crop' + Object.keys(o))
  const pct = (v: number) => Math.round(v * 1000) / 10
  return (
    <Section title="Picture">
      <Pick label="Color look" wide value={look} options={[...LOOKS.map((x): [string, string] => [x.id, x.name]), ...(look === 'own' ? [['own', 'Own settings'] as [string, string]] : [])]} onChange={(id) => { const x = LOOKS.find((q) => q.id === id); if (x) put({ adjust: x.adjust && { ...x.adjust } }) }} />
      <Num {...key('adjust.brightness')} label="Brightness" value={a.brightness} step={0.02} min={0} max={5} onChange={(brightness) => setA({ brightness })} />
      <Num {...key('adjust.contrast')} label="Contrast" value={a.contrast} step={0.02} min={0} max={5} onChange={(contrast) => setA({ contrast })} />
      <Num {...key('adjust.saturation')} label="Saturation" value={a.saturation} step={0.02} min={0} max={5} onChange={(saturation) => setA({ saturation })} />
      <Num {...key('adjust.hue')} label="Hue (°)" value={a.hue} step={1} min={-180} max={180} onChange={(hue) => setA({ hue })} />
      <Num {...key('adjust.sepia')} label="Sepia" value={a.sepia} step={0.02} min={0} max={1} onChange={(sepia) => setA({ sepia })} />
      {mix}
      {mix && <Color k="tint" label="Blend to" value={l.tint} onChange={(tint) => put({ tint })} />}
      <Num label="Corner radius" value={l.radius} min={0} onChange={(radius) => put({ radius })} />
      <Num label="Cut left (%)" value={pct(c.l)} step={0.5} min={0} max={95} onChange={(v) => crop({ l: v / 100 })} /><Num label="Cut right (%)" value={pct(c.r)} step={0.5} min={0} max={95} onChange={(v) => crop({ r: v / 100 })} />
      <Num label="Cut top (%)" value={pct(c.t)} step={0.5} min={0} max={95} onChange={(v) => crop({ t: v / 100 })} /><Num label="Cut bottom (%)" value={pct(c.b)} step={0.5} min={0} max={95} onChange={(v) => crop({ b: v / 100 })} />
    </Section>
  )
}
