/** What the program can do, in plain words: the texts of the tips and the index of the search. No interface code here. */
export type Owner = 'text' | 'shape' | 'image' | 'video' | 'picture' | 'layer' | 'project' | 'camera'
export interface Setting { label: string; owner: Owner; section: string; help: string; /** Other words people look for, Korean ones too. */ words: string; /** The switch that has to be on before the field appears. */ needs?: string }

const list = (owner: Owner, section: string, rows: [string, string, string?, string?][]): Setting[] => rows.map(([label, help, words = '', needs]) => ({ label, owner, section, help, words, needs }))
export const SETTINGS: Setting[] = [
  ...list('text', 'Text', [
    ['Text', 'The words of this layer. Enter starts a new line.', 'words write edit content 글 글자 텍스트 내용 수정'],
    ['Font', 'The typeface. You can upload your own font files.', 'typeface upload ttf otf 폰트 글꼴 서체'],
    ['Size', 'Height of the letters. Fit fills the canvas.', 'big small bigger 크기 글자크기'],
    ['Weight', 'How thick the letters are.', 'bold thick thin light 굵기 두께 볼드'],
    ['Line height', 'Distance between the lines.', 'leading spacing 줄간격 행간'],
    ['Italic', 'Slanted letters.', 'oblique 기울임 이탤릭'],
    ['Accent words', 'Gives single words another color. Put *asterisks* around them.', 'highlight color word 강조 단어 색'],
    ['Accent color', 'Color of the words between *asterisks*.', 'highlight 강조색', 'Accent words'],
    ['Letters', 'Shows everything in capitals or small letters without changing what you typed.', 'uppercase lowercase caps 대문자 소문자'],
    ['Counting number', 'Replaces {n} in the text by a running number.', 'counter count up timer clock percent 숫자 카운터 카운트 타이머'],
    ['From', 'The number it starts with.', 'counter start 숫자 시작', 'Counting number'], ['To', 'The number it ends with.', 'counter end 숫자 끝', 'Counting number'],
    ['Count for (s)', 'How long the counting takes.', 'counter duration 숫자 시간', 'Counting number'], ['Count after (s)', 'Waits before the counting starts.', 'counter delay 숫자 지연', 'Counting number'],
    ['Decimals', 'Digits after the point.', 'counter 소수점', 'Counting number'], ['Format', 'How the number is written: 1,234, 1234 or as a clock.', 'counter clock comma 숫자 형식', 'Counting number'],
  ]),
  ...list('text', 'Single letters', [
    ['Letters one by one', 'Pick letters here or in the preview (E), then move, turn, size or color only those.', 'single each letter individual character 글자 하나 한글자 개별 낱자'],
    ['Shift X', 'Moves the picked letters sideways.', '글자 이동', 'Letters one by one'], ['Shift Y', 'Moves the picked letters up or down.', '글자 이동', 'Letters one by one'],
    ['Turn (°)', 'Turns the picked letters.', 'rotate 글자 회전', 'Letters one by one'], ['Letter scale', 'Size of the picked letters.', '글자 크기', 'Letters one by one'], ['Letter opacity', 'How solid the picked letters are.', '글자 투명도', 'Letters one by one'],
    ['Own color', 'Gives the picked letters their own color.', '글자 색', 'Letters one by one'], ['Letter color', 'Color of the picked letters.', '글자 색', 'Letters one by one'], ['Own font', 'Gives the picked letters their own font.', '글자 폰트', 'Letters one by one'],
  ]),
  ...list('text', 'Curve', [
    ['Follow', 'Bends the text along an arc, circle, wave or one of your drawings.', 'curved text path arc circle wave bend round 곡선 원형 텍스트 휘기 패스'],
    ['Bend (°)', 'How strongly the arc is bent. Negative bends it the other way.', 'arc 곡선 휘기', 'Follow'], ['Radius', 'Size of the circle the text runs on.', 'circle 반지름 원', 'Follow'], ['Inside, along the bottom', 'The text runs inside the circle.', 'circle 원 안쪽', 'Follow'],
    ['Wave height', 'How high the wave is.', '물결 높이', 'Follow'], ['Wave length', 'Distance from one wave to the next.', '물결 길이', 'Follow'],
    ['Along the curve', 'Slides the text along its line. Keyframe it to let the text run.', 'move path run 곡선 따라 이동', 'Follow'], ['Lift', 'Distance between the line and the text.', 'offset gap 곡선 간격 띄우기', 'Follow'],
  ]),
  ...list('text', 'Marker', [
    ['Kind', 'Draws a highlighter, box, underline, strike or circle with the text.', 'marker highlighter underline strike box label circle 형광펜 밑줄 취소선 상자 표시'],
    ['Marker color', 'Color of the marker.', 'highlighter 형광펜 색', 'Kind'], ['Height', 'Height of the marker, as a share of the letters.', 'marker 형광펜', 'Kind'], ['Thickness', 'Thickness of the marker line.', 'marker underline 밑줄 두께', 'Kind'],
    ['Padding', 'Space between the letters and the edge of the marker.', 'marker 여백', 'Kind'], ['Marker corners', 'Rounds the corners of the marker.', 'radius 모서리', 'Kind'],
    ['Draw for (s)', 'How long the marker takes to appear.', 'marker', 'Kind'], ['Draw after (s)', 'Waits before the marker is drawn.', 'marker', 'Kind'], ['Only the accent words', 'Marks only the words between *asterisks*.', 'marker 강조', 'Kind'],
  ]),
  ...list('shape', 'Shape', [
    ['Kind', 'Changes the shape into another one.', 'rectangle circle star polygon line arrow bubble heart 도형 사각형 원 별 화살표'], ['Width', 'Width in pixels.', 'size 너비 폭 크기'], ['Height', 'Height in pixels.', 'size 높이 크기'],
    ['Corner radius', 'Rounds the corners.', 'round 둥근 모서리'], ['Points', 'Number of tips or corners.', 'star polygon 꼭짓점 별'], ['Closed', 'Joins the last point to the first.', 'path drawing 닫기'],
    ['Edit points', 'Move, bend, add and remove points in the preview (E).', 'pen path vector node bezier 점 편집 패스'],
  ]),
  ...list('image', 'Image', [['Width', 'Width in pixels. The height follows.', 'size picture photo 사진 이미지 크기'], ['Height', 'Height in pixels. The width follows.', 'size picture photo 사진 이미지 크기']]),
  ...list('video', 'Video', [['Width', 'Width in pixels. The height follows.', 'size 영상 비디오 크기 너비'], ['Height', 'Height in pixels. The width follows.', 'size 영상 비디오 크기 높이']]),
  ...list('video', 'Cut and speed', [
    ['Speed', 'How fast the clip plays. Slower makes it longer, and what follows in the row moves along.', 'slow motion fast forward timelapse 배속 속도 슬로모션 빠르게 느리게'],
    ['From second', 'The second of the file where the clip begins. Its length stays.', 'trim slip in point 자르기 시작점'], ['Play backwards', 'Runs the clip from its end to its start, with its sound.', 'reverse rewind 거꾸로 역재생 되감기'],
    ['Cut at the playhead', 'Splits the clip, cuts off its start or end, or holds a picture.', 'split trim freeze frame still 자르기 나누기 정지화면 컷'],
    ['Into the next clip', 'A transition to the clip behind this one in the same row.', 'transition crossfade dissolve wipe 전환 장면전환 화면전환 크로스페이드'],
  ]),
  ...list('video', 'Sound', [
    ['Volume', 'How loud the clip is. 1 is as recorded, 2 is twice as loud. Keyframes are possible.', 'loud quiet audio gain 소리 음량 볼륨 크게 작게'], ['Muted', 'The clip is not heard.', 'mute silent audio 음소거 무음'],
    ['Fade in (s)', 'The sound gets louder during this time.', 'audio 소리 서서히 페이드인'], ['Fade out (s)', 'The sound gets quieter during this time.', 'audio 소리 서서히 페이드아웃'], ['Keep the pitch', 'Voices stay as high as they are at another speed.', 'speed voice chipmunk 음높이 피치 배속'],
  ]),
  ...list('picture', 'Picture', [
    ['Color look', 'Ready color corrections: vivid, film, warm, black and white and more.', 'filter grading lut preset 필터 색보정 색감 흑백'], ['Brightness', 'Lighter or darker. 1 is normal.', 'exposure 밝기 노출'], ['Contrast', 'Difference between light and dark. 1 is normal.', '대비 콘트라스트'],
    ['Saturation', 'Strength of the colors. 0 is black and white.', 'vibrance gray 채도 흑백'], ['Hue (°)', 'Turns all colors around the color wheel.', '색조'], ['Sepia', 'Brown like an old photo.', 'old vintage 세피아 빈티지'], ['Corner radius', 'Rounds the corners.', 'round 둥근 모서리'],
    ['Cut left (%)', 'Cuts off a part of the picture at the left.', 'crop 크롭 잘라내기'], ['Cut right (%)', 'Cuts off a part of the picture at the right.', 'crop 크롭 잘라내기'], ['Cut top (%)', 'Cuts off a part of the picture at the top.', 'crop 크롭 잘라내기'], ['Cut bottom (%)', 'Cuts off a part of the picture at the bottom.', 'crop 크롭 잘라내기'],
  ]),
  ...list('layer', 'Transform', [
    ['X', 'Place from left to right. 0 is the center.', 'position move horizontal 위치 이동 가로 좌우'], ['Y', 'Place from top to bottom. 0 is the center.', 'position move vertical 위치 이동 세로 상하'],
    ['Rotation (°)', 'Turns the layer.', 'rotate turn angle spin 회전 각도'], ['Scale', 'Size of the whole layer. 1 is normal.', 'size zoom bigger smaller 크기 확대 축소'],
    ['Opacity', 'How solid the layer is. 0 is invisible.', 'transparent alpha fade 투명도 불투명도'], ['Blur', 'Makes the layer soft.', 'focus soft 흐림 블러'],
    ['Depth', 'Distance from the camera. Farther layers move less.', 'z 3d parallax 깊이 거리 입체'], ['Slant (°)', 'Leans the layer sideways.', 'skew shear 기울이기 비스듬히'],
    ['Stretch X', 'Makes the layer wider or narrower.', 'squash width 늘리기 누르기 가로'], ['Stretch Y', 'Makes the layer taller or flatter.', 'squash height 늘리기 누르기 세로'],
    ['Ignore the camera', 'The layer stays in place while the camera moves.', 'pin fixed logo static 고정 카메라'],
  ]),
  ...list('text', 'Transform', [['Letter spacing', 'Distance between the letters.', 'tracking kerning 자간 글자간격']]),
  ...list('layer', 'Timing', [['Start (s)', 'When the layer appears.', 'begin time 시작 시간'], ['End (s)', 'When the layer disappears.', 'length duration time 끝 시간 길이']]),
  ...(['In', 'Out'] as const).flatMap((s) => list('layer', s, [
    ['Motion', s === 'In' ? 'How the layer appears.' : 'How the layer disappears.', s === 'In' ? 'entrance appear intro animation 등장 나타나기 애니메이션' : 'exit disappear leave animation 퇴장 사라지기 애니메이션'],
    ['Time per unit (s)', 'How long one letter, word or line takes. Smaller is faster.', 'speed duration fast slow 속도 시간', 'Motion'], ['Delay between (s)', 'Time from one letter to the next.', 'stagger one by one 간격 순서대로 한글자씩', 'Motion'],
    ['Move by', 'Moves letters, words, lines or the whole layer.', 'letter word line unit 글자 단어 줄 단위', 'Motion'], ['Order', 'Which letter goes first.', 'random reverse center 순서 랜덤', 'Motion'],
    [s === 'In' ? 'Start after (s)' : 'End before (s)', s === 'In' ? 'Waits before the motion starts.' : 'Finishes the motion earlier.', 'delay wait 지연 대기', 'Motion'],
    ['Strength', 'How far the motion goes. 1 is normal, 0 is off.', 'amount intensity 세기 강도', 'Motion'], ['Easing', 'Speeds up, slows down, bounces or swings. The curve shows it.', 'ease curve bounce spring overshoot elastic bezier 이징 가속 감속 바운스 탄성', 'Motion'],
  ])),
  ...list('layer', 'In', [
    ['Shift X', 'Comes from the side by this distance. Custom motion.', '', 'Motion'], ['Shift Y', 'Comes from above or below by this distance. Custom motion.', '', 'Motion'], ['Scale', 'Size at the start. Custom motion.', '', 'Motion'], ['Rotation (°)', 'Turn at the start. Custom motion.', '', 'Motion'],
    ['Opacity', 'Opacity at the start. Custom motion.', '', 'Motion'], ['Blur', 'Blur at the start. Custom motion.', '', 'Motion'], ['Hide outside the line', 'Letters appear from behind an edge. Custom motion.', 'mask 가리기', 'Motion'],
  ]),
  ...list('layer', 'Loop', [
    ['Motion', 'Keeps moving as long as the layer is visible.', 'repeat idle continuous animation 반복 계속'], ['Speed', 'Rounds per second.', 'fast slow frequency 속도 빠르게 느리게', 'Motion'], ['Amount', 'How strong the motion is.', 'strength 세기 강도', 'Motion'],
    ['Sung color', 'Color of the words that were already sung.', 'karaoke 노래방 가사 색', 'Motion'], ['Move by', 'Moves letters, words, lines or the whole layer.', 'unit 단위', 'Motion'], ['Offset per unit', 'Each letter is this far behind the one before.', 'wave stagger 간격', 'Motion'],
  ]),
  ...list('layer', 'More motions', [['Add a motion on top', 'Puts any number of motions on top of each other. Shift+click on a preset does the same.', 'stack combine several layered 겹치기 여러 모션 추가']]),
  ...list('layer', 'Fill and outline', [
    ['Fill', 'One color, a gradient or nothing.', 'color solid gradient none 채우기 색'], ['Fill color', 'Color of the letters or the shape.', 'text color 색 글자색 색상'], ['Gradient', 'Straight, from the center or around the center.', 'linear radial conic 그라디언트 그라데이션', 'Fill'],
    ['Second color', 'Color at the end of the gradient.', '그라데이션', 'Fill'], ['Last color', 'Color at the end of the gradient.', '그라데이션', 'Fill'], ['Place', 'Where this color stands in the gradient, from 0 to 1.', '그라데이션 위치', 'Fill'], ['Angle (°)', 'Direction of the gradient.', '그라데이션 각도', 'Fill'],
    ['Outline width', 'Thickness of the line around the letters. 0 is off.', 'stroke border 외곽선 테두리 두께'], ['Outline color', 'Color of the line around the letters.', 'stroke border 외곽선 테두리 색'],
    ['Color blend', 'Mixes the layer with the color in Blend to. Keyframe it to change color over time.', 'tint change color 색 변화 바꾸기'], ['Blend to', 'The color that Color blend mixes in.', 'tint 색 변화'],
  ]),
  ...list('shape', 'Fill and outline', [
    ['Line start', 'Hides the outline up to this point.', 'trim 선 그리기', 'Outline width'], ['Line end', 'Hides the outline after this point. Keyframe it from 0 to 1 to draw the line.', 'trim draw 선 그리기', 'Outline width'], ['Line shift', 'Moves the visible part around the shape.', 'trim', 'Outline width'],
    ['Round ends', 'Rounds the ends of the lines.', 'cap 둥근 선', 'Outline width'], ['Dash', 'Length of the dashes. 0 is a full line.', 'dashed dotted 점선', 'Outline width'], ['Gap', 'Space between the dashes.', 'dashed 점선 간격', 'Dash'], ['Dash speed', 'Lets the dashes run.', 'march 점선 움직임', 'Dash'],
    ['Draw the line', 'Lets the outline draw itself, with two keyframes.', 'trim path handwriting signature 선 그려지기', 'Outline width'],
  ]),
  ...list('layer', 'Effects', [
    ['Effect strength', 'Turns all effects of the layer up or down. Keyframe it to let them grow.', '효과 세기'],
    ['3D depth', 'Solid sides behind the letters.', 'extrude block long shadow 입체 두께'], ['Depth color', 'Color of the sides.', '입체 색', '3D depth'], ['Depth length', 'How far the sides reach.', '입체 길이', '3D depth'], ['Depth angle (°)', 'Direction of the sides.', '입체 각도', '3D depth'],
    ['Color split', 'Two colors slip out at the sides.', 'glitch rgb chromatic aberration 글리치 색 분리'], ['Split width', 'Distance of the two colors.', 'glitch', 'Color split'], ['Split angle (°)', 'Direction of the split.', 'glitch', 'Color split'], ['Left color', 'First color of the split.', 'glitch', 'Color split'], ['Right color', 'Second color of the split.', 'glitch', 'Color split'], ['Jumps', 'Lets the split jump at random.', 'jitter glitch', 'Color split'],
    ['Copies', 'Repeats the layer several times.', 'echo trail repeat duplicate radial 복사 잔상 반복 메아리'], ['Count', 'Number of copies.', '복사 개수', 'Copies'], ['Each later by (s)', 'Every copy moves this much later.', 'echo delay 잔상', 'Copies'], ['Copy shift X', 'Sideways step from copy to copy.', '', 'Copies'], ['Copy shift Y', 'Step up or down from copy to copy.', '', 'Copies'],
    ['Copy turn (°)', 'Turn from copy to copy.', '', 'Copies'], ['Distance to center', 'Puts the copies on a circle.', 'radial 원형', 'Copies'], ['Copy scale', 'Size step from copy to copy.', '', 'Copies'], ['Copy fade', 'Each copy is this much fainter.', '', 'Copies'], ['Only outlines', 'Draws the copies without fill.', '외곽선', 'Copies'], ['Change color', 'Lets the copies run into another color.', '색', 'Copies'],
    ['Stop motion (steps/s)', 'Moves in visible steps. 0 is smooth.', 'choppy frame rate 스톱모션 끊기는'],
  ]),
  ...list('layer', 'Shadow, blend and mask', [
    ['Shadow or glow', 'A soft shadow, or a glow with a bright color.', 'drop shadow neon light 그림자 빛 네온 글로우 발광'], ['Color', 'Color of the shadow or glow.', '그림자 색', 'Shadow or glow'], ['Softness', 'How soft the shadow is.', 'blur 그림자 흐림', 'Shadow or glow'], ['Shift X', 'Moves the shadow sideways.', '그림자 위치', 'Shadow or glow'], ['Shift Y', 'Moves the shadow up or down.', '그림자 위치', 'Shadow or glow'],
    ['Blend', 'How the layer mixes with what is behind it.', 'mode multiply screen overlay 혼합 블렌드 모드'], ['Show only inside', 'Shows this layer only inside another one, for example a picture inside letters.', 'mask clip matte cut out picture in text 마스크 글자 안에 사진'], ['Outside instead', 'Shows the layer only outside the mask.', 'invert mask 마스크 반전', 'Show only inside'],
  ]),
  ...list('project', 'Canvas', [
    ['Format', 'Size of the video: wide, upright, square.', 'resolution aspect ratio vertical shorts reels 16:9 9:16 크기 비율 세로 쇼츠 릴스 해상도'], ['Width', 'Width of the video in pixels.', 'resolution size 너비 크기'], ['Height', 'Height of the video in pixels.', 'resolution size 높이 크기'],
    ['Frames per second', 'More frames look smoother.', 'fps frame rate 프레임'], ['Duration (s)', 'Length of the whole video.', 'length time 길이 시간'],
  ]),
  ...list('project', 'Background', [
    ['Color', 'Color of the background.', 'background 배경 색 배경색'], ['Background type', 'One color, a gradient, or none for a transparent video.', 'transparent alpha gradient 배경 투명 그라데이션'], ['Moving pattern', 'Dots, grid, stripes, rays or soft lights behind everything.', 'background texture animated 배경 무늬 패턴'],
    ['Pattern color', 'Color of the pattern.', '배경 무늬 색', 'Moving pattern'], ['Pattern opacity', 'How visible the pattern is.', '배경 무늬 투명도', 'Moving pattern'], ['Pattern size', 'Distance between the parts of the pattern.', '배경 무늬 크기', 'Moving pattern'], ['Pattern speed', 'How fast the pattern moves. 0 stands still.', '배경 무늬 속도', 'Moving pattern'], ['Pattern angle (°)', 'Direction in which the pattern moves.', '배경 무늬 방향', 'Moving pattern'],
  ]),
  ...list('project', 'Finish', [['Film grain', 'Fine noise over the whole video.', 'noise texture 노이즈 필름'], ['Dark corners', 'Darkens the edges of the video.', 'vignette 비네트 어두운'], ['Scan lines', 'Lines of an old screen.', 'crt tv retro 주사선 레트로']]),
  ...list('project', 'Music', [
    ['Add music', 'Puts a sound file under the video.', 'audio song mp3 sound 음악 노래 소리 오디오'], ['Starts at (s)', 'When the music starts in the video.', 'audio 음악 시작', 'Add music'], ['Skip intro (s)', 'Leaves out the beginning of the music.', 'trim audio 음악 자르기', 'Add music'], ['Volume', 'How loud the music is.', 'loud audio 음량 볼륨', 'Add music'], ['Fade out (s)', 'Lets the music get quiet at the end.', 'audio 음악 페이드', 'Add music'],
  ]),
  ...list('project', 'Beat', [
    ['BPM', 'Beats per minute, in quarter notes.', 'tempo speed 박자 템포 비피엠', 'Set the beat'], ['Beats in a bar', 'The upper number of the time signature.', 'time signature meter 박자', 'Set the beat'], ['Beat is a', 'The lower number of the time signature.', 'time signature meter 박자', 'Set the beat'], ['Starts at bar', 'The bar in which this part of the beat starts.', '마디', 'Set the beat'], ['First beat (s)', 'The second of the first beat in the music.', 'offset 첫 박', 'Set the beat'],
    ['Snap to', 'How fine the grid is that everything snaps to.', 'grid quantize 스냅', 'Set the beat'], ['Swing', 'Delays every second step.', 'shuffle groove 스윙', 'Set the beat'], ['Rhythm', 'Snaps only to certain steps, such as the backbeat.', 'pattern 리듬', 'Set the beat'], ['Hits, evenly spread', 'Spreads this many hits over a bar.', 'euclidean 리듬', 'Set the beat'], ['Snap to the beat', 'Layers and keyframes jump to the beat when you move them.', 'magnet 스냅 박자', 'Set the beat'],
  ]),
  ...list('camera', 'Position', [
    ['X', 'Moves the camera sideways.', 'pan 카메라 이동'], ['Y', 'Moves the camera up or down.', 'pan 카메라 이동'], ['Zoom', 'How close the camera is. 1 shows the whole canvas.', 'closer 카메라 확대 줌'], ['Rotation (°)', 'Tilts the camera.', 'roll 카메라 회전'], ['Forward', 'Drives the camera into the scene, past layers with depth.', 'dolly 카메라 전진'], ['Shake', 'Shakes the camera like a hand would.', 'handheld earthquake 카메라 흔들림'],
  ]),
  ...list('camera', 'Quick moves', [['Quick camera moves', 'Push in, pull out, drift, tilt, punch on beats, shake.', 'zoom pan animation 카메라 움직임']]),
  ...list('camera', 'Fly through layers', [
    ['Visit', 'Which layers the camera flies to, one after another.', 'flight fly 카메라 비행'], ['Arrange', 'How the layers are placed for the flight.', 'layout 배치'], ['Travel time (s)', 'How long the camera takes from one layer to the next.', 'speed 카메라 속도'], ['Size in frame', 'How much of the picture each layer fills.', 'zoom'], ['End on everything', 'The flight ends with a view of all layers.', 'overview'], ['Layers stay visible', 'Layers stay after the camera has left them.', ''],
  ]),
  ...list('camera', 'Lens', [['Depth blur', 'Blurs layers that are out of focus.', 'depth of field bokeh 심도 아웃포커스'], ['Focus depth', 'The depth that is sharp.', '초점']]),
]

