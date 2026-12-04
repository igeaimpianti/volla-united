import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const helpers = source.slice(source.indexOf('function formatMessage(m)'), source.indexOf('// PRESENZE ALLENAMENTI -'));
const historyAction = source.match(/if\(action==='share-match'\|\|action==='copy-match'\)\{[\s\S]*?\n\}/)?.[0];
const savedHandler = source.match(/\$\('#saved-whatsapp'\)\.onclick=.*?;\n\s*\$\('#saved-copy'\)\.onclick=.*?;/)?.[0];
assert.ok(helpers && historyAction && savedHandler);

function setup(canView = true, shareError = null) {
  const match = {
    id: 'm', category_id: '2016', match_date: '2026-12-05', match_type: 'TORNEO',
    tournament_name: 'COPPA TEST & AMICI', field_name: 'CAMPO TEST', player_ids: ['p'],
    meeting_time: '09:00:00', kick_off_time: '09:30:00',
    notice: 'Portare acqua + completo • puntualità', coaches_text: 'MISTER TEST'
  };
  const nav = { href: '' };
  const toasts = [];
  const clipboard = [];
  const shared = [];
  const controls = new Map();
  const button = name => {
    if (!controls.has(name)) controls.set(name, {});
    return controls.get(name);
  };
  const previewArea = { querySelector: button, scrollIntoView() {} };
  const ctx = {
    window: { location: nav },
    navigator: {
      async share(payload) { shared.push(payload); if (shareError) throw shareError; },
      clipboard: { async writeText(text) { clipboard.push(text); } },
    },
    players: [{ id:'p', first_name:'Mario', last_name:'Rossi' }],
    isTournament: m => m.match_type === 'TORNEO',
    canonicalField: value => value,
    fieldShortLink: () => 'https://example.test/posizione?campo=1&zona=2',
    sortPlayers: () => 0,
    upper: value => value.toUpperCase(),
    esc: value => value,
    toast: value => toasts.push(value),
    $: name => name === '#preview' ? previewArea : button(name),
    matches: [match], allowed: (id, permission) => id === match.category_id && permission === 'view' && canView,
    savedMatch: match, match,
  };
  runInNewContext(helpers + '\n' + savedHandler +
    '\nasync function shareHistory(action, id) { ' + historyAction + ' }', ctx);
  return { ctx, nav, toasts, clipboard, shared, button };
}

for (const [label, click] of [
  ['anteprima', ({ctx, button}) => { ctx.preview(ctx.match, '#preview'); return button('[data-share-callup]').onclick(); }],
  ['conferma salvataggio', ({button}) => button('#saved-whatsapp').onclick()],
  ['storico', ({ctx}) => ctx.shareHistory('share-match', 'm')],
]) {
  test(label + ': passa al menu Condividi il testo completo, non l’URL della pagina', async () => {
    const env = setup();
    await click(env);
    assert.equal(env.shared.length, 1);
    assert.deepEqual(Object.keys(env.shared[0]), ['text']);
    assert.equal(env.nav.href, '');
    const {text} = env.shared[0];
    assert.equal(text, env.ctx.formatMessage(env.ctx.match));
    assert.match(text, /COPPA TEST & AMICI[\s\S]*ROSSI MARIO/);
    assert.match(text, /https:\/\/example\.test\/posizione\?campo=1&zona=2/);
    assert.doesNotMatch(text, /app\.vollaunitedacademy\.com\/\s*$/);
  });
}

test('lo storico non condivide una convocazione di un gruppo non autorizzato', async () => {
  const {ctx, nav} = setup(false);
  await assert.rejects(() => ctx.shareHistory('share-match', 'm'), /Non autorizzato/);
  await assert.rejects(() => ctx.shareHistory('copy-match', 'm'), /Non autorizzato/);
  assert.equal(nav.href, '');
});

test('un messaggio vuoto non apre WhatsApp', () => {
  const {ctx, nav, toasts} = setup();
  ctx.shareCallupWhatsApp('  ');
  assert.equal(nav.href, '');
  assert.deepEqual(toasts, ['Nessun messaggio da condividere']);
});

for (const [label, click] of [
  ['anteprima', ({ctx, button}) => { ctx.preview(ctx.match, '#preview'); return button('[data-copy-callup]').onclick(); }],
  ['conferma salvataggio', ({button}) => button('#saved-copy').onclick()],
  ['storico', ({ctx}) => ctx.shareHistory('copy-match', 'm')],
]) {
  test(label + ': Copia testo conserva il messaggio intero senza aprire il browser', async () => {
    const env = setup();
    await click(env);
    assert.deepEqual(env.clipboard, [env.ctx.formatMessage(env.ctx.match)]);
    assert.equal(env.nav.href, '');
    assert.match(env.toasts[0], /Convocazione copiata/);
  });
}


test('annullare Condividi non copia né apre WhatsApp', async () => {
  const {ctx, clipboard, nav} = setup(true, {name:'AbortError'});
  await ctx.shareCallupWhatsApp(ctx.formatMessage(ctx.match));
  assert.deepEqual(clipboard, []);
  assert.equal(nav.href, '');
});

test('se manca il menu Condividi resta disponibile il testo negli appunti', async () => {
  const {ctx, clipboard, nav, toasts} = setup();
  delete ctx.navigator.share;
  const text = ctx.formatMessage(ctx.match);
  await ctx.shareCallupWhatsApp(text);
  assert.deepEqual(clipboard, [text]);
  assert.match(toasts[0], /Convocazione copiata/);
  assert.equal(nav.href, '');
});
