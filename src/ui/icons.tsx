/** Line icons on a 24 px grid. "f" paths are filled. */
const ICONS = {
  play: ['f', 'M7 4.5v15l12.5-7.5z'], pause: ['f', 'M6.5 4.5h4v15h-4zM13.5 4.5h4v15h-4z'],
  start: ['f', 'M5 5h2.6v14H5zM19.5 5v14L9 12z'], back: ['f', 'M16.5 5v14L6 12z'], forward: ['f', 'M7.5 5v14L18 12z'],
  repeat: ['s', 'M4 11V9a3 3 0 0 1 3-3h12M16 3l3 3-3 3M20 13v2a3 3 0 0 1-3 3H5M8 21l-3-3 3-3'], range: ['s', 'M8 4H5v16h3M16 4h3v16h-3M9 12h6'],
  undo: ['s', 'M4 9h10a5 5 0 0 1 0 10H9M8 5 4 9l4 4'], redo: ['s', 'M20 9H10a5 5 0 0 0 0 10h5M16 5l4 4-4 4'],
  copy: ['s', 'M9 9h11v11H9zM15 9V4H4v11h5'], split: ['s', 'M12 3v18M8 8 4 12l4 4M16 8l4 4-4 4'], trash: ['s', 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5'],
  text: ['s', 'M5 7V5h14v2M12 5v14M9 19h6'], shape: ['s', 'M4 11h9v9H4zM15.5 13a5 5 0 1 0-5-5'], image: ['s', 'M4 5h16v14H4zM4 16l5-5 5 5 2-2 4 4M15.5 9.5h.01'], music: ['s', 'M9 18V5l11-2v13M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM20 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z'],
  cover: ['s', 'M3 5h18v14H3zM10 5l-3 14M17 5l-3 14'], video: ['s', 'M3 5h18v14H3zM7 5v14M17 5v14M3 9.700h4M3 14.300h4M17 9.700h4M17 14.300h4'], sound: ['s', 'M4 9v6h4l5 4V5L8 9zM16.500 8.500a5 5 0 0 1 0 7M19 6a8.500 8.500 0 0 1 0 12'],
  lyrics: ['s', 'M4 6h16M4 11h10M4 16h13M4 21h7'], camera: ['s', 'M3 7h12v10H3zM15 11l6-4v10l-6-4'], code: ['s', 'M8 6l-6 6 6 6M16 6l6 6-6 6M14 4l-4 16'],
  eye: ['s', 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z'], hidden: ['s', 'M3 3l18 18M6 7c-2.600 1.900-4 5-4 5s4 7 10 7c1.800 0 3.400-.6 4.700-1.500M10 5.200A9 9 0 0 1 12 5c6 0 10 7 10 7s-.8 1.500-2.300 3.100'],
  lock: ['s', 'M5 11h14v9H5zM8 11V8a4 4 0 0 1 8 0v3'], open: ['s', 'M5 11h14v9H5zM8 11V8a4 4 0 0 1 7.500-2'], up: ['s', 'M12 19V5M6 11l6-6 6 6'], down: ['s', 'M12 5v14M6 13l6 6 6-6'],
  left: ['s', 'M4 6h16M4 12h10M4 18h13'], center: ['s', 'M4 6h16M7 12h10M5.500 18h13'], right: ['s', 'M4 6h16M10 12h10M7 18h13'],
  aleft: ['s', 'M4 3v18M8 7h12v3H8zM8 14h7v3H8z'], acenterX: ['s', 'M12 3v18M6 7h12v3H6zM8 14h8v3H8z'], aright: ['s', 'M20 3v18M4 7h12v3H4zM9 14h7v3H9z'],
  atop: ['s', 'M3 4h18M7 8v12h3V8zM14 8v7h3V8z'], acenterY: ['s', 'M3 12h18M7 6v12h3V6zM14 8v8h3V8z'], abottom: ['s', 'M3 20h18M7 4v12h3V4zM14 9v7h3V9z'],
  search: ['s', 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5 21 21'], pen: ['s', 'M4 20l3-9 7-5 4 4-5 7zM4 20l6-6M14 6l3-3 4 4-3 3'], draw: ['s', 'M3 17c3-9 6-11 7-8s-4 8-1 8 5-7 7-6-1 6 5 4'],
  folder: ['s', 'M3 5h7l2 3h9v11H3z'], number: ['s', 'M9 4 7 20M17 4l-2 16M4 9h16M4 15h16'], font: ['s', 'M3 19 9 5l6 14M5 14.500h8M21 19v-7M21 15.500a2.500 3 0 1 1-5 0 2.500 3 0 0 1 5 0z'],
  rect: ['s', 'M4 6h16v12H4z'], ellipse: ['s', 'M20.500 12a8.500 8.500 0 1 1-17 0 8.500 8.500 0 0 1 17 0z'], line: ['s', 'M4 19 20 5'], arrow: ['s', 'M3 12h17M14 6l6 6-6 6'],
  bubble: ['s', 'M4 5h16v11h-9l-4 4v-4H4z'], heart: ['s', 'M12 20 4.500 12.500a4.700 4.700 0 0 1 7.500-5.600 4.700 4.700 0 0 1 7.500 5.600z'], cross: ['s', 'M9 4h6v5h5v6h-5v5H9v-5H4V9h5z'],
  triangle: ['s', 'M12 4.500 21 19.500H3z'], star: ['s', 'M12 3.500l2.600 5.600 6.100.700-4.500 4.200 1.200 6L12 17l-5.400 3 1.200-6-4.500-4.200 6.100-.700z'], polygon: ['s', 'M7.500 4h9l4.500 8-4.500 8h-9L3 12z'],
  beat: ['s', 'M9 3h6l3.5 18h-13zM12 15l7-9M7 15h10'],
  magnet: ['s', 'M6 3v9a6 6 0 0 0 12 0V3h-4v9a2 2 0 0 1-4 0V3zM6 7h4M14 7h4'],
  multi: ['s', 'M4 4h10v10H4zM10 18v2h10V10h-2'], upload: ['s', 'M12 16V4M7 9l5-5 5 5M4 16v4h16v-4'], download: ['s', 'M12 4v12M7 11l5 5 5-5M4 16v4h16v-4'], library: ['s', 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z'], sliders: ['s', 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4'], time: ['s', 'M3 6h12M8 12h13M5 18h9'],
} as const
export type IconName = keyof typeof ICONS
export const isIcon = (n: string): n is IconName => Object.hasOwn(ICONS, n)
export const Icon = ({ name }: { name: IconName }) => {
  const [kind, d] = ICONS[name]
  return <svg className="ico" viewBox="0 0 24 24" aria-hidden="true"><path d={d} {...(kind === 'f' ? { fill: 'currentColor' } : { fill: 'none', stroke: 'currentColor', strokeWidth: 2 })} /></svg>
}
/** The GitHub mark. */
export const GitHubMark = () => <svg viewBox="0 0 16 16" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" /></svg>
