// Congelamento ❄ lato server (api/congela-previsioni + lib/motore-server).
// Il motore e quello vero estratto da app.html; Fantacalcio.it e Supabase
// sono finti, con pagine minime che hanno lo stesso markup delle vere.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { creaMotore, preparaGiornata, scartoFusoMin } = require('../lib/motore-server.cjs');

const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
// Parti di data/ora italiane di un istante
function oraItaliana(ts) {
  const p = {};
  new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Rome', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    .formatToParts(new Date(ts)).forEach(x => { p[x.type] = x.value; });
  return { y: +p.year, mo: +p.month, d: +p.day, hh: p.hour, mm: p.minute };
}
const SQUADRE = ['Inter', 'Lecce', 'Napoli', 'Verona', 'Roma', 'Lazio', 'Milan', 'Torino', 'Genoa', 'Como'];
const nomeDi = (t, i) => t + 'gioc' + i;

function paginaProbabili(primoTs) {
  const o = oraItaliana(primoTs);
  const carte = SQUADRE.map(t => '<div class="team-card"><div class="team-name">' + t + '</div><ul>'
    + Array.from({ length: 12 }, (_, i) => '<li class="player-item"><div class="player-name"><span>' + nomeDi(t, i) + '</span></div>'
      + '<div class="progress-bar progress-starter" aria-valuenow="' + (i < 11 ? 90 : 30) + '"></div></li>').join('') + '</ul></div>').join('');
  return '<html><body><div class="match-date">' + o.d + ' ' + MESI[o.mo - 1] + ' ' + o.hh + ':' + o.mm + '</div>' + carte + '</body></html>';
}
function paginaInfermeria() {
  return '<html><body>' + SQUADRE.map(t => '<div class="team-card"><div class="team-name">' + t + '</div>'
    + '<div class="col"><header>Infortunati</header><ul><li><span class="item-name">' + nomeDi(t, 2) + '</span><span class="item-description">lesione</span></li></ul></div>'
    + '<div class="col"><header>Diffidati</header><ul><li><span class="item-name">' + nomeDi(t, 3) + '</span></li></ul></div></div>').join('') + '</body></html>';
}
function paginaCalendario(num, primoTs) {
  const o = oraItaliana(primoTs);
  const data = o.y + '-' + String(o.mo).padStart(2, '0') + '-' + String(o.d).padStart(2, '0');
  return '<html><body><ul>' + Array.from({ length: 5 }, (_, i) => '<li class="match"><div class="match-pill"> <span class="matchweek">' + num + '</span> '
    + '<meta itemprop="startDate" content="' + data + '"> <span>' + (i === 0 ? o.hh + ':' + o.mm : '23:30') + '</span></div></li>').join('') + '</ul></body></html>';
}
// fetch finto per Fantacalcio.it: G15 parte a primoTs
function fantacalcioFinto(primoTs, opz = {}) {
  return async url => {
    const testo = t => ({ ok: true, status: 200, text: async () => t, json: async () => JSON.parse(t) });
    if (url.includes('probabili-formazioni')) return opz.senzaProbabili ? { ok: false, status: 503, text: async () => '' } : testo(paginaProbabili(primoTs));
    if (url.includes('indisponibili')) return testo(paginaInfermeria());
    const m = url.match(/serie-a\/calendario(?:\/(\d+))?$/);
    if (m) { const n = m[1] ? +m[1] : 15; return testo(paginaCalendario(n, primoTs + (n - 15) * 7 * 86400000)); }
    throw new Error('url inatteso ' + url);
  };
}
function listoneFinto() {
  const out = [];
  SQUADRE.forEach((t, ti) => { for (let i = 0; i < 12; i++) out.push({ name: nomeDi(t, i), team: t, role: i === 0 ? 'P' : i < 5 ? 'D' : i < 9 ? 'C' : 'A', quotazione: 5 + i, fanta_media: 5.8 + (ti % 3) * 0.3 + i * 0.02, media_voto: 6, rigorista: i === 10 }); });
  return out;
}
function calendarioFinto() {
  const m = [];
  // G14 con voti pubblicati (chiusa); G15 con data nominale SBAGLIATA (13/12), come nel csv vero
  [14, 15, 16].forEach(g => { for (let i = 0; i < 5; i++) m.push({ giornata: g, data: (6 + (g - 14) * 7) + '/12/2026', casa: SQUADRE[i * 2], ospite: SQUADRE[i * 2 + 1] }); });
  return m;
}
const votiFinti = [{ giornata: 14, votes: { intergioc9: { team: 'Inter', v: 7.5, events: { vote: 6.5, goals: 1, assists: 0, softAssists: 0, goldAssists: 0 } } } }];

