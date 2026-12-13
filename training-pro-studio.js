import {compilePressing, samplePressing} from './training-pro-engine.js?v=20261201-pursuit-v2';

import {pitchGridStep,projectPoint,unproject,canAlign,snapFieldPoint,receiveProgress,sampleRoute as pointAlongRoute} from './training-pro-field.js?v=20261201-field-v1';

import {pitchSettings,pitchGuides,pitchCamera,measuredArea,layouts,formats,surfaces,crops} from './training-pro-pitch.js?v=20261203-pitch-v1';

const table = 'vu_training_pro_sessions';
const trainingTypes = ['ATTIVAZIONE','COORDINAZIONE E AGILITÀ','TECNICA INDIVIDUALE','POSSESSO PALLA','TATTICA','SITUAZIONALE','FINALIZZAZIONE','PARTITE A TEMA','PREPARAZIONE ATLETICA','PORTIERI'];
const legacyCategory = '__legacy__';

function trainingCategory(name) {
  const label = name?.trim().replace(/\s+/g,' ') ?? '';
  return /^(?:20\d{2}\b.*|under\s*\d+.*|juniores.*)$/i.test(label) ? '' : label;
}

function categoryKey(name) {
  const label = trainingCategory(name);
  return label ? 'category:' + label.toLocaleLowerCase('it') : legacyCategory;
}

const equipment = {
  player: 'Giocatore', coach: 'Mister', opponent: 'Avversario', ball: 'Pallone',
  disc: 'Cinesino', cone: 'Cono', hurdle: 'Ostacolo', hoop: 'Cerchio', ladder: 'Scaletta',
  goal: 'Porticina', pole: 'Paletto', run: 'Corsa', pass: 'Passaggio', dribble: 'Guida palla', shot: 'Tiro', zone: 'Area'
};
const discColors = {
  pink:['Rosa','#ff50a2'], red:['Rosso','#ff394f'], blue:['Blu','#449aff'],
  yellow:['Giallo','#ffe04d'], orange:['Arancione','#ff9c3c'],
  green:['Verde','#90f35a'], white:['Bianco','#f8f8fb']
};
const zoneColors = {blue:discColors.blue,red:discColors.red};
const zoneShapes = {free:'Quattro cinesini',square:'Quadrato',rectangle:'Rettangolo',diamond:'Rombo'};
const isDisc = object => object?.type === 'disc';
const hasMarkerColor = object => isDisc(object) || object?.type === 'hoop';
const ladderRungs = object => Number.isInteger(object?.rungs) ? Math.min(13,Math.max(3,object.rungs)) : 5;
const ladderHalf = object => ladderRungs(object)-1;
const isZone = object => object?.type === 'zone';
const isGoalMarker = object => ['goal','cone','disc','pole'].includes(object?.type);
const progressionNames = ['Tiro iniziale','1 contro 1','2 contro 1','2 contro 2'];
const colorKey = (palette,key,fallback) => Object.hasOwn(palette,key) ? key : fallback;
const colorOptions = palette => Object.entries(palette).map(([key,[label]]) =>
  `<option value="${key}">${label}</option>`).join('');

const bibs = {
  red:['Rossa','#f14967'], blue:['Azzurra','#61c9ff'], yellow:['Gialla','#fce34c'],
  green:['Verde','#83ed62'], orange:['Arancione','#ff9b48'], purple:['Viola','#c294ff'],
  white:['Bianca','#f8f8fb'], none:['Senza casacca',null]
};
const isPlayer = object => ['player','coach','opponent'].includes(object?.type);
const playerLabel = player => player?.type === 'coach' ? 'M' : player?.number;
const movements = {
  auto:['Automatico · riconosci attrezzi',2,0],
  run:['Corsa',2,0], low:['Skip basso',3,3], medium:['Skip medio',2.7,6],
  high:['Skip alto',2.4,10], jumps:['Salti a piedi pari',1.6,12],
  hops:['Saltelli alternati',2.8,5], lateral:['Skip laterale',2.8,6], slalom:['Slalom automatico',2.5,2], lateralHurdles:['Skip laterale sulle aste',3,8]
};
const defaultBib = type => type === 'opponent' ? 'blue' : type === 'coach' ? 'yellow' : 'red';
const playerBib = object => Object.hasOwn(bibs,object?.bib ?? '') ? object.bib : defaultBib(object?.type);
const runSpeeds = new Map([[0.65,'Lenta'],[1,'Normale'],[1.5,'Veloce'],[2,'Scatto']]);
const pressureSpeeds = new Map([[0.65,'Lenta'],[1,'Normale'],[1.5,'Veloce']]);
const isPressing = object => isPlayer(object) && pressureSpeeds.has(object.pressureSpeed);
const passSpeeds = new Map([[0.65,'Lento'],[1,'Normale'],[1.5,'Veloce'],[2,'Molto veloce']]);
const arrowSpeed = (arrow,speeds) => speeds.has(arrow?.speed) ? arrow.speed : 1;
const heights = [15, 23, 30, 40, 50, 60];
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character =>
  ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[character]);

export function canUseTraining(profile) {
  return profile?.id === '8cabd9a2-8f72-4c0c-8853-5f923836f3f0'
    && profile.active && profile.role === 'coach' && profile.username === 'misterigea';
}

function newExercise() {
  return {title: '', minutes: 10, notes: '', objects: [], pitchLines:'match'};
}

function newSession() {
  const date = new Intl.DateTimeFormat('sv-SE', {timeZone: 'Europe/Rome'}).format(new Date());
  return {id: crypto.randomUUID(), title: '', training_date: date, category: '', exercises: [newExercise()]};
}

const icons = {
  field:'M3 4h18v16H3zM12 4v16M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  grid:'M3 3h18v18H3zM9 3v18M15 3v18M3 9h18M3 15h18',
  archive:'M3 5h18v4H3zM5 9v11h14V9m-9 4h4',
  new:'M12 5v14M5 12h14', save:'M4 3h13l3 3v15H4zM8 3v5h8V3M8 21v-8h8v8',
  pdf:'M13 3H5v18h14V9l-6-6zm0 0v6h6m-7 2v6m-3-3 3 3 3-3',
  copy:'M8 8h12v12H8zM16 8V4H4v12h4', trash:'M4 6h16M9 6V3h6v3m3 0-1 15H7L6 6m4 4v7m4-7v7',
  select:'M4 3l15 10-7 1-3 7z', pan:'M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3m12-6 3 3-3 3',
  player:'M12 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM5 21v-3a7 7 0 0 1 14 0v3', opponent:'M12 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM5 21v-3a7 7 0 0 1 14 0v3',
  ball:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 5 4 3-2 5h-4l-2-5 4-3zm0 0V3m8 6-4 2m-2 5 3 4m-7-4-3 4m1-9L4 9',
  zone:'M12 3 22 12 12 21 2 12z', disc:'M3 17h18l-4-7H7zM10 10h4', cone:'M3 20h18M7 20l4-16h2l4 16M9 12h6',
  hoop:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
  group:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  row:'M3 12h18M5 10v4m7-4v4m7-4v4', column:'M12 3v18M10 5h4m-4 7h4m-4 7h4',
  hurdle:'M4 20V7h16v13M2 20h5m10 0h5', ladder:'M7 3v18M17 3v18M7 5h10M7 10h10M7 15h10M7 20h10',
  goal:'M3 19V6h18v13M3 9h18M7 9v10m5-10v10m5-10v10M3 14h18',
  pole:'M12 3v17M6 21h12', run:'M3 18 17 6m-7 0h7v7', pass:'M4 18l2-2m3-3 2-2m3-3 3-3m-7 0h7v7',
  pressing:'M12 2v4m0 12v4M2 12h4m12 0h4M12 6a6 6 0 1 0 0 12 6 6 0 0 0 0-12z',
  dribble:'M3 19c10 0 1-14 13-14m-4-3h5v5M19 18a3 3 0 1 0 0 .1', shot:'M3 18 19 4m-7 0h7v7M3 10l4-3M9 21l4-3',
  left:'M4 5v6h6M4 11a8 8 0 1 1 3 7', right:'M20 5v6h-6m6 0a8 8 0 1 0-3 7',
  minus:'M5 12h14', fit:'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5',
  cube:'M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9',
  clock:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 4v5l3 2',
  video:'M3 6h13v12H3zM16 10l5-3v10l-5-3z',
  play:'M8 4l12 8-12 8z', stop:'M6 6h12v12H6z',
  more:'M5 12h.01m6.99 0h.01m6.99 0h.01'
};
const icon = name => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[name]}"/></svg>`;
const iconButton = (action, label, image, attributes = '') =>
  `<button type="button" class="vut-icon" data-action="${action}" aria-label="${label}" title="${label}" ${attributes}>${icon(image)}</button>`;

const styles = `
<style>
.vut {--line:#323037;--panel:#18191e;--muted:#aaaab7;--accent:#ff566f;color:#f8f7fa;margin:14px 0;min-width:0}
.vut * {box-sizing:border-box}
.vut [hidden] {display:none!important}
.vut h1,.vut h2 {margin:0;letter-spacing:-.035em}
.vut h1 {font-size:clamp(23px,5vw,33px);line-height:1.1}
.vut h2 {font-size:17px}
.vut svg {width:20px;height:20px;flex:none}
.vut-card {background:var(--panel);border:1px solid var(--line);border-radius:15px;padding:clamp(11px,2.4vw,18px);margin-bottom:10px;min-width:0}
.vut-head,.vut-between,.vut-row {display:flex;gap:8px;align-items:center}
.vut-head,.vut-between {justify-content:space-between}
.vut-row {flex-wrap:wrap}
.vut-brand {display:flex;align-items:center;gap:10px;min-width:0}
.vut-brand>span {display:grid;place-items:center;width:42px;height:42px;background:#3e2029;color:var(--accent);border-radius:11px;flex:none}
.vut-brand svg {width:24px;height:24px}
.vut button,.vut input,.vut select,.vut textarea,.vut summary {font:inherit;color:inherit;background:#222329;border:1px solid var(--line);border-radius:9px;min-width:0;max-width:100%}
.vut button,.vut summary {cursor:pointer;min-height:42px;padding:7px 11px;display:inline-flex;align-items:center;justify-content:center;gap:6px;font-size:13px;font-weight:650;line-height:1.15}
.vut button:focus-visible,.vut summary:focus-visible,.vut input:focus-visible,.vut select:focus-visible,.vut textarea:focus-visible {outline:2px solid var(--accent);outline-offset:2px}
.vut button[aria-pressed=true] {background:#40222c;border-color:#b7455b;color:#ffdbe2}
.vut button[data-action=save] {background:#bc2441;border-color:#ed5a71;color:#fff}
.vut button:disabled {opacity:.42;cursor:default}
.vut button.vut-icon,.vut summary.vut-icon {width:42px;padding:0;flex:none}
.vut-heading-actions {display:flex;align-items:center;gap:6px;flex:none}
.vut-menu {position:relative}
.vut-menu summary::-webkit-details-marker {display:none}
.vut-menu>div {position:absolute;right:0;top:calc(100% + 6px);z-index:5;background:#1e1e25;border:1px solid #47434c;border-radius:10px;padding:5px;display:grid;min-width:170px;box-shadow:0 12px 25px #0008}
.vut-menu button {justify-content:flex-start;background:none;border-color:transparent;white-space:nowrap}
.vut label {display:grid;gap:4px;font-size:12px;font-weight:650;color:#ccccd6;min-width:0}
.vut input,.vut select,.vut textarea {display:block;width:100%;min-height:42px;margin:0;padding:8px 10px;font-size:16px;font-weight:450;color-scheme:dark}
.vut input[type=date] {min-inline-size:0;-webkit-appearance:none;appearance:none}
.vut input[type=date]::-webkit-date-and-time-value {text-align:left;min-height:20px}
.vut-grid {display:grid;grid-template-columns:minmax(0,2fr) repeat(2,minmax(0,1fr));gap:8px;margin-top:10px}
.vut-archive {margin-top:12px;border:1px solid var(--line,#35353e);border-radius:12px;background:#15161b}
.vut-archive summary {display:flex;align-items:center;gap:10px;min-height:48px;padding:0 12px;cursor:pointer;list-style:none}
.vut-archive summary::-webkit-details-marker {display:none}
.vut-archive summary>span {flex:1;min-width:0}
.vut-archive summary>small {white-space:nowrap}
.vut-archive-chevron {width:8px;height:8px;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:rotate(45deg);margin:0 3px 4px 2px}
.vut-archive[open] .vut-archive-chevron {transform:rotate(225deg);margin-bottom:-4px}
.vut-archive-body {display:grid;gap:10px;padding:12px;border-top:1px solid var(--line,#35353e)}
.vut-archive-toolbar {display:flex;align-items:end;gap:8px}
.vut-archive-toolbar label {flex:1}
.vut-session-heading {display:flex;align-items:center;gap:8px;min-width:0;margin-top:12px}
.vut-session-heading strong {flex:1;min-width:0;overflow-wrap:anywhere}
.vut-session-state {white-space:nowrap;border:1px solid #525360;border-radius:20px;padding:4px 8px}
.vut-session-state[data-state=dirty] {color:#ffd39e;border-color:#a36937;background:#352720}
.vut-session-state[data-state=saved] {color:#b4edc1;border-color:#38684b;background:#1a2e24}
.vut-save-panel {margin-top:8px;border:1px solid #4d3b46;border-radius:12px;padding:8px 10px 10px;background:#1d1921}
.vut-save-panel summary {min-height:44px;display:flex;align-items:center;font-weight:650;cursor:pointer}
.vut-save-panel summary::after {content:'▾';margin-left:auto}
.vut-save-panel[open] summary::after {content:'▴'}
.vut-save-buttons {display:flex;flex-wrap:wrap;gap:7px;margin-top:10px}
.vut-save-buttons button,.vut-archive-tools button {min-height:44px}
.vut-save-buttons button:first-child {background:#a8223a;border-color:#c8465d;color:white}
.vut-archive-tools {display:flex;align-items:center;flex-wrap:wrap;gap:7px}
.vut-archive-tools output {flex:1;min-width:90px}
.vut-archive [hidden],.vut-save-panel [hidden] {display:none!important}
.vut button.vut-session[aria-pressed=true] {border-color:#f04b61;background:#3d202a}
@media(max-width:600px){
  .vut-archive-toolbar {display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
  .vut-archive-toolbar label:first-child {grid-column:1/-1}
  .vut-save-panel .vut-grid {grid-template-columns:repeat(2,minmax(0,1fr))}
  .vut-save-panel .vut-grid label:first-child {grid-column:1/-1}
  .vut-save-buttons button {flex:1 1 124px}
}
.vut-archive-sessions {display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,225px),1fr));gap:7px}
.vut button.vut-session {display:grid;grid-template-columns:96px minmax(0,1fr);align-items:center;gap:9px;min-width:0;padding:5px 8px 5px 5px;text-align:left}
.vut-session canvas {display:block;width:100%;aspect-ratio:3/2;border-radius:5px;pointer-events:none}
.vut-session strong,.vut-session small {display:block;overflow-wrap:anywhere}
.vut-session small {margin-top:3px;font-weight:500}
.vut-archive-sessions>p {grid-column:1/-1;margin:0}
.vut small,.vut-meta {color:var(--muted);font-size:12px;font-weight:600}
.vut-exercises {display:flex;overflow:auto;gap:6px;margin-top:8px;padding:2px 2px 5px}
.vut-exercises button {flex:none;max-width:210px}
.vut-exercises button span {overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.vut-exercises small {white-space:nowrap}
.vut-stage {padding:0;overflow:hidden}
.vut-stage-header,.vut-inspector {display:flex;gap:6px;align-items:center;justify-content:space-between;flex-wrap:wrap;padding:8px 10px}
.vut-controls {display:flex;gap:4px;align-items:center;flex-wrap:wrap}
.vut-controls button {background:#22272a}
.vut-board {background:#10201a;border-block:1px solid #37463f;overflow:hidden;position:relative}
.vut canvas {display:block;width:100%;height:auto;touch-action:none;cursor:crosshair}
.vut canvas[data-preview] {position:absolute;inset:0;pointer-events:none}
.vut [data-video-download] {color:#b4f5c7;padding:8px}
.vut [data-action=preview] {color:#b4f5c7}
.vut canvas[data-mode=select] {cursor:grab}
.vut canvas[data-mode=pan] {cursor:move}
.vut-hint {padding:0 10px 9px;margin:0;color:var(--muted);font-size:12px;line-height:1.35}
.vut-palette {display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:5px;padding:9px 10px;border-top:1px solid var(--line)}
.vut-palette button {display:grid;justify-items:center;gap:3px;padding:6px 1px;font-size:clamp(9px,2.4vw,11px);min-height:49px;letter-spacing:-.02em}
.vut-palette svg {color:#b4b9c9}
.vut-palette [data-tool=player] svg,.vut-palette [data-tool=disc] svg {color:#ff6b91}
.vut-palette [data-tool=pressing] svg {color:#ff91a6}
.vut-palette [data-tool=opponent] svg,.vut-palette [data-tool=pass] svg {color:#72d5ff}
.vut-palette [data-tool=hurdle] svg,.vut-palette [data-tool=ladder] svg,.vut-palette [data-tool=run] svg {color:#eeef74}
.vut-palette [data-tool=cone] svg,.vut-palette [data-tool=pole] svg {color:#ffb46b}
.vut-inspector {border-top:1px solid var(--line)}
.vut-inspector strong {font-size:13px}
.vut-inspector label {display:flex;align-items:center;gap:5px}
.vut-inspector select {width:auto}
.vut-inspector input[type=number] {width:78px}
.vut-inspector input[type=checkbox] {width:auto}
.vut-exercise-details {display:grid;grid-template-columns:minmax(0,1fr) minmax(90px,120px);gap:8px}
.vut-exercise-details>label:last-child {grid-column:1/-1}
.vut textarea {resize:vertical}
.vut-status {color:#ffc0cf;font-size:13px;margin:6px 0 0}
.vut-status:empty {display:none}
@media(max-width:560px){
  .vut-grid {grid-template-columns:repeat(2,minmax(0,1fr))}
  .vut-grid label:first-child {grid-column:1/-1}
  .vut-heading-actions>button span {display:none}
  .vut-heading-actions>button {width:42px;padding:0}
}
@media(max-width:370px) {.vut-brand>span {display:none}.vut h1 {font-size:22px}}
@media(min-width:720px) {.vut-palette {grid-template-columns:repeat(12,minmax(0,1fr))}}
</style>`;

function archiveSessions(sessions, category) {
  if (!category) return sessions;
  return sessions.filter(row => categoryKey(row.category) === category);
}

function sessionPreview(exercises) {
  const exercise = exercises?.find(entry => entry.objects?.length) ?? exercises?.[0];
  return {preview:exercise?.objects ?? [],pitch:pitchSettings(exercise)};
}

