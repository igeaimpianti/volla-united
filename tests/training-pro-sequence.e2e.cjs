// Run from a checkout: node tests/training-pro-sequence.e2e.cjs
// Or pass a full GitHub commit SHA as the first argument to test that revision.
// Optional env: VU_CHROMIUM, VU_PLAYWRIGHT_PATH.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const http=require('node:http');
const {execFileSync}=require('node:child_process');
const path=require('node:path');
const {chromium,devices}=require(process.env.VU_PLAYWRIGHT_PATH || '/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');

(async()=>{
  const files=new Map();
  const sha=process.argv[2];
  if(sha && !/^[a-f0-9]{40}$/.test(sha)) throw new Error('Use a full commit SHA');
  function load(name) {
    return sha ? execFileSync('curl',['-fsSL','--max-time','20',`https://raw.githubusercontent.com/igeaimpianti/volla-united/${sha}/${name}`],{encoding:'utf8'})
      : fs.readFileSync(path.join(process.cwd(),name),'utf8');
  }
  for(const name of ['training-pro-studio.js','training-pro-field.js','training-pro-engine.js','training-pro-pitch.js']) files.set('/'+name,load(name));
  const fieldCode=Buffer.from(files.get('/training-pro-field.js')).toString('base64');
  const {projectPoint}=await import('data:text/javascript;base64,'+fieldCode);
  const html=`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Training Pro E2E</title>
  <style>body{margin:0;background:#111;color:white;font:16px system-ui}*{box-sizing:border-box}</style><main id="training"></main>
  <script type="module">
  import {mountTrainingPro} from './training-pro-studio.js';
  const client={from(){const query={select(){return this},eq(){return this},order(){return this},range(){return this},then(done){return Promise.resolve({error:null,data:[]}).then(done)}};return query}};
  await mountTrainingPro(document.querySelector('#training'),client,{id:'8cabd9a2-8f72-4c0c-8853-5f923836f3f0',role:'coach',username:'misterigea',active:true},dirty=>document.body.dataset.dirty=dirty);
  document.body.dataset.ready='true';
  </script>`;
  const server=http.createServer((req,res)=>{
    const pathname=new URL(req.url,'http://fixture.local').pathname;
    if(pathname==='/'){res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'});return res.end(html);}
    if(files.has(pathname)){res.writeHead(200,{'Content-Type':'text/javascript;charset=utf-8'});return res.end(files.get(pathname));}
    res.writeHead(404);res.end();
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  let browser;
  try {
    browser=await chromium.launch({
      executablePath:process.env.VU_CHROMIUM||'/tmp/vu-chrome-bin/chromium',
      args:['--no-sandbox','--disable-dev-shm-usage']
    });
    const page=await browser.newPage(devices['iPhone 13']);
    const errors=[];
    page.on('pageerror', e=>errors.push(String(e)));
    await page.route('https://cdn.jsdelivr.net/**',route=>route.abort());
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.locator('body[data-ready=true]').waitFor({state:'attached'});
    const field=page.getByLabel('Lavagna del campo');
    async function tapField(p) {
      await field.scrollIntoViewIfNeeded();
      const bounds=await field.boundingBox();
      const w=Number(await field.getAttribute('width'));
      const h=Number(await field.getAttribute('height'));
      const scale=Math.min(bounds.width/w,bounds.height/h);
      const [x,y]=projectPoint({width:w,height:h},false,-.15,...p);
      await page.touchscreen.tap(Math.round(bounds.x+(bounds.width-w*scale)/2+x*scale),
        Math.round(bounds.y+(bounds.height-h*scale)/2+y*scale));
    }
    const pitch=page.locator('.vut-field-options');
    await pitch.locator('summary').tap();
    await pitch.locator('[name=pitch-format]').selectOption('7');
    await pitch.locator('[name=pitch-lines]').selectOption('zones');
    await pitch.locator('[name=pitch-surface]').selectOption('check');
    await pitch.locator('[name=pitch-crop]').selectOption('left');
    assert.match(await pitch.locator('[data-pitch-summary]').textContent(),/7.*Metà bassa/);
    await pitch.locator('[data-action=pitch-area]').tap();
    assert.match(await pitch.locator('[data-area-note]').textContent(),/20 × 15 m/);
    await pitch.locator('[name=pitch-crop]').selectOption('full');
    await pitch.locator('summary').tap();
    const editor=page.locator('[data-action-editor]');
    await editor.locator('summary').click();
    assert.match(await editor.locator('[data-sequence-help]').textContent(),/Tocca sul campo/i);
    assert.equal(await page.getByText('Crea circuito skip e passaggi').count(),0);
    await page.locator('[data-tool="player"]').first().click();
    await tapField([21,21]); await tapField([56,29]);
    await editor.locator('[data-quick-tool=run]').tap();
    await tapField([21,21]); await tapField([42,21]);
    const actions=editor.locator('[data-action-list] button');
    await actions.first().waitFor();
    assert.match(await actions.first().textContent(),/Atleta 1.*Corsa/);
    await editor.locator('[data-quick-tool=pass]').tap();
    await tapField([21,21]); await tapField([56,29]);
    assert.equal(await actions.count(),2);
    assert.match(await actions.last().textContent(),/Passaggio.*Atleta 1.*Atleta 2/);
    await actions.first().tap();
    await page.locator('[name=run-speed]').selectOption('1.5');
    assert.match(await page.locator('[data-selection]').textContent(),/Sequenza 1/);
    await page.locator('[data-action=action-later]').tap();
    assert.match(await actions.first().textContent(),/Passaggio/);
    await page.locator('[data-action=action-earlier]').tap();
    assert.match(await actions.first().textContent(),/Corsa/);
    await page.getByLabel('Velocità riproduzione').selectOption('0.5');
    await page.locator('[data-action=preview]').tap();
    const phases=page.locator('[data-phase-strip] button');
    await phases.first().waitFor();
    assert.ok(await phases.count()>=2);
    await phases.last().tap();
    assert.match(await page.locator('[data-cue]').textContent(),/Passaggio/);
    assert.equal(await phases.last().getAttribute('aria-current'),'true');
    assert.match(await page.locator('[data-action=preview]').textContent(),/Riproduci/);
    assert.equal(await page.locator('body').getAttribute('data-dirty'),'true');
    await page.locator('[data-action=clone-exercise]').tap();
    assert.equal(await page.locator('[data-exercise]').count(),2);
    assert.match(await page.locator('[data-exercise][aria-pressed=true]').textContent(),/Variante/);
    assert.equal(await pitch.locator('[name=pitch-format]').inputValue(),'7');
    assert.equal(await actions.count(),2);
    assert.deepEqual(errors,[]);
    console.log('iPhone 13 emulation: pitch, measured area, gestures, creation, action editing, playback, phases and exercise duplication.');
  } finally { if(browser) await browser.close(); await new Promise(resolve=>server.close(resolve)); }
})().catch(err=>{console.error(err);process.exit(1);});