/** Tips of fields that belong to a tool rather than to the project. */
const OTHER: Record<string, string> = { Easing: 'Speeds up, slows down, bounces or swings. The curve shows it.' }
const byKey = new Map(SETTINGS.map((s) => [`${s.section}|${s.label}`, s.help])), byLabel = new Map<string, string>()
for (const s of SETTINGS) if (!byLabel.has(s.label)) byLabel.set(s.label, s.help)
/** Explains a field. The section decides between fields of the same name. */
export const helpOf = (label: string, section: string) => byKey.get(`${section}|${label}`) ?? OTHER[label] ?? (/^Color \d+$/.test(label) ? 'A color in the middle of the gradient.' : section === 'Out' ? byKey.get(`In|${label}`)?.replace('Comes from', 'Leaves to').replace('at the start', 'at the end').replace('appear from behind', 'vanish behind') : undefined) ?? byLabel.get(label)

export type Group = 'all' | 'content' | 'place' | 'motion' | 'look'
export const GROUPS: [Group, string, string][] = [['all', 'All', 'Every setting of the layer'], ['content', 'Content', 'Words, font, single letters, curve, marker, shape'], ['place', 'Place', 'Position, size, rotation, timing'], ['motion', 'Motion', 'How it appears, moves and leaves'], ['look', 'Look', 'Colors, outline, effects, shadow, mask']]
const PARTS: Record<string, Group> = { Text: 'content', 'Single letters': 'content', Curve: 'content', Marker: 'content', Shape: 'content', Image: 'content', Video: 'content', 'Cut and speed': 'content', Sound: 'content', Picture: 'look', Transform: 'place', Timing: 'place', In: 'motion', Loop: 'motion', Out: 'motion', 'More motions': 'motion', Code: 'motion', 'Fill and outline': 'look', Effects: 'look', 'Shadow, blend and mask': 'look' }
export const groupOf = (section: string): Group | undefined => PARTS[section]