export async function mountTrainingPro(host, client, profile, onDirty) {
  if (!canUseTraining(profile)) return;
  host.innerHTML = styles + `<style>
.vut-pro{--panel:#17181e;--line:#33343d;--accent:#f04b61}
.vut-pro .vut-card{border-radius:16px}
.vut-pro .vut-stage{box-shadow:0 12px 35px #0005;margin-top:8px}
.vut-pro .vut-palette{background:#17181e}
.vut-pro .vut-palette button{background:#202127;border-color:#34343e}
.vut-pro .vut-palette button[aria-pressed=true]{background:#51212d;border-color:#f04b61}
.vut-pro .vut-stage-header,.vut-pro .vut-inspector{background:#191a20}
.vut-pro .vut-brand>span{background:#a8223a;color:white}
.vut-pro .vut-hint{min-height:26px;padding-top:5px}
.vut-pro .vut-pro-settings{margin-top:8px}
.vut-pro .vut-pro-settings summary{width:100%;justify-content:flex-start}
.vut-pro .vut-board{background:#102b1c;min-width:0}
.vut-field-options{padding:0!important;min-width:0;max-width:100%;margin-inline:0!important}
.vut-field-options summary{min-height:44px;display:flex;align-items:center;cursor:pointer;padding:7px 10px;border:1px solid #536459;border-radius:8px;color:#effbf0;gap:8px}
.vut-field-options summary::-webkit-details-marker{display:none}
.vut-field-options summary small{color:#c3d6c6;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.vut-field-options summary::after{content:'▾';margin-left:auto}
.vut-field-options[open] summary::after{content:'▴'}
.vut-field-grid{padding:8px 0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}
.vut-field-grid label{min-width:0}
.vut-measured-area{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));align-items:end;gap:8px;padding:4px 0 9px}
.vut-measured-area button,.vut-measured-area small{grid-column:1/-1}
.vut-measured-area input{width:100%;min-width:0}
.vut-measured-area small:empty{display:none}
.vut-field-grid select{width:100%;min-width:0;min-height:42px}
@media(min-width:1000px){.vut-field-grid{grid-template-columns:repeat(4,minmax(0,1fr))}}

.vut-pro .vut-board canvas{max-width:100%}
.vut-pro .vut-board[data-orientation=portrait]:not(.vut-cinema){width:min(100%,520px);justify-self:center}
.vut-pro .vut-stage-header{row-gap:7px}
.vut-pro .vut-stage-header button{min-height:36px}
.vut-pro .vut-equipment-strip{justify-content:flex-start;border-block:1px solid #2f303a}
.vut-pro .vut-equipment-strip button{min-height:44px}
.vut-pro .vut-equipment-strip [aria-pressed=true]{background:#51212d;border-color:#f04b61}
.vut-pro .vut-equipment-strip output{font-size:12px;color:#ffd9df;padding:0 6px}
.vut-pro .vut-equipment-strip .vut-arrange{flex-basis:100%}
.vut-pro .vut-equipment-strip .vut-arrange:not([hidden]){display:flex;gap:5px;flex-wrap:wrap;align-items:center}
.vut-pro .vut-palette [data-tool=hoop] svg{color:#61c3ff}
.vut-pro .vut-equipment-strip button:disabled{opacity:.42}
.vut-pro .vut-coordinates{display:flex;align-items:end;gap:6px}
.vut-pro .vut-coordinates input{width:72px}
.vut-pro .vut-video-options{max-width:100%}
.vut-pro .vut-video-options[open]{flex-basis:100%}
.vut-pro .vut-video-options .vut-controls{padding-top:8px}
.vut-pro .vut-stage{display:grid;grid-template-columns:154px minmax(0,1fr);background:#13151a}
.vut-pro .vut-stage-header,.vut-pro .vut-hint,.vut-pro .vut-inspector,.vut-pro .vut-field-options{grid-column:1/-1}
.vut-pro .vut-board{grid-column:2;grid-row:6;align-self:start;border:0}
.vut-pro .vut-palette{grid-column:1;grid-row:6;display:grid;grid-template-columns:1fr;align-content:start;max-height:clamp(300px,52vw,620px);overflow:auto;padding:7px;gap:4px}
.vut-pro .vut-palette button{display:flex;justify-content:flex-start;padding:4px 8px;min-height:34px;font-size:12px}
.vut-pro .vut-palette svg{width:18px;height:18px}
.vut-pro .vut-tools-title{color:#b4b6c2;font-size:11px;padding:5px 8px}
.vut-pro .vut-timeline{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:10px;align-items:center;width:100%}
.vut-pro .vut-timeline input{accent-color:#f04b61;padding:0;min-height:30px}
.vut-pro .vut-timeline output{font-variant-numeric:tabular-nums;font-size:12px}
.vut-pro .vut-cue{flex-basis:100%;margin:1px 0;padding:8px 10px;color:#fff4f5;background:#40222c;border-radius:8px;font-size:13px}
.vut-pro .vut-cue[hidden]{display:none}
.vut-pro .vut-sequence-strip{display:flex;flex:1 0 100%;min-width:0;gap:6px;max-width:100%;overflow-x:auto;overscroll-behavior-inline:contain;padding:2px 1px 5px}
.vut-pro .vut-sequence-strip[hidden]{display:none}
.vut-pro .vut-sequence-strip button{display:grid;grid-template-columns:auto minmax(0,1fr);justify-items:start;gap:4px;padding:7px 8px;min-height:44px;min-width:126px;max-width:200px;flex:none;text-align:left}
.vut-pro .vut-sequence-strip time{font-size:10px;font-variant-numeric:tabular-nums;color:#ff9faf;white-space:nowrap}
.vut-pro .vut-sequence-strip button[aria-current=true]{border-color:#f04b61;background:#3d202a}
.vut-pro .vut-action-editor{grid-column:1/-1;padding:2px 10px 8px;background:#171820}
.vut-pro .vut-action-editor summary{width:100%;justify-content:flex-start;background:#24242d;min-height:44px}
.vut-pro .vut-action-editor .vut-controls{margin-top:7px;flex-wrap:wrap}
.vut-pro .vut-action-editor p{margin:8px 0;color:#c5c6cf;font-size:12px}
.vut-pro .vut-action-editor ol{display:grid;gap:5px;margin:6px 0 4px;padding:0;list-style:none;max-height:184px;overflow:auto}
.vut-pro .vut-action-editor li button{width:100%;justify-content:flex-start;text-align:left}
.vut-pro .vut-action-editor li b{font-variant-numeric:tabular-nums;color:#ff9faf}
.vut-pro .vut-play-rate{display:flex;gap:6px;align-items:center;font-size:12px}
.vut-pro .vut-play-rate select{min-height:44px;width:auto;font-size:14px}
.vut-pro .vut-palette button:focus-visible{outline-offset:-2px}
@media(max-width:680px){
  .vut-pro .vut-stage{display:block}
  .vut-pro .vut-palette{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));max-height:none;overflow:visible}
  .vut-pro .vut-tools-title{grid-column:1/-1}
  .vut-pro .vut-palette button{display:grid;justify-content:center;min-height:44px;font-size:10px;padding:3px}
}</style>
<style>
.vut-replay{box-sizing:border-box;border:0;padding:0;margin:0;width:100vw;max-width:none;height:100dvh;max-height:none;background:#0a1a14;color:#f6faf8;font:inherit;font-family:system-ui,-apple-system,sans-serif}
.vut-replay::backdrop{background:#0a1a14}
.vut-replay[open]{display:grid;grid-template-rows:auto minmax(0,1fr) auto auto;overflow:hidden}
.vut-replay header,.vut-replay footer{display:flex;align-items:center;gap:12px;background:#111917;padding:8px max(12px,env(safe-area-inset-right)) 8px max(12px,env(safe-area-inset-left))}
.vut-replay header{padding-top:max(8px,env(safe-area-inset-top));justify-content:space-between}
.vut-replay header strong{font-size:clamp(14px,4vw,18px);line-height:1.15}
.vut-replay header small{display:block;color:#a8c8b7;font-size:10px;letter-spacing:.13em;text-transform:uppercase;margin-bottom:3px}
.vut-replay footer{padding-bottom:max(8px,env(safe-area-inset-bottom));display:grid;grid-template-columns:auto minmax(0,1fr) auto}
.vut-replay .vut-replay-layer{position:relative;min-width:0;min-height:0;overflow:hidden}
.vut-replay canvas{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;pointer-events:none}
.vut-replay button{background:#263b33;color:#fff;border:1px solid #63917b;border-radius:9px;font:inherit;font-weight:650;min-height:44px;padding:0 12px;white-space:nowrap;cursor:pointer}
.vut-replay input{min-width:0;max-width:100%;margin:0;accent-color:#e2bf58}
.vut-pro .vut-models{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:6px;padding:10px;background:#121c1b}
.vut-models select{min-width:0;flex:1 1 200px;max-width:100%}
.vut-pro .vut-models button,.vut-pro .vut-models select{min-height:44px;font-size:13px;border-radius:10px}
.vut-pro .vut-models button[data-action=use-model],.vut-pro button[aria-pressed=true][data-action=chain],.vut-replay button[aria-pressed=true]{background:#b92340;color:white;border-color:#ef5774}
.vut-replay .vut-director{display:flex;align-items:center;justify-content:center;gap:8px;padding:6px;background:#111917}
.vut-replay .vut-director button{font-size:13px;padding:0 10px}
.vut-replay output{font-size:12px;font-variant-numeric:tabular-nums;white-space:nowrap}
</style>
  <section class="vut vut-pro" aria-label="Training Pro">
    <div class="vut-card">
      <div class="vut-head">
        <div class="vut-brand"><span>${icon('field')}</span><h1>Training Pro</h1></div>
        <div class="vut-heading-actions">
          <button data-action="save-panel" aria-expanded="false" aria-label="Apri pannello salvataggio" title="Apri pannello salvataggio" type="button">${icon('save')}<span>Salva</span></button>
          <button data-action="pdf" aria-label="Scarica PDF" title="Scarica PDF" type="button">${icon('pdf')}<span>PDF</span></button>
          <details class="vut-menu"><summary class="vut-icon" aria-label="Azioni seduta" title="Azioni seduta">${icon('more')}</summary><div>
            <button data-action="skip-example" type="button">${icon('new')} Esempio skip e passaggio</button>
            <button data-action="copy" type="button" disabled>${icon('copy')} Duplica come bozza</button>
            <button data-action="delete" type="button" disabled>${icon('trash')} Elimina seduta</button>
          </div></details>
        </div>
      </div>
      <details class="vut-archive" data-archive>
        <summary>${icon('archive')}<span>Allenamenti salvati</span><small data-archive-count></small><i class="vut-archive-chevron" aria-hidden="true"></i></summary>
        <div class="vut-archive-body">
          <div class="vut-archive-toolbar">
            <label>Cerca seduta<input type="search" data-archive-search></label>
            <label>Categoria<select data-archive-category></select></label>
            ${iconButton('new','Nuovo allenamento','new')}
          </div>
          <div class="vut-archive-tools">
            <output class="vut-meta" data-archive-results aria-live="polite"></output>
            <button type="button" data-action="archive-reset" hidden>Azzera filtri</button>
            <button type="button" data-action="archive-retry" hidden>Riprova</button>
          </div>
          <div class="vut-archive-sessions" data-sessions></div>
          <button type="button" data-action="archive-more" hidden>Mostra altri</button>
        </div>
      </details>
      <div class="vut-session-heading"><strong data-session-name>Nuovo allenamento</strong><small class="vut-session-state" data-session-state>Bozza</small></div>
      <details class="vut-save-panel"><summary>Dettagli e salvataggio</summary><div class="vut-grid">
        <label>Nome allenamento<input name="title" maxlength="120" placeholder="Es. Coordinazione e conduzione"></label>
        <label>Data<input name="training_date" type="date"></label>
        <label>Categoria allenamento<input name="category" list="vut-category-suggestions" maxlength="60" placeholder="Es. Tattica"><datalist id="vut-category-suggestions"></datalist></label>
      </div>
        <div class="vut-save-buttons">
          <button type="button" data-action="save">${icon('save')}<span data-save-label>Salva nell’archivio</span></button>
          <button type="button" data-action="save-as" hidden>${icon('copy')} Salva come copia</button>
        </div>
        <small data-save-note></small>
      </details><p class="vut-status" role="status" aria-live="polite"></p>
    </div>
    <div class="vut-card">
      <div class="vut-between"><h2>Esercizi</h2><span class="vut-row vut-meta">${icon('clock')} <span data-total></span></span><div class="vut-controls" data-exercise-actions></div></div>
      <div class="vut-exercises" aria-label="Esercizi della seduta" data-exercises></div>
    </div>
    <div class="vut-card vut-stage">
      <div class="vut-controls vut-models">
        <select data-model aria-label="Modello di esercizio">
          <option value="triangle">U7–U8 · Passa e smarcati</option>
          <option value="finish">U8–U11 · Uno-due e tiro</option>
          <option value="small">U9–U13 · 3 contro 3</option>
        </select>
        <button type="button" data-action="use-model">+ Usa modello</button>
        <button type="button" data-action="chain" aria-pressed="false">Passaggi in serie</button>
      </div>
      <div class="vut-stage-header">
        <div class="vut-controls" aria-label="Vista del campo">
          <button data-action="2d" type="button" aria-pressed="true">${icon('field')} 2D</button>
          <button data-action="3d" type="button" aria-pressed="false">${icon('cube')} 3D</button>
          <button data-action="orientation" type="button" aria-pressed="false" title="Ruota la vista dall’alto">Verticale</button>
          <button type="button" data-circuit-demo>Prova il circuito</button>
          ${iconButton('rotate-left','Ruota campo a sinistra','left','hidden')}
          ${iconButton('rotate-right','Ruota campo a destra','right','hidden')}
        </div>
        <div class="vut-controls" aria-label="Zoom e navigazione">
          ${iconButton('zoom-out','Riduci zoom','minus')}
          ${iconButton('zoom-in','Aumenta zoom','new')}
          ${iconButton('fit','Inquadra tutto il campo','fit')}
          <button class="vut-icon" type="button" data-tool="pan" aria-label="Sposta la visuale" title="Sposta la visuale" aria-pressed="false">${icon('pan')}</button>
        </div>
      </div>
      <div class="vut-stage-header vut-equipment-strip" role="group" aria-label="Disponi gli attrezzi">
        <div class="vut-controls">
          <button type="button" data-tool="multi" aria-pressed="false">${icon('group')} Seleziona gruppo</button>
          <button data-action="grid" type="button" aria-pressed="true">${icon('grid')} Griglia</button>
          <button data-action="align" type="button" aria-pressed="true" title="Allinea gli elementi su righe e colonne">Guide</button>
          <button data-action="snap-grid" type="button" aria-pressed="false" title="Aggancia ai punti della griglia">Aggancia</button>
        </div>
        <div class="vut-arrange" data-arrange hidden>
          <output data-group-count aria-live="polite"></output>
          <button type="button" data-action="arrange-row" title="Allinea e distanzia in orizzontale">${icon('row')} In fila</button>
          <button type="button" data-action="arrange-column" title="Allinea e distanzia in verticale">${icon('column')} In colonna</button>
          <button type="button" data-action="quarter-turn">${icon('right')} Ruota 90°</button>
          <button type="button" data-action="group-done">Fine</button>
        </div>
        <div class="vut-arrange" data-ladder-controls hidden>
          <output data-ladder-count aria-live="polite"></output>
          <button type="button" data-action="ladder-shorter">${icon('minus')} Accorcia</button>
          <button type="button" data-action="ladder-longer">${icon('new')} Allunga</button>
          <button type="button" data-action="ladder-turn">${icon('right')} Ruota 90°</button>
        </div>
      </div>
      <details class="vut-field-options">
        <summary>Campo <small data-pitch-summary></small></summary>
        <div class="vut-field-grid">
          <label>Formato <select name="pitch-format"></select></label>
          <label>Linee <select name="pitch-lines"></select></label>
          <label>Inquadratura <select name="pitch-crop"></select></label>
          <label>Erba <select name="pitch-surface"></select></label>
        </div>
        <div class="vut-measured-area">
          <label>Lunghezza (m) <input name="area-length" type="number" min="2" max="105" value="20" inputmode="decimal"></label>
          <label>Larghezza (m) <input name="area-width" type="number" min="2" max="68" value="15" inputmode="decimal"></label>
          <button type="button" data-action="pitch-area">Aggiungi area</button>
          <small data-area-note aria-live="polite"></small>
        </div>
      </details>
      <p class="vut-hint" data-hint aria-live="polite"></p>
      <div class="vut-board">
        <canvas width="1500" height="1000" aria-label="Lavagna del campo"></canvas>
        <canvas width="1500" height="1000" data-preview aria-hidden="true" hidden></canvas>
      </div>
      <div class="vut-inspector" data-preview-controls hidden>
        <div class="vut-timeline">
          <button type="button" data-action="preview">${icon('play')} Riproduci</button>
          <input type="range" min="0" max="0" step="1" value="0" data-timeline aria-label="Posizione nell’animazione">
          <output data-time>0.0 s</output>
        </div>
        <p class="vut-cue" data-cue hidden></p>
        <div class="vut-sequence-strip" aria-label="Vai a una fase" data-phase-strip hidden></div>
        <label class="vut-play-rate">Riproduzione<select data-playback-rate aria-label="Velocità riproduzione">
          <option value="0.5">0,5×</option><option value="0.75">0,75×</option>
          <option value="1" selected>1×</option><option value="1.25">1,25×</option>
        </select></label>
        <button type="button" data-action="preview-reset" hidden>Modifica campo</button>
        <button type="button" data-cinema>Anteprima a schermo intero</button>
        <details class="vut-video-options"><summary>${icon('video')} Esporta video</summary>
        <div class="vut-controls" role="group" aria-label="Esporta animazione">
          <label>Inquadratura <select data-video-framing>
            <option value="full">Campo intero</option><option value="auto">Automatica</option>
            <option value="left">Metà sinistra</option><option value="right">Metà destra</option>
          </select></label>
          <button type="button" data-action="video-arrows">${icon('video')} Esporta con frecce</button>
          <button type="button" data-action="video-clean">${icon('video')} Esporta senza frecce</button>
        </div>
        </details>
        <a data-video-download hidden>Scarica video</a>
        <small data-preview-mode></small>
        <small data-video-status role="status" aria-live="polite"></small>
      </div>
      <div class="vut-palette" aria-label="Attrezzi e percorsi">
        <strong class="vut-tools-title">Lavagna · Strumenti</strong>
        <button data-tool="select" type="button" aria-pressed="true">${icon('select')} Seleziona</button>
        ${Object.entries(equipment).map(([type,label]) => `<button type="button" data-tool="${type}" aria-pressed="false">${icon(type === 'coach' ? 'player' : type)} ${type === 'zone' ? 'Delimita area' : label}</button>`).join('')}
        <button type="button" data-tool="pressing" aria-pressed="false">${icon('pressing')} Pressing</button>
      </div>
      <details class="vut-action-editor" data-action-editor>
        <summary>Azioni dell’esercizio <small data-action-count></small></summary>
        <div class="vut-controls" aria-label="Aggiungi una nuova azione">
          <button type="button" data-quick-tool="run">＋ Corsa</button>
          <button type="button" data-quick-tool="pass">＋ Passaggio</button>
          <button type="button" data-quick-tool="dribble">＋ Conduzione</button>
          <button type="button" data-quick-tool="shot">＋ Tiro</button>
          <button type="button" data-quick-tool="pressing">＋ Pressing</button>
        </div>
        <p data-sequence-help>Tocca un’azione per selezionarla e cambiarne ordine, atleta, velocità o partenza.</p>
        <ol data-action-list aria-label="Ordine delle azioni"></ol>
      </details>
      <div class="vut-inspector">
        <strong tabindex="-1" data-selection>Attrezzo</strong>
        <label data-show-zones hidden><input type="checkbox" name="show-zones" checked> Mostra aree</label>
        <div class="vut-coordinates" data-coordinates hidden>
          <label>Posizione X<input name="pitch-x" type="number" min="0" max="100" step="any" inputmode="decimal"></label>
          <label>Posizione Y<input name="pitch-y" type="number" min="0" max="64" step="any" inputmode="decimal"></label>
        </div>
        <label data-disc-color hidden>Colore attrezzo <select name="disc-color">${colorOptions(discColors)}</select></label>
        <label data-zone-shape hidden>Forma area <select name="zone-shape">
          ${Object.entries(zoneShapes).map(([value,label]) => `<option value="${value}">${label}</option>`).join('')}
        </select></label>
        <label data-zone-color hidden>Colore area <select name="zone-color">${colorOptions(zoneColors)}</select></label>
        <label data-bib hidden>Casacca <select name="bib">
          ${Object.entries(bibs).map(([value,[name]]) => `<option value="${value}">${name}</option>`).join('')}
        </select></label>
        <label data-player-number hidden>Numero calciatore <input name="player-number" type="number" min="1" max="99" inputmode="numeric"></label>
        <label data-actor hidden><span data-actor-label>Atleta</span><select name="actor"></select></label>
        <label data-receiver hidden>Riceve il passaggio <select name="receiver"></select></label>
        <label data-pass-timing hidden>Quando riceve<select name="pass-timing"><option value="">Automatico</option><option value="arrival">Dopo l’arrivo a fine corsa</option></select></label>
        <label data-pass-foot hidden>Piede del passaggio <select name="pass-foot">
          <option value="">Libero</option><option value="right">Destro</option><option value="left">Sinistro</option>
        </select></label>
        <label data-movement hidden>Movimento atleta <select name="movement">
          ${Object.entries(movements).map(([key,[label]]) => `<option value="${key}">${label}</option>`).join('')}
        </select></label>
        <div class="vut-controls" data-sequence hidden>
          <button type="button" data-action="action-earlier" aria-label="Sposta l’azione prima nella sequenza">Sposta prima</button>
          <button type="button" data-action="action-later" aria-label="Sposta l’azione dopo nella sequenza">Sposta dopo</button>
        </div>
        <label data-run-start hidden>Partenza corsa <select name="run-start"></select></label>
        <label data-run-speed hidden>Velocità corsa <select name="run-speed">
          ${Array.from(runSpeeds,([speed,label]) => `<option value="${speed}">${label}</option>`).join('')}
        </select></label>
        <label data-pass-speed hidden><span data-ball-speed-label>Velocità passaggio</span> <select name="pass-speed">
          ${Array.from(passSpeeds,([speed,label]) => `<option value="${speed}">${label}</option>`).join('')}
        </select></label>
        <label data-pressure-speed hidden>Velocità pressing <select name="pressure-speed">
          <option value="0">Disattivata</option>
          ${Array.from(pressureSpeeds,([speed,label]) => `<option value="${speed}">${label}</option>`).join('')}
        </select></label>
        <label data-pressure-target hidden>Bersaglio del pressing <select name="pressure-target"></select></label>
        <label data-pressure-after hidden>Inizia il pressing <select name="pressure-after"></select></label>
        <label data-pressure-start hidden>Reazione al passaggio <select name="pressure-start">
          <option value="departure">Alla partenza del passaggio</option>
          <option value="arrival">Alla ricezione</option>
        </select></label>
        <button type="button" data-action="test-pressing" hidden>Prova pressing</button>
        <small data-pressing-status role="status" hidden></small>
        <label data-height hidden>Altezza <select name="height">${heights.map(height => `<option value="${height}">${height} cm</option>`).join('')}</select></label>
        <div class="vut-controls">
          ${iconButton('object-left','Ruota elemento a sinistra','left')}
          ${iconButton('rotate-object','Ruota elemento a destra','right')}
          <label data-rotation hidden>Angolo <input name="rotation" type="number" min="0" max="359" inputmode="numeric"></label>
          ${iconButton('remove-object','Rimuovi elemento','trash')}
          ${iconButton('undo','Annulla ultima modifica','left')}
        </div>
      </div>
    </div>
    <div class="vut-card vut-exercise-details">
      <label>Nome esercizio<input name="exercise-title" maxlength="120" placeholder="Es. Circuito a stazioni"></label>
      <label>Durata (min)<input name="minutes" type="number" min="1" max="180"></label>
      <label>Obiettivo e svolgimento<textarea name="notes" maxlength="3000" rows="3"></textarea></label>
    </div>
  </section>
  <dialog class="vut-replay" data-replay aria-label="Anteprima Training Pro">
    <header><div><small>Training Pro · Anteprima</small><strong data-replay-title></strong></div><button type="button" data-replay-close>Chiudi</button></header>
    <div class="vut-replay-layer" aria-hidden="true"><canvas data-replay-pitch></canvas><canvas data-replay-actors></canvas></div>
    <div class="vut-director">
      <button type="button" data-focus aria-pressed="true">Zoom azione</button>
      <button type="button" data-repeat aria-pressed="false">↻ Ripeti</button>
      <button type="button" data-rate aria-label="Cambia velocità">1×</button>
    </div>
    <footer><button type="button" data-replay-play>Riproduci</button><input type="range" min="0" max="0" value="0" aria-label="Posizione nell’anteprima" data-replay-time><output data-replay-clock></output></footer>
  </dialog>`;

  const find = selector => host.querySelector(selector);
  const action = name => find(`[data-action="${name}"]`);
  const field = name => find(`[name="${name}"]`);
  const list = find('[data-sessions]');
  const archive = find('[data-archive]');
  const archiveCategory = find('[data-archive-category]');
  const archiveSearch = find('[data-archive-search]');
  const savePanel = find('.vut-save-panel');
  const archivePageSize = 12;
  let archiveLimit = archivePageSize;
  let archiveError = false;
  const categorySuggestions = find('#vut-category-suggestions');
  const categories = new Map();
  const canvas = find('canvas[aria-label="Lavagna del campo"]');
  const thumbnailBoard = document.createElement('canvas');
  thumbnailBoard.width = canvas.width;
  thumbnailBoard.height = canvas.height;
  let selectedCategory = '';
  const status = find('[role=status]');
  const previewCanvas = find('[data-preview]');
  // GPU sprite layer for live 2D actors. Canvas remains the editor/export fallback.
  let gpu=null, gpuLoading=null, gpuFailed=false;
  async function prepareGPU(){
    if(gpu||gpuFailed)return gpu;
    if(gpuLoading)return gpuLoading;
    gpuLoading=(async()=>{
      let app;
      try{
        const P=await import('https://cdn.jsdelivr.net/npm/pixi.js@8.9.2/dist/pixi.min.mjs');
        if(!canvas.isConnected)return null;
        app=new P.Application();
        await app.init({width:canvas.width,height:canvas.height,backgroundAlpha:0,antialias:true,autoStart:false,preference:'webgl'});
        if(!canvas.isConnected){app.destroy(true);return null;}
        const layer=app.canvas;
        layer.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none;object-fit:contain;display:none';
        layer.setAttribute('aria-hidden','true');
        previewCanvas.after(layer);
        const textures=new Map(), pool=[];
        let cursor = 0;
        function texture(key, paint) {
          if (!textures.has(key)) {
            const source = document.createElement('canvas');
            source.width = source.height = 128;
            const context = source.getContext('2d');
            context.translate(64,64);
            context.scale(2,2);
            paint(context);
            textures.set(key,P.Texture.from(source));
          }
          return textures.get(key);
        }
        function sprite(tex,x,y,scale,rotation = 0) {
          let item = pool[cursor++];
          if (!item) {
            item = new P.Sprite(tex);
            item.anchor.set(.5);
            pool.push(item);
            app.stage.addChild(item);
          }
          item.texture = tex;
          item.position.set(x,y);
          item.scale.set(scale/2);
          item.rotation = rotation;
          item.visible = true;
        }
        gpu = {
          begin() {
            if (layer.width !== canvas.width || layer.height !== canvas.height) app.renderer.resize(canvas.width,canvas.height);
            cursor = 0;
            layer.style.display = 'block';
          },
          player(x,y,scale,direction,bib,number,movement,effort) {
            const body = texture('body:'+bib,ctx => drawFootballer(ctx,0,0,1,false,0,bib,0,null,'run',0));
            sprite(body,x,y,scale,direction);
            if (number) {
              const label = texture('label:'+number,ctx => playerNumber(ctx,number));
              sprite(label,x,y,scale);
            }
            if (movement === 'jumps' && effort > 0) {
              const halo = texture('jump',ctx => jumpHalo(ctx,0));
              sprite(halo,x,y,scale*(1+.2*effort));
            }
          },
          ball(x,y,scale) { sprite(texture('ball',ctx => drawBall(ctx,0,0)),x,y,scale); },
          end() {
            for (let index = cursor; index < pool.length; index++) pool[index].visible = false;
            app.render();
          },
          hide() { layer.style.display = 'none'; },
          destroy() {
            app.destroy(true,{children:true});
            for (const texture of textures.values()) texture.destroy(true);
          }
        };
        const observer=new MutationObserver(()=>{if(!canvas.isConnected){observer.disconnect();gpu?.destroy();gpu=null;}});
        observer.observe(document.body,{childList:true,subtree:true});
        return gpu;
      }catch(error){gpuFailed=true;try{app?.destroy(true);}catch{} console.warn('Training GPU fallback',error);return null;}
    })();
    return gpuLoading;
  }
  void prepareGPU();

  const cinemaButton=find('[data-cinema]');
  const cinemaBoard=canvas.parentElement;
  const circuitButton = find('[data-circuit-demo]');
  const replay = find('[data-replay]');
  const replayBoard = find('[data-replay-pitch]');
  const replayActors = find('[data-replay-actors]');
  const replayPlay = find('[data-replay-play]');
  const replaySlider = find('[data-replay-time]');
  const replayClock = find('[data-replay-clock]');
  const focusButton=find('[data-focus]'), repeatButton=find('[data-repeat]'), rateButton=find('[data-rate]');
  const enabled=button=>button.getAttribute('aria-pressed')==='true';
  repeatButton.onclick=()=>repeatButton.setAttribute('aria-pressed',String(!enabled(repeatButton)));
  rateButton.onclick=()=>{
    if(!replayState) return;
    const rates=[.5,.75,1,1.25,1.5,2];
    replayState.rate=rates[(rates.indexOf(replayState.rate)+1)%rates.length];
    rateButton.textContent=String(replayState.rate).replace('.',',')+'×';
  };
  focusButton.onclick=()=>{
    if(!replayState) return;
    focusButton.setAttribute('aria-pressed',String(!enabled(focusButton)));
    replayState.reframe();
    paintReplay(true);
  };
  let replayFrame = null, replayState = null;
  function paintReplay(force=false) {
    const {plan,elapsed,camera,projection} = replayState;
    const context = replayActors.getContext('2d');
    context.clearRect(0,0,replayActors.width,replayActors.height);
    renderPreview(context,plan,elapsed,camera,projection,false,null,true);
    if(force || elapsed-replayState.lastUi >= 80 || elapsed>=plan.duration) {
      replayState.lastUi = elapsed;
      replaySlider.value = elapsed;
      replayClock.value = `${(elapsed/1000).toFixed(1)} / ${(plan.duration/1000).toFixed(1)} s`;
    }
  }
  function stopReplayLoop() {
    if(replayFrame !== null) cancelAnimationFrame(replayFrame);
    replayFrame = null;
    if(replayState) replayState.running = false;
  }
  function runReplay() {
    const state = replayState;
    if(!state || !replay.open || state.running) return;
    if(state.elapsed>=state.plan.duration) state.elapsed=0;
    state.running=true;
    replayPlay.textContent='Pausa';
    paintReplay(true);
    let last;
    function tick(time) {
      if(!replay.isConnected || !replay.open || replayState!==state || !state.running) return;
      const delta = last===undefined ? 0 : clamp(time-last,0,66);
      last=time;
      state.elapsed=Math.min(state.plan.duration,state.elapsed+delta*state.rate);
      paintReplay();
      if(state.elapsed<state.plan.duration) replayFrame=requestAnimationFrame(tick);
      else if(enabled(repeatButton)){
        state.elapsed=0;
        paintReplay(true);
        replayFrame=requestAnimationFrame(tick);
      }
      else {stopReplayLoop();replayPlay.textContent='Rivedi';}
    }
    replayFrame=requestAnimationFrame(tick);
  }
  function openReplay(entry, start = 0, rate = 1) {
    const isDemo = entry.demo === true;
    const settings = pitchSettings(entry);
    const layout = entry.progression?.active && progressionLayout(entry.objects,entry.progression);
    const plan = layout ? buildProgression(entry.objects,layout,entry.progression) : previewPlan(entry.objects);
    if(!plan.duration || replay.open) return;
    if(playback?.running) pausePreview();
    const tall = matchMedia('(orientation: portrait)').matches;
    replayBoard.width = replayActors.width = tall ? 640 : 1000;
    replayBoard.height = replayActors.height = tall ? 1000 : 660;
    // In the vertical demo, frame the stations and goal without cutting the sidelines.
    const demoPortrait = tall && isDemo;
    const projection = demoPortrait ? {width:replayBoard.width,height:Math.round(replayBoard.height*1.56)} : replayBoard;
    const camera = demoPortrait ? {zoom:1,x:0,y:-43}
      : pitchCamera(projection,settings.crop,(x,y) => projectPoint(projection,false,0,x,y));
    const actionView=actionCamera(replayBoard,entry.objects,plan);
    function reframe(){
      const focus=enabled(focusButton);
      replayState.camera=focus?actionView:camera;
      replayState.projection=focus?replayBoard:projection;
      drawField(replayBoard,entry.objects.filter(o=>!o.end),false,0,-1,null,replayState.camera,1,null,plan.hiddenObjects,[],true,null,null,replayState.projection,false,settings);
    }
    replayState = {plan,camera,projection,rate,elapsed:Math.min(start,plan.duration),running:false,lastUi:-Infinity};
    find('[data-replay-title]').textContent = entry.title || (isDemo ? 'Circuito coordinazione e tiro' : 'Esercizio');
    replayState.reframe=reframe;
    reframe();
    rateButton.textContent=String(rate).replace('.',',')+'×';
    replaySlider.max = Math.ceil(plan.duration);
    replayPlay.textContent='Riproduci';
    replay.showModal();
    paintReplay(true);
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches) runReplay();
  }
  cinemaButton.onclick=()=>openReplay(exercise(),playback?.elapsed ?? 0,Number(playbackRate.value)||1);
  circuitButton.onclick=()=>openReplay(coordinationDemo());
  replayPlay.onclick=()=>{
    if(!replayState) return;
    if(replayState.running) {stopReplayLoop();replayPlay.textContent='Riprendi';}
    else runReplay();
  };
  replaySlider.oninput=()=>{
    if(!replayState) return;
    stopReplayLoop();
    replayState.elapsed=Math.min(replayState.plan.duration,Number(replaySlider.value));
    paintReplay(true);
    replayPlay.textContent=replayState.elapsed>=replayState.plan.duration?'Rivedi':'Riprendi';
  };
  find('[data-replay-close]').onclick=()=>replay.close();
  replay.addEventListener('close',()=>{stopReplayLoop();replayState=null;});
  const videoStatus = find('[data-video-status]');
  const videoDownload = find('[data-video-download]');
  let session = newSession();
  let sessions = [];
  let index = 0;
  let dirty = false;
  let busy = false;
  let tool = 'select';
  let selected = -1;
  const group = new Set();
  let discColor = 'pink';
  let hoopColor = 'blue';
  let zoneColor = 'blue';
  const zoneShape = field('zone-shape');
  const zoneCorners = [];
  let alignment = null;
  const showZones = field('show-zones');
  let alignObjects = true;
  let snapToGrid = false;
  let routeStart = null;
  let routeActor = null;
  let drag = null;
  let view3d = false;
  let showGrid = true;
  let portrait = matchMedia('(max-width: 680px) and (orientation: portrait)').matches;
  let angle = -.15;
  let undo = [];
  let viewport = {zoom:1,x:0,y:0};
  const pointers = new Map();
  let gesture = null;
  let pointerEvents = null;
  let frame = null;
  let exporting = false;
  let loadingArchive = true;
  let playback = null;
  const bibPreferences = {player:'red',opponent:'blue',coach:'yellow'};
  const exercise = () => session.exercises[index];
  for (const [control,choices] of [['pitch-format',formats],['pitch-lines',layouts],['pitch-crop',crops],['pitch-surface',surfaces]]) {
    field(control).replaceChildren(...Object.entries(choices).map(([v,k]) => new Option(Array.isArray(k)?k[0]:k,v)));
  }

  function markDirty(value = true) {
    dirty = value;
    if (host.isConnected) {
      onDirty(value);
      updateSaveControls();
    }
  }

  function updateSaveControls() {
    const saved = sessions.some(row => row.id === session.id);
    const state = find('[data-session-state]');
    state.dataset.state = dirty ? 'dirty' : saved ? 'saved' : 'draft';
    state.textContent = dirty ? 'Modifiche da salvare' : saved ? 'Salvato' : 'Bozza';
    find('[data-session-name]').textContent = session.title.trim() || 'Nuovo allenamento';
    find('[data-save-label]').textContent = saved ? 'Salva modifiche' : 'Salva nell’archivio';
    action('save').disabled = busy || (saved && !dirty);
    action('save-as').hidden = !saved;
    action('save-as').disabled = busy;
    find('[data-save-note]').textContent = saved
      ? 'Salva modifiche aggiorna questa seduta. Salva come copia crea una seduta separata.'
      : 'La bozza entra nell’archivio solo quando premi Salva nell’archivio.';
  }

  function updateArchive(category = selectedCategory) {
    categories.clear();
    for (const row of sessions) {
      const key = categoryKey(row.category);
      if (!categories.has(key)) categories.set(key,{label:trainingCategory(row.category) || 'Da riclassificare',count:0});
      categories.get(key).count++;
    }
    selectedCategory = categories.has(category) ? category : '';
    const options = [...categories].sort(([a,x],[b,y]) =>
      a === legacyCategory ? 1 : b === legacyCategory ? -1 : x.label.localeCompare(y.label,'it'));
    archiveCategory.replaceChildren(new Option('TUTTE LE CATEGORIE',''),
      ...options.map(([key,{label,count}]) => new Option(`${label.toLocaleUpperCase('it')} (${count})`,key)));
    archiveCategory.value = selectedCategory;
    archiveCategory.disabled = busy || loadingArchive;
    const suggestions = new Map(trainingTypes.map(label => [categoryKey(label),label]));
    for (const [key,{label}] of options) {
      if (key !== legacyCategory) suggestions.set(key,label.toLocaleUpperCase('it'));
    }
    categorySuggestions.replaceChildren(...[...suggestions.values()].sort((a,b) => a.localeCompare(b,'it'))
      .map(label => new Option(label,label)));
    find('[data-archive-count]').textContent = loadingArchive ? '' : String(sessions.length);

    const normalizeSearch = value => String(value ?? '').normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('it');
    const query = normalizeSearch(archiveSearch.value.trim()).split(/\s+/).filter(Boolean);
    const matches = archive.open ? archiveSessions(sessions,selectedCategory).filter(row => {
      const haystack = normalizeSearch([row.title,row.category,row.training_date,row.training_date.split('-').reverse().join('/')].join(' '));
      return query.every(word => haystack.includes(word));
    }) : [];
    const rows = matches.slice(0,archiveLimit);
    const filtered = Boolean(query.length || selectedCategory);
    action('archive-reset').hidden = !filtered;
    action('archive-retry').hidden = !archiveError;
    action('archive-more').hidden = rows.length >= matches.length;
    find('[data-archive-results]').textContent = loadingArchive || !archive.open ? ''
      : matches.length === 1 ? '1 allenamento' : matches.length + ' allenamenti';
    list.innerHTML = rows.length ? rows.map(row => {
      const label = trainingCategory(row.category) || 'Da riclassificare';
      const date = row.training_date.split('-').reverse().join('/');
      return `<button class="vut-session" type="button" data-session-id="${escapeHtml(row.id)}"
        aria-pressed="${row.id === session.id}" ${busy ? 'disabled' : ''}>
        <canvas width="360" height="240" aria-hidden="true"></canvas>
        <span><strong>${escapeHtml(row.title)}</strong>
        <small>${escapeHtml(selectedCategory ? date : `${label} · ${date}`)}</small></span>
      </button>`;
    }).join('') : `<p class="vut-meta">${loadingArchive ? 'Caricamento allenamenti…' : archiveError ? 'Archivio temporaneamente non disponibile.' : filtered ? 'Nessun allenamento corrisponde ai filtri.' : 'Nessun allenamento salvato.'}</p>`;
    list.querySelectorAll('canvas').forEach((thumbnail,index) => {
      drawField(thumbnailBoard,rows[index].preview,false,0,-1,null,undefined,1,null,undefined,[],true,null,null,thumbnailBoard,false,rows[index].pitch);
      thumbnail.getContext('2d').drawImage(thumbnailBoard,0,0,thumbnail.width,thumbnail.height);
    });
    const saved = sessions.some(row => row.id === session.id);
    action('delete').disabled = busy || loadingArchive || !saved;
    action('copy').disabled = busy || loadingArchive || !saved;
    updateSaveControls();
  }

  async function readSessions() {
    const entries = new Map();
    const pageSize = 100;
    for (let start = 0; ; start += pageSize) {
      const {data, error} = await client.from(table).select('id,title,training_date,category,exercises')
        .order('training_date', {ascending:false}).order('updated_at', {ascending:false}).order('id')
        .range(start,start + pageSize - 1);
      if (error) throw error;
      for (const {exercises,...row} of data) {
        entries.set(row.id,{...row,...sessionPreview(exercises)});
      }
      if (data.length < pageSize || !canvas.isConnected) break;
    }
    for (const row of sessions) entries.set(row.id,row);
    sessions = [...entries.values()].sort((a,b) => b.training_date.localeCompare(a.training_date));
  }

  function changeSession(value) {
    session = {...value,category:trainingCategory(value.category)};
    field('category').value = session.category;
    markDirty(false);
    for (const key of ['title', 'training_date']) field(key).value = session[key];
    openExercise(0);
    updateArchive();
  }

  function openExercise(next) {
    stopPreview();
    clearVideo();
    index = next;
    selected = -1;
    routeStart = null;
    resetPointers();
    undo = [];
    fit();
    setTool('select');
    field('exercise-title').value = exercise().title;
    field('minutes').value = exercise().minutes;
    field('notes').value = exercise().notes;
    updatePitchControls();
    updateExercises();
    paint();
  }

  function updateExercises() {
    const total = session.exercises.reduce((sum, entry) => sum + (Number(entry.minutes) || 0), 0);
    find('[data-total]').textContent = total + ' min totali';
    const tabs = find('[data-exercises]');
    const scroll = tabs.scrollLeft;
    tabs.innerHTML = session.exercises.map((entry, position) =>
      `<button type="button" data-exercise="${position}" aria-pressed="${index === position}"><span>${escapeHtml(entry.title || `Esercizio ${position + 1}`)}</span><small>${Number(entry.minutes) || 0} min</small></button>`
    ).join('');
    tabs.scrollLeft = scroll;
    find('[data-exercise-actions]').innerHTML =
      iconButton('add-exercise','Aggiungi esercizio','new',session.exercises.length >= 30 ? 'disabled' : '') +
      iconButton('clone-exercise','Duplica esercizio','copy',session.exercises.length >= 30 ? 'disabled' : '') +
      iconButton('remove-exercise','Elimina esercizio','trash',session.exercises.length === 1 ? 'disabled' : '');
  }

  function snapshot() {
    const {objects,progression} = exercise();
    undo.push(structuredClone({objects,progression}));
    if (undo.length > 30) undo.shift();
  }

  function selectionRotation(entry) {
    if (!entry) return null;
    if (entry.end) return (Math.round(Math.atan2(entry.end[1]-entry.y,entry.end[0]-entry.x)*180/Math.PI)+360)%360;
    return (isPlayer(entry) || selectionCanTurn(entry)) ? entry.rotation || 0 : null;
  }

  function drawBoard() {
    const objects = exercise().objects;
    const entry = objects[selected];
    let grip = null;
    if (tool === 'select' && entry && !entry.end && selectionRotation(entry) !== null) {
      grip = rotationGrip(entry);
    }
    const boardObjects = playback ? objects.filter(object => !object.end) : objects;
    drawField(canvas,boardObjects,view3d,angle,playback ? -1 : selected,routeStart,viewport,screenUnits(1),playback ? null : grip,playback?.hiddenObjects,zoneCorners,showZones.checked,alignment,undefined,canvas,showGrid && !playback,pitchSettings(exercise()),playback ? null : group);
    if (!playback || view3d) gpu?.hide();
    if (playback && !playback.running) drawPreviewFrame(playback.elapsed,true);
  }

  function queueBoard() {
    if (frame !== null) return;
    frame = requestAnimationFrame(() => {
      frame = null;
      if (canvas.isConnected) drawBoard();
    });
  }

  function updatePreview() {
    const objects = exercise().objects;
    const progression = exercise().progression;
    if (progression?.active && progressionLayout(objects,progression)) {
      if (!playback) timeline.max = Math.ceil(exercisePlan().duration);
      updatePlaybackControls();
      find('[data-preview-controls]').hidden = false;
      find('[data-preview-mode]').textContent = 'Tiro · 1 contro 1 · 2 contro 1 · 2 contro 2';
      return;
    }
    const hasPass = objects.some(isPass);
    const hasRun = objects.some(isRun);
    const hasCircuit = objects.filter(isCircuitEquipment).length >= 2;
    const hasPressing = objects.some(player => isPressing(player) &&
      (pressingTarget(player,objects) || hasPass || objects.some(object => object.type === 'ball')));
    const playable = hasPass || hasRun || hasCircuit || hasPressing;
    find('[data-preview-controls]').hidden = !playable;
    if (!playback) timeline.max = playable ? Math.ceil(exercisePlan().duration) : 0;
    updatePlaybackControls();
    find('[data-preview-mode]').textContent = [
      hasPass && 'Azioni con palla in ordine numerico',
      hasPressing && 'Pressing',
      hasRun ? 'Percorsi dinamici · anteprima traiettorie' : hasCircuit && 'Percorso tra gli attrezzi'
    ].filter(Boolean).join(' · ');
  }

  const timeline = find('[data-timeline]');
  const timeLabel = find('[data-time]');
  const cueLabel = find('[data-cue]');
  const phaseStrip = find('[data-phase-strip]');
  const playbackRate = find('[data-playback-rate]');
  const actionList = find('[data-action-list]');
  let lastActionMarkup = '';

  function updateActionEditor() {
    const objects = exercise().objects;
    const items = editableActions(objects);
    const markup = items.map(({index,label},order) =>
      `<li><button type="button" data-action-index="${index}" aria-pressed="${selected === index}" ${busy ? 'disabled' : ''}><b>${order+1}.</b> ${escapeHtml(label)}</button></li>`).join('');
    if (markup !== lastActionMarkup) {
      // Preserve list scroll when the order/selection changes on a small screen.
      const offset = actionList.scrollTop;
      actionList.innerHTML = markup;
      actionList.scrollTop = offset;
      lastActionMarkup = markup;
    }
    const count = find('[data-action-count]');
    const countText = items.length ? `(${items.length})` : '';
    if (count.textContent !== countText) count.textContent = countText;
    const help = find('[data-sequence-help]');
    const text = items.length ? 'Tocca un’azione per selezionarla e cambiarne ordine, atleta, velocità o partenza.'
      : 'Scegli un’azione, poi tocca sul campo partenza e arrivo. Per il pressing, tocca chi deve inseguire.';
    if (help.textContent !== text) help.textContent = text;
  }

  function showPhaseStrip(phases) {
    phaseStrip.replaceChildren(...phases.map(({start,label},index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.phaseIndex = index;
      const time = document.createElement('time');
      time.textContent = `${(start/1000).toFixed(1)} s`;
      const caption = document.createElement('span');
      caption.textContent = label;
      button.append(time,caption);
      return button;
    }));
    phaseStrip.hidden = !phases.length;
  }

  function updatePlaybackControls() {
    const running = Boolean(playback?.running);
    const position = playback?.elapsed ?? 0;
    timeline.value = position;
    timeline.disabled = busy || Number(timeline.max) === 0;
    timeLabel.value = `${(position/1000).toFixed(1)} / ${(Number(timeline.max)/1000).toFixed(1)} s`;
    action('preview').innerHTML = running ? '❚❚ Pausa' : icon('play') + ' Riproduci';
    action('preview-reset').hidden = !playback;
  }

  function pausePreview() {
    if (!playback) return;
    cancelAnimationFrame(playback.frame);
    playback.running = false;
    updatePlaybackControls();
  }

  function stopPreview() {
    if (!playback) return;
    pausePreview();
    playback = null;
    previewCanvas.hidden = true;
    gpu?.hide();
    cueLabel.hidden = true;
    cueLabel.textContent = '';
    showPhaseStrip([]);
    updatePlaybackControls();
    queueBoard();
  }

  function initializePreview(plan) {
    if (!plan.duration) return false;
    if(chaining) { setTool('select'); paint(true); }
    const phases = playbackPhases(plan,exercise().objects);
    playback = {frame:null,hiddenObjects:plan.hiddenObjects,plan,phases,elapsed:0,running:false};
    showPhaseStrip(phases);
    timeline.max = Math.ceil(plan.duration);
    previewCanvas.hidden = false;
    drawBoard();
    return true;
  }

  function drawPreviewFrame(elapsed,force = false) {
    if (!playback) return;
    const context = previewCanvas.getContext('2d');
    const engine = view3d ? null : gpu;
    const {plan} = playback;
    playback.elapsed = Math.min(elapsed,plan.duration);
    context.clearRect(0,0,previewCanvas.width,previewCanvas.height);
    try {
      engine?.begin();
      renderPreview(context,plan,playback.elapsed,viewport,previewCanvas,true,engine);
      engine?.end();
    } catch (error) {
      gpu?.destroy();
      gpuFailed = true;
      gpu = null;
      context.clearRect(0,0,previewCanvas.width,previewCanvas.height);
      renderPreview(context,plan,playback.elapsed,viewport);
    }
    if (force || playback.lastUiUpdate === undefined ||
        Math.abs(playback.elapsed-playback.lastUiUpdate) >= 100 || playback.elapsed === plan.duration) {
      playback.lastUiUpdate = playback.elapsed;
      timeline.value = playback.elapsed;
      timeLabel.value = `${(playback.elapsed/1000).toFixed(1)} / ${(plan.duration/1000).toFixed(1)} s`;
      const current = playback.phases.findLastIndex(phase => phase.start <= playback.elapsed);
      if (current !== playback.currentPhase) {
        phaseStrip.children[playback.currentPhase]?.removeAttribute('aria-current');
        phaseStrip.children[current]?.setAttribute('aria-current','true');
        playback.currentPhase = current;
      }
      const cue = playback.elapsed >= plan.duration ? 'Sequenza completata'
        : playbackCue(plan,playback.phases,playback.elapsed);
      if (cueLabel.textContent !== cue) cueLabel.textContent = cue;
      cueLabel.hidden = !cue;
    }
  }

  function startPreview(plan = playback?.plan ?? exercisePlan()) {
    if (!playback && !initializePreview(plan)) return;
    if (playback.elapsed >= plan.duration) drawPreviewFrame(0,true);
    playback.running = true;
    updatePlaybackControls();
    let lastFrame;
    function tick(time) {
      if (!playback || !canvas.isConnected) return stopPreview();
      const elapsed = lastFrame == null ? 0 : clamp(time-lastFrame,0,100);
      lastFrame = time;
      drawPreviewFrame(playback.elapsed + elapsed * Number(playbackRate.value || 1));
      if (playback.elapsed >= plan.duration) pausePreview();
      else playback.frame = requestAnimationFrame(tick);
    }
    playback.frame = requestAnimationFrame(tick);
  }

  timeline.oninput = () => {
    const elapsed = Number(timeline.value);
    if (!playback && !initializePreview(exercisePlan())) return;
    pausePreview();
    drawPreviewFrame(elapsed,true);
  };

  function renderPreview(context,plan,elapsed,{zoom,x:offsetX,y:offsetY},projection = context.canvas,showArrows = true,engine = null, cinema = false) {
    const is3d = !cinema && view3d;
    const actor=(ctx,x,y,scale,perspective,direction,bib,stride,number,movement,effort)=>engine?engine.player(x,y,scale,direction,bib,number,movement,effort):drawFootballer(ctx,x,y,scale,perspective,direction,bib,stride,number,movement,effort);
    const ball=(ctx,x,y,scale)=>engine?engine.ball(x,y,scale):drawBall(ctx,x,y,scale);
    const unit = actorUnit(projection)*zoom;
    const at = (x,y,z) => {
      const [px,py] = projectPoint(projection,is3d,angle,x,y,z);
      return [px*zoom+offsetX,py*zoom+offsetY];
    };
    if (showArrows) {
      if (plan.phases) drawProgressionArrows(context,plan,elapsed,at,unit);
      else if (projection === previewCanvas) drawLiveRoutes(context,plan,elapsed,at,unit);
    }
    let dribblePosition;
    for (const {player,bib,steps} of plan.runners) {
      if (player && (!steps.length || elapsed < steps[0].start)) {
        const rotation = (player.rotation || 0)*Math.PI/180;
        const [x,y] = at(player.x,player.y);
        const [tx,ty] = at(player.x+Math.cos(rotation),player.y+Math.sin(rotation));
        actor(context,x,y,unit*(is3d ? 1.25 : 1.55),is3d,Math.atan2(ty-y,tx-x),bib,0,playerLabel(player));
        continue;
      }
      const {step,progress} = runnerPosition(steps,elapsed);
      const pursuit = step.pressureTrack && samplePressing(step.pressureTrack,(elapsed-step.start)/1000);
      const routePosition = pointAlongRoute(step.route,progress);
      const {x,y} = pursuit || routePosition;
      const {distance} = routePosition;
      if (step.kind === 'conduzione' && elapsed >= step.start && elapsed <= step.end) {
        dribblePosition = {x,y,progress,segment:routePosition.segment};
      }
      const active = elapsed >= step.start && elapsed < step.end;
      const rise = active ? step.route.jumps.reduce((jump,d) => {
        const phase = Math.abs(d-distance)/2.8;
        return Math.max(jump,phase < 1 ? Math.cos(phase*Math.PI/2) : 0);
      },0) : 0;
      const [groundX,groundY] = at(x,y);
      const [px,py] = at(x,y,is3d ? rise*6 : 0);
      context.beginPath();
      context.ellipse(groundX,groundY+2*unit,9*unit,3*unit,0,0,Math.PI*2);
      context.fillStyle = '#102218a0';
      context.fill();
      const look = Math.min(.16,1.25/step.route.length);
      const ahead = pointAlongRoute(step.route,Math.min(1,progress+look));
      const back = pointAlongRoute(step.route,Math.max(0,progress-look));
      const [aheadX,aheadY] = at(ahead.x,ahead.y);
      const [backX,backY] = at(back.x,back.y);
      let direction = Math.atan2(aheadY-backY,aheadX-backX);
      if (pursuit) {
        const [tx,ty] = at(x+Math.cos(pursuit.heading),y+Math.sin(pursuit.heading));
        direction = Math.atan2(ty-groundY,tx-groundX);
      }
      const moving = active && progress > 0 && progress < 1;
      const ladder = step.route.ladders?.find(l=>Math.abs(distance-l.center)<l.half);
      const movement = rise>.08 ? 'jumps' : ladder && (!step.arrow?.movement || ['run','auto'].includes(step.arrow.movement)) ? 'high' : colorKey(movements,step.arrow?.movement,'run');
      if ((movement === 'lateral' || movement === 'lateralHurdles' || step.arrow?.movement==='lateralHurdles') && player) {
        const facing = step.arrow?.movement==='lateralHurdles' ? Math.atan2(ahead.y-back.y,ahead.x-back.x)+Math.PI/2 : (player.rotation || 0)*Math.PI/180;
        const [faceX,faceY] = at(x+Math.cos(facing),y+Math.sin(facing));
        direction = Math.atan2(faceY-groundY,faceX-groundX);
      }
      const [,cadence,lift] = movements[movement];
      const fade = moving ? Math.min(1,progress*12,(1-progress)*12) : 0;
      const phase = ladder ? (distance-ladder.center+ladder.half)*Math.PI : distance*cadence*2*Math.PI/8;
      const stride = Math.sin(phase)*fade;
      const jump = rise>.08 ? rise : (1-Math.cos(phase))*.5*fade;
      const bounce = lift*(movement === 'jumps' ? jump : Math.abs(stride));
      const kick = player && plan.passes.find(pass => pass.actor === player && pass.arrow?.foot &&
        elapsed >= pass.start-100 && elapsed <= pass.start+180);
      let kickStride = stride;
      if (kick) {
        const [targetX,targetY] = at(...kick.route.segments[0].b);
        const target = Math.atan2(targetY-groundY,targetX-groundX);
        const turn = Math.atan2(Math.sin(target-direction),Math.cos(target-direction));
        const weight = clamp(Math.min((elapsed-kick.start+100)/100,(kick.start+180-elapsed)/120),0,1);
        direction += turn*weight*weight*(3-2*weight);
        kickStride = (kick.arrow.foot === 'right' ? 1 : -1)*weight;
      }
      actor(context,px,(is3d ? py : py-rise*12*unit)-bounce*unit,
        unit*(is3d ? 1.25 : 1.55),is3d,direction,bib,kickStride,
        playerLabel(player),kick ? 'kick' : movement,jump);
      // The Canvas label remains visible with the Pixi token and in exports.
      if (kick && !is3d && !cinema) {
        context.save();
        context.font = `bold ${Math.round(13*unit)}px system-ui, sans-serif`;
        context.textAlign = 'center';
        context.lineJoin = 'round';
        context.lineWidth = 3*unit;
        context.strokeStyle = '#18131c';
        context.fillStyle = '#fff';
        const label = kick.arrow.foot === 'right' ? 'DX' : 'SX';
        context.strokeText(label,px,py+38*unit);
        context.fillText(label,px,py+38*unit);
        context.restore();
      }
    }

    if (plan.passes.length) {
      const tracked = sampleBallTrack(plan.passes,elapsed);
      const {step} = tracked;
      const {x,y,segment,progress} = step.kind === 'conduzione' && dribblePosition
        ? dribblePosition : tracked;
      const [px,ground] = at(x,y);
      // A consistent visual offset keeps possession legible without bending a straight pass.
      const offset=(cinema && step.kind!=='conduzione') ? 26*unit*((step.actor?1-progress:0)+(step.receiver?progress:0)) : 0;
      const py=ground+offset;
      if (cinema && step.kind !== 'conduzione' && elapsed>step.start && elapsed<step.end) {
        const previous = pointAlongRoute(step.route,Math.max(0,progress-95/step.duration));
        const tail = at(previous.x,previous.y);
        tail[1]+=offset;
        if(Math.hypot(px-tail[0],py-tail[1])>1){
          const trace=context.createLinearGradient(...tail,px,py);
          trace.addColorStop(0,'#ffe87600');trace.addColorStop(1,'#ffe876dd');
          context.beginPath();context.moveTo(...tail);context.lineTo(px,py);
          context.lineWidth=2.2*unit;context.lineCap='round';context.strokeStyle=trace;context.stroke();
        }
      }
      if (step.kind === 'conduzione') {
        const [ax,ay] = at(...segment.a);
        const [bx,by] = at(...segment.b);
        const length = Math.hypot(bx-ax,by-ay) || 1;
        const blend=Math.min(1,progress*9,(1-progress)*9);
        const lead=blend*18*unit;
        if(cinema && step.actor){
          const heading=Math.atan2(by-ay,bx-ax);
          const turn=Math.atan2(Math.sin(heading-Math.PI/2),Math.cos(heading-Math.PI/2));
          const angle=Math.PI/2+turn*blend*blend*(3-2*blend);
          ball(context,px+26*unit*Math.cos(angle),py+26*unit*Math.sin(angle),unit);
        } else ball(context,px+(bx-ax)/length*lead,py+(by-ay)/length*lead,unit);
      } else ball(context,px,py,unit);
    }
    if (plan.phases && !cinema) {
      const phase = plan.phases.findLast(phase => elapsed >= phase.start) ?? plan.phases[0];
      const size = Math.round(Math.min(context.canvas.width,context.canvas.height)*.045);
      context.font = `bold ${size}px system-ui, sans-serif`;
      context.textAlign = 'center';
      context.lineWidth = 5;
      context.strokeStyle = '#102218';
      context.strokeText(phase.label,context.canvas.width/2,size*1.4);
      context.fillStyle = '#fff';
      context.fillText(phase.label,context.canvas.width/2,size*1.4);
    }
  }

  function exercisePlan() {
    const {objects,progression} = exercise();
    const layout = progression?.active && progressionLayout(objects,progression);
    return layout ? buildProgression(objects,layout,progression) : previewPlan(objects);
  }

  function clearVideo() {
    if (!videoDownload.hidden) URL.revokeObjectURL(videoDownload.href);
    videoDownload.hidden = true;
    videoDownload.removeAttribute('href');
    videoStatus.textContent = '';
  }

  async function exportAnimation(showArrows) {
    const objects = exercise().objects;
    const plan = exercisePlan();
    clearVideo();
    if (!plan.duration) {
      videoStatus.textContent = 'Aggiungi un percorso o un passaggio per esportare il video.';
      return;
    }

    const board = document.createElement('canvas');
    if (!board.captureStream || !window.MediaRecorder) {
      videoStatus.textContent = 'Esportazione video non disponibile in questo browser.';
      return;
    }
    setBusy(true);
    videoStatus.textContent = 'Preparazione video…';
    const framing = find('[data-video-framing]').value;
    const projection = {width:1200,height:800};
    if (portrait && !view3d && framing === 'full') Object.assign(projection,{width:800,height:1250});
    const framingObjects = plan.phases ? objects.filter(object => !object.end) : objects;
    const frame = videoFrame(projection,framingObjects,plan,view3d,angle,framing);
    board.width = frame.width;
    board.height = frame.height;
    const camera = {zoom:1,x:-frame.x,y:-frame.y};
    const recording = document.createElement('canvas');
    recording.width = frame.width;
    recording.height = frame.height;
    const context = recording.getContext('2d');
    const title = exercise().title.trim() || session.title.trim() || 'Esercizio';
    let stream;
    try {
      const boardObjects = showArrows && !plan.phases ? objects : objects.filter(object => !object.end);
      drawField(board,boardObjects,view3d,angle,-1,null,camera,1,null,plan.hiddenObjects,[],true,null,frame,projection,false,pitchSettings(exercise()));
      const draw = elapsed => {
        context.drawImage(board,0,0);
        renderPreview(context,plan,elapsed,camera,projection,showArrows);
      };
      draw(0);
      stream = recording.captureStream(60);
      const mimeType = ['video/mp4','video/webm;codecs=vp8','video/webm']
        .find(type => MediaRecorder.isTypeSupported(type));
      const recorder = new MediaRecorder(stream,{...(mimeType ? {mimeType} : {}),videoBitsPerSecond:8000000});
      const duration = plan.duration + 450;
      const video = await recordTrainingVideo(recorder,duration,time => {
        if (!host.isConnected) return false;
        draw(time);
        return true;
      });
      if (!host.isConnected) return;
      const extension = video.type.startsWith('video/mp4') ? 'mp4' : 'webm';
      const filename = title.replace(/[^\p{L}\p{N}]+/gu,'-').replace(/^-|-$/g,'').slice(0,80) || 'Esercizio';
      videoDownload.href = URL.createObjectURL(video);
      videoDownload.download = `${filename}-${showArrows ? "con-frecce" : "senza-frecce"}.${extension}`;
      videoDownload.hidden = false;
      videoStatus.textContent = 'Video pronto.';
    } catch (error) {
      console.error(error);
      videoStatus.textContent = 'Esportazione video non riuscita. Riprova.';
    } finally {
      stream?.getTracks().forEach(track => track.stop());
      if (host.isConnected) setBusy(false);
    }
  }

  function paint(selectionOnly = false) {
    updateActionEditor();
    const objects = exercise().objects;
    const entry = objects[selected];
    const rotation = selectionRotation(entry);
    queueBoard();
    if (!selectionOnly) updatePreview();
    canvas.dataset.mode = tool;
    action('remove-object').disabled = busy || !entry;
    action('rotate-object').disabled = action('object-left').disabled = busy || rotation === null;
    action('undo').disabled = busy || !undo.length;
    action('zoom-in').disabled = busy || viewport.zoom >= 4;
    action('zoom-out').disabled = busy || viewport.zoom <= 1;
    find('[data-show-zones]').hidden = !objects.some(isZone);
    find('[data-coordinates]').hidden = !canAlign(entry);
    if (canAlign(entry)) {
      field('pitch-x').value = Number(entry.x.toFixed(2));
      field('pitch-y').value = Number(entry.y.toFixed(2));
    }
    const markerDefault = (entry?.type === 'hoop' || tool === 'hoop') ? hoopColor : discColor;
    find('[data-disc-color]').hidden = !hasMarkerColor(entry) && !['disc','hoop'].includes(tool);
    field('disc-color').value = hasMarkerColor(entry) ? colorKey(discColors,entry.color,markerDefault) : markerDefault;
    find('[data-arrange]').hidden = tool !== 'multi';
    find('[data-group-count]').textContent = group.size === 1 ? '1 attrezzo selezionato' : `${group.size} attrezzi selezionati`;
    action('arrange-row').disabled = action('arrange-column').disabled = busy || group.size < 2;
    action('quarter-turn').disabled = busy || !group.size;
    find('[data-ladder-controls]').hidden = tool !== 'select' || entry?.type !== 'ladder';
    find('[data-ladder-count]').textContent = `Scaletta · ${ladderRungs(entry)} pioli`;
    action('ladder-shorter').disabled = busy || ladderRungs(entry) <= 3;
    action('ladder-longer').disabled = busy || ladderRungs(entry) >= 13;
    find('[data-zone-shape]').hidden = tool !== 'zone';
    find('[data-zone-color]').hidden = !isZone(entry) && tool !== 'zone';
    field('zone-color').value = isZone(entry) ? colorKey(zoneColors,entry.color,'blue') : zoneColor;
    const bibTarget = isPlayer(entry) ? entry : null;
    const bibTool = isPlayer({type:tool}) ? tool : null;
    find('[data-bib]').hidden = !bibTarget && !bibTool;
    field('bib').value = bibTarget ? playerBib(bibTarget) : bibPreferences[bibTool] ?? 'red';
    find('[data-player-number]').hidden = !isPlayer(entry);
    field('player-number').value = entry?.number ?? '';
    const actionIndexes = objects.flatMap((object,i) => object.end ? [i] : []);
    const sequenceIndex = actionIndexes.indexOf(selected);
    find('[data-sequence]').hidden = sequenceIndex < 0;
    action('action-earlier').disabled = busy || sequenceIndex <= 0;
    action('action-later').disabled = busy || sequenceIndex < 0 || sequenceIndex === actionIndexes.length-1;
    find('[data-actor]').hidden = !entry?.end;
    if (entry?.end) {
      find('[data-actor-label]').textContent = entry.type === 'pass' ? 'Chi passa' : 'Chi esegue';
      showPlayerOptions('actor','Automatico',entry.actorId);
    }
    find('[data-receiver]').hidden = !(isPass(entry) && entry.type === 'pass');
    if (entry?.type === 'pass') {
      showPlayerOptions('receiver','Destinazione della freccia',entry.receiverId,
        objects.find(player => player.id && player.id === entry.actorId));
    }
    find('[data-pass-timing]').hidden = entry?.type !== 'pass' || !entry?.receiverId;
    field('pass-timing').value = entry?.receiveAtEnd ? 'arrival' : '';
    find('[data-pass-foot]').hidden = entry?.type !== 'pass';
    field('pass-foot').value = entry?.foot ?? '';
    find('[data-movement]').hidden = !(isRun(entry)||entry?.type==='dribble');
    field('movement').value = colorKey(movements,entry?.movement,'auto');
    find('[data-pressure-speed]').hidden = !isPlayer(entry);
    find('[data-pressure-target]').hidden = !isPressing(entry);
    action('test-pressing').hidden = !isPressing(entry);
    find('[data-pressure-after]').hidden = !isPressing(entry);
    if (isPressing(entry)) {
      const choices = [];
      let ballNumber = 0;
      let runNumber = 0;
      objects.forEach((object,index) => {
        if (isPass(object)) choices.push(new Option(`Dopo ${equipment[object.type]} ${++ballNumber}`,String(index)));
        else if (isRun(object)) choices.push(new Option(`Dopo corsa ${++runNumber}`,String(index)));
      });
      const after = field('pressure-after');
      after.replaceChildren(new Option('Subito',''),...choices);
      const trigger = pressingTrigger(entry,objects);
      after.value = trigger ? String(objects.indexOf(trigger)) : '';
    }
    const pressingStatus = find('[data-pressing-status]');
    pressingStatus.hidden = true;
    pressingStatus.textContent = '';
    if (isPressing(entry)) showPlayerOptions('pressure-target','Palla',entry.pressureTargetId,entry);
    field('pressure-speed').value = String(isPressing(entry) ? entry.pressureSpeed : 0);
    find('[data-pressure-start]').hidden = !isPressing(entry) || Boolean(pressingTarget(entry,objects)) || !objects.some(isPass);
    field('pressure-start').value = entry?.pressureStart === 'arrival' ? 'arrival' : 'departure';
    const runStart = field('run-start');
    find('[data-run-speed]').hidden = !isRun(entry);
    field('run-speed').value = String(arrowSpeed(entry,runSpeeds));
    find('[data-pass-speed]').hidden = !isPass(entry);
    find('[data-ball-speed-label]').textContent = entry?.type === 'dribble' ? 'Velocità guida palla' : entry?.type === 'shot' ? 'Velocità tiro' : 'Velocità passaggio';
    field('pass-speed').value = String(arrowSpeed(entry,passSpeeds));
    find('[data-run-start]').hidden = !isRun(entry);
    if (entry && isRun(entry)) {
      const ballActions = objects.filter(isPass);
      const passCount = ballActions.length;
      const earlierRuns = objects.slice(0,selected).filter(isRun);
      runStart.replaceChildren(new Option(entry.actorId ? 'In sequenza' : 'Automatica', ''),
        new Option('Subito','0'),
        ...ballActions.map((arrow,i) => new Option(`Dopo ${equipment[arrow.type]} ${i+1}`,String(i+1))),
        ...earlierRuns.map((arrow,i) => {
          const runner = objects.find(player => player.id && player.id === arrow.actorId);
          const label = playerLabel(runner);
          return new Option(`Dopo percorso ${i+1}${label ? ' · '+label : ''}`,`run:${objects.indexOf(arrow)}`);
        }));
      const trigger = earlierRuns.find(arrow => arrow.id && arrow.id === entry.afterRunId);
      runStart.value = trigger ? `run:${objects.indexOf(trigger)}`
        : entry.afterPass == null && entry.actorId ? '' : String(runStartPass(entry,passCount));
      runStart.disabled = busy || (!passCount && !earlierRuns.length);
    }
    const height = field('height');
    find('[data-height]').hidden = entry?.type !== 'hurdle' && tool !== 'hurdle';
    if (entry?.type === 'hurdle') height.value = entry.height || 15;
    find('[data-rotation]').hidden = rotation === null;
    if (document.activeElement !== field('rotation')) field('rotation').value = rotation ?? '';
    find('[data-selection]').textContent = entry
      ? equipment[entry.type] + (entry.number ? ' ' + entry.number : '') + (sequenceIndex >= 0 ? ' · Sequenza ' + (sequenceIndex+1) : '')
      : 'Nessun elemento selezionato';
    find('[data-hint]').textContent = chaining ? (routeStart?'Tocca il prossimo destinatario. Premi di nuovo Passaggi in serie per finire.':'Tocca chi parte, poi i compagni in ordine di passaggio.')
      : tool === 'multi' ? group.size ? 'Trascina un attrezzo selezionato per spostare il gruppo, oppure usa i comandi qui sopra.' : 'Tocca gli attrezzi che vuoi sistemare insieme.'
      : tool === 'pan' ? 'Trascina per spostare l’inquadratura.'
      : tool === 'pressing' ? 'Tocca il calciatore che deve fare pressing.'
      : tool === 'zone' ? (zoneShape.value === 'free'
        ? `Tocca quattro cinesini sul campo. ${zoneCorners.length}/4 selezionati.`
        : `Tocca due cinesini allineati in orizzontale o in verticale. ${zoneCorners.length}/2 selezionati.`)
      : isPlaceableTool(tool) && (alignObjects || snapToGrid) ? 'Tocca per posizionare o trascina seguendo le guide.'
      : isZone(entry) ? 'Per modificare il perimetro, sposta i cinesini ai vertici.'
      : routeStart ? 'Tocca la destinazione della freccia.'
      : tool === 'select' && entry?.end ? 'Trascina i cerchi alle estremità per cambiare la lunghezza o il rombo centrale per curvare la freccia.'
      : tool === 'select' && rotation !== null ? 'Trascina l’elemento per spostarlo o la maniglia ↻ per ruotarlo.'
      : tool === 'select' ? 'Tocca per selezionare un elemento o trascinalo per spostarlo.'
      : tool === 'run' || isBallAction({type:tool}) ? 'Tocca il punto di partenza della freccia.'
      : 'Tocca più punti sul campo per aggiungere: ' + equipment[tool] + '.';
  }

  let chaining=false;
  function setTool(next) {
    chaining=false;
    action('chain').setAttribute('aria-pressed','false');
    group.clear();
    tool = next;
    if (tool === 'multi') selected = -1;
    zoneCorners.length = 0;
    alignment = null;
    routeStart = null;
    routeActor = null;
    if (tool !== 'select' && tool !== 'pan') selected = -1;
    host.querySelectorAll('[data-tool]').forEach(button =>
      button.setAttribute('aria-pressed', String(button.dataset.tool === tool)));
  }

  function cameraFor(zoom, screenPoint, worldPoint) {
    return {
      zoom,
      x:clamp(screenPoint[0]-worldPoint[0]*zoom,canvas.width*(1-zoom),0),
      y:clamp(screenPoint[1]-worldPoint[1]*zoom,canvas.height*(1-zoom),0)
    };
  }

  function zoomAt(zoom, point) {
    viewport = cameraFor(clamp(zoom,1,4), point, viewPoint(point, viewport));
    paint();
  }

  function boardRect() {
    const rect = canvas.getBoundingClientRect();
    const scale = Math.min(rect.width/canvas.width,rect.height/canvas.height);
    return {x:rect.left+(rect.width-canvas.width*scale)/2,y:rect.top+(rect.height-canvas.height*scale)/2,scale};
  }

  function screenPoint(event) {
    const {x,y,scale} = boardRect();
    return [(event.clientX-x)/scale,(event.clientY-y)/scale];
  }

  function pitchPoint(point) {
    return unproject(canvas,view3d,angle,viewPoint(point,viewport));
  }

  function setBoardOrientation() {
    const vertical = portrait && !view3d;
    const width = vertical ? 960 : 1500;
    const height = vertical ? 1500 : 1000;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = previewCanvas.width = width;
      canvas.height = previewCanvas.height = height;
    }
    cinemaBoard.dataset.orientation = vertical ? 'portrait' : 'landscape';
    action('orientation').hidden = view3d;
    action('orientation').setAttribute('aria-pressed',String(vertical));
    action('orientation').textContent = vertical ? 'Orizzontale' : 'Verticale';
    updatePitchControls();
    fit();
  }

  function fit(usePreset = true) {
    viewport = pitchCamera(canvas,usePreset ? pitchSettings(exercise()).crop : 'full',
      (x,y) => projectPoint(canvas,view3d,angle,x,y));
  }

  function updatePitchControls() {
    const {layout,format,surface,crop} = pitchSettings(exercise());
    field('pitch-lines').value = layout;
    field('pitch-format').value = format;
    field('pitch-surface').value = surface;
    for (const option of field('pitch-crop').options) {
      const [label,,vertical] = crops[option.value];
      option.textContent = portrait && !view3d ? vertical ?? label : label;
    }
    field('pitch-crop').value = crop;
    find('[data-pitch-summary]').textContent = formats[format][0]+' · '+field('pitch-crop').selectedOptions[0].textContent;
  }

  const screenUnits = pixels => pixels/(boardRect().scale || 1);
  const at = (x,y,z) => {
    const [px,py] = projectPoint(canvas,view3d,angle,x,y,z);
    return [px*viewport.zoom+viewport.x,py*viewport.zoom+viewport.y];
  };

  function rotationGrip(entry) {
    const center = at(entry.x,entry.y);
    if (center[0] < 0 || center[0] > canvas.width || center[1] < 0 || center[1] > canvas.height) return null;
    const radians = (entry.rotation || 0)*Math.PI/180;
    const tip = at(entry.x+Math.cos(radians),entry.y+Math.sin(radians));
    const dx = tip[0]-center[0];
    const dy = tip[1]-center[1];
    const length = Math.hypot(dx,dy) || 1;
    const reach = screenUnits(34)/length;
    const [gx,gy] = [center[0]+dx*reach,center[1]+dy*reach];
    const margin = screenUnits(13);
    return {center,point:[clamp(gx,margin,canvas.width-margin),clamp(gy,margin,canvas.height-margin)]};
  }

  function dragAngle(object,x,y) {
    return Math.atan2(y-object.y,x-object.x)*180/Math.PI;
  }

  function pickHandle(entry,point) {
    if (!entry) return null;
    if (!entry.end) {
      if (selectionRotation(entry) === null) return null;
      const grip = rotationGrip(entry);
      if (!grip) return null;
      const [x,y] = grip.point;
      return Math.hypot(point[0]-x,point[1]-y) <= screenUnits(16) ? 'rotation' : null;
    }
    let best = screenUnits(17);
    let picked = null;
    for (const [handle,position] of Object.entries(routeHandles(entry))) {
      const [x,y] = at(...position);
      const distance = Math.hypot(point[0]-x,point[1]-y);
      if (distance <= best) {
        best = distance;
        picked = handle;
      }
    }
    return picked;
  }

  function pickObject(point, accepts = object => !isZone(object)) {
    let best = screenUnits(21);
    let picked = -1;
    exercise().objects.forEach((entry,index) => {
      if (!accepts(entry)) return;
      const base = at(entry.x,entry.y);
      let distance = Math.hypot(point[0]-base[0],point[1]-base[1]);
      if (entry.type === 'ladder') {
        const h = ladderHalf(entry), r = (entry.rotation || 0)*Math.PI/180;
        const a = at(entry.x+h*Math.sin(r),entry.y-h*Math.cos(r));
        const b = at(entry.x-h*Math.sin(r),entry.y+h*Math.cos(r));
        distance = segmentDistance(point,a,b);
      }
      if (entry.end) {
        const points = routePoints(entry).map(p => at(...p));
        distance = Math.min(...points.slice(1).map((p,i) => segmentDistance(point,points[i],p)));
      }
      const z = {hurdle:(entry.height || 15)/10,goal:3,player:4.5,opponent:4.5,pole:6,cone:2.9}[entry.type];
      if (view3d && z) distance = segmentDistance(point,base,at(entry.x,entry.y,z));
      if (distance <= best) {
        best = distance;
        picked = index;
      }
    });
    return picked;
  }

  function placeZone(point) {
    const objects = exercise().objects;
    const index = pickObject(point,isDisc);
    if (index < 0) return;
    const existing = zoneCorners.indexOf(index);
    if (existing >= 0) {
      zoneCorners.splice(existing,1);
      return paint();
    }

    const corners = [...zoneCorners,index];
    const shape = zoneShape.value;
    if (corners.length < (shape === 'free' ? 4 : 2)) {
      zoneCorners.push(index);
      return paint();
    }
    const discs = corners.map(index => objects[index]);
    const points = discs.map(({x,y}) => [x,y]);
    let side = 1;
    if (shape !== 'free') {
      const [[ax,ay],[bx,by]] = points;
      if (Math.hypot(bx-ax,by-ay) < 0.5 || (ax !== bx && ay !== by)) {
        find('[data-hint]').textContent = 'Scegli un secondo cinesino sulla stessa riga o colonna.';
        return;
      }
      const fits = direction => presetZonePoints(points,shape,direction).every(([x,y]) =>
        x >= 0 && x <= 100 && y >= 0 && y <= 64);
      if (!fits(side)) side = -1;
      if (!fits(side)) {
        find('[data-hint]').textContent = 'La forma supera i bordi del campo. Scegli due cinesini più vicini o più centrati.';
        return;
      }
    } else if (!sortZonePoints(points).length) {
      find('[data-hint]').textContent = 'Scegli un altro cinesino per ottenere un’area con quattro vertici distinti.';
      return;
    }
    snapshot();
    showZones.checked = true;
    const discIds = discs.map(disc => disc.id ??= crypto.randomUUID());
    const zone = {type:'zone',discIds,color:zoneColor};
    if (shape !== 'free') Object.assign(zone,{shape,side});
    selected = objects.push(zone)-1;
    setTool('select');
    markDirty();
    paint();
  }

  function configurePressing(playerIndex) {
    const player = exercise().objects[playerIndex];
    if (!isPlayer(player)) return;
    const current = exercise();
    if (!isPressing(player) || current.progression?.active) {
      snapshot();
      if (!isPressing(player)) player.pressureSpeed = 1;
      if (current.progression?.active) current.progression.active = false;
      clearVideo();
      markDirty();
    }
    selected = playerIndex;
    setTool('select');
    paint();
    field('pressure-target').scrollIntoView({block:'nearest'});
  }

  function startRoute(point) {
    const actor = exercise().objects[pickObject(point,isPlayer)];
    routeActor = actor ?? null;
    routeStart = actor ? [actor.x,actor.y] : pitchPoint(point);
  }

  function place(point) {
    if (tool === 'pressing') return configurePressing(pickObject(point,isPlayer));
    if (tool === 'multi') {
      const index = pickObject(point,isCircuitEquipment);
      if (index >= 0) group.has(index) ? group.delete(index) : group.add(index);
      return paint();
    }
    const [x,y] = pitchPoint(point);
    if (x < 0 || x > 100 || y < 0 || y > 64) return;
    const objects = exercise().objects;
    if (objects.length >= 90) {
      find('[data-hint]').textContent = 'Massimo 90 elementi per esercizio.';
      return;
    }
    if (tool === 'zone') return placeZone(point);
    const entry = {type:tool,x,y};
    if (isPlaceableTool(tool)) [entry.x,entry.y] = alignPoint([x,y]).point;
    if (hasMarkerColor(entry)) entry.color = tool === 'hoop' ? hoopColor : discColor;
    if (tool === 'run' || isBallAction({type:tool})) {
      if (!routeStart) {
        startRoute(point);
        paint();
        return;
      }
      if (Math.hypot(x-routeStart[0],y-routeStart[1]) < 1) return;
      [entry.x,entry.y] = routeStart;
      entry.end = [x,y];
      const receiver = tool === 'pass' ? objects[pickObject(point,isPlayer)] : null;
      snapshot();
      if (routeActor) entry.actorId = routeActor.id ??= crypto.randomUUID();
      if (receiver && receiver !== routeActor) {
        entry.receiverId = receiver.id ??= crypto.randomUUID();
        entry.end = [receiver.x,receiver.y];
      }
    } else if (tool === 'hurdle') {
      entry.height = Number(field('height').value);
    } else if (isPlayer(entry)) {
      entry.bib = bibPreferences[tool];
    }
    if (!entry.end) snapshot();
    const placed = objects.push(entry)-1;
    if (entry.end && exercise().progression?.active) exercise().progression.active = false;
    if(chaining && entry.type==='pass'){
      routeStart=[...entry.end];
      routeActor=entry.receiverId ? objects.find(o=>o.id===entry.receiverId) : null;
    } else if (entry.end) {
      selected = placed;
      setTool('select');
    }
    markDirty();
    paint();
  }

  function alignPoint(point, omitted = -1) {
    const objects = alignObjects ? exercise().objects : [];
    return snapFieldPoint(point,objects,omitted,at,screenUnits(9),snapToGrid);
  }

  function previewPlacement(point) {
    const [x,y] = pitchPoint(point);
    const color = tool === 'disc' ? discColors[discColor][1] : '#ffe59b';
    alignment = x >= 0 && x <= 100 && y >= 0 && y <= 64
      ? {...alignPoint([x,y]),color} : null;
    queueBoard();
  }

  for (const [name,axis,max] of [['pitch-x','x',100],['pitch-y','y',64]]) {
    field(name).onchange = () => {
      const entry = exercise().objects[selected];
      const value = field(name).valueAsNumber;
      if (!canAlign(entry) || !Number.isFinite(value)) return paint();
      const position = clamp(value,0,max);
      if (entry[axis] !== position) {
        stopPreview();
        snapshot();
        entry[axis] = position;
        markDirty();
      }
      paint();
    };
  }

  function clearAlignment() {
    if (!alignment) return;
    alignment = null;
    queueBoard();
  }

  for (const [control,key] of [
    ['pitch-lines','pitchLines'],['pitch-format','pitchFormat'],
    ['pitch-surface','pitchSurface'],['pitch-crop','pitchCrop'],
  ]) field(control).onchange = () => {
    stopPreview();
    clearVideo();
    exercise()[key] = field(control).value;
    if (control === 'pitch-crop') fit();
    updatePitchControls();
    markDirty();
    paint();
  };

  showZones.onchange = () => {
    if (!showZones.checked && isZone(exercise().objects[selected])) selected = -1;
    clearVideo();
    paint();
  };

  function pinchState() {
    const [a,b] = pointers.values();
    return {center:[(a[0]+b[0])/2,(a[1]+b[1])/2], distance:Math.max(1,Math.hypot(a[0]-b[0],a[1]-b[1]))};
  }

  function resetPointers() {
    const activePointers = [...pointers.keys()];
    pointers.clear();
    clearAlignment();
    drag = null;
    gesture = null;
    pointerEvents?.abort();
    pointerEvents = null;
    for (const id of activePointers) {
      if (canvas.hasPointerCapture?.(id)) {
        try { canvas.releasePointerCapture(id); } catch { /* Il puntatore è già terminato. */ }
      }
    }
  }

  function watchPointers() {
    pointerEvents = new AbortController();
    const options = {signal:pointerEvents.signal};
    window.addEventListener('pointerup',finishPointer,options);
    window.addEventListener('pointercancel',cancelPointer,options);
    window.addEventListener('blur',resetPointers,options);
    window.addEventListener('pagehide',resetPointers,options);
    document.addEventListener('visibilitychange',() => {
      if (document.hidden) resetPointers();
    },options);
  }

  canvas.onpointerdown = event => {
    if (busy || event.button !== 0) return;
    stopPreview();
    if (event.isPrimary && pointers.size) resetPointers();
    if (pointers.size >= 2) return;
    if (!pointers.size) watchPointers();
    const point = screenPoint(event);
    pointers.set(event.pointerId,point);
    try { canvas.setPointerCapture(event.pointerId); } catch { /* Restano attivi gli eventi di fine gesto. */ }
    if (pointers.size === 2) {
      const state = pinchState();
      clearAlignment();
      gesture = {...state, zoom:viewport.zoom, anchor:viewPoint(state.center,viewport)};
      drag = null;
      return;
    }
    const [x,y] = pitchPoint(point);
    let handle = null;
    if (tool === 'select') {
      handle = pickHandle(exercise().objects[selected],point);
      if (!handle) {
        selected = pickObject(point);
        const objects = exercise().objects;
        if (selected < 0 && showZones.checked) selected = objects.findLastIndex(entry =>
          isZone(entry) && pointInZone(point,zonePoints(entry,objects).map(vertex => at(...vertex))));
      }
    }
    const batch = tool === 'multi' && group.has(pickObject(point,isCircuitEquipment))
      ? [...group].map(index=>[index,exercise().objects[index]]) : null;
    drag = {
      id:event.pointerId, point, x, y, moved:false, viewport, handle, batch,
      original:tool === 'select' && selected >= 0 && !isZone(exercise().objects[selected]) ? structuredClone(exercise().objects[selected]) : null
    };
    if (isPlaceableTool(tool) && (alignObjects || snapToGrid)) previewPlacement(point);
    // Only selection changes the inspector on pointer down. Commit other tools on release.
    if (tool === 'select') paint(true);
    else queueBoard();
  };

  canvas.onpointermove = event => {
    if (busy) return;
    const point = screenPoint(event);
    if (!pointers.has(event.pointerId)) {
      if (!pointers.size && !playback && event.pointerType === 'mouse' && isPlaceableTool(tool) && (alignObjects || snapToGrid)) previewPlacement(point);
      return;
    }
    pointers.set(event.pointerId,point);
    if (gesture) {
      const state = pinchState();
      viewport = cameraFor(clamp(gesture.zoom*state.distance/gesture.distance,1,4),state.center,gesture.anchor);
      queueBoard();
      return;
    }
    if (drag?.id !== event.pointerId) return;
    const [startX,startY] = drag.point;
    const threshold = screenUnits(3);
    if (!drag.moved && Math.hypot(point[0]-startX,point[1]-startY) < threshold) return;
    if (isPlaceableTool(tool) && (alignObjects || snapToGrid)) {
      previewPlacement(point);
    } else if (tool === 'pan') {
      viewport = cameraFor(drag.viewport.zoom,point,viewPoint(drag.point,drag.viewport));
    } else if (drag.batch) {
      const [x,y] = pitchPoint(point);
      const positions = fitEquipment(drag.batch.map(([,entry])=>({...entry,x:entry.x+x-drag.x,y:entry.y+y-drag.y})));
      if (positions) {
        if (!drag.moved) snapshot();
        drag.batch.forEach(([index],i)=>{exercise().objects[index] = positions[i];});
        if (!drag.moved) markDirty();
      }
    } else if (drag.original) {
      const [x,y] = pitchPoint(point);
      if (!drag.moved) snapshot();
      const {original} = drag;
      if (drag.handle === 'rotation') {
        const rotation = Math.round((original.rotation || 0)+dragAngle(original,x,y)-dragAngle(original,drag.x,drag.y));
        exercise().objects[selected] = orientObject(original,(rotation%360+360)%360);
      } else {
        exercise().objects[selected] = drag.handle
          ? editRoute(original,drag.handle,x-drag.x,y-drag.y)
          : moveObject(original,x-drag.x,y-drag.y);
        if (canAlign(original) && (alignObjects || snapToGrid)) {
          const entry = exercise().objects[selected];
          alignment = alignPoint([entry.x,entry.y],selected);
          [entry.x,entry.y] = alignment.point;
        }
      }
      if (!drag.moved) markDirty();
    }
    drag.moved = true;
    queueBoard();
  };

  function endPointer(event, complete) {
    if (!pointers.delete(event.pointerId)) return;
    gesture = null;
    const active = drag;
    drag = null;
    if (!pointers.size) resetPointers();
    if (!active && pointers.size) return;
    if (complete && !busy && active?.id === event.pointerId && active.moved &&
        (tool === 'run' || isBallAction({type:tool}))) {
      if (!routeStart && active.x >= 0 && active.x <= 100 && active.y >= 0 && active.y <= 64) startRoute(active.point);
      if (routeStart) place(screenPoint(event));
    } else if (complete && !busy && active?.id === event.pointerId && (!active.moved || (isPlaceableTool(tool) && (alignObjects || snapToGrid))) && tool !== 'select' && tool !== 'pan') {
      place(screenPoint(event));
    } else if (!pointers.size) paint(!active?.moved);
  }

  function finishPointer(event) { endPointer(event,true); }
  function cancelPointer(event) { endPointer(event,false); }
  canvas.onpointerup = finishPointer;
  canvas.onpointerleave = () => {
    if (!pointers.size) clearAlignment();
  };
  canvas.onpointercancel = canvas.onlostpointercapture = cancelPointer;
  canvas.addEventListener('wheel', event => {
    if (busy || (!event.ctrlKey && !event.metaKey && tool !== 'pan')) return;
    event.preventDefault();
    zoomAt(viewport.zoom*Math.exp(-event.deltaY*.002),screenPoint(event));
  },{passive:false});

  function rotateSelection(degrees) {
    const entry = exercise().objects[selected];
    const current = selectionRotation(entry);
    if (current === null) return;
    const rotation = (Math.round(degrees)%360+360)%360;
    if (current === rotation) return;
    snapshot();
    exercise().objects[selected] = orientObject(entry,rotation);
    markDirty();
    paint();
  }

  field('rotation').onchange = () => {
    if (field('rotation').value === '') return;
    rotateSelection(Number(field('rotation').value));
    field('rotation').value = selectionRotation(exercise().objects[selected]) ?? '';
  };

  field('disc-color').onchange = () => {
    const hoop = tool === 'hoop' || exercise().objects[selected]?.type === 'hoop';
    const color = colorKey(discColors,field('disc-color').value,hoop ? 'blue' : 'pink');
    if (hoop) hoopColor = color; else discColor = color;
    changeSelectedColor(hasMarkerColor,color);
  };

  zoneShape.onchange = () => {
    zoneCorners.length = 0;
    paint();
  };

  field('zone-color').onchange = () => {
    zoneColor = colorKey(zoneColors,field('zone-color').value,'blue');
    changeSelectedColor(isZone,zoneColor);
  };

  function changeSelectedColor(matches,color) {
    const entry = exercise().objects[selected];
    if (!matches(entry)) return;
    snapshot();
    entry.color = color;
    stopPreview();
    markDirty();
    paint();
  }

  field('bib').onchange = () => {
    const bib = field('bib').value;
    if (!Object.hasOwn(bibs,bib)) return;
    const entry = exercise().objects[selected];
    if (isPlayer(entry)) {
      snapshot();
      entry.bib = bib;
      markDirty();
    } else if (isPlayer({type:tool})) {
      bibPreferences[tool] = bib;
    }
    stopPreview();
    paint();
  };

  function showPlayerOptions(name,empty,value,excluded) {
    const choices = exercise().objects.flatMap((player,index) => {
      if (!isPlayer(player) || player === excluded) return [];
      const num = player.type === 'coach' ? 'Mister' : player.number ? `N. ${player.number}` : `Giocatore ${exercise().objects.slice(0,index+1).filter(isPlayer).length}`;
      return [new Option(`${num} · ${bibs[playerBib(player)][0]}`,String(index))];
    });
    const input = field(name);
    input.replaceChildren(new Option(empty,''),...choices);
    const index = value ? exercise().objects.findIndex(object => object.id === value) : -1;
    input.value = index < 0 ? '' : String(index);
  }

  field('player-number').onchange = () => {
    const player = exercise().objects[selected];
    if (!isPlayer(player)) return;
    const number = field('player-number').valueAsNumber;
    if (!Number.isNaN(number) && (!Number.isInteger(number) || number < 1 || number > 99)) return paint();
    stopPreview();
    snapshot();
    if (Number.isNaN(number)) delete player.number;
    else player.number = number;
    markDirty();
    paint();
  };

  for (const [name,key] of [['actor','actorId'],['receiver','receiverId'],['pressure-target','pressureTargetId']]) {
    field(name).onchange = () => {
      const objects = exercise().objects;
      const entry = objects[selected];
      if (!entry) return;
      const index = field(name).value;
      stopPreview();
      snapshot();
      if (index === '') delete entry[key];
      else {
        const player = objects[Number(index)];
        entry[key] = player.id ??= crypto.randomUUID();
        if (key === 'actorId' && entry.receiverId === entry.actorId) delete entry.receiverId;
      }
      markDirty();
      paint();
    };
  }

  field('pass-timing').onchange = () => {
    const entry = exercise().objects[selected];
    if (entry?.type !== 'pass' || !entry.receiverId) return;
    stopPreview();
    snapshot();
    if (field('pass-timing').value === 'arrival') entry.receiveAtEnd = true;
    else delete entry.receiveAtEnd;
    clearVideo();
    markDirty();
    paint();
  };

  field('pass-foot').onchange = () => {
    const entry = exercise().objects[selected];
    if (entry?.type !== 'pass') return;
    stopPreview();
    snapshot();
    if (field('pass-foot').value) entry.foot = field('pass-foot').value;
    else delete entry.foot;
    clearVideo();
    markDirty();
    paint();
  };

  field('movement').onchange = () => {
    const entry = exercise().objects[selected];
    if (!(isRun(entry)||entry?.type==='dribble')) return;
    stopPreview();
    snapshot();
    entry.movement = field('movement').value;
    if (exercise().progression?.active) exercise().progression.active = false;
    clearVideo();
    markDirty();
    paint();
  };

  field('run-start').onchange = () => {
    const entry = exercise().objects[selected];
    if (!entry || !isRun(entry)) return;
    stopPreview();
    snapshot();
    const value = field('run-start').value;
    delete entry.afterRunId;
    if (value.startsWith('run:')) {
      const trigger = exercise().objects[Number(value.slice(4))];
      entry.afterRunId = trigger.id ??= crypto.randomUUID();
      delete entry.afterPass;
    } else if (value !== '') entry.afterPass = Number(value);
    else delete entry.afterPass;
    markDirty();
    paint();
  };

  for (const [name,matches,speeds] of [
    ['run-speed',isRun,runSpeeds],
    ['pass-speed',isPass,passSpeeds]
  ]) {
    field(name).onchange = () => {
      const entry = exercise().objects[selected];
      if (!matches(entry)) return;
      const speed = Number(field(name).value);
      if (!speeds.has(speed) || speed === arrowSpeed(entry,speeds)) return;
      stopPreview();
      snapshot();
      if (speed === 1) delete entry.speed;
      else entry.speed = speed;
      markDirty();
      paint();
    };
  }

  field('pressure-after').onchange = () => {
    const objects = exercise().objects;
    const entry = objects[selected];
    if (!isPressing(entry)) return;
    const value = field('pressure-after').value;
    stopPreview();
    snapshot();
    if (value === '') delete entry.pressureAfterId;
    else {
      const trigger = objects[Number(value)];
      entry.pressureAfterId = trigger.id ??= crypto.randomUUID();
    }
    clearVideo();
    markDirty();
    paint();
  };

  for (const name of ['pressure-speed','pressure-start']) {
    field(name).onchange = () => {
      const entry = exercise().objects[selected];
      if (!isPlayer(entry)) return;
      stopPreview();
      snapshot();
      if (name === 'pressure-speed') {
        const speed = Number(field(name).value);
        if (pressureSpeeds.has(speed)) entry.pressureSpeed = speed;
        else delete entry.pressureSpeed;
      } else {
        entry.pressureStart = field(name).value;
      }
      markDirty();
      paint();
    };
  }

  field('height').onchange = () => {
    const entry = exercise().objects[selected];
    if (entry?.type !== 'hurdle') return;
    snapshot();
    stopPreview();
    entry.height = Number(field('height').value);
    markDirty();
    paint();
  };

  function setBusy(value) {
    busy = value;
    if (value) {
      resetPointers();
      stopPreview();
    }
    for (const control of host.querySelectorAll('button,input,select,textarea')) control.disabled = value;
    if (!value) {
      action('pdf').disabled = exporting;
      updateExercises();
      updateArchive();
      paint();
    }
  }

  async function perform(message, work, failure = 'Operazione non riuscita. Riprova.') {
    setBusy(true);
    status.textContent = message;
    try {
      await work();
    } catch (error) {
      console.error(error);
      status.textContent = failure;
    } finally {
      if (host.isConnected) setBusy(false);
    }
  }

  archive.ontoggle = () => { if (archive.open) updateArchive(); };
  archiveCategory.onchange = () => { archiveLimit = archivePageSize; updateArchive(archiveCategory.value); };
  archiveSearch.oninput = () => { archiveLimit = archivePageSize; updateArchive(); };
  savePanel.ontoggle = () => action('save-panel').setAttribute('aria-expanded',String(savePanel.open));

  async function loadArchive() {
    loadingArchive = true;
    archiveError = false;
    updateArchive();
    try {
      await readSessions();
    } catch (error) {
      archiveError = true;
      console.error(error);
    } finally {
      loadingArchive = false;
      if (host.isConnected) updateArchive();
    }
  }

  function openSavedSession(id) {
    if (id === session.id) {
      archive.open = false;
      field('title').closest('details').open = true;
      field('title').scrollIntoView({block:'nearest'});
      return;
    }
    if (dirty && !confirm('Abbandonare le modifiche non salvate?')) return;
    void perform('Apertura seduta…', async () => {
      const {data, error} = await client.from(table).select('id,title,training_date,category,exercises').eq('id',id).single();
      if (error) throw error;
      archive.open = false;
      changeSession(data);
      status.textContent = 'Seduta aperta.';
      field('title').closest('details').open = true;
      field('title').scrollIntoView({block:'nearest'});
    });
  }

  for (const key of ['title','training_date','category','exercise-title','minutes','notes']) {
    field(key).oninput = () => {
      const value = field(key).value;
      if (key === 'exercise-title') exercise().title = value;
      else if (key === 'minutes') exercise().minutes = Number(value);
      else if (key === 'notes') exercise().notes = value;
      else session[key] = value;
      markDirty();
      if (key === 'exercise-title' || key === 'minutes') updateExercises();
    };
  }

  function validSession() {
    if (!session.title.trim() || !session.training_date) {
      field('title').closest('details').open = true;
      field(session.title.trim() ? 'training_date' : 'title').focus();
      status.textContent = 'Inserisci titolo e data della seduta.';
      return false;
    }
    if (session.exercises.some(entry => !Number.isInteger(entry.minutes) || entry.minutes < 1 || entry.minutes > 180)) {
      status.textContent = 'Imposta una durata da 1 a 180 minuti per ogni esercizio.';
      return false;
    }
    return true;
  }

  async function exportPdf() {
    const copy = structuredClone(session);
    if (!showZones.checked) {
      for (const entry of copy.exercises) entry.objects = entry.objects.filter(object => !isZone(object));
    }
    exporting = true;
    action('pdf').disabled = true;
    const pending = 'Preparazione del PDF…';
    status.textContent = pending;
    try {
      const {downloadTrainingPdf} = await import('./allenamento-pdf.js');
      const board = document.createElement('canvas');
      board.width = 1200;
      board.height = 800;
      await downloadTrainingPdf(copy,equipment,objects => {
        const entry = copy.exercises.find(exercise => exercise.objects === objects);
        drawField(board,objects,false,0,-1,null,undefined,1,null,undefined,[],true,null,null,board,false,pitchSettings(entry));
        return board.toDataURL('image/png');
      });
      if (status.textContent === pending) status.textContent = 'PDF della seduta pronto.';
    } catch (error) {
      console.error(error);
      if (status.textContent === pending) status.textContent = 'Esportazione PDF non riuscita. Riprova.';
    } finally {
      exporting = false;
      action('pdf').disabled = busy;
    }
  }

  host.onclick = event => {
    const button = event.target.closest('button');
    if (!button || busy) return;
    if (button.dataset.sessionId) return openSavedSession(button.dataset.sessionId);
    if (button.dataset.exercise != null) return openExercise(Number(button.dataset.exercise));
    if (button.dataset.phaseIndex != null && playback) {
      const phase = playback.phases[Number(button.dataset.phaseIndex)];
      if (!phase) return;
      pausePreview();
      drawPreviewFrame(phase.start,true);
      return;
    }
    if (button.dataset.actionIndex != null) {
      const index = Number(button.dataset.actionIndex);
      if (!exercise().objects[index]) return;
      stopPreview();
      setTool('select');
      selected = index;
      paint();
      const selection = find('[data-selection]');
      selection.scrollIntoView({block:'nearest'});
      selection.focus({preventScroll:true});
      return;
    }
    if (button.dataset.quickTool) {
      stopPreview();
      setTool(button.dataset.quickTool);
      paint();
      canvas.scrollIntoView({block:'center'});
      return;
    }
    if (button.dataset.tool) {
      stopPreview();
      if (button.dataset.tool === 'pressing' && isPlayer(exercise().objects[selected])) {
        return configurePressing(selected);
      }
      const next = button.dataset.tool;
      setTool(tool === next && ['zone','pressing','multi'].includes(next) ? 'select' : next);
      return paint();
    }
    if (button.closest('.vut-menu')) button.closest('details').open = false;
    if (['remove-object','rotate-object','object-left','undo'].includes(button.dataset.action)) stopPreview();
    switch (button.dataset.action) {
      case 'use-model': {
        const blank=JSON.stringify(exercise())===JSON.stringify(newExercise()) && !undo.length;
        if(!blank && session.exercises.length>=30) {
          status.textContent='Massimo 30 esercizi per seduta.';
          return;
        }
        const model=quickExercise(find('[data-model]').value);
        const target=blank?index:session.exercises.length;
        session.exercises[target]=model;
        markDirty();
        openExercise(target);
        canvas.scrollIntoView({block:'center'});
        break;
      }
      case 'chain': {
        stopPreview();
        const active=!chaining;
        setTool(active?'pass':'select');
        chaining=active;
        button.setAttribute('aria-pressed',String(active));
        paint();
        break;
      }
      case 'test-pressing': {
        stopPreview();
        const player = exercise().objects[selected];
        const plan = exercisePlan();
        if (plan.runners.some(runner => runner.player === player && runner.pressing)) {
          canvas.scrollIntoView({block:'center'});
          startPreview(plan);
        } else {
          const status = find('[data-pressing-status]');
          const objects = exercise().objects;
          const hasTarget = pressingTarget(player,objects) || objects.some(object => object.type === 'ball' || isPass(object));
          status.textContent = hasTarget
            ? 'Il calciatore è già a distanza di pressing. Allontanalo dal bersaglio per provare la corsa.'
            : 'Aggiungi un pallone sul campo oppure scegli un calciatore come bersaglio.';
          status.hidden = false;
        }
        break;
      }
      case 'action-earlier':
      case 'action-later': {
        const objects = exercise().objects;
        const entry = objects[selected];
        const direction = button.dataset.action === 'action-earlier' ? -1 : 1;
        const indexes = objects.flatMap((object,i) => object.end ? [i] : []);
        const other = indexes[indexes.indexOf(selected)+direction];
        if (!entry?.end || other == null) return;
        stopPreview();
        snapshot();
        const oldActions = objects.filter(isPass);
        [objects[selected],objects[other]] = [objects[other],objects[selected]];
        const ordered = objects.filter(isPass);
        for (const run of objects.filter(isRun)) {
          if (run.afterPass > 0 && oldActions[run.afterPass-1]) {
            run.afterPass = ordered.indexOf(oldActions[run.afterPass-1])+1;
          }
        }
        selected = other;
        markDirty();
        paint();
        break;
      }
      case 'video-arrows':
      case 'video-clean':
        if (!exporting) void exportAnimation(button.dataset.action === 'video-arrows');
        break;
      case 'preview':
        if (playback?.running) pausePreview();
        else startPreview();
        break;
      case 'preview-reset':
        stopPreview();
        break;
      case 'save-panel':
        savePanel.open = !savePanel.open;
        if (savePanel.open) savePanel.scrollIntoView({block:'nearest'});
        break;
      case 'archive-reset':
        archiveSearch.value = '';
        archiveLimit = archivePageSize;
        updateArchive('');
        archiveSearch.focus();
        break;
      case 'archive-retry':
        if (!loadingArchive) void loadArchive();
        break;
      case 'archive-more': {
        const firstNewItem = list.children.length;
        archiveLimit += archivePageSize;
        updateArchive();
        list.children[firstNewItem]?.focus();
        break;
      }
      case 'new':
        if (!dirty || confirm('Abbandonare le modifiche non salvate?')) {
          const next = newSession();
          next.category = selectedCategory === legacyCategory ? '' : categories.get(selectedCategory)?.label ?? '';
          archive.open = false;
          changeSession(next);
          field('title').closest('details').open = true;
          field('title').focus();
          status.textContent = '';
        }
        break;
      case 'skip-example': {
        if (dirty && !confirm('Abbandonare le modifiche non salvate?')) return;
        const draft = newSession();
        const [entry] = draft.exercises;
        draft.title = 'Skip alto, ricezione e restituzione';
        draft.category = 'Coordinazione e agilità';
        entry.title = 'Skip alto con passaggio del mister';
        entry.notes = 'L’atleta avanza in skip alto lungo il corridoio, riceve il passaggio all’uscita e restituisce palla al mister. Cambia il movimento selezionando la freccia di corsa.';
        const athlete = {type:'player',id:crypto.randomUUID(),x:24,y:35,number:1};
        const coach = {type:'coach',id:crypto.randomUUID(),x:52,y:23};
        entry.objects = [
          athlete,coach,{type:'ball',x:52,y:23},
          ...[29,32,35,38].map(x => ({type:'disc',x,y:36,color:'orange'})),
          {type:'run',x:24,y:35,end:[42,35],actorId:athlete.id,movement:'high'},
          {type:'pass',x:52,y:23,end:[42,35],actorId:coach.id,receiverId:athlete.id},
          {type:'pass',x:42,y:35,end:[52,23],actorId:athlete.id,receiverId:coach.id}
        ];
        archive.open = false;
        button.closest('details').open = false;
        changeSession(draft);
        markDirty();
        status.textContent = 'Esempio caricato. Puoi modificarlo e salvarlo.';
        break;
      }
      case 'copy': {
        const source = structuredClone(session);
        const draft = newSession();
        draft.title = source.title.slice(0, 112).trimEnd() + ' (copia)';
        draft.category = source.category;
        draft.exercises = source.exercises;
        changeSession(draft);
        markDirty();
        status.textContent = 'Copia pronta. Salvala per aggiungerla all’archivio.';
        break;
      }
      case 'pdf':
        if (exporting || !validSession()) return;
        void exportPdf();
        break;
      case 'save':
      case 'save-as': {
        const asCopy = button.dataset.action === 'save-as';
        const updating = !asCopy && sessions.some(row => row.id === session.id);
        if (!validSession()) return;
        if (!trainingCategory(session.category)) {
          status.textContent = 'Inserisci una categoria di allenamento, per esempio Tattica.';
          field('category').closest('details').open = true;
          field('category').focus();
          return;
        }
        void perform(asCopy ? 'Salvataggio copia…' : 'Salvataggio…', async () => {
          const {title,training_date,category} = session;
          const id = asCopy ? crypto.randomUUID() : session.id;
          const key = categoryKey(category);
          const name = asCopy ? title.trim().slice(0,112).trimEnd() + ' (copia)' : title.trim();
          const row = {id,title:name,training_date,category:categories.get(key)?.label ?? trainingCategory(category)};
          const record = {...row,exercises:structuredClone(session.exercises),updated_at:new Date().toISOString()};
          const query = updating
            ? client.from(table).update({title:record.title,training_date,category:record.category,exercises:record.exercises,updated_at:record.updated_at}).eq('id',id)
            : client.from(table).insert(record);
          const {error} = await query.select('id').single();
          if (error) throw error;
          sessions = [{...row,...sessionPreview(record.exercises)}, ...sessions.filter(saved => saved.id !== id)]
            .sort((a,b) => b.training_date.localeCompare(a.training_date));
          session = {...session,...row};
          field('title').value = row.title;
          field('category').value = row.category;
          markDirty(false);
          updateArchive();
          status.textContent = asCopy ? 'Copia salvata. L’originale non è stato modificato.'
            : updating ? 'Modifiche salvate.' : 'Allenamento salvato nell’archivio.';
        }, 'Salvataggio non riuscito. Le modifiche restano nella seduta aperta. Riprova.');
        break;
      }
      case 'delete':
        if (!sessions.some(row => row.id === session.id) || !confirm('Eliminare definitivamente questa seduta?')) return;
        void perform('Eliminazione…', async () => {
          const {error} = await client.from(table).delete().eq('id',session.id).select('id').single();
          if (error) throw error;
          sessions = sessions.filter(row => row.id !== session.id);
          changeSession(newSession());
          status.textContent = 'Seduta eliminata.';
        });
        break;
      case 'pitch-area': {
        const length = Number(field('area-length').value);
        const width = Number(field('area-width').value);
        const points = measuredArea(pitchSettings(exercise()).format,length,width,pitchPoint([canvas.width/2,canvas.height/2]));
        const note = find('[data-area-note]');
        if (exercise().objects.length > 85) {
          note.textContent = 'Servono 5 spazi liberi per l’area e i quattro cinesini.';
          return;
        }
        if (!points) {
          note.textContent = 'Usa misure di almeno 2 m che rientrino nel campo selezionato.';
          return;
        }
        stopPreview();
        snapshot();
        const discs = points.map(([x,y])=>({type:'disc',id:crypto.randomUUID(),x,y,color:discColor}));
        const zone = {type:'zone',discIds:discs.map(disc=>disc.id),color:zoneColor};
        setTool('select');
        selected = exercise().objects.push(...discs,zone)-1;
        showZones.checked = true;
        markDirty();
        note.textContent = length+' × '+width+' m · 4 cinesini';
        paint();
        break;
      }
      case 'clone-exercise': {
        if (session.exercises.length >= 30) return;
        const clone = structuredClone(exercise());
        clone.title = clone.title ? clone.title.slice(0,105).trimEnd()+' (variante)' : 'Variante esercizio';
        session.exercises.splice(index+1,0,clone);
        markDirty();
        openExercise(index+1);
        break;
      }
      case 'add-exercise':
        if (session.exercises.length >= 30) return;
        session.exercises.push(newExercise());
        markDirty();
        openExercise(session.exercises.length - 1);
        break;
      case 'remove-exercise':
        if (session.exercises.length <= 1 || !confirm('Eliminare questo esercizio dalla seduta?')) return;
        session.exercises.splice(index, 1);
        markDirty();
        openExercise(Math.max(0,index-1));
        break;
      case 'align':
      case 'snap-grid':
        if (button.dataset.action === 'align') {
          alignObjects = !alignObjects;
          button.setAttribute('aria-pressed',String(alignObjects));
        } else {
          snapToGrid = !snapToGrid;
          button.setAttribute('aria-pressed',String(snapToGrid));
          if (snapToGrid && !showGrid) action('grid').click();
        }
        clearAlignment();
        paint();
        break;
      case 'orientation':
        stopPreview();
        portrait = !portrait;
        setBoardOrientation();
        paint();
        break;
      case 'grid':
        showGrid = !showGrid;
        button.setAttribute('aria-pressed',String(showGrid));
        queueBoard();
        break;
      case '2d':
      case '3d':
        view3d = button.dataset.action === '3d';
        action('2d').setAttribute('aria-pressed', String(!view3d));
        action('3d').setAttribute('aria-pressed', String(view3d));
        action('rotate-left').hidden = action('rotate-right').hidden = !view3d;
        setBoardOrientation();
        routeStart = null;
        paint();
        break;
      case 'rotate-left':
      case 'rotate-right':
        angle += button.dataset.action === 'rotate-left' ? -.25 : .25;
        if (pitchSettings(exercise()).crop !== 'full') fit();
        paint();
        break;
      case 'zoom-in':
      case 'zoom-out':
        zoomAt(viewport.zoom*(button.dataset.action === 'zoom-in' ? 1.35 : 1/1.35),[canvas.width/2,canvas.height/2]);
        break;
      case 'fit':
        if (pitchSettings(exercise()).crop !== 'full') {
          exercise().pitchCrop = 'full';
          markDirty();
          updatePitchControls();
        }
        fit(false);
        paint();
        break;
      case 'group-done':
        setTool('select');
        paint();
        break;
      case 'arrange-row':
      case 'arrange-column':
      case 'quarter-turn': {
        stopPreview();
        const layout = button.dataset.action;
        const list = [...group].map(i=>exercise().objects[i]);
        if (!list.length || (layout !== 'quarter-turn' && list.length < 2)) return;
        // Portrait view maps pitch x to screen y and pitch y to screen x.
        const axis = (layout === 'arrange-row') !== (portrait && !view3d) ? 'x' : 'y';
        const result = arrangeEquipment(list,layout === 'quarter-turn' ? 'turn' : axis);
        if (!result) {
          find('[data-hint]').textContent = layout === 'quarter-turn'
            ? 'Non c’è spazio sul campo per ruotare tutta la disposizione.'
            : 'Non c’è spazio per allineare tutti gli attrezzi.';
          return;
        }
        if (!result.some((object,i)=>object.x !== list[i].x || object.y !== list[i].y || object.rotation !== list[i].rotation)) return;
        snapshot();
        [...group].forEach((index,i)=>{exercise().objects[index] = result[i];});
        markDirty();
        paint();
        break;
      }
      case 'ladder-shorter':
      case 'ladder-longer':
      case 'ladder-turn': {
        stopPreview();
        const entry = exercise().objects[selected];
        if (entry?.type !== 'ladder') return;
        const next = button.dataset.action;
        if (next === 'ladder-turn') {
          const [turned] = arrangeEquipment([entry],'turn');
          snapshot();
          exercise().objects[selected] = turned;
        } else {
          const rungs = clamp(ladderRungs(entry)+(next === 'ladder-longer' ? 2 : -2),3,13);
          if (rungs === ladderRungs(entry)) return;
          const [resized] = fitEquipment([{...entry,rungs}]);
          snapshot();
          exercise().objects[selected] = resized;
        }
        markDirty();
        paint();
        break;
      }
      case 'object-left':
      case 'rotate-object':
        rotateSelection((selectionRotation(exercise().objects[selected]) ?? 0) +
          (button.dataset.action === 'object-left' ? -15 : 15));
        break;
      case 'remove-object':
        if (selected < 0) return;
        snapshot();
        {
          const objects = exercise().objects;
          const [removed] = objects.splice(selected,1);
          if (isDisc(removed) && removed.id) {
            exercise().objects = objects.filter(entry => !isZone(entry) || !entry.discIds.includes(removed.id));
          }
        }
        selected = -1;
        markDirty();
        paint();
        break;
      case 'undo':
        if (!undo.length) return;
        Object.assign(exercise(),undo.pop());
        setTool('select');
        zoneCorners.length = 0;
        selected = -1;
        routeStart = null;
        markDirty();
        paint();
        break;
    }
  };

  setBoardOrientation();
  changeSession(session);
  await loadArchive();
}

