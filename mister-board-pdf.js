/* Print-ready A4 sheets for the editor. The PDF is generated locally. */
const A4=[595.28,841.89];
const margin=43, width=A4[0]-2*margin;
const dateLabel=day=>/^\d{4}-\d{2}-\d{2}$/.test(day||'')?day.split('-').reverse().join('/'):'';
const plain=value=>String(value??'').normalize('NFC').replace(/[‐‑‒–—−]/g,'-').replace(/[’‘]/g,"'").replace(/[“”]/g,'"').replace(/×/g,'x');
const ascii=(value,font)=>Array.from(plain(value),x=>{
  if(x==='\n')return x;
  if(/\s/.test(x))return ' ';
  try{font.encodeText(x);return x;}catch{return '';}
}).join('');
function wrap(value,font,size,max){
  const source=ascii(value,font).trim();
  if(!source)return [];
  const result=[];
  for(const para of source.split(/\n+/)){
    let line='';
    for(let word of para.split(/ +/)){
      if(!word)continue;
      if(line&&font.widthOfTextAtSize(line+' '+word,size)>max){result.push(line);line='';}
      if(font.widthOfTextAtSize(word,size)>max){
        let part='';
        for(const letter of word){
          if(part&&font.widthOfTextAtSize(part+letter,size)>max){result.push(part);part='';}
          part+=letter;
        }
        word=part;
      }
      line=line?line+' '+word:word;
    }
    if(line)result.push(line);
  }
  return result;
}
export async function makeCoachPdf({session,exercises,whole=false},dependency){
  if(!exercises.length)throw new RangeError('Seleziona almeno un esercizio.');
  const {PDFDocument,StandardFonts,rgb,LineCapStyle}=dependency||await import('https://esm.sh/pdf-lib@1.17.1');
  const doc=await PDFDocument.create();
  const response=await fetch(new URL('./mvp-crest.png',import.meta.url),{credentials:'same-origin'});
  if(!response.ok)throw new Error('Logo non disponibile');
  const crest=await doc.embedPng(await response.arrayBuffer());
  const normal=await doc.embedFont(StandardFonts.Helvetica),bold=await doc.embedFont(StandardFonts.HelveticaBold);
  const c={ink:rgb(.07,.08,.10),slate:rgb(.24,.28,.34),soft:rgb(.91,.93,.95),red:rgb(.72,.06,.17),white:rgb(1,1,1),pitch:rgb(.94,.97,.94),lines:rgb(.40,.55,.44),blue:rgb(.09,.31,.68),amber:rgb(.58,.30,.02)};
  const title=whole?session.title:exercises[0].title;
  doc.setTitle(ascii(title||'Allenamento',bold));
  doc.setAuthor('Volla United Academy');
  let page,y;
  const txt=(value,x,at,size=11,heavy=false,color=c.ink)=>{
    const font=heavy?bold:normal;
    const safe=ascii(value,font);
    if(safe)page.drawText(safe,{x,y:at,size,font,color});
  };
  const rect=(x,at,w,h,color)=>page.drawRectangle({x,y:at,width:w,height:h,color});
  const line=(x,y,x2,y2,color=c.lines,thickness=.85)=>page.drawLine({start:{x,y},end:{x:x2,y:y2},thickness,color});
  function newPage(kicker,heading,detail){
    page=doc.addPage(A4);
    rect(0,766,A4[0],A4[1]-766,c.ink);
    rect(0,766,9,A4[1]-766,c.red);
    rect(A4[0]-103,766,103,A4[1]-766,rgb(.24,.065,.09));
    rect(A4[0]-103,766,4,A4[1]-766,c.red);
    page.drawImage(crest,{x:A4[0]-71,y:775,width:37,height:55.75});
    txt('VOLLA UNITED ACADEMY',margin,811,15,true,c.white);
    txt('TRAINING PRO',margin,791,9,true,rgb(.99,.52,.57));
    txt(kicker,margin,744,9,true,c.red);
    y=714;
    for(const l of wrap(heading,bold,22,width)){txt(l,margin,y,22,true);y-=26;}
    y-=3;
    for(const l of wrap(detail,normal,10,width)){txt(l,margin,y,10,false,c.slate);y-=14;}
    line(margin,y-1,A4[0]-margin,y-1,c.soft,1);
    y-=26;
  }
  const sessionTitle=session.title?.trim()||'Seduta senza nome';
  const date=dateLabel(session.day);
  const summary=[session.category,date].filter(Boolean).join('  ·  ');
  if(whole){
    newPage('SCHEDA SEDUTA',sessionTitle,summary);
    const total=exercises.reduce((a,d)=>a+d.minutes,0);
    rect(margin,y-32,width,50,c.soft);
    rect(margin,y-32,3,50,c.red);
    txt(String(exercises.length).padStart(2,'0'),margin+16,y-10,23,true,c.ink);
    txt('ESERCIZI',margin+53,y-8,9,true,c.slate);
    txt(String(total),margin+160,y-10,23,true,c.ink);
    txt('MINUTI',margin+213,y-8,9,true,c.slate);
    y-=65;
    txt('INDICE DELLA SEDUTA',margin,y,10,true,c.red);
    y-=24;
    exercises.forEach((d,i)=>{
      const titleLines=wrap(d.title,bold,12,width-57);
      if(y-(titleLines.length*16+35)<64)newPage('INDICE  /  CONTINUA',sessionTitle,summary);
      txt(String(i+1).padStart(2,'0'),margin,y,12,true,c.red);
      for(const row of titleLines){txt(row,margin+32,y,12,true);y-=16;}
      txt([d.category,d.minutes+' min'].filter(Boolean).join(' · '),margin+32,y-1,10,false,c.slate);
      y-=13;line(margin,y,A4[0]-margin,y,c.soft,1);y-=17;
    });
  }
  const markerColors={red:c.red,blue:c.blue,green:rgb(.10,.43,.22),yellow:rgb(.79,.58,.02),white:rgb(.45,.49,.56),purple:rgb(.39,.21,.63),orange:rgb(.74,.30,.03),keeper:rgb(.34,.26,.06),coach:rgb(.17,.18,.20),ball:rgb(.23,.25,.29)};
  const placement=(x,z)=>({x,z});
  function field(d){
    const fw=460,fh=fw*640/920, bottom=y-fh-8, left=margin+(width-fw)/2;
    const to=p=>placement(left+(920-p.y)*fw/920,bottom+(640-p.x)*fh/640);
    rect(left,bottom,fw,fh,c.pitch);
    page.drawRectangle({x:left+10,y:bottom+10,width:fw-20,height:fh-20,borderWidth:1,borderColor:c.lines});
    line(left+fw/2,bottom+10,left+fw/2,bottom+fh-10);
    page.drawCircle({x:left+fw/2,y:bottom+fh/2,size:35,borderColor:c.lines,borderWidth:.9});
    for(const x of [left+10,left+fw-73])page.drawRectangle({x,y:bottom+fh/2-53,width:63,height:106,borderColor:c.lines,borderWidth:.85});
    for(const p of d.paths){
      const color=p.kind==='shot'?c.red:p.kind==='pass'?c.blue:c.amber;
      const coords=p.points.map(to).filter((v,i,all)=>!i||Math.hypot(v.x-all[i-1].x,v.z-all[i-1].z)>.02);
      if(coords.length<2)continue;
      const svg=coords.map(({x,z},i)=>(i?'L':'M')+x.toFixed(2)+' '+(-z).toFixed(2)).join(' ');
      const style={x:0,y:0,borderLineCap:LineCapStyle.Round};
      page.drawSvgPath(svg,{...style,borderColor:c.white,borderWidth:3,borderOpacity:.9});
      page.drawSvgPath(svg,{...style,borderColor:color,borderWidth:1.55,
        borderDashArray:p.kind==='pass'?[4,2.4]:undefined});
      const tip=coords.at(-1), from=coords.slice(0,-1).reverse().find(a=>Math.hypot(tip.x-a.x,tip.z-a.z)>5);
      if(!from)continue;
      const theta=Math.atan2(tip.z-from.z,tip.x-from.x);
      for(const off of [-.47,.47])line(tip.x,tip.z,tip.x-7*Math.cos(theta+off),tip.z-7*Math.sin(theta+off),color,1.55);
    }
    for(const m of d.items){
      const p=to(m);
      const color=markerColors[m.kind];
      if(color){
        const rad=m.kind==='ball'?3.5:m.kind==='keeper'||m.kind==='coach'?10:8;
        page.drawCircle({x:p.x,y:p.z,size:rad,color,borderWidth:.8,borderColor:c.white});
        if(m.kind!=='ball'){
          const num=(m.kind==='coach'?'M':m.kind==='keeper'?'P':'')+String(m.num||1);
          txt(num,p.x-bold.widthOfTextAtSize(num,8)/2,p.z-2.9,8,true,c.white);
        }
      } else {
        const color=rgb(.38,.47,.45);
        const turn=(m.angle||0)*Math.PI/180, size=Math.max(.5,Math.min(2,m.scale||1));
        const gear=(u,v)=>[p.x+size*(u*Math.cos(turn)+v*Math.sin(turn)),p.z+size*(-u*Math.sin(turn)+v*Math.cos(turn))];
        const stroke=(u,v,x,y)=>line(...gear(u,v),...gear(x,y),color,1.3);
        if(m.kind==='ring'||m.kind==='disc')page.drawCircle({x:p.x,y:p.z,size:(m.kind==='disc'?3:5)*size,borderColor:color,borderWidth:1.5});
        else if(m.kind==='ladder'){
          for(const j of [-3,3])stroke(-13,j,13,j);
          for(const j of [-13,-7,0,7,13])stroke(j,-3,j,3);
        }else if(m.kind==='groundPole'||m.kind==='hurdle')stroke(-11,0,11,0);
        else if(m.kind==='cone'){stroke(-4,-3,4,-3);stroke(4,-3,0,4);stroke(0,4,-4,-3);}
        else rect(p.x-3,p.z-3,6,6,color);
        txt(String(m.num||1),p.x+5,p.z+2,7,true,c.slate);
      }
    }
    y=bottom-17;
    txt(d.paths.length?'Prima fase illustrata':'Disposizione di partenza',margin,y,9,false,c.slate);
    if(d.paths.length){
      line(margin+110,y+3,margin+122,y+3,c.amber,1.55);txt('Corsa / conduzione',margin+127,y,9,false,c.slate);
      for(let j=0;j<3;j++)line(margin+221+j*5,y+3,margin+224+j*5,y+3,c.blue,1.55);
      txt('Passaggio',margin+237,y,9,false,c.slate);
      line(margin+294,y+3,margin+306,y+3,c.red,1.55);txt('Tiro',margin+311,y,9,false,c.slate);
    }
    y-=28;
  }
  for(const [index,d] of exercises.entries()){
    const ordinal=whole?'ESERCIZIO '+String(index+1).padStart(2,'0')+' / '+String(exercises.length).padStart(2,'0'):'SCHEDA ESERCIZIO';
    const detail=[d.category,d.minutes+' min',date].filter(Boolean).join('  ·  ');
    const continuation=()=>newPage(ordinal+'  /  CONTINUA',d.title,detail);
    function paragraph(value,{indent=0,size=10,heavy=false,after=7}={}){
      for(const row of wrap(value,heavy?bold:normal,size,width-indent)){
        if(y<65)continuation();
        txt(row,margin+indent,y,size,heavy,heavy?c.ink:c.slate);
        y-=size+4;
      }
      y-=after;
    }
    newPage(ordinal,d.title,detail);
    field(d);
    const gear=new Map();
    for(const o of d.items){
      if(o.kind==='ball'||!markerColors[o.kind]){const n=o.label|| (o.kind==='ball'?'Pallone':'Attrezzo');gear.set(n,(gear.get(n)||0)+1);}
    }
    const labels=[d.items.some(o=>o.kind==='coach')?'M = Mister':'',d.items.some(o=>o.kind==='keeper')?'P = Portiere':'',...[...gear].map(([n,count])=>count+' x '+n)].filter(Boolean);
    if(labels.length)paragraph(labels.join('  ·  '),{size:9,after:9});
    if(d.notes){
      paragraph('INDICAZIONI PER IL MISTER',{heavy:true,after:2});
      paragraph(d.notes);
    }
    if(d.phases.length){
      if(y<110)continuation();
      paragraph('SEQUENZA',{heavy:true,after:3});
      for(const [i,p] of d.phases.entries()){
        if(y<76)continuation();
        paragraph(String(i+1).padStart(2,'0')+'  '+p,{indent:6,after:5});
      }
    }else paragraph('Nessuna fase programmata. Il campo mostra la disposizione iniziale.');
  }
  const pages=doc.getPages();
  for(const [i,p] of pages.entries()){
    page=p;line(margin,48,A4[0]-margin,48,c.soft,1);
    txt('TRAINING PRO  /  VOLLA UNITED ACADEMY',margin,32,8,true,c.slate);
    const n=(i+1)+' / '+pages.length;
    txt(n,A4[0]-margin-normal.widthOfTextAtSize(n,9),32,9,false,c.slate);
  }
  return doc.save();
}