test('Fuso orario: le 20:45 italiane d\'inverno sono le 19:45 UTC, d\'estate le 18:45', () => {
  const c = creaMotore({ fetch: async () => { throw new Error('no'); } });
  assert.equal(new c.Date(2026, 11, 11, 20, 45).toISOString(), '2026-12-11T19:45:00.000Z');
  assert.equal(new c.Date(2027, 4, 16, 20, 45).toISOString(), '2027-05-16T18:45:00.000Z');
  assert.equal(scartoFusoMin(Date.UTC(2026, 11, 11, 12)), 60);
});

test('Giornata corrente e primo calcio dal calendario reale, non dalla data nominale', async () => {
  const primo = Date.now() + 3 * 3600000;
  const c = creaMotore({ fetch: fantacalcioFinto(primo) });
  const info = await preparaGiornata(c, { calendario: calendarioFinto(), voti: votiFinti, consigli: [] });
  assert.equal(info.giornata, 15, 'G14 ha i voti: si passa alla G15');
  assert.ok(info.primoCalcio, 'primo calcio trovato');
  assert.ok(Math.abs(info.primoCalcio.ts - primo) < 60000, 'stesso minuto del calendario reale');
  assert.equal(info.probabili, 120);
  assert.equal(info.infermeria, 10, 'diffidati esclusi');
});

test('La foto server ha gli stessi campi del bottone admin', async () => {
  const c = creaMotore({ fetch: fantacalcioFinto(Date.now() + 3 * 3600000) });
  await preparaGiornata(c, { calendario: calendarioFinto(), voti: votiFinti, consigli: [{ giornata: 15, consigli: { intergioc9: { fascia: 1, name: 'Intergioc9', team: 'Inter' } } }] });
  const foto = c.fotoPrevisioniDaListone(listoneFinto());
  assert.equal(Object.keys(foto).length, 120);
  const p = foto.intergioc9;
  assert.deepEqual(Object.keys(p).sort(), ['conf', 'exp', 'name', 'parts', 'pv', 'role', 'team', 'tit']);
  assert.equal(p.tit, 90);
  assert.equal(p.parts.consenso, 0.1, 'consenso della G15 applicato');
  assert.equal(p.parts.homeAdj, 0.075, 'Inter in casa contro il Lecce');
  const somma = Object.values(p.parts).reduce((s, v) => s + v, 0);
  assert.ok(Math.abs(somma - p.exp) < 0.01, 'somma delle parti = previsione');
  assert.equal(foto.intergioc11.tit, 30, 'panchinaro dalle probabili');
  assert.ok(foto.intergioc11.pv < 0.5);
});