const clamp = (value,min,max) => Math.min(max,Math.max(min,value));
const viewPoint = ([x,y], {zoom,x:left,y:top}) => [(x-left)/zoom,(y-top)/zoom];

const actorUnit = ({width,height}) => Math.max(width,height)/1500;
const isPlaceableTool = tool => Object.hasOwn(equipment,tool) &&
  !['zone','run','pass','dribble','shot'].includes(tool);

function segmentDistance([x,y],[ax,ay],[bx,by]) {
  const dx = bx-ax;
  const dy = by-ay;
  const fraction = clamp(((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy || 1),0,1);
  return Math.hypot(x-ax-fraction*dx,y-ay-fraction*dy);
}

function recordTrainingVideo(recorder,duration,draw) {
  return new Promise((resolve,reject) => {
    const chunks = [];
    let frame;
    let stopTimer;
    const fail = error => {
      cancelAnimationFrame(frame);
      clearTimeout(stopTimer);
      reject(error);
      if (recorder.state !== 'inactive') recorder.stop();
    };
    recorder.ondataavailable = event => {
      if (event.data.size) chunks.push(event.data);
    };
    recorder.onerror = event => fail(event.error);
    recorder.onstop = () => {
      cancelAnimationFrame(frame);
      clearTimeout(stopTimer);
      if (chunks.length) resolve(new Blob(chunks,{type:recorder.mimeType || chunks[0].type}));
      else reject(new Error('Empty video recording'));
    };
    const stop = () => {
      if (recorder.state !== 'inactive') recorder.stop();
    };
    const start = performance.now();
    const tick = time => {
      try {
        const elapsed = Math.max(0,time-start);
        if (elapsed >= duration || !draw(elapsed)) stop();
        else frame = requestAnimationFrame(tick);
      } catch (error) {
        fail(error);
      }
    };
    recorder.start();
    stopTimer = setTimeout(stop,duration);
    frame = requestAnimationFrame(tick);
  });
}

const isBallAction = object => ['pass','dribble','shot'].includes(object?.type);
const isPass = object => isBallAction(object) && Boolean(object.end);
const isRun = object => object?.type === 'run' && Boolean(object.end);

function routeHandles({x,y,end,control}) {
  const middle = [(x+end[0])/2,(y+end[1])/2];
  return {start:[x,y], bend:control ? [(middle[0]+control[0])/2,(middle[1]+control[1])/2] : middle, end};
}

function routePoints({x,y,end,control}) {
  if (!control) return [[x,y],end];
  return Array.from({length:25},(_,i) => {
    const t = i/24;
    const a = (1-t)**2;
    const b = 2*t*(1-t);
    const c = t**2;
    return [a*x+b*control[0]+c*end[0],a*y+b*control[1]+c*end[1]];
  });
}

const limitPoint = ([x,y]) => [clamp(x,0,100),clamp(y,0,64)];

function editRoute(object,handle,dx,dy) {
  const {x,y,end,control} = object;
  const handles = routeHandles(object);
  const [hx,hy] = handles[handle];
  if (handle === 'bend') {
    return {...object,control:limitPoint([2*(hx+dx)-(x+end[0])/2,2*(hy+dy)-(y+end[1])/2])};
  }
  const next = limitPoint([hx+dx,hy+dy]);
  const other = handle === 'start' ? end : [x,y];
  if (Math.hypot(next[0]-other[0],next[1]-other[1]) < 1) return object;
  const updated = handle === 'start' ? {...object,x:next[0],y:next[1]} : {...object,end:next};
  if (control) updated.control = limitPoint([control[0]+(next[0]-hx)/2,control[1]+(next[1]-hy)/2]);
  return updated;
}

function moveObject(object,dx,dy) {
  const {x,y,end,control} = object;
  const points = [[x,y], ...(end ? [end] : []), ...(control ? [control] : [])];
  dx = clamp(dx,-Math.min(...points.map(p=>p[0])),100-Math.max(...points.map(p=>p[0])));
  dy = clamp(dy,-Math.min(...points.map(p=>p[1])),64-Math.max(...points.map(p=>p[1])));
  const moved = {...object,x:x+dx,y:y+dy};
  if (end) moved.end = [end[0]+dx,end[1]+dy];
  if (control) moved.control = [control[0]+dx,control[1]+dy];
  return moved;
}

function orientObject(object,rotation) {
  if (!object.end) return {...object,rotation};
  const {x,y,end,control} = object;
  const radians = rotation*Math.PI/180-Math.atan2(end[1]-y,end[0]-x);
  const turn = ([px,py]) => [(px-x)*Math.cos(radians)-(py-y)*Math.sin(radians),(px-x)*Math.sin(radians)+(py-y)*Math.cos(radians)];
  const offsets = [[0,0],turn(end),...(control ? [turn(control)] : [])];
  const minX = Math.min(...offsets.map(p=>p[0]));
  const maxX = Math.max(...offsets.map(p=>p[0]));
  const minY = Math.min(...offsets.map(p=>p[1]));
  const maxY = Math.max(...offsets.map(p=>p[1]));
  const scale = Math.min(1,100/(maxX-minX || 1),64/(maxY-minY || 1));
  const nx = clamp(x,-minX*scale,100-maxX*scale);
  const ny = clamp(y,-minY*scale,64-maxY*scale);
  const absolute = ([dx,dy]) => limitPoint([nx+dx*scale,ny+dy*scale]);
  return {...object,x:nx,y:ny,end:absolute(offsets[1]),...(control ? {control:absolute(offsets[2])} : {})};
}

function isCircuitEquipment(object) {
  return ['disc','cone','hurdle','hoop','ladder','pole','goal'].includes(object.type);
}

function equipmentFootprint(object) {
  const rotation = (object.rotation || 0)*Math.PI/180;
  const [w,h] = {disc:[1.5,1.5],cone:[1.4,1.6],hurdle:[2.15,1.15],hoop:[1.7,1.7],goal:[2.6,1.4],pole:[1.25,1.25],ladder:[1.25,ladderHalf(object)]}[object.type] || [0,0];
  const cos = Math.abs(Math.cos(rotation)), sin = Math.abs(Math.sin(rotation));
  return [w*cos+h*sin,w*sin+h*cos];
}

function fitEquipment(list) {
  const limits = list.map(object=>{
    const [dx,dy] = equipmentFootprint(object);
    return [object.x-dx,object.x+dx,object.y-dy,object.y+dy];
  });
  const minX = Math.min(...limits.map(p=>p[0])), maxX = Math.max(...limits.map(p=>p[1]));
  const minY = Math.min(...limits.map(p=>p[2])), maxY = Math.max(...limits.map(p=>p[3]));
  if (maxX-minX>102 || maxY-minY>66) return null;
  const dx = clamp(0,-1-minX,101-maxX), dy = clamp(0,-1-minY,65-maxY);
  return list.map(object=>({...object,x:object.x+dx,y:object.y+dy}));
}

function arrangeEquipment(list,kind) {
  const min = axis => Math.min(...list.map(object=>object[axis]));
  const max = axis => Math.max(...list.map(object=>object[axis]));
  const mid = axis => (max(axis)+min(axis))/2;
  if (kind === 'turn') {
    const x = mid('x'), y = mid('y');
    return fitEquipment(list.map(object=>({...object,x:x-object.y+y,y:y+object.x-x,
      ...(selectionCanTurn(object) ? {rotation:((object.rotation||0)+90)%360} : {})})));
  }
  const perpendicular = kind === 'x' ? 'y' : 'x';
  const order = list.map((object,i)=>({object,i})).sort((a,b)=>a.object[kind]-b.object[kind] || a.object[perpendicular]-b.object[perpendicular]);
  const span = max(kind)-min(kind);
  const radii = order.map(({object})=>equipmentFootprint(object)[kind === 'x' ? 0 : 1]);
  const gap = Math.max(3.6,...radii.slice(1).map((radius,i)=>radius+radii[i]+.35));
  const need = gap*(list.length-1);
  const desired = Math.max(span,Math.min(max(perpendicular)-min(perpendicular),5*(list.length-1)),need);
  const capacity = (kind === 'x' ? 102 : 66)-radii[0]-radii.at(-1);
  if (need > capacity) return null;
  const usable = Math.min(desired,capacity);
  const result = list.slice(), center = mid(kind), cross = mid(perpendicular);
  order.forEach(({object,i},step)=>{result[i] = {...object,[kind]:center-usable/2+usable*step/(order.length-1),[perpendicular]:cross};});
  const fitted = fitEquipment(result);
  return fitted?.map(object=>({...object,x:clamp(object.x,0,100),y:clamp(object.y,0,64)})) ?? null;
}

function selectionCanTurn(object) {
  return ['hurdle','goal','ladder','cone'].includes(object.type);
}

function previewRoute(equipment,run) {
  let points;
  if (run) {
    points = routePoints(run);
    if((run.movement==='slalom'||!run.movement||run.movement==='auto') && !run.control){
      const dx=run.end[0]-run.x,dy=run.end[1]-run.y,L=Math.hypot(dx,dy);
      if(L>0.1){
        const ux=dx/L,uy=dy/L;
        const poles=equipment.filter(o=>['pole','cone','disc'].includes(o.type)).map(o=>({t:(o.x-run.x)*ux+(o.y-run.y)*uy,n:-(o.x-run.x)*uy+(o.y-run.y)*ux})).filter(o=>o.t>0&&o.t<L&&Math.abs(o.n)<2.8).sort((a,b)=>a.t-b.t);
        if(poles.length && (run.movement==='slalom'||poles.length>=2)){
          const knots=[{t:0,n:0},...poles.map((o,i)=>({t:o.t,n:o.n+(i%2?1:-1)*2.1})),{t:L,n:0}];
          points=[[run.x,run.y]];
          for(let i=1;i<knots.length;i++){
            const a=knots[i-1],b=knots[i];
            for(let j=1;j<=16;j++){const f=j/16,t=a.t+(b.t-a.t)*f,n=a.n+(b.n-a.n)*(.5-.5*Math.cos(Math.PI*f));points.push(limitPoint([run.x+ux*t-uy*n,run.y+uy*t+ux*n]));}
          }
        }
      }
    }
  } else {
    if (equipment.length < 2) return null;
    const stations = equipment.map(({x,y}) => [x,y]);
    let side = 1;
    points = stations.map(([x,y],i) => {
      if (!['disc','cone','pole'].includes(equipment[i].type)) return [x,y];
      const a = stations[Math.max(0,i-1)];
      const b = stations[Math.min(stations.length-1,i+1)];
      const dx = b[0]-a[0];
      const dy = b[1]-a[1];
      const length = Math.hypot(dx,dy) || 1;
      side *= -1;
      return limitPoint([x-dy/length*1.9*side,y+dx/length*1.9*side]);
    });
    const extend = (a,b) => {
      const dx = a[0]-b[0];
      const dy = a[1]-b[1];
      const length = Math.hypot(dx,dy) || 1;
      return limitPoint([a[0]+dx/length*4,a[1]+dy/length*4]);
    };
    points = [extend(points[0],points[1]),...points,extend(points.at(-1),points.at(-2))];
  }

  // Round only intermediate corners of automatic equipment routes; preserve explicit paths.
  if (!run && points.length > 2) {
    const smooth = [points[0]];
    for (let i=1;i<points.length-1;i++) {
      const a=points[i-1], b=points[i], c=points[i+1];
      const t=.22;
      const p=[b[0]+(a[0]-b[0])*t,b[1]+(a[1]-b[1])*t];
      const q=[b[0]+(c[0]-b[0])*t,b[1]+(c[1]-b[1])*t];
      smooth.push(p);
      for(let j=1;j<=8;j++){const u=j/8,v=1-u;smooth.push([v*v*p[0]+2*v*u*b[0]+u*u*q[0],v*v*p[1]+2*v*u*b[1]+u*u*q[1]]);}
    }
    smooth.push(points.at(-1)); points=smooth;
  }
  return routeFromPoints(points,equipment);
}

function routeFromPoints(points,equipment = []) {
  const segments = [];
  let length = 0;
  for (let i=1;i<points.length;i++) {
    const a = points[i-1];
    const b = points[i];
    const distance = Math.hypot(b[0]-a[0],b[1]-a[1]);
    if (distance < .01) continue;
    segments.push({a,b,start:length,length:distance});
    length += distance;
  }
  if (!segments.length) return null;
  const ladders = [];
  for (const item of equipment.filter(o=>o.type==='ladder')) {
    const angle=(item.rotation||0)*Math.PI/180;
    for (const seg of segments) {
      const dx=seg.b[0]-seg.a[0],dy=seg.b[1]-seg.a[1];
      const t=clamp(((item.x-seg.a[0])*dx+(item.y-seg.a[1])*dy)/seg.length**2,0,1);
      if(Math.hypot(item.x-seg.a[0]-dx*t,item.y-seg.a[1]-dy*t)<1.5 && Math.abs((dx*Math.sin(angle)-dy*Math.cos(angle))/seg.length)>.65) {
        ladders.push({center:seg.start+t*seg.length,half:ladderHalf(item)}); break;
      }
    }
  }
  const jumps = [];
  for (const {x,y} of equipment.filter(object => object.type === 'hurdle')) {
    let closest = 2.4;
    let crossing = null;
    for (const {a,b,start,length:segmentLength} of segments) {
      const dx = b[0]-a[0];
      const dy = b[1]-a[1];
      const t = clamp(((x-a[0])*dx+(y-a[1])*dy)/segmentLength**2,0,1);
      const distance = Math.hypot(x-a[0]-dx*t,y-a[1]-dy*t);
      if (distance < closest) {
        closest = distance;
        crossing = start+t*segmentLength;
      }
    }
    if (crossing !== null) jumps.push(crossing);
  }
  return {segments,length,jumps,ladders};
}

function runStartPass(arrow,passCount) {
  const number = arrow?.afterPass;
  return Number.isInteger(number) && number > 0 ? Math.min(number,passCount) : 0;
}

function assignRunPlayers(runs,players) {
  const candidates = runs.flatMap((arrow,index) => {
    const fromEarlierRun = runs.slice(0,index).some(({end}) => Math.hypot(end[0]-arrow.x,end[1]-arrow.y) < 2);
    const radius = fromEarlierRun ? 2 : 12;
    return players.map(player => ({arrow,player,distance:Math.hypot(player.x-arrow.x,player.y-arrow.y)}))
      .filter(({distance}) => distance <= radius);
  }).sort((a,b) => a.distance-b.distance);

  const assignments = new Map();
  const assignedPlayers = new Set();
  for (const {arrow,player} of candidates) {
    if (assignments.has(arrow) || assignedPlayers.has(player)) continue;
    assignments.set(arrow,player);
    assignedPlayers.add(player);
  }
  return assignments;
}

function progressionLayout(objects,progression) {
  if (progression?.players?.length !== 4 || progression?.goals?.length !== 4) return null;
  const byId = new Map(objects.filter(object => object.id).map(object => [object.id,object]));
  const players = progression.players.map(id => byId.get(id));
  const goals = progression.goals.map(ids => ids.map(id => byId.get(id)));
  if (!players.every(isPlayer) || goals.some(posts => !posts.every(isGoalMarker))) return null;
  const lines = goals.map(([a,b]) => {
    if (b) return [[a.x,a.y],[b.x,b.y]];
    const angle = (a.rotation || 0)*Math.PI/180;
    return [-2.5,2.5].map(side => [
      a.x+side*Math.cos(angle)+1.3*Math.sin(angle),a.y+side*Math.sin(angle)-1.3*Math.cos(angle)
    ]);
  });
  return lines.every(([a,b]) => Math.hypot(b[0]-a[0],b[1]-a[1]) >= 1) ? {players,lines} : null;
}

function buildProgression(objects,{players,lines},{team,order}) {
  const membership = [0,1,team === 1 ? 0 : 1,team === 1 ? 1 : 0];
  const runners = players.map(player => ({player,bib:playerBib(player),steps:[]}));
  const positions = players.map(({x,y}) => [x,y]);
  const passes = [];
  const phases = [];
  const hiddenObjects = new Set([...players,...objects.filter(object => object.type === 'ball')]);
  const durationFor = (from,to,unitsPerSecond,minimum = 0) =>
    Math.max(minimum,Math.hypot(to[0]-from[0],to[1]-from[1])/unitsPerSecond*1000);
  const pointBetween = (a,b,fraction) => [
    a[0]+(b[0]-a[0])*fraction,a[1]+(b[1]-a[1])*fraction
  ];
  const distance = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1]);
  const add = (steps,from,to,start,duration,kind) => {
    let route = routeFromPoints([from,to]);
    if (!route && steps === passes) {
      route = {segments:[{a:from,b:from,start:0,length:1}],length:0,jumps:[]};
    }
    if (route) steps.push({route,start,end:start+duration,duration,kind,receipts:[]});
  };
  const move = (i,to,start,duration,kind) => {
    add(runners[i].steps,positions[i],to,start,duration,kind);
    positions[i] = to;
  };
  const carryBall = (i,to,start,duration) => {
    add(passes,positions[i],to,start,duration,'conduzione');
    move(i,to,start,duration,'conduzione');
  };
  const defend = (defenders,ball,support,goal,start,duration) => {
    if (!defenders.length) return;
    // The nearest defender pressures the ball. The other stays goal-side of the runner.
    const [first,second] = [...defenders].sort((a,b) => distance(positions[a],ball)-distance(positions[b],ball));
    const recover = (i,target) => {
      const from = positions[i];
      const remaining = distance(from,target);
      if (remaining < .2) return;
      move(i,pointBetween(from,target,Math.min(1,duration*.0075/remaining)),start,duration,'difesa');
    };
    const goalSide = (point,space) => pointBetween(point,goal,Math.min(1,space/(distance(point,goal) || 1)));
    recover(first,goalSide(ball,4));
    if (second !== undefined) recover(second,goalSide(support,3));
  };
  const opening = (from,to,defenders) => {
    const crowding = defenders.reduce((sum,i) =>
      sum+Math.max(0,8-segmentDistance(positions[i],from,to)),0);
    return crowding;
  };
  let start = 0;
  order.forEach((choices,i) => {
    const startWithBall = positions[i];
    const defenders = membership.slice(0,i).flatMap((group,j) => group !== membership[i] ? [j] : []);
    const goals = Array.isArray(choices) ? choices : [choices];
    const midpoint = ([a,b]) => [(a[0]+b[0])/2,(a[1]+b[1])/2];
    const cost = goal => {
      const center = midpoint(lines[goal]);
      const distance = Math.hypot(startWithBall[0]-center[0],startWithBall[1]-center[1]);
      const congestion = defenders.reduce((total,index) =>
        total+Math.max(0,10-segmentDistance(positions[index],startWithBall,center))*3,0);
      return distance+congestion;
    };
    const goalIndex = goals.reduce((best,choice) => cost(choice) < cost(best) ? choice : best);
    const [a,b] = lines[goalIndex];
    const center = midpoint(lines[goalIndex]);
    const lineLength = Math.hypot(b[0]-a[0],b[1]-a[1]);
    let nx = (b[1]-a[1])/lineLength;
    let ny = (a[0]-b[0])/lineLength;
    const teamMate = membership.slice(0,i).indexOf(membership[i]);
    if ((startWithBall[0]-center[0])*nx+(startWithBall[1]-center[1])*ny < 0) {
      nx = -nx; ny = -ny;
    }
    if (center[0]+nx*7 < 0 || center[0]+nx*7 > 100 || center[1]+ny*7 < 0 || center[1]+ny*7 > 64) {
      nx = -nx; ny = -ny;
    }
    const shoot = limitPoint([center[0]+nx*8,center[1]+ny*8]);
    const inGoal = [center[0]-nx*1.7,center[1]-ny*1.7];
    phases.push({start,label:`${progressionNames[i]} · Porta ${goalIndex+1}`});
    let at = start;
    let shooter = i;
    const inside = (depth,side) => limitPoint([
      center[0]+nx*depth-ny*side,center[1]+ny*depth+nx*side
    ]);
    const dribble = (target,support = target) => {
      const duration = durationFor(positions[shooter],target,8,460);
      carryBall(shooter,target,at,duration);
      defend(defenders,target,support,center,at,duration);
      at += duration;
    };
    const exchange = (receiver,carry,lanes) => {
      // Keep the first touch and the passing lane clear, then time the pass to meet the run.
      const score = lane => opening(carry,lane,defenders)*4+distance(positions[receiver],lane)*.18;
      const available = lanes.filter(lane => distance(carry,lane) >= 5);
      const receive = (available.length ? available : lanes)
        .reduce((best,lane) => score(lane) < score(best) ? lane : best);
      const runnerFrom = positions[receiver];
      const passTime = durationFor(carry,receive,22,420);
      const launch = Math.max(durationFor(positions[shooter],carry,8,600),
        durationFor(runnerFrom,receive,9,740)-passTime);
      carryBall(shooter,carry,at,launch);
      move(receiver,receive,at,launch+passTime,'smarcamento');
      defend(defenders,carry,pointBetween(runnerFrom,receive,launch/(launch+passTime)),center,at,launch);
      add(passes,carry,receive,at+launch,passTime,'passaggio');
      defend(defenders,receive,carry,center,at+launch,passTime);
      at += launch+passTime;
      shooter = receiver;
    };
    if (teamMate >= 0) {
      const left = inside(22,-9);
      const right = inside(22,9);
      const sign = opening(startWithBall,left,defenders) <= opening(startWithBall,right,defenders) ? -1 : 1;
      const carry = inside(22,9*sign);
      exchange(teamMate,carry,[inside(17,-10*sign),inside(23,-13*sign),inside(15,10*sign)]);
      // The player who passed now attacks the space and receives the return ball.
      const returnCarry = pointBetween(positions[shooter],inside(15,-8*sign),.36);
      exchange(i,returnCarry,[inside(10,8*sign),inside(12,13*sign),inside(9,-10*sign)]);
    } else if (defenders.length) {
      const left = inside(16,-11);
      const right = inside(16,11);
      const cost = lane => opening(startWithBall,lane,defenders)*4+distance(startWithBall,lane)*.3;
      dribble(cost(left) <= cost(right) ? left : right);
    }
    dribble(shoot,teamMate >= 0 ? positions[teamMate] : shoot);
    const shotTime = durationFor(shoot,inGoal,29,300);
    add(passes,shoot,inGoal,at,shotTime,'tiro');
    start = at+shotTime+570;
  });
  return {runners,passes,hiddenObjects,phases,duration:start};
}

