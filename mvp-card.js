const e = v => String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const fit = (s,max,n,min) => Math.max(min, Math.min(n,Math.floor(max / Math.max(1,[...String(s)].length))));
const inlineImage = src => /^data:image\/(?:png|webp|jpeg);base64,[A-Za-z0-9+/]+=*$/.test(src||'')?src:'';

export function mvpSvg({firstName,lastName,opponent,score,dateLabel,keeper=false,photo,crest,demo=false,collection=null,fullPortrait=false,albumMark='',markLabel=''}) {
  const shot=inlineImage(photo), mark=inlineImage(crest);
  const title=String(lastName||'').trim().toLocaleUpperCase('it-IT').slice(0,55);
  const first=String(firstName||'').trim().toLocaleUpperCase('it-IT').slice(0,55);
  const fixture=(String(opponent||'').trim().toLocaleUpperCase('it-IT')).slice(0,60);
  const item=collection;
  const shirt=String(item?.shirtNumber??'');
  const hasShirt=fullPortrait && /^\d{1,3}$/.test(shirt);
  const milestone=fullPortrait?String(albumMark??'').trim().slice(0,4):'';
  const sideMark=hasShirt?shirt:milestone;
  const sideLabel=hasShirt?'MAGLIA':String(markLabel||'TRAGUARDO').slice(0,12);
 const frame=fullPortrait?'x="217" y="221" width="646" height="680" preserveAspectRatio="xMidYMax meet"':'x="227" y="342" width="626" height="816" preserveAspectRatio="xMidYMin meet"';
  const badge=String(item?.title||'').toLocaleUpperCase('it-IT');
  const label=String(item?.detail||'').toLocaleUpperCase('it-IT');
  const accents=item?.cartoon?['#ffbdeb','#a436a2','#320c35']:item?.theme==='green'?['#9beed2','#217c63','#072925']:item?.theme==='gold'?['#ffe1a3','#b85b1b','#401d0c']:keeper?['#9beed2','#217c63','#072925']:['#ffc0a5','#c91b3a','#330915'];
  const sparks=Array.from({length:44},(_,i)=>{const x=(i*947+19)%1080,y=42+(i*311)%864;return `<path d="M${x} ${y}l${7+i%17} ${-6-i%14}" stroke="${i%4?'#ffbd73':accents[0]}" opacity="${.16+i%5*.08}" stroke-width="${1+i%3}"/>`;}).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1080" height="1350" viewBox="0 0 1080 1350">
  <defs>
   <linearGradient id="bg" x2="1" y2="1"><stop stop-color="#131317"/><stop offset=".52" stop-color="${accents[2]}"/><stop offset="1" stop-color="#09090d"/></linearGradient>
   <radialGradient id="lit"><stop stop-color="${accents[1]}" stop-opacity=".85"/><stop offset="1" stop-color="${accents[1]}" stop-opacity="0"/></radialGradient>
   <linearGradient id="gold" x2=".24" y2="1"><stop stop-color="#fff5ca"/><stop offset=".45" stop-color="#f8c46b"/><stop offset="1" stop-color="#a2582a"/></linearGradient>
   <linearGradient id="shade" x2="0" y2="1"><stop stop-color="#0b090d" stop-opacity="0"/><stop offset="${item ? .48 : .72}" stop-color="#0b090d" stop-opacity=".96"/><stop offset="1" stop-color="#0b090d"/></linearGradient>
   <linearGradient id="beam" x2="1" y2="1"><stop stop-color="#ffdea1" stop-opacity=".44"/><stop offset="1" stop-color="#ffdea1" stop-opacity="0"/></linearGradient>
   <pattern id="grid" width="45" height="45" patternUnits="userSpaceOnUse"><path d="M45 0H0V45" fill="none" stroke="#fff" opacity=".075"/></pattern>
  </defs>
  <rect width="1080" height="1350" fill="url(#bg)"/><rect width="1080" height="940" fill="url(#grid)"/>
  <ellipse cx="530" cy="505" rx="600" ry="540" fill="url(#lit)"/>
  <path d="M0 10L725 748 78 300zM1080 10L360 748l642-448z" fill="url(#beam)" opacity=".36"/>
  <path d="M0 590L444 180M0 639L506 181M1080 590L636 180M1080 639L574 181" fill="none" stroke="${accents[0]}" stroke-width="2" opacity=".25"/>
  ${item?`<path d="M24 175V24H386M694 24H1056V175M24 1175V1326H245M835 1326H1056V1175" stroke="url(#gold)" stroke-width="4" fill="none"/>
  <path d="M38 182V38H270M810 38H1042V182M38 1168V1312H220M860 1312H1042V1168" stroke="#fdd899" opacity=".55" fill="none"/>
  <g fill="none" stroke="url(#gold)" opacity=".46"><circle cx="540" cy="650" r="410" stroke-width="3"/><circle cx="540" cy="650" r="424" stroke-width="10" stroke-dasharray="2 13"/></g>
  <g fill="url(#gold)">${[0,1,2].map(i=>`<path transform="translate(103 ${510+i*125}) scale(.6)" d="M0 -46L11 -14 46 -14 18 7 28 41 0 21 -28 41 -18 7 -46 -14 -11 -14Z"/><path transform="translate(977 ${510+i*125}) scale(.6)" d="M0 -46L11 -14 46 -14 18 7 28 41 0 21 -28 41 -18 7 -46 -14 -11 -14Z"/>`).join('')}</g>`:''}
  ${sparks}
  ${sideMark?'':`<text x="540" text-anchor="middle" fill="#121013" fill-opacity=".29" stroke="#fdd185" stroke-opacity=".62" stroke-width="2" font-family="DejaVu Sans, sans-serif" font-weight="900" font-style="italic" font-size="${item?218:300}" letter-spacing="${item?-9:-13}" y="${item?340:376}">${e(String(item?.mark||"MVP").slice(0,4))}</text>`}
  <path d="M61 94H416m248 0H1019" stroke="#e1af68" stroke-opacity=".57"/>
  <path d="M62 88l6 6-6 6-6-6zm956 0l6 6-6 6-6-6z" fill="#ffd290"/>
  ${mark?`<image x="505" y="29" width="70" height="100" href="${mark}" xlink:href="${mark}"/>`:''}
  <text x="540" y="159" text-anchor="middle" fill="#ffe2ad" font-family="DejaVu Sans, sans-serif" font-size="20" font-weight="bold" letter-spacing="6">VOLLA UNITED ACADEMY</text>
  <ellipse cx="540" cy="938" rx="374" ry="115" fill="none" stroke="#fac382" stroke-width="2" opacity=".34"/>
  ${fullPortrait?`<rect y="743" width="1080" height="${item?607:432}" fill="url(#shade)"/>`: ''}
  ${shot?`<image ${frame} href="${shot}" xlink:href="${shot}"/>`:`<path d="M540 416l119 70v138c0 90-68 166-119 191-51-25-119-101-119-191V486z" fill="none" stroke="#ffce87" stroke-width="5"/><path d="M540 487l24 56 60 7-45 41 13 59-52-30-52 30 13-59-45-41 60-7z" fill="url(#gold)"/>`}
  ${fullPortrait?'':`<rect y="743" width="1080" height="${item?607:432}" fill="url(#shade)"/>`}
  ${sideMark?`<g aria-label="${hasShirt?"Numero di maglia":e(sideLabel)} ${e(sideMark)}"><rect x="872" y="215" width="146" height="130" rx="18" fill="#180d14" fill-opacity=".92" stroke="url(#gold)" stroke-width="2"/><text x="945" y="249" text-anchor="middle" fill="#f3d9b8" font-family="DejaVu Sans,sans-serif" font-weight="bold" font-size="15" letter-spacing="3">${e(sideLabel)}</text><text x="945" y="318" text-anchor="middle" fill="#ffe2ad" font-family="DejaVu Sans,sans-serif" font-weight="900" font-size="${sideMark.length>=4?42:sideMark.length===3?52:70}">${e(sideMark)}</text></g>`:''}
  ${item?`<path d="M151 908H929L903 975H177Z" fill="url(#gold)"/><text x="540" y="953" text-anchor="middle" font-family="DejaVu Sans,sans-serif" fill="#23130f" font-weight="900" font-size="${fit(badge,870,35,12)}" letter-spacing="1.5">${e(badge)}</text>`: `  <path d="M298 922h484l-19 48H317z" fill="url(#gold)"/><text x="540" y="954" text-anchor="middle" font-family="DejaVu Sans, sans-serif" fill="#261b15" font-weight="bold" font-size="21" letter-spacing="3.5">MVP DELLA PARTITA</text>`}
  <text x="540" y="1024" text-anchor="middle" fill="${accents[0]}" font-family="DejaVu Sans,sans-serif" font-weight="bold" font-size="${fit(first,600,29,17)}" letter-spacing="7">${e(first)}</text>
  <text x="540" y="1112" text-anchor="middle" fill="#fff1df" font-family="DejaVu Sans,sans-serif" font-weight="900" font-style="italic" font-size="${fit(title,1250,95,24)}">${e(title)}</text>
  ${item?'<path d="M24 1175V1326H245M835 1326H1056V1175M38 1168V1312H220M860 1312H1042V1168" fill="none" stroke="#eac182" stroke-width="2"/>':''}
  <rect x="70" y="1147" width="940" height="126" rx="18" fill="#18141b" stroke="#bc8953" stroke-width="1.5"/>
  ${item?`<text x="540" y="1190" text-anchor="middle" fill="#efc68e" font-family="DejaVu Sans,sans-serif" font-weight="bold" font-size="21" letter-spacing="5">${e(item.group.toUpperCase())} · ${e(item.season)}</text>
  <text x="540" y="1245" text-anchor="middle" fill="#fff4dd" font-family="DejaVu Sans,sans-serif" font-weight="900" font-size="${fit(label,1100,38,12)}">${e(label.slice(0,70))}</text>`: `  <text x="540" y="1186" text-anchor="middle" fill="#f3d9b8" font-family="DejaVu Sans,sans-serif" font-weight="bold" font-size="${fit('VOLLA UNITED VS '+fixture,1190,23,14)}" letter-spacing="1.8">VOLLA UNITED  VS  ${e(fixture)}</text>
  <text x="540" y="1249" text-anchor="middle" fill="url(#gold)" font-family="DejaVu Sans,sans-serif" font-weight="900" font-size="57">${e(score)}</text>
`}
  <text x="540" y="1320" text-anchor="middle" fill="#d39a67" font-family="DejaVu Sans,sans-serif" font-size="17" font-weight="bold" letter-spacing="3">${e(demo?'ANTEPRIMA · RISULTATO DIMOSTRATIVO':dateLabel)}</text>
  </svg>`;
}