// ---- endpoint ----
function supabaseFinto(stato) {
  return async (url, init = {}) => {
    const ok = d => ({ ok: true, status: 200, json: async () => d, text: async () => JSON.stringify(d) });
    if (url.includes('/global_listino')) return ok([{ players: listoneFinto() }]);
    if (url.includes('/global_calendar')) return ok([{ matches: calendarioFinto() }]);
    if (url.includes('/global_voti')) return ok(votiFinti);
    if (url.includes('/global_consigli')) return ok([]);
    if (url.includes('/congela_prossimo')) {
      if ((init.method || 'GET') === 'POST') { stato.cache = JSON.parse(init.body); return { ok: true, status: 201, text: async () => '' }; }
      return ok(stato.cache ? [stato.cache] : []);
    }
    if (url.includes('/global_previsioni')) {
      if ((init.method || 'GET') === 'POST') { stato.scritta = JSON.parse(init.body); return { ok: true, status: 201, text: async () => '' }; }
      const riga = stato.scritta || stato.esistente;
      return ok(riga ? [{ giornata: riga.giornata, frozen_at: riga.frozen_at, players_count: riga.players_count }] : []);
    }
    return null;
  };
}
async function chiama(body, { primo, esistente, cache, auth = 'Bearer segreto', senzaProbabili } = {}) {
  process.env.CONGELA_KEY = 'segreto';
  process.env.SUPABASE_URL = 'https://finto.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service';
  const stato = { esistente, cache, pagine: 0 };
  const sb = supabaseFinto(stato), fcVera = fantacalcioFinto(primo, { senzaProbabili });
  const fc = (u, i) => { stato.pagine++; return fcVera(u, i); };
  const vecchia = globalThis.fetch;
  globalThis.fetch = async (url, init) => (await sb(url, init)) || fc(url, init);
  try {
    const { default: handler } = await import(path.join(__dirname, '..', 'api', 'congela-previsioni.js'));
    const res = { code: 0, out: null, status(c) { this.code = c; return this; }, json(o) { this.out = o; return this; } };
    await handler({ method: body === 'GET' ? 'GET' : 'POST', headers: { authorization: auth }, body }, res);
    return { code: res.code, out: res.out, stato };
  } finally { globalThis.fetch = vecchia; }
}

test('Endpoint: senza chiave giusta non fa niente', async () => {
  const r = await chiama({}, { primo: Date.now() + 3600000, auth: 'Bearer sbagliata' });
  assert.equal(r.code, 401);
  assert.equal(r.stato.scritta, undefined);
});

test('Endpoint: prova calcola e non salva', async () => {
  const r = await chiama({ prova: true }, { primo: Date.now() + 3 * 3600000 });
  assert.equal(r.code, 200, JSON.stringify(r.out));
  assert.equal(r.out.salvata, false);
  assert.equal(r.out.giornata, 15);
  assert.equal(r.out.giocatori, 120);
  assert.equal(r.stato.scritta, undefined);
});

test('Endpoint: salva la foto prima del calcio d\'inizio', async () => {
  const r = await chiama({ giornata: 15 }, { primo: Date.now() + 3 * 3600000 });
  assert.equal(r.code, 200, JSON.stringify(r.out));
  assert.equal(r.out.salvata, true);
  assert.equal(r.stato.scritta.giornata, 15);
  assert.equal(r.stato.scritta.players_count, 120);
  assert.equal(r.stato.scritta.frozen_by, null);
  assert.ok(r.stato.scritta.previsioni.intergioc9.parts);
});

test('Endpoint: a primo calcio passato rifiuta sempre, anche con sovrascrivi', async () => {
  const r = await chiama({ sovrascrivi: true }, { primo: Date.now() - 60000 });
  assert.equal(r.code, 409);
  assert.match(r.out.error, /gia iniziato/);
  assert.equal(r.stato.scritta, undefined);
});

test('Endpoint: non tocca una foto gia fatta, salvo sovrascrivi', async () => {
  const esistente = { giornata: 15, frozen_at: '2026-12-11T10:00:00Z', players_count: 500 };
  const r = await chiama({}, { primo: Date.now() + 3 * 3600000, esistente });
  assert.equal(r.code, 409);
  assert.equal(r.out.giaCongelata, true);
  assert.equal(r.stato.scritta, undefined);
  const r2 = await chiama({ sovrascrivi: true }, { primo: Date.now() + 3 * 3600000, esistente });
  assert.equal(r2.code, 200, JSON.stringify(r2.out));
  assert.equal(r2.out.sovrascritta, true);
});

test('Endpoint: senza probabili non salva', async () => {
  const r = await chiama({}, { primo: Date.now() + 3 * 3600000, senzaProbabili: true });
  assert.equal(r.code, 409);
  assert.match(r.out.error, /probabili/);
  assert.equal(r.stato.scritta, undefined);
});

test('Endpoint: giornata attesa diversa da quella calcolata → si ferma', async () => {
  const r = await chiama({ giornata: 16 }, { primo: Date.now() + 3 * 3600000 });
  assert.equal(r.code, 409);
  assert.equal(r.stato.scritta, undefined);
});