function drawProgressionArrows(context,plan,elapsed,at,unit) {
  const styles = {smarcamento:'#ffdb6b',difesa:'#ff91a6',passaggio:'#6be1ff',tiro:'#fff'};
  const active = step => styles[step.kind] && step.start <= elapsed && elapsed <= step.end;
  const steps = [...plan.runners.flatMap(runner => runner.steps),...plan.passes];
  context.save();
  context.lineWidth = 4*unit;
  context.lineJoin = 'round';
  context.lineCap = 'round';
  for (const step of steps.filter(active)) {
    const [x,y] = at(...step.route.segments[0].a);
    const [tx,ty] = at(...step.route.segments.at(-1).b);
    const angle = Math.atan2(ty-y,tx-x);
    const size = Math.min(13*unit,Math.hypot(tx-x,ty-y)*.5);
    context.strokeStyle = styles[step.kind];
    context.setLineDash(step.kind === 'passaggio' ? [10*unit,6*unit] : []);
    context.beginPath();
    context.moveTo(x,y);
    context.lineTo(tx,ty);
    context.stroke();
    context.setLineDash([]);
    context.beginPath();
    context.moveTo(tx-Math.cos(angle-.5)*size,ty-Math.sin(angle-.5)*size);
    context.lineTo(tx,ty);
    context.lineTo(tx-Math.cos(angle+.5)*size,ty-Math.sin(angle+.5)*size);
    context.stroke();
  }
  context.restore();
}