/** Other words for presets, effects and commands, by name. */
export const WORDS: Record<string, string> = {
  Fade: 'appear 페이드 서서히', Typewriter: 'typing type 타자기 타이핑', 'Mask rise': 'reveal up 올라오기', 'Mask fall': 'reveal down 내려오기', 'Slide up': '위로', 'Slide left': '왼쪽', 'Slide right': '오른쪽', Pop: 'scale bounce 팝 튀어나오기', Elastic: 'spring bounce 탄성', Drop: 'fall bounce 떨어지기', Slam: 'impact hit 쾅 강하게', Focus: 'blur 흐림 초점', Flip: 'turn 뒤집기', Door: '문', Spin: 'rotate 회전', 'Swing in': '흔들', Scatter: 'random fly explode 흩어지기', Spread: 'tracking 벌어지기', Unfold: 'gather 모이기 펼치기', Stretch: '늘어나기', Decode: 'scramble random letters hacker 암호 해독', Glitch: '글리치', Zipper: '지퍼', 'Roll in': '굴러오기', 'Lean in': 'skew', 'Squash in': 'jelly 찌그러', Vortex: 'spiral 소용돌이', Surf: 'wave 파도', 'Neon flicker': 'light 네온 깜빡', 'Zoom through': '확대', Wipe: 'reveal 닦아내기', 'Draw outline': 'line write 선 그리기',
  Wave: '물결 파도', Float: 'hover 둥둥', Pulse: 'beat scale 맥박', Beat: 'music 박자', Shake: 'tremble 흔들림 떨림', Boil: 'hand drawn wiggle 손그림', Sway: '흔들', Turn: 'rotate 회전', Jump: 'bounce hop 점프 튀기', Jelly: 'squash 젤리', Breathe: '숨쉬기', Ripple: '잔물결', Heartbeat: '심장', Pendulum: 'swing 진자', 'Slot roll': 'slot machine 슬롯', Twitch: 'glitch', Flicker: '깜빡', Blink: 'flash 깜빡임', Rainbow: 'colors hue 무지개', Karaoke: 'lyrics sing 노래방 가사',
  '3D block': 'depth extrude 입체', 'Long shadow': 'flat 긴 그림자', 'Color split': 'rgb glitch 색 분리', 'Glitch split': 'rgb 글리치', 'Echo trail': 'copies ghost 잔상', 'Outline stack': 'copies 외곽선', Radial: 'copies circle 원형', Neon: 'glow light 네온 빛', 'Soft shadow': 'drop shadow 그림자', Sticker: 'border outline 스티커 테두리', 'Stop motion': 'choppy 스톱모션',
  'Color wipe transition': 'scene cover panel 장면 전환 화면 전환', 'Stripes transition': 'scene blinds 장면 전환 줄무늬', 'Growing circle transition': 'scene iris 장면 전환 원', 'Flash transition': 'scene white 장면 전환 번쩍', 'Add video': 'clip movie film footage 영상 비디오 동영상 추가 불러오기', 'Add sound': 'audio effect voice sfx 소리 효과음 음성 추가', 'Split at the playhead': 'cut razor 자르기 나누기 컷', 'Cut off the start': 'trim 앞 자르기', 'Cut off the end': 'trim 뒤 자르기', 'Delete and close the gap': 'ripple delete 삭제 당기기 공백 제거', 'Close all gaps': 'ripple 공백 제거 붙이기', 'Freeze the picture': 'still hold frame 정지화면 멈춤', 'Play backwards': 'reverse 역재생 거꾸로', 'Fill the canvas': 'cover crop 화면 채우기', 'Fit into the canvas': 'contain 화면 맞추기', 'Detach the sound': 'audio separate extract 소리 분리', Mute: 'silent 음소거',
  New: 'blank empty 새로 만들기', Open: 'load file 열기 불러오기', Save: 'file 저장', 'Save as': '다른 이름으로 저장', Library: 'projects folder 라이브러리', Export: 'render video mp4 gif png webm download 내보내기 영상 저장 렌더링', Undo: 'back 되돌리기 실행취소', Redo: '다시 실행', Copy: '복사', Paste: '붙여넣기', Duplicate: '복제', 'Split at playhead': 'cut 자르기 나누기', Delete: 'remove 삭제 지우기', 'Select all': '전체 선택', 'Copy style': '스타일 복사', 'Paste style': '스타일 붙여넣기', 'Save style': '스타일 저장', 'Edit letters or points': 'single letter node 글자 편집 점 편집', 'Edit code': 'script program 코드',
  'Split into words': '단어 나누기', 'Split into lines': '줄 나누기', 'Split into letters': '글자 나누기', 'Play one after another': 'sequence 순서대로 차례로', 'Move up': 'front layer order 앞으로 순서', 'Move down': 'back layer order 뒤로 순서', Text: 'words title 글자 텍스트 추가', 'Connect an AI': 'mcp claude artificial intelligence assistant chatbot 인공지능 연결 lyrics listen music 가사 음악 듣기', Pen: 'draw path vector 펜 그리기', Freehand: 'draw brush sketch 자유 그리기 손그림', Image: 'picture photo png jpg 사진 이미지', 'Font files': 'upload 폰트 업로드', Rectangle: 'square box 사각형', Ellipse: 'circle oval 원', Star: '별', Heart: '하트', Line: '선', Arrow: '화살표',
  'Select the camera': '카메라', 'Show the selection here': 'focus frame zoom 카메라 맞추기', 'Whole scene': 'overview 전체 보기', 'Add music': 'audio song mp3 음악 노래', Lyrics: 'lrc srt subtitles captions 가사 자막', 'Set the beat': 'bpm tempo 박자 비트', 'Change the beat here': 'bpm tempo 변박', 'Detect beats': 'markers 박자 찾기 비트 감지', 'Set marker': '마커 표시', 'Quick help': 'shortcuts keys 도움말 단축키', 'Counting number': 'counter timer 숫자 카운터',
  'Lyric video': 'karaoke 가사', 'Lower third': 'name subtitle 자막 이름', 'Logo intro': '로고', 'Bold title': '제목', 'Camera flight': '카메라',
}
export const TOPICS: [string, string, string][] = [
  ['start', 'Quick start', 'begin first tutorial 시작 처음'], ['find', 'Finding things', 'search tips where 찾기 검색'], ['screen', 'The screen', 'interface panels 화면'], ['menus', 'Right-click menus', 'context 우클릭'], ['layers', 'Layers', '레이어'], ['text', 'Text and fonts', '폰트 텍스트'], ['letters', 'Single letters', '글자'], ['drawing', 'Drawing', 'pen 그리기 펜'], ['presets', 'Presets', '프리셋'], ['effects', 'Effects', '효과'], ['numbers', 'Counting numbers', '숫자'], ['masks', 'Masks', '마스크'], ['background', 'Background and finish', '배경'],
  ['video', 'Video editing', 'cut trim speed sound clip footage movie 영상 비디오 편집 자르기 배속'], ['keyframes', 'Keyframes', 'animate change over time 키프레임'], ['easing', 'Easing', 'bounce curve 이징'], ['stretch', 'Squash and stretch', '늘리기'], ['code', 'Motion code', '코드'], ['reference', 'Code reference', 'functions 코드 함수'], ['workspace', 'Workspace', 'keep reuse 워크스페이스'], ['curve', 'Curved text', '곡선'], ['camera', 'Camera', '카메라'], ['beat', 'Beat', 'bpm 박자'], ['music', 'Music and lyrics', '음악 가사'], ['export', 'Saving and export', '내보내기 저장'], ['desktop', 'Desktop program', 'install 데스크톱 설치'], ['library', 'Library (desktop program)', '라이브러리'], ['ai', 'Working with an AI (desktop program)', 'mcp claude 인공지능'], ['devices', 'Phones and tablets', 'mobile touch 휴대폰'], ['keys', 'All shortcuts', 'keyboard 단축키'], ['problems', 'If something is wrong', 'error broken 오류 문제'],
]

const fold = (s: string) => s.normalize('NFC').toLowerCase()
/** How well something fits what was typed. 0 is no match. Every typed word has to occur. */
export function score(query: string, name: string, words = '', more = ''): number {
  const q = fold(query).trim(), n = fold(name), w = ' ' + fold(words), m = fold(more)
  if (!q) return 0
  if (n === q) return 100
  // One word of the list that is exactly what was typed counts nearly as much as the name.
  if (n.startsWith(q)) return 80 - Math.min(9, (n.length - q.length) / 4)
  let sum = 0
  const parts = q.split(/\s+/)
  for (const p of parts) {
    const v = n.startsWith(p) || n.includes(' ' + p) ? 60 : (w + ' ').includes(` ${p} `) ? 50 : w.includes(' ' + p) ? 40 : n.includes(p) ? 35 : p.length > 1 && w.includes(p) ? 25 : p.length > 2 && m.includes(p) ? 12 : 0
    if (!v) return 0
    sum += v
  }
  return sum / parts.length
}