test('Endpoint: entroMinuti evita la foto con troppo anticipo', async () => {
  const r = await chiama({ entroMinuti: 120 }, { primo: Date.now() + 5 * 3600000 });
  assert.equal(r.code, 200);
  assert.equal(r.out.presto, true);
  assert.equal(r.stato.scritta, undefined);
  const r2 = await chiama({ entroMinuti: 360 }, { primo: Date.now() + 5 * 3600000 });
  assert.equal(r2.out.salvata, true);
});

test('Endpoint: GET e solo un controllo di salute, senza rete e senza scritture', async () => {
  const r = await chiama('GET', { primo: Date.now() + 3600000 });
  assert.equal(r.code, 200);
  assert.equal(r.out.motore, true);
  assert.equal(r.out.chiave, true);
  assert.equal(r.stato.scritta, undefined);
});

test('Endpoint: veloce con orario in cache fuori finestra non legge Fantacalcio.it', async () => {
  const primo = Date.now() + 5 * 3600000;
  const cache = { id: 1, giornata: 15, primo_calcio: new Date(primo).toISOString(), aggiornato_il: new Date().toISOString() };
  const r = await chiama({ veloce: true, entroMinuti: 17 }, { primo, cache });
  assert.equal(r.code, 200);
  assert.equal(r.out.daCache, true);
  assert.equal(r.out.presto, true);
  assert.equal(r.stato.pagine, 0, 'nessuna pagina scaricata');
  // a partita iniziata: niente da fare, sempre senza scaricare
  const r2 = await chiama({ veloce: true, entroMinuti: 17 }, { primo: Date.now() - 600000,
    cache: Object.assign({}, cache, { primo_calcio: new Date(Date.now() - 600000).toISOString() }) });
  assert.equal(r2.out.iniziata, true);
  assert.equal(r2.stato.pagine, 0);
});

test('Endpoint: veloce con cache vecchia o assente legge tutto e aggiorna la cache', async () => {
  const primo = Date.now() + 5 * 3600000;
  const vecchia = { id: 1, giornata: 14, primo_calcio: new Date(primo).toISOString(), aggiornato_il: new Date(Date.now() - 4 * 3600000).toISOString() };
  const r = await chiama({ veloce: true, entroMinuti: 17 }, { primo, cache: vecchia });
  assert.equal(r.out.presto, true);
  assert.ok(r.stato.pagine > 0);
  assert.equal(r.stato.cache.giornata, 15, 'cache aggiornata');
  const r2 = await chiama({ veloce: true, entroMinuti: 17 }, { primo });
  assert.equal(r2.stato.cache.giornata, 15, 'cache creata');
});

test('Endpoint: veloce dentro finestra fa la foto; sostituisce solo una foto fatta prima di -20', async () => {
  const primo = Date.now() + 15 * 60000;
  const cache = { id: 1, giornata: 15, primo_calcio: new Date(primo).toISOString(), aggiornato_il: new Date().toISOString() };
  const corpo = { veloce: true, entroMinuti: 17, sostituisciSePrimaDiMinuti: 20 };
  const r = await chiama(corpo, { primo, cache });
  assert.equal(r.out.salvata, true, JSON.stringify(r.out));
  // foto del mattino (a mano): viene sostituita
  const mattino = { giornata: 15, frozen_at: new Date(Date.now() - 6 * 3600000).toISOString(), players_count: 500 };
  const r2 = await chiama(corpo, { primo, cache, esistente: mattino });
  assert.equal(r2.out.sovrascritta, true);
  // foto appena fatta a -15: il giro di -10 non la rifa
  const appena = { giornata: 15, frozen_at: new Date(Date.now() - 5 * 60000).toISOString(), players_count: 120 };
  const r3 = await chiama(corpo, { primo: Date.now() + 10 * 60000, cache, esistente: appena });
  assert.equal(r3.code, 409);
  assert.equal(r3.out.giaCongelata, true);
  assert.equal(r3.stato.scritta, undefined);
});