function quickExercise(kind) {
  const objects=[];
  const player=(number,x,y,bib='red')=>({type:'player',number,x,y,bib,id:crypto.randomUUID()});
  const run=(p,end,afterPass)=>({type:'run',actorId:p.id,x:p.x,y:p.y,end,afterPass,movement:'run',speed:.65});
  const pass=(p,q,end=[q.x,q.y])=>({type:'pass',actorId:p.id,receiverId:q.id,x:p.x,y:p.y,end,speed:.65});
  const disc=(x,y)=>({type:'disc',x,y,color:'orange'});
  const model={...newExercise(),objects,pitchLines:'training',pitchCrop:'middle'};
  if(kind==='triangle'){
    const a=player(1,32,32,'yellow'),b=player(2,56,18,'yellow'),c=player(3,62,46,'yellow');
    objects.push(a,b,c,disc(28,32),disc(56,14),disc(66,46),
      pass(a,b),run(a,[48,32],1),pass(b,c),pass(c,a,[48,32]));
    model.title='U7–U8 · Passa e smarcati';
    model.notes='1 serve 2 e si propone al centro. 2 apre su 3, che trova 1 nello spazio.';
  } else if(kind==='finish'){
    const a=player(9,55,36,'purple'),b=player(7,72,17,'purple');
    objects.push(a,b,player(1,97,32,'yellow'),disc(79,30),disc(79,39),
      pass(a,b),{...run(a,[84,34],1),speed:1.5},pass(b,a,[84,34]),
      {type:'shot',actorId:a.id,x:84,y:34,end:[100,29],speed:1});
    Object.assign(model,{title:'U8–U11 · Uno-due e tiro',pitchLines:'match',pitchCrop:'right',
      notes:'9 scarica sul 7 e attacca la porticina. 7 restituisce sulla corsa. Concludere di prima.'});
  } else {
    const a=player(4,38,26),b=player(8,43,41),c=player(9,57,36);
    const d=player(3,48,29,'blue'),e=player(5,58,23,'blue'),f=player(6,56,43,'blue');
    objects.push(a,b,c,d,e,f, ...[34,66].flatMap(x=>[20,28,36,44].map(y=>disc(x,y))),
      run(d,[42,29],0),pass(a,b),run(f,[49,41],1),run(e,[59,29],1),pass(b,c),
      {type:'dribble',actorId:c.id,x:57,y:36,end:[70,32],movement:'run',speed:.65});
    model.title='U9–U13 · 3 contro 3';
    model.notes='Attira la pressione, cambia lato e supera in conduzione la porta tra i due cinesini centrali.';
  }
  objects.push({type:'ball',x:objects[0].x+2.6,y:objects[0].y});
  return model;
}

// Fit the complete action, including curved runs and goal mouths, in one stable shot.
function actionCamera(surface,objects,plan) {
  const points=objects.flatMap(o=>isZone(o)?zonePoints(o,objects):o.end?[]:[[o.x,o.y]]);
  for(const step of [...plan.passes,...plan.runners.flatMap(r=>r.steps)]) {
    for(const segment of step.route.segments) points.push(segment.a,segment.b);
    if(step.kind==='tiro') {
      const [x]=step.route.segments.at(-1).b;
      if(x<3||x>97) points.push([x,26],[x,38]);
    }
  }
  let l=Infinity,r=-Infinity,t=Infinity,b=-Infinity;
  for(const [x,y] of points){
    const [u,v]=projectPoint(surface,false,0,x,y);
    l=Math.min(l,u);r=Math.max(r,u);t=Math.min(t,v);b=Math.max(b,v);
  }
  const pad=actorUnit(surface)*100;
  const zoom=clamp(Math.min(surface.width/(r-l+2*pad),surface.height/(b-t+2*pad)),1,2.4);
  if(!Number.isFinite(zoom)||zoom===1) return {zoom:1,x:0,y:0};
  return {zoom,x:(surface.width-(l+r)*zoom)/2,y:(surface.height-(t+b)*zoom)/2};
}

export function coordinationDemo() {
  const main={type:'player',id:'demo-runner',number:10,x:53,y:13,bib:'red'};
  const support={type:'player',id:'demo-support',number:8,x:54,y:49,bib:'blue'};
  const coach={type:'coach',id:'demo-coach',x:76,y:11,bib:'none'};
  const run=(player,x,y,end,movement='run',speed=1)=>({type:'run',actorId:player.id,x,y,end,movement,speed});
  return {demo:true,title:'Coordinazione e finalizzazione',pitchCrop:'right',pitchFormat:'11',objects:[
    main,support,coach,{type:'player',x:96,y:32,number:1,bib:'yellow'},
    {type:'ball',x:76,y:11},{type:'ladder',x:61,y:13,rotation:90},
    ...[59,63,67].map(x=>({type:'hurdle',x,y:49,rotation:90,height:15})),
    ...[19,23,27,31].map((y,i)=>({type:'hoop',x:70,y,color:i%2?'red':'blue'})),
    ...[75,79,83,87].map(x=>({type:'cone',x,y:32})),
    run(main,53,13,[70,13],'high'),
    run(main,70,13,[70,32],'hops'),
    run(main,70,32,[89,32],'slalom'),
    run(support,54,49,[72,49],'jumps'),
    run(support,72,49,[87,44]),
    {type:'pass',x:76,y:11,end:[89,32],actorId:coach.id,receiverId:main.id,receiveAtEnd:true,speed:1.5},
    {type:'shot',x:89,y:32,end:[100,29],actorId:main.id,speed:1.5}
  ]};
}

export function previewPlan(objects) {
  const equipment = objects.filter(isCircuitEquipment);
  const runs = objects.filter(isRun);
  const available = objects.filter(object => isPlayer(object) && (!isPressing(object) || pressingTrigger(object,objects)));
  const automaticRunners = available.filter(player => player.type !== 'coach');
  const hiddenObjects = new Set();
  const runners = [];
  const passes = [];
  const addStep = (steps,route,duration,start) => {
    steps.push({route,start,duration,end:start+duration});
  };

  const passArrows = objects.filter(isPass);
  const actors = new Map(available.filter(player => player.id).map(player => [player.id,player]));
  const assignments = assignRunPlayers(runs.filter(arrow => !actors.has(arrow.actorId)),automaticRunners);

  for (const arrow of runs.length || passArrows.length ? runs : [null]) {
    const route = previewRoute(equipment,arrow);
    if (!route) continue;
    const [x,y] = route.segments[0].a;
    const player = arrow ? actors.get(arrow.actorId) ?? assignments.get(arrow) : automaticRunners.reduce((nearest,candidate) => {
      const distance = Math.hypot(candidate.x-x,candidate.y-y);
      return !nearest || distance < Math.hypot(nearest.x-x,nearest.y-y) ? candidate : nearest;
    },null);
    let runner = player ? runners.find(runner => runner.player === player) : null;
    if (!player) {
      let closest = 2;
      for (const candidate of runners) {
        const [endX,endY] = candidate.steps.at(-1).route.segments.at(-1).b;
        const distance = Math.hypot(endX-x,endY-y);
        if (distance < closest) {
          closest = distance;
          runner = candidate;
        }
      }
    }
    if (!runner) {
      runner = {player,bib:!player && available.length ? 'none' : playerBib(player),steps:[]};
      runners.push(runner);
      if (player) hiddenObjects.add(player);
    }
    const afterPass = arrow?.afterPass == null && actors.has(arrow?.actorId)
      ? objects.slice(0,objects.indexOf(arrow)).filter(isPass).length
      : runStartPass(arrow,passArrows.length);
    const duration = clamp(route.length*115,arrow ? 500 : 2800,18000)/arrowSpeed(arrow,runSpeeds);
    runner.steps.push({route,duration,afterPass,arrow,receipts:[]});
  }

  const arrivalTimes = [];
  const orderedRuns = runners.flatMap(runner => runner.steps.map((step,index) =>
    ({step,previous:runner.steps[index-1]}))).sort((a,b) => objects.indexOf(a.step.arrow)-objects.indexOf(b.step.arrow));
  const scheduleRuns = () => {
    const finishedRuns = new Map();
    for (const {step,previous} of orderedRuns) {
      step.start = Math.max(previous?.end ?? 0,arrivalTimes[step.afterPass-1] ?? 0,
        finishedRuns.get(step.arrow?.afterRunId) ?? 0);
      const last = step.receipts.at(-1);
      step.end = last ? Math.max(step.start,last.time) + step.duration*(1-last.progress) : step.start+step.duration;
      if (step.arrow?.id) finishedRuns.set(step.arrow.id,step.end);
    }
  };

  scheduleRuns();
  passArrows.forEach((arrow,index) => {
    const previous = passes.at(-1);
    const actor = actors.get(arrow.actorId);
    const earlierRun = actor && runners.find(runner => runner.player === actor)?.steps.findLast(step =>
      step.afterPass <= index && objects.indexOf(step.arrow) < objects.indexOf(arrow));
    const start = Math.max(previous ? previous.end+220 : 0,earlierRun?.end ?? 0);
    const receiver = arrow.type === 'pass' ? actors.get(arrow.receiverId) : null;
    const receiverRunner = receiver && runners.find(runner => runner.player === receiver);
    const receiveAtEnd = arrow.receiveAtEnd && receiverRunner?.steps.findLast(step =>
      step.afterPass <= index && objects.indexOf(step.arrow) < objects.indexOf(arrow));
    let receipt = !receiveAtEnd && arrow.type === 'pass' && (!receiver || receiverRunner)
      ? findReceipt(receiverRunner ? [receiverRunner] : runners,arrow.end,index+1) : null;
    if (!receiveAtEnd && !receipt && receiverRunner) {
      const step = receiverRunner.steps.findLast(step => step.afterPass <= index);
      if (step) receipt = {step,point:step.route.segments.at(-1).b,progress:1};
    }
    const origin = actor && arrow.type === 'pass'
      ? (earlierRun?.route.segments.at(-1).b ?? [actor.x,actor.y]) : [arrow.x,arrow.y];
    const end = (receiveAtEnd ? receiveAtEnd.route.segments.at(-1).b : null) ?? receipt?.point ?? (receiver ? [receiver.x,receiver.y] : arrow.end);
    const route = arrow.type==='dribble' ? previewRoute(equipment,{...arrow,x:origin[0],y:origin[1],end}) : routeFromPoints(routePoints({...arrow,x:origin[0],y:origin[1],end}));
    if (!route) {
      arrivalTimes.push(previous?.end ?? 0);
      scheduleRuns();
      return;
    }

    const rate = arrow.type === 'dribble' ? 120 : arrow.type === 'shot' ? 26 : 38;
    const duration = clamp(route.length*rate,350,arrow.type === 'dribble' ? 18000 : 2800)/arrowSpeed(arrow,passSpeeds);
    let passStart = Math.max(start, receiveAtEnd ? receiveAtEnd.end+130 : 0);
    if (receipt) {
      const {step,progress} = receipt;
      const last = step.receipts.at(-1);
      const travelTime = step.duration*(progress-(last?.progress ?? 0));
      const earliest = (last?.time ?? step.start)+Math.max(travelTime,1);
      passStart = Math.max(start,earliest-duration);
      step.receipts.push({progress,time:passStart+duration});
    }
    addStep(passes,route,duration,passStart);
    Object.assign(passes.at(-1),{arrow,actor,receiver,kind:arrow.type === 'dribble' ? 'conduzione' : arrow.type === 'shot' ? 'tiro' : 'passaggio'});
    arrivalTimes.push(passStart+duration);
    scheduleRuns();
  });

  for (const step of passes.filter(step => step.kind === 'conduzione')) {
    const [x,y] = step.route.segments[0].a;
    const near = point => Math.hypot(point[0]-x,point[1]-y);
    const registered = runners.filter(runner => runner.steps.every(run =>
      run.end <= step.start || run.start >= step.end));
    const candidates = registered.flatMap(runner => {
      const previous = runner.steps.findLast(run => run.end <= step.start);
      const point = previous ? previous.route.segments.at(-1).b
        : runner.player && [runner.player.x,runner.player.y];
      return point ? [{runner,distance:near(point)}] : [];
    });
    for (const player of available.filter(player => !hiddenObjects.has(player))) {
      candidates.push({player,distance:near([player.x,player.y])});
    }
    const assigned = step.actor && (candidates.find(candidate =>
      (candidate.player ?? candidate.runner?.player) === step.actor));
    const best = step.actor ? assigned : candidates.filter(candidate => candidate.distance <= 7)
      .sort((a,b) => a.distance-b.distance)[0];
    if (assigned) {
      const origin = assigned.runner ? playerPosition(assigned.runner,step.start) : [step.actor.x,step.actor.y];
      const route = routeFromPoints([origin,...step.route.segments.map(segment => segment.b)]);
      if (route) step.route = route;
    }
    const runner = best?.runner ?? {player:best?.player,bib:best?.player ? playerBib(best.player) : 'none',steps:[]};
    if (!best?.runner) runners.push(runner);
    if (runner.player) hiddenObjects.add(runner.player);
    runner.steps.push({...step,receipts:[]});
    runner.steps.sort((a,b) => a.start-b.start);
  }

  for (const step of passes.filter(step => step.kind === 'tiro' && step.actor)) {
    const runner = runners.find(runner => runner.player === step.actor);
    const origin = runner ? playerPosition(runner,step.start) : [step.actor.x,step.actor.y];
    const points = step.route.segments.map(segment => segment.b);
    const route = routeFromPoints([origin,...points]);
    if (route) step.route = route;
  }

  if (passes.length) {
    const [x,y] = passes[0].route.segments[0].a;
    const ball = objects.filter(object => object.type === 'ball').reduce((best,object) => {
      const distance = Math.hypot(object.x-x,object.y-y);
      return distance < (best?.distance ?? 6) ? {object,distance} : best;
    },null);
    if (ball) hiddenObjects.add(ball.object);
  }
  const pressingRunners = runners.map(runner => ({...runner,steps:[...runner.steps]}));
  // Keep the receiver in possession between two connected actions. An explicit
  // dribble still takes priority; this only bridges idle gaps, not pass flight.
  const runnerByPlayer = new Map(pressingRunners.filter(runner => runner.player).map(runner=>[runner.player,runner]));
  const close = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1]) < 0.1;
  for (const [index,pass] of passes.entries()) {
    const receiver = pass.receiver && runnerByPlayer.get(pass.receiver);
    const next = passes[index+1];
    if (!receiver || (next && (next.actor !== pass.receiver || next.start <= pass.end))) continue;
    if (!close(playerPosition(receiver,pass.end),pass.route.segments.at(-1).b)) continue;
    if (next && !close(playerPosition(receiver,next.start),next.route.segments[0].a)) continue;
    pass.followReceiver = receiver;
  }
  for (const opponent of objects.filter(isPressing)) {
    const trigger = pressingTrigger(opponent,objects);
    const triggerStep = trigger && [...passes,...pressingRunners.flatMap(runner => runner.steps)]
      .find(step => step.arrow === trigger);
    if (trigger && !triggerStep) continue;
    const start = triggerStep?.end ?? 0;
    const currentRunner = runners.find(runner => runner.player === opponent);
    const origin = currentRunner ? playerPosition(currentRunner,start) : [opponent.x,opponent.y];

    const target = pressingTarget(opponent,objects);
    const targetRunner = target && pressingRunners.find(runner => runner.player === target);
    const ball = !target && !passes.length ? nearestBall({...opponent,x:origin[0],y:origin[1]},objects) : null;
    const focus = target || ball;
    const reactOnArrival = opponent.pressureStart === 'arrival';
    const firstBallAction = passes.at(0);
    const reactionStart = trigger || focus || !firstBallAction ? start
      : reactOnArrival ? firstBallAction.end : firstBallAction.start;
    const targetAt = focus
      ? time => targetRunner ? playerPosition(targetRunner,time) : [focus.x,focus.y]
      : time => {
          const {x,y} = sampleBallTrack(passes,time);
          return [x,y];
        };
    const steps = focus || passes.length ? pressureSteps(opponent,targetAt,
      currentRunner ? playerPosition(currentRunner,reactionStart) : origin,reactionStart,
      Math.max(passes.at(-1)?.end ?? 0,targetRunner?.steps.at(-1)?.end ?? 0)) : [];
    if (!steps.length) continue;
    if (currentRunner) {
      currentRunner.steps = [...stepsUntil(currentRunner.steps,reactionStart),...steps];
      currentRunner.pressing = true;
    } else {
      runners.push({player:opponent,bib:playerBib(opponent),steps,pressing:true});
    }
    hiddenObjects.add(opponent);
  }

  const duration = Math.max(0,passes.at(-1)?.end ?? 0,...runners.map(({steps}) => steps.at(-1).end));
  return {runners,passes,hiddenObjects,duration,guided:passArrows.some(arrow => arrow.receiveAtEnd)};
}

function pressingTrigger(player,objects) {
  return player.pressureAfterId && objects.find(object => object.id === player.pressureAfterId &&
    (isPass(object) || isRun(object)));
}

function stepsUntil(steps,time) {
  const completed = steps.filter(step => step.end <= time);
  const active = steps.find(step => step.start < time && time < step.end);
  if (!active) return completed;
  const {progress} = runnerPosition([active],time);
  const {x,y,segment} = pointAlongRoute(active.route,progress);
  const points = active.route.segments.slice(0,active.route.segments.indexOf(segment)).map(part => part.a);
  const route = routeFromPoints([...points,segment.a,[x,y]]);
  if (route) {
    const receipts = active.receipts.filter(receipt => receipt.time < time)
      .map(receipt => ({...receipt,progress:receipt.progress/progress}));
    completed.push({...active,route,end:time,duration:active.duration*progress,receipts});
  }
  return completed;
}

function pressingTarget(player,objects) {
  return objects.find(target => isPlayer(target) && target !== player && target.id &&
    target.id === player?.pressureTargetId);
}

function nearestBall(player,objects) {
  const distance = ball => Math.hypot(ball.x-player.x,ball.y-player.y);
  return objects.filter(object => object.type === 'ball').reduce((best,ball) =>
    !best || distance(ball) < distance(best) ? ball : best,null);
}

function playerPosition(runner,elapsed) {
  if (elapsed < runner.steps[0].start) return [runner.player.x,runner.player.y];
  const {step,progress} = runnerPosition(runner.steps,elapsed);
  const {x,y} = pointAlongRoute(step.route,progress);
  return [x,y];
}

function pressureSteps(opponent,targetAt,origin,start,targetEnd) {
  const pitchPoint = ([x,y]) => ({x,y});
  const track = compilePressing({
    start:pitchPoint(origin),
    target:seconds => pitchPoint(targetAt(start+seconds*1000)),
    duration:Math.max(0,(targetEnd-start)/1000)+14,
    speed:11*opponent.pressureSpeed,
    acceleration:18,
    stopDistance:3
  });
  const point = ({x,y}) => [x,y];
  let last = track.frames.length-1;
  while (last > 0) {
    const a = track.frames[last-1];
    const b = track.frames[last];
    if (Math.hypot(b.x-a.x,b.y-a.y) > .001) break;
    last--;
  }
  if (!last) return [];
  track.frames.length = last+1;
  const route = routeFromPoints(track.frames.map(point).filter((_,index) => index % 6 === 0 || index === last));
  if (!route) return [];
  const duration = last*track.dt*1000;
  return [{route,start,duration,end:start+duration,receipts:[],pressureTrack:track}];
}

function tacticalActor(player,objects) {
  if (!player) return '';
  if (player.type === 'coach') return 'Mister';
  const base = player.type === 'opponent' ? 'Avversario' : 'Atleta';
  const number = player.number || objects.filter(candidate => candidate.type === player.type).indexOf(player)+1;
  return number > 0 ? `${base} ${number}` : base;
}

function tacticalDescription(arrow,actor,receiver,objects) {
  const who = tacticalActor(actor,objects);
  switch (arrow?.type) {
    case 'run': {
      const mode = movements[arrow.movement]?.[0];
      const label = !mode || arrow.movement === 'auto' ? 'Corsa' : mode;
      return who ? `${who} · ${label}` : label;
    }
    case 'pass': {
      const target = tacticalActor(receiver,objects);
      const foot = arrow.foot === 'right' ? ' DX' : arrow.foot === 'left' ? ' SX' : '';
      return who && target ? `Passaggio${foot} · ${who} → ${target}` : `Passaggio${foot}${who ? ' · '+who : ''}`;
    }
    case 'dribble': return who ? `${who} · Conduzione` : 'Conduzione';
    case 'shot': return who ? `${who} · Tiro` : 'Tiro';
    default: return who ? `${who} · Movimento` : 'Movimento';
  }
}

export function editableActions(objects) {
  const actors = new Map(objects.filter(object=>isPlayer(object) && object.id).map(object=>[object.id,object]));
  return objects.flatMap((object,index) => {
    if (isRun(object) || isPass(object)) return [{index,label:tacticalDescription(object,actors.get(object.actorId),actors.get(object.receiverId),objects)}];
    if (isPressing(object)) return [{index,label:`${tacticalActor(object,objects)} · Pressing`}];
    return [];
  });
}

export function playbackPhases(plan,objects) {
  if (plan.phases?.length) return plan.phases.map((phase,index) => ({
    ...phase,end:phase.end ?? plan.phases[index+1]?.start ?? plan.duration,
    actions:[{label:phase.label,start:phase.start,end:phase.end ?? plan.phases[index+1]?.start ?? plan.duration}]
  }));
  const actions = plan.passes.map(step => ({
    start:step.start,end:step.end,label:tacticalDescription(step.arrow,step.actor,step.receiver,objects)
  }));
  for (const runner of plan.runners) {
    for (const step of runner.steps) {
      // Conduzione already has its matching ball step; don't duplicate the caption.
      if (step.kind === 'conduzione') continue;
      const label = step.pressureTrack ? `${tacticalActor(runner.player,objects) || 'Avversario'} · Pressing`
        : tacticalDescription(step.arrow,runner.player,null,objects);
      actions.push({label,start:step.start,end:step.end});
    }
  }
  actions.sort((a,b) => a.start-b.start);
  const phases = [];
  for (const entry of actions) {
    const current = phases.at(-1);
    // Keep actual timestamps, but display simultaneous movements on one phase card.
    if (current && entry.start-current.start <= 34) {
      current.actions.push(entry);
      current.end = Math.max(current.end,entry.end);
      if (current.actions.length === 2) current.label += ' + ' + entry.label;
      else current.label = `${current.actions.length} azioni insieme`;
    } else {
      phases.push({start:entry.start,end:entry.end,label:entry.label,actions:[entry]});
    }
  }
  return phases;
}

export function playbackCue(plan,phases,elapsed) {
  if (elapsed < 0 || !phases.length) return '';
  const active = [];
  for (const phase of phases) {
    if (phase.start > elapsed) break;
    for (const step of phase.actions) {
      if (step.start <= elapsed && elapsed < step.end) active.push(step.label);
    }
  }
  if (active.length > 2) return `${active[0]} · +${active.length-1} azioni contemporanee`;
  if (active.length) return active.join(' / ');
  return coachingCue(plan,elapsed) || 'Attesa della prossima azione';
}

export function coachingCue(plan,time) {
  if (!plan.guided) return '';
  if (time >= plan.duration) return 'Sequenza completata';
  const ball = plan.passes.find(step => time >= step.start && time < step.end);
  if (ball?.arrow?.foot === 'right' || ball?.arrow?.foot === 'left') {
    const athlete = ball.actor?.number ? `Atleta ${ball.actor.number} · ` : '';
    return athlete + (ball.arrow.foot === 'right' ? 'Restituzione di destro' : 'Restituzione di sinistro');
  }
  if (ball?.arrow?.receiveAtEnd && ball.actor?.type === 'coach') {
    return ball.receiver?.number ? `Mister → Atleta ${ball.receiver.number}` : 'Passaggio del mister';
  }
  for (const runner of plan.runners) {
    const step = runner.steps.find(step => time >= step.start && time < step.end);
    if (!step || !runner.player?.number) continue;
    const label = step.arrow?.movement && movements[step.arrow.movement]?.[0];
    const [x0] = step.route.segments[0].a;
    const [x1] = step.route.segments.at(-1).b;
    const side = step.arrow?.movement === 'lateral' && x0 !== x1 ? (x1 < x0 ? ' verso sinistra' : ' verso destra') : '';
    return `Atleta ${runner.player.number} · ${label || 'Movimento'}${side}`;
  }
  return 'Preparazione al prossimo passaggio';
}

function findReceipt(runners,[x,y],passNumber) {
  let best = null;
  let closest = 2;
  for (const {steps} of runners) {
    const first = steps.findLastIndex(step => step.receipts.length);
    for (const [index,step] of steps.entries()) {
      // A run triggered by this pass or a later one cannot receive it on the move.
      if (step.afterPass >= passNumber) break;
      if (index < first) continue;
      const minimum = step.receipts.at(-1)?.progress ?? 0;
      for (const {a,b,length,start} of step.route.segments) {
        const dx = b[0]-a[0];
        const dy = b[1]-a[1];
        const fraction = clamp(((x-a[0])*dx+(y-a[1])*dy)/length**2,0,1);
        const point = [a[0]+dx*fraction,a[1]+dy*fraction];
        const distance = Math.hypot(x-point[0],y-point[1]);
        const progress = (start+fraction*length)/step.route.length;
        if (distance < closest && progress >= minimum) {
          closest = distance;
          best = {step,point,progress};
        }
      }
    }
  }
  return best;
}

function runnerPosition(steps,elapsed) {
  const {step,progress} = trackPosition(steps,elapsed);
  if (!step.receipts.length || elapsed < step.start || elapsed >= step.end) {
    const edge=.12;const ease=t=>t*t*(2-t);const eased=progress<edge?edge*ease(progress/edge):progress>1-edge?1-edge*ease((1-progress)/edge):progress;
    return {step,progress:elapsed >= step.end ? 1 : step.receipts.length ? progress : eased};
  }
  return {step,progress:receiveProgress(step.start,step.end,step.receipts,elapsed)};
}

export function sampleBallTrack(passes,elapsed) {
  const {step,progress} = trackPosition(passes,elapsed);
  if (step.followReceiver && progress === 1 && elapsed > step.end) {
    const [x,y] = playerPosition(step.followReceiver,elapsed);
    return {step,x,y,segment:step.route.segments.at(-1),progress};
  }
  return {...pointAlongRoute(step.route,progress),step,progress};
}

function trackPosition(steps,elapsed) {
  const next = steps.findIndex(step => elapsed <= step.end);
  const step = next < 0 ? steps.at(-1) : steps[next];
  if (next > 0 && elapsed < step.start) return {step:steps[next-1],progress:1};
  return {step,progress:step.end === step.start ? Number(elapsed >= step.end) : clamp((elapsed-step.start)/(step.end-step.start),0,1)};
}

function drawLiveRoutes(context,plan,time,project,unit) {
  const visible = new Set();
  function draw(step,progress) {
    if (step.pressureTrack || visible.has(step.route) || time < step.start || time >= step.end) return;
    visible.add(step.route);
    const length = Math.min(.25,5/step.route.length);
    const end = Math.min(1,progress+length);
    const points = Array.from({length:6},(_,index) => {
      const {x,y} = pointAlongRoute(step.route,progress+(end-progress)*index/5);
      return project(x,y);
    });
    const [x,y] = points.at(-1);
    const [prevX,prevY] = points.at(-2);
    const angle = Math.atan2(y-prevY,x-prevX);
    if (Math.hypot(x-points[0][0],y-points[0][1]) < 8*unit) return;

    context.save();
    context.strokeStyle = step.kind === 'conduzione' ? '#ffe575' : step.kind ? '#f4fff0' : '#89e2fc';
    context.lineWidth = 2.8*unit;
    context.lineCap = 'round';
    if (!step.kind) context.setLineDash([6*unit,5*unit]);
    context.beginPath();
    context.moveTo(...points[0]);
    for (const point of points.slice(1)) context.lineTo(...point);
    context.stroke();
    context.setLineDash([]);
    context.beginPath();
    context.moveTo(x-8*unit*Math.cos(angle-.5),y-8*unit*Math.sin(angle-.5));
    context.lineTo(x,y);
    context.lineTo(x-8*unit*Math.cos(angle+.5),y-8*unit*Math.sin(angle+.5));
    context.stroke();
    context.restore();
  }

  for (const {steps} of plan.runners) {
    const {step,progress} = runnerPosition(steps,time);
    draw(step,progress);
  }
  if (plan.passes.length) {
    const {step,progress} = trackPosition(plan.passes,time);
    draw(step,progress);
  }
}

function drawBall(ctx,x,y,scale = 1) {
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(scale,scale);
  ctx.beginPath();
  ctx.arc(1.7,2.1,10,0,2*Math.PI);
  ctx.fillStyle = '#071e15a0';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0,0,9.3,0,2*Math.PI);
  ctx.fillStyle = '#fbfff8';
  ctx.fill();
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = '#22382e';
  ctx.stroke();
  ctx.beginPath();
  for (let index=0;index<5;index++) {
    const angle = -Math.PI/2+index*2*Math.PI/5;
    const px = Math.cos(angle)*3.2;
    const py = Math.sin(angle)*3.2;
    if (index) ctx.lineTo(px,py);
    else ctx.moveTo(px,py);
  }
  ctx.closePath();
  ctx.fillStyle = '#172d26';
  ctx.fill();
  ctx.restore();
}

function playerNumber(ctx,number) {
  ctx.font = '800 16px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#17222c';
  ctx.strokeText(String(number),0,0);
  ctx.fillStyle = '#fff';
  ctx.fillText(String(number),0,0);
}

function jumpHalo(ctx,effort) {
  ctx.beginPath();
  ctx.arc(0,0,20+effort*4,0,Math.PI*2);
  ctx.strokeStyle = '#ffffffaa';
  ctx.lineWidth = 2;
  ctx.stroke();
}

function drawFootballer(ctx,x,y,scale,perspective,direction,bib,stride = 0,number,movement = 'run',effort = 0) {
  const [,color] = bibs[bib] || bibs.red;
  if (!perspective) {
    ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);
    const radius=16;
    ctx.fillStyle='#061d2455';ctx.beginPath();ctx.ellipse(1.5,3,17,17,0,0,Math.PI*2);ctx.fill();
    const gloss=ctx.createRadialGradient(-5,-7,1,1,2,18);
    gloss.addColorStop(0,bib==='red'?'#ff8b91':color||'#788894');
    gloss.addColorStop(.48,bib==='red'?'#d82d43':color||'#465561');
    gloss.addColorStop(1,bib==='red'?'#781126':'#18232b');
    ctx.beginPath();ctx.arc(0,0,radius,0,Math.PI*2);
    ctx.fillStyle=gloss;ctx.fill();ctx.strokeStyle='#f9fff9';ctx.lineWidth=1.25;ctx.stroke();ctx.beginPath();ctx.arc(0,0,13.4,0,Math.PI*2);ctx.strokeStyle='#ffffff38';ctx.lineWidth=.8;ctx.stroke();
    ctx.save();ctx.rotate(direction);ctx.beginPath();ctx.moveTo(21,0);ctx.lineTo(14,-4);ctx.lineTo(15,0);ctx.lineTo(14,4);ctx.closePath();ctx.fillStyle='#ffffff';ctx.fill();ctx.restore();
    if (number) playerNumber(ctx,number);
    if (movement === 'jumps' && effort > 0) jumpHalo(ctx,effort);
    ctx.restore();return;
  }
  const kit = '#222937';
  const skin = '#d9a47d';
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(scale*(perspective?1:1.55),scale*(perspective?1:1.55));
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  function shape(points,fill,border = '#142421') {
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (const point of points.slice(1)) ctx.lineTo(...point);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = border;
    ctx.lineWidth = 1.3;
    ctx.stroke();
  }

  function limb(points,color,width) {
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (const point of points.slice(1)) ctx.lineTo(...point);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  function head(x,y,radius,color) {
    ctx.beginPath();
    ctx.arc(x,y,radius,0,Math.PI*2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = '#182321';
    ctx.lineWidth = 1.3;
    ctx.stroke();
  }

  const kneeLift = {low:3,medium:6,high:10,hops:4,jumps:5,lateral:6,kick:12}[movement] ?? 0;
  if (perspective) {
    const turn = Math.cos(direction);
    const swing = stride*4;
    for (const side of [-1,1]) {
      const spread = movement === 'lateral' ? Math.abs(swing) : 0;
      const knee = side*(5+spread)+side*swing;
      const foot = side*(6+spread)+side*swing+turn*2;
      const lift = kneeLift*(movement === 'jumps' ? effort : Math.max(0,side*stride));
      limb([[side*4,-18],[knee,-9-lift],[foot,-2-lift*.7]],skin,4.7);
      limb([[knee,-8-lift],[foot,-2-lift*.7]],'#f0f1f6',3.4);
      limb([[foot-2,-1-lift*.7],[foot+turn*3+2,-1-lift*.7]],kit,4);
      limb([[side*7,-34],[side*10,-26],[side*9-side*swing,-22]],skin,4);
    }
    shape([[-7,-23],[7,-23],[6,-15],[1,-15],[0,-19],[-1,-15],[-6,-15]],kit);
    shape([[-12,-32],[-7,-37],[7,-37],[12,-32],[9,-27],[7,-30],[7,-22],[-7,-22],[-7,-30],[-9,-27]],kit);
    if (color) shape([[-6,-35],[-3,-36],[0,-33],[3,-36],[6,-35],[5,-30],[6,-23],[-6,-23],[-5,-30]],color);
    head(turn*1.1,-42,5.3,skin);
    limb([[turn*1.1-3.5,-45],[turn*1.1,-46.5],[turn*1.1+3.5,-45]],'#392d2a',2.3);
  } else {
    ctx.rotate(direction+Math.PI/2);
    ctx.beginPath();ctx.ellipse(1,3,13,16,0,0,Math.PI*2);ctx.fillStyle='#071d2450';ctx.fill();
    for(const side of [-1,1]) {const swing=side*stride*5;limb([[side*7,-3],[side*11,1+swing],[side*9,5+swing]],skin,3.8);}
    for (const side of [-1,1]) {
      const lift = kneeLift*(movement === 'jumps' ? effort : Math.max(0,side*stride));
      const spread = movement === 'lateral' ? Math.abs(stride)*4 : 0;
      limb([[side*2,5],[side*(4+spread),10-lift*.6],[side*(4+spread),13-side*stride*3-lift]],kit,4);
    }
    shape([[-10,-3],[-6,-8],[6,-8],[10,-3],[7,1],[5,-1],[5,7],[-5,7],[-5,-1],[-7,1]],kit);
    if (color) shape([[-5,-7],[-2,-8],[0,-5],[2,-8],[5,-7],[5,5],[-5,5]],color);
    if(bib==='red'){limb([[-2,-5],[-2,5]],'#23252e',2);limb([[2,-5],[2,5]],'#23252e',2);}
    shape([[-3,-17],[0,-21],[3,-17]],'#ffffff');
    head(0,-11,3.7,skin);
  }
  ctx.restore();
  if (number) {
    ctx.save();
    ctx.font = `bold ${16*scale}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 4*scale;
    ctx.strokeStyle = '#102218';
    ctx.fillStyle = '#fff';
    const labelY = y-(perspective ? 53 : 35)*scale;
    ctx.strokeText(number,x,labelY);
    ctx.fillText(number,x,labelY);
    ctx.restore();
  }
}

function sortZonePoints(points) {
  if (points.length !== 4) return [];
  const center = points.reduce(([x,y],[px,py]) => [x+px/4,y+py/4],[0,0]);
  const angle = ([x,y]) => Math.atan2(y-center[1],x-center[0]);
  const vertices = [...points].sort((a,b) => angle(a)-angle(b));
  const area = vertices.reduce((sum,[x,y],index) => {
    const [nextX,nextY] = vertices[(index+1)%4];
    return sum+x*nextY-y*nextX;
  },0);
  const distinct = new Set(points.map(point => point.join(','))).size === 4;
  return distinct && Math.abs(area) > 0.02 ? vertices : [];
}

function presetZonePoints([[ax,ay],[bx,by]],shape,side) {
  const dx = bx-ax;
  const dy = by-ay;
  if (Math.hypot(dx,dy) < 0.5) return [];
  if (shape === 'diamond') {
    const cx = (ax+bx)/2;
    const cy = (ay+by)/2;
    return [[ax,ay],[cx-dy/3,cy+dx/3],[bx,by],[cx+dy/3,cy-dx/3]];
  }
  const depth = (shape === 'rectangle' ? 0.5 : 1)*side;
  return [[ax,ay],[bx,by],[bx-dy*depth,by+dx*depth],[ax-dy*depth,ay+dx*depth]];
}

function zonePoints(zone,objects) {
  const discs = zone.discIds.map(id => objects.find(entry => isDisc(entry) && entry.id === id));
  if (discs.some(disc => !disc)) return [];
  const points = discs.map(({x,y}) => [x,y]);
  if (points.length === 2 && ['square','rectangle','diamond'].includes(zone.shape)) {
    return presetZonePoints(points,zone.shape,zone.side === -1 ? -1 : 1);
  }
  return sortZonePoints(points);
}

function pointInZone([x,y],points) {
  let inside = false;
  points.forEach(([ax,ay],index) => {
    const [bx,by] = points[(index+1)%points.length];
    if ((ay > y) !== (by > y) && x < (bx-ax)*(y-ay)/(by-ay)+ax) inside = !inside;
  });
  return inside;
}

export function videoFrame(board,objects,plan,perspective,angle,framing = 'auto') {
  const points = objects.flatMap(object => {
    if (isZone(object)) return zonePoints(object,objects);
    if (object.end) return routePoints(object);
    return [[object.x,object.y]];
  });
  const steps = [...plan.passes,...plan.runners.flatMap(runner => runner.steps)];
  for (const {route} of steps) {
    for (const {a,b} of route.segments) points.push(a,b);
  }
  const min = Math.min(...points.map(([x]) => x));
  const max = Math.max(...points.map(([x]) => x));
  const leftUsed = min < 50-1e-8;
  const rightUsed = max > 50+1e-8;
  const half = framing === 'auto' ? (leftUsed === rightUsed ? null : leftUsed ? 'left' : 'right') : framing === 'full' ? null : framing;
  if (!half) return {x:0,y:0,width:board.width,height:board.height,half};

  const left = half === 'left' ? -2 : 50;
  const right = half === 'left' ? 50 : 102;
  const projected = [[left,-2],[right,-2],[right,66],[left,66]].map(([x,y]) =>
    projectPoint(board,perspective,angle,x,y));
  const xs = projected.map(([x]) => x);
  const ys = projected.map(([,y]) => y);
  // Leave room for equipment, players and pass numbers along the touchlines.
  const x = 2*Math.floor((Math.min(...xs)-58)/2);
  const y = perspective ? 2*Math.floor((Math.min(...ys)-90)/2) : 0;
  const endX = 2*Math.ceil((Math.max(...xs)+58)/2);
  const endY = perspective ? 2*Math.ceil((Math.max(...ys)+58)/2) : board.height;
  return {x,y,width:endX-x,height:endY-y,half};
}

function drawField(canvas, objects, perspective, angle, selected, routeStart, viewport = {zoom:1,x:0,y:0}, units = 1, grip = null, hiddenObjects, zoneCorners = [], showZones = true, alignment = null, exportFrame = null, projection = canvas, showGrid = false, pitch = pitchSettings(), group = null) {
  const ctx = canvas.getContext('2d');
  const {width:w,height:h} = projection;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const project = (x,y,z) => projectPoint(projection,perspective,angle,x,y,z);

  function path(points, fill, stroke, weight = 3, dash = []) {
    ctx.beginPath();
    points.forEach((point,index) => {
      const [x,y] = project(...point);
      if (index) ctx.lineTo(x,y);
      else ctx.moveTo(x,y);
    });
    if (fill) {
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = weight;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.setLineDash(dash);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  function rect(x,y,width,height) {
    return [[x,y],[x+width,y],[x+width,y+height],[x,y+height],[x,y]];
  }

  function ring(x,y,radius,z = 0) {
    return Array.from({length:33}, (_,i) => {
      const theta = i*Math.PI/16;
      return [x+radius*Math.cos(theta),y+radius*Math.sin(theta),z];
    });
  }

  ctx.fillStyle = '#101c18';
  ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.save();
  ctx.translate(viewport.x,viewport.y);
  ctx.scale(viewport.zoom,viewport.zoom);
  ctx.save();
  if (exportFrame?.half) {
    const left = exportFrame.half === 'left' ? -4 : 49.8;
    const right = exportFrame.half === 'left' ? 50.2 : 104;
    path(rect(left,-4,right-left,74));
    ctx.clip();
  }
  path(rect(-3.3,-3.3,106.6,70.6),'#0a281a','#2e6241',2);
  path(rect(-2.2,-2.2,104.4,68.4),'#1c5230');
  if (pitch.surface === 'plain') path(rect(0,0,100,64),'#327744');
  else if (pitch.surface === 'check') {
    for (let x=0;x<10;x++) for (let y=0;y<8;y++) path(rect(x*10,y*8,10,8),(x+y)%2 ? '#397b45' : '#306f3e');
  } else {
    for (let stripe=0;stripe<10;stripe++) path(rect(stripe*10,0,10,64),stripe%2 ? '#327a40' : '#2c703b');
  }
  if (!perspective) {
    const [left,top] = project(0,0);
    const [right,bottom] = project(100,64);
    const x = Math.min(left,right), y = Math.min(top,bottom);
    const width = Math.abs(right-left), height = Math.abs(bottom-top);
    const shade = ctx.createLinearGradient(x,y,x+width,y+height);
    shade.addColorStop(0,'#b8ed9223');
    shade.addColorStop(.46,'#b8ed9207');
    shade.addColorStop(1,'#0c321f42');
    ctx.fillStyle = shade;
    ctx.fillRect(x,y,width,height);
  }

  if (showGrid) {
    const gridWeight = .85*units/viewport.zoom;
    for (let x=pitchGridStep;x<100;x+=pitchGridStep) {
      path([[x,0],[x,64]],null,x%16 ? '#efffd032' : '#efffd04d',gridWeight);
    }
    for (let y=pitchGridStep;y<64;y+=pitchGridStep) {
      path([[0,y],[100,y]],null,y%16 ? '#efffd032' : '#efffd04d',gridWeight);
    }
  }
  const white = '#edffe8d9';
  const markingWidth = Math.max(2.6,.88*units/viewport.zoom);
  path(rect(0,0,100,64),null,white,markingWidth);
  for (const line of pitchGuides(pitch.layout)) path(line,null,'#efffebbf',markingWidth*.78,[11,8]);
  if (pitch.layout !== 'training' && pitch.layout !== 'quadrants') {
    const [,depth,boxWidth,goalWidth] = formats[pitch.format];
    path([[50,0],[50,64]],null,white,markingWidth);
    path(ring(50,32,8.7),null,white,markingWidth);
    path(ring(50,32,.39),white);
    for (const [goalX,outside] of [[0,-1],[100,1]]) {
      if (pitch.format === '5') {
        const area=Array.from({length:29},(_,i)=>{
          const a=Math.PI*i/28;
          return [goalX-outside*depth*Math.sin(a),32+boxWidth/2*Math.cos(a)];
        });
        path(area,null,white,markingWidth);
      } else {
        path(rect(outside<0 ? 0 : 100-depth,(64-boxWidth)/2,depth,boxWidth),null,white,markingWidth);
        if (pitch.format === '11') path(rect(outside<0 ? 0 : 94,23.2,6,17.6),null,white,markingWidth);
      }
      const spot = goalX-outside*(pitch.format==='5' ? 13 : 10.5);
      path(ring(spot,32,.34),white);
      const arc = Array.from({length:25},(_,index) => {
        const theta = -.89+index*1.78/24;
        return [spot-outside*8.7*Math.cos(theta),32+8.7*Math.sin(theta)];
      });
      if (pitch.format === '11') path(arc,null,white,markingWidth);
      const back = goalX+outside*2.35, lo=32-goalWidth/2, hi=32+goalWidth/2;
      path([[goalX,lo],[back,lo],[back,hi],[goalX,hi]],'#c5e1c43b',white,markingWidth);
      for (let y=lo+.85;y<hi-.2;y+=.9) path([[goalX,y],[back,y]],null,'#ecffe575',1.3);
      path([[goalX+outside*1.15,lo],[goalX+outside*1.15,hi]],null,'#ecffe575',1.3);
    }
    for (const [x,y,dx,dy] of [[0,0,1,1],[0,64,1,-1],[100,0,-1,1],[100,64,-1,-1]]) {
      const arc = Array.from({length:10},(_,index) => {
        const theta = index*Math.PI/18;
        return [x+dx*Math.cos(theta),y+dy*Math.sin(theta)];
      });
      path(arc,null,white,markingWidth);
    }
  }
  ctx.restore();

  objects.forEach((entry,index) => {
    if (!showZones || !isZone(entry)) return;
    const vertices = zonePoints(entry,objects);
    if (!vertices.length) return;
    const color = zoneColors[colorKey(zoneColors,entry.color,'blue')][1];
    path(vertices,color+'50',color,index === selected ? 6 : 3);
  });

  if (alignment) {
    for (const line of alignment.lines) {
      path(line,null,'#152a31',6/viewport.zoom,[10,7]);
      path(line,null,'#d8f8ff',3/viewport.zoom,[10,7]);
    }
    path(ring(...alignment.point,1.15),alignment.color ? alignment.color+'a8' : null,
      '#f5ffff',2.4/viewport.zoom);
  }

  const passLabels = [];
  objects.forEach((entry,index) => {
    const {type,end} = entry;
    if (!end) return;
    const planned = ['run','dribble'].includes(type)?previewRoute(objects.filter(isCircuitEquipment),entry):null;
    const points = planned?[planned.segments[0].a,...planned.segments.map(s=>s.b)]:routePoints(entry);
    const previous = points.at(-2);
    const heading = Math.atan2(end[1]-previous[1],end[0]-previous[0]);
    const color = {run:'#80ddff',dribble:'#ffe36a',shot:'#ffad72'}[type] ?? '#ffffff';
    const size = Math.min(2.9,Math.hypot(end[0]-entry.x,end[1]-entry.y)*.65);
    const dash = type === 'run' ? [13,9] : type === 'dribble' ? [5,7] : [];
    if (index === selected) path(points,null,'#10231b',11,dash);
    path(points,null,'#102d2580',8,dash);
    path(points,null,color,4,dash);
    path([end,[end[0]-size*Math.cos(heading-.46),end[1]-size*Math.sin(heading-.46)],
      [end[0]-size*Math.cos(heading+.46),end[1]-size*Math.sin(heading+.46)]],color);
    if (isPass(entry)) {
      const middle = Math.floor((points.length-1)/2);
      const a = project(...points[middle]);
      const b = project(...points[middle+1]);
      const center = project(...points[middle]);
      const direction = Math.atan2(b[1]-a[1],b[0]-a[0]);
      passLabels.push({center,direction});
    }
  });

  const props = objects.map((entry,index) => ({entry,index})).filter(({entry}) => !entry.end && !isZone(entry) && !hiddenObjects?.has(entry));
  if (perspective) props.sort((a,b) =>
    (a.entry.x-b.entry.x)*sin+(a.entry.y-b.entry.y)*cos);
  for (const {entry,index} of props) {
    const {type,x,y} = entry;
    const rotation = (entry.rotation || 0)*Math.PI/180;
    const cosRotation = Math.cos(rotation), sinRotation = Math.sin(rotation);
    const local = ([a,b,z]) => [x+a*cosRotation-b*sinRotation,y+a*sinRotation+b*cosRotation,z];
    const prop = (points,fill,stroke,weight) => path(points.map(local),fill,stroke,weight);
    if (group?.has(index)) path(ring(x,y,3.2),'#f04b6133','#ffd0db',4,[9,6]);
    else if (index === selected || zoneCorners.includes(index)) path(ring(x,y,3.1),null,'#fff',4,[9,6]);
    if (!isPlayer(entry) && type !== 'ball') path(ring(x+.25,y+.45,1.45),'#0f2c1e55');

    if (type === 'hurdle') {
      const z = (entry.height || 15)/10;
      const blue = '#55c9f4';
      for (const side of [-2.1,2.1]) {
        prop([[side,-1.1,0],[side,1.1,0]],null,'#233222',12);
        prop([[side,-1.1,0],[side,1.1,0]],null,blue,7);
      }
      const barY = perspective ? 0 : -.6;
      const frame = [[-2.1,barY,0],[-2.1,barY,z],[2.1,barY,z],[2.1,barY,0]];
      prop(frame,null,'#293024',14);
      prop(frame,null,blue,8);
      prop([[-1.72,barY,z],[1.72,barY,z]],null,'#b9edff',3);
      if (!perspective && index === selected) {
        const [px,py] = project(x,y);
        ctx.font = 'bold 22px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#14271c';
        ctx.strokeText(String(entry.height || 15)+' cm',px,py-20);
        ctx.fillStyle = '#f7ff9a';
        ctx.fillText(String(entry.height || 15)+' cm',px,py-20);
      }
    } else if (type === 'ladder') {
      const half = ladderHalf(entry);
      for(let rung=-half;rung<half;rung+=2) prop([[-1.2,rung,0],[1.2,rung,0],[1.2,rung+2,0],[-1.2,rung+2,0]],'#142a2338');
      for (const side of [-1.2,1.2]) prop([[side,-half,0],[side,half,0]],null,'#101d18',7);
      for(let rung=-half;rung<=half;rung+=2) {prop([[-1.2,rung,0],[1.2,rung,0]],null,'#192a20',8);prop([[-1.2,rung,0],[1.2,rung,0]],null,'#ffe05c',5);}
    } else if (type === 'goal') {
      const z = perspective ? 3 : 0;
      prop([[-2.5,1.3,0],[-2.5,-1.3,z],[2.5,-1.3,z],[2.5,1.3,0]],'#c1d8d765','#a4bbbb',4);
      prop([[-2.5,-1.3,0],[-2.5,-1.3,z],[2.5,-1.3,z],[2.5,-1.3,0]],null,'#fff',7);
    } else if (type === 'cone' || type === 'disc') {
      const color = type === 'disc' ? discColors[colorKey(discColors,entry.color,'pink')][1] : '#ff9c3c';
      if (type === 'cone') {
        prop([[-1.35,1,0],[1.35,1,0],[1.1,1.55,0],[-1.1,1.55,0]],'#162e27aa');
        const crown = perspective ? [0,0,2.9] : [0,-1.7,0];
        prop([[-1.15,.85,0],crown,[1.15,.85,0],[.85,1.2,0],[-.85,1.2,0]],color,'#713815',2);
        if (!perspective) prop([[-.62,-.3,0],[.62,-.3,0],[.79,.15,0],[-.79,.15,0]],'#fff4dc');
      } else {
        path(ring(x+.15,y+.22,1.48),'#162e2788');
        path(ring(x,y,1.38),color,'#223b34',2);
        path(ring(x,y,.5),'#174433');
      }
    } else if (type === 'hoop') {
      path(ring(x,y,1.7),null,'#173226',10);
      path(ring(x,y,1.7),null,discColors[colorKey(discColors,entry.color,'blue')][1],6);
    } else if (type === 'pole') {
      path(ring(x,y,1.2),'#ffc95a','#4e3320',4);
      if (perspective) prop([[0,0,0],[0,0,6]],null,'#ffc95a',7);
    } else if (isPlayer(entry)) {
      const [px,py] = project(x,y);
      const [tx,ty] = project(x+Math.cos(rotation),y+Math.sin(rotation));
      drawFootballer(ctx,px,py,actorUnit(projection)*(perspective ? 1.25 : 1.55),perspective,Math.atan2(ty-py,tx-px),playerBib(entry),0,playerLabel(entry));
    } else if (type === 'ball') {
      const [px,py] = project(x,y);
      drawBall(ctx,px,py);
    }
  }
  const badgeUnit = Math.max(units,1.4)/viewport.zoom;
  const badgeCenters = [];
  const labelFrame = exportFrame ?? {x:0,y:0,width:w,height:h};
  passLabels.forEach(({center:[x,y],direction},index) => {
    const offset = 17*badgeUnit;
    const margin = 12*badgeUnit;
    const positions = [[1,0],[-1,0],[1,1],[1,-1],[-1,1],[-1,-1],[2.3,0],[-2.3,0]];
    const candidates = positions.map(([side,along]) => [
      clamp(x+offset*(Math.sin(direction)*side+Math.cos(direction)*along*1.25),labelFrame.x+margin,labelFrame.x+labelFrame.width-margin),
      clamp(y+offset*(-Math.cos(direction)*side+Math.sin(direction)*along*1.25),labelFrame.y+margin,labelFrame.y+labelFrame.height-margin)
    ]);
    const [labelX,labelY] = candidates.find(([px,py]) => badgeCenters.every(([bx,by]) =>
      Math.hypot(px-bx,py-by) >= 20*badgeUnit)) || candidates[0];
    badgeCenters.push([labelX,labelY]);
    ctx.beginPath();
    ctx.arc(labelX,labelY,9*badgeUnit,0,Math.PI*2);
    ctx.fillStyle = '#123b49';
    ctx.fill();
    ctx.lineWidth = 1.5*badgeUnit;
    ctx.strokeStyle = '#89e9ff';
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold ' + 11*badgeUnit + 'px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(index+1),labelX,labelY);
  });

  if (routeStart) path(ring(...routeStart,1),'#fff');
  const activeRoute = objects[selected];
  if (activeRoute?.end) {
    for (const [name,point] of Object.entries(routeHandles(activeRoute))) {
      const [x,y] = project(...point);
      const radius = (name === 'bend' ? 6 : 5.5)*units/viewport.zoom;
      ctx.beginPath();
      if (name === 'bend') {
        ctx.moveTo(x,y-radius);
        ctx.lineTo(x+radius,y);
        ctx.lineTo(x,y+radius);
        ctx.lineTo(x-radius,y);
        ctx.closePath();
      } else {
        ctx.arc(x,y,radius,0,2*Math.PI);
      }
      ctx.fillStyle = name === 'bend' ? '#ffdb6b' : '#fff';
      ctx.strokeStyle = '#172b22';
      ctx.lineWidth = 1.5*units/viewport.zoom;
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.restore();
  if (grip) {
    const [x,y] = grip.point;
    ctx.beginPath();
    ctx.moveTo(...grip.center);
    ctx.lineTo(x,y);
    ctx.lineWidth = 1.5*units;
    ctx.strokeStyle = '#fff';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x,y,11*units,0,2*Math.PI);
    ctx.fillStyle = '#172b22';
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold ' + 15*units + 'px system-ui, sans-serif';
    ctx.fillText('↻',x,y);
  }
}
