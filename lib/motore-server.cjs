// ============================================================
// Motore Oracle lato server — per il congelamento ❄ automatico
// ============================================================
//
// Il ❄ dal pannello admin gira nel browser: probabili, infermeria e
// calendario reale vengono letti da Fantacalcio.it, poi il motore calcola
// la foto. Qui si fa la STESSA cosa senza browser: le funzioni sono estratte
// da app.html (come fanno i test in tests/*.test.cjs) e girano in una sandbox
// vm, con un DOMParser lato server (linkedom) al posto di quello del browser.
// Nessuna copia del motore: se app.html cambia, cambia anche la foto server.
//
// Differenze volute rispetto al browser, tutte nell'ambiente e non nel calcolo:
// - le pagine di Fantacalcio.it si scaricano direttamente (il browser passa
//   da /api/feed, che fa la stessa richiesta dallo stesso Vercel);
// - niente cache di sessione (ogni chiamata legge dati freschi);
// - le date "locali" (orari delle partite) sono interpretate all'ora
//   italiana, perche Vercel gira in UTC e il browser di Sacha no.

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const FUSO = 'Europe/Rome';
const UA = 'FantaOracle/1.0 (+https://fantaoracle.ch)';

// Funzioni di app.html che servono alla foto, nell'ordine in cui si leggono.
const FUNZIONI = [
  // motore
  'quotationToFm', 'normTeamName', 'rosterNormalizeName', 'parseDateIT',
  'computeTeamRatings', 'oracleMatchContext', 'oracleFormSamples',
  'pVotoDaPerc', 'tassoVotoStagione', 'probabiliCopronoSquadra', 'pVotoDi',
  'consAdjDi', 'consigliGiornataCorrente', 'infermeriaDi', 'infDubbioDi', 'probabiliDi',
  'oraclePredictPlayer', 'compattaParts', 'fotoPrevisioniDaListone',
  // giornata corrente e primo calcio d'inizio
  'findCurrentGiornataIdx', 'findCurrentGiornataIdxCalc', 'giornateConVoti',
  'finestraRealeGiornata', 'primoCalcioCorrente',
  // lettura di Fantacalcio.it
  'caricaInfermeria', 'caricaProbabili', 'parseCalendarioRealePagina', 'caricaCalendarioReale',
];
const COSTANTI_NUMERICHE = ['VALORE_SENZA_VOTO', 'BASE_PORTIERI', 'BONUS_RIGORISTA', 'PESO_FORMA',
  'INFERMERIA_TTL_MIN', 'PROBABILI_TTL_MIN', 'CALENDARIO_REALE_TTL_MIN', 'NEWS_FETCH_TIMEOUT_MS'];
const COSTANTI_TESTO = ['INFERMERIA_URL', 'INFERMERIA_CACHE_KEY', 'PROBABILI_URL', 'PROBABILI_CACHE_KEY',
  'CALENDARIO_REALE_CACHE_KEY'];

function estraiFunzione(html, nome) {
  let i = html.indexOf('\nasync function ' + nome + '(');
  if (i < 0) i = html.indexOf('\nfunction ' + nome + '(');
  if (i < 0) throw new Error('funzione ' + nome + ' non trovata in app.html');
  const fine = html.indexOf('\n}', i + 1);
  return html.slice(i + 1, fine + 2);
}
function estraiCostante(html, nome, tipo) {
  const re = tipo === 'n'
    ? new RegExp('\\nconst ' + nome + ' = ([0-9.]+);')
    : new RegExp('\\nconst ' + nome + " = '([^']*)';");
  const m = html.match(re);
  if (!m) throw new Error('costante ' + nome + ' non trovata in app.html');
  return 'const ' + nome + ' = ' + (tipo === 'n' ? m[1] : JSON.stringify(m[1])) + ';';
}
function estraiArray(html, nome) {
  const i = html.indexOf('\nconst ' + nome + ' = [');
  if (i < 0) throw new Error('costante ' + nome + ' non trovata in app.html');
  return html.slice(i + 1, html.indexOf('];', i) + 2);
}

// Scarto (in minuti) tra l'ora italiana e UTC in un dato istante.
function scartoFusoMin(utcMs) {
  const parti = {};
  new Intl.DateTimeFormat('en-US', {
    timeZone: FUSO, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(utcMs)).forEach(p => { parti[p.type] = p.value; });
  const comeUtc = Date.UTC(+parti.year, +parti.month - 1, +parti.day, +parti.hour, +parti.minute, +parti.second);
  return Math.round((comeUtc - Math.floor(utcMs / 1000) * 1000) / 60000);
}
// Date in cui "new Date(anno, mese, giorno, ore, minuti)" vuol dire ora
// italiana, come nel browser di chi sta in Svizzera o in Italia.
function dateOraItaliana() {
  const D = Date;
  class DataItaliana extends D {
    constructor(...a) {
      if (a.length >= 2) {
        const comeUtc = D.UTC(...a);
        let ts = comeUtc - scartoFusoMin(comeUtc) * 60000;
        ts = comeUtc - scartoFusoMin(ts) * 60000; // cambio d'ora: secondo giro
        super(ts);
      } else {
        super(...a);
      }
    }
    toLocaleString(loc, opt) { return super.toLocaleString(loc, Object.assign({ timeZone: FUSO }, opt || {})); }
    toLocaleTimeString(loc, opt) { return super.toLocaleTimeString(loc, Object.assign({ timeZone: FUSO }, opt || {})); }
    toLocaleDateString(loc, opt) { return super.toLocaleDateString(loc, Object.assign({ timeZone: FUSO }, opt || {})); }
  }
  DataItaliana.now = D.now; DataItaliana.UTC = D.UTC; DataItaliana.parse = D.parse;
  return DataItaliana;
}

function leggiAppHtml(dir) {
  // Su Vercel app.html arriva con includeFiles (vercel.json) nella radice
  // della funzione; in locale e accanto a lib/.
  const candidati = dir ? [dir] : [path.join(__dirname, '..'), process.cwd()];
  for (const d of candidati) {
    const f = path.join(d, 'app.html');
    if (fs.existsSync(f)) return fs.readFileSync(f, 'utf8');
  }
  throw new Error('app.html non trovato (cercato in ' + candidati.join(', ') + ')');
}

// Crea la sandbox col motore. opzioni:
//   html: testo di app.html (default: letto dal disco)
//   fetch: funzione fetch da usare per Fantacalcio.it (default: globale)
//   DOMParser: classe DOMParser (default: linkedom)
//   now: funzione che da l'istante attuale (solo per i test)
function creaMotore(opzioni = {}) {
  const html = opzioni.html || leggiAppHtml();
  const fetchFn = opzioni.fetch || globalThis.fetch;
  const DOMParserCls = opzioni.DOMParser || require('linkedom').DOMParser;
  const DataItaliana = dateOraItaliana();
  if (opzioni.now) DataItaliana.now = opzioni.now;

  const c = {
    console: { log() {}, warn() {}, error() {} },
    Date: DataItaliana,
    Intl, Math, JSON, Number, String, Object, Array, Set, Map, Promise, RegExp, Error,
    parseInt, parseFloat, isNaN, isFinite, encodeURIComponent, decodeURIComponent,
    AbortController, setTimeout, clearTimeout,
    DOMParser: DOMParserCls,
    FantaLeagueRules: require('../assets/league-rules.js'),
    // niente cache di sessione: ogni foto legge dati freschi
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    // Fantacalcio.it scaricato direttamente, con lo stesso User-Agent di /api/feed
    CORS_PROXIES: [u => u],
    fetch: (url, init) => fetchFn(url, Object.assign({}, init, { headers: { 'User-Agent': UA, Accept: 'text/html,*/*' } })),
    listone: null,
    oracleState: { history: [], snapshots: {}, calib: { biasByRole: { P: 0, D: 0, C: 0, A: 0 }, samples: 0, hits: 0 } },
  };
  vm.createContext(c);
  const pezzi = [];
  COSTANTI_NUMERICHE.forEach(n => pezzi.push(estraiCostante(html, n, 'n')));
  COSTANTI_TESTO.forEach(n => pezzi.push(estraiCostante(html, n, 's')));
  pezzi.push(estraiArray(html, 'PVOTO_CALIBRAZIONE'));
  pezzi.push('var calendario = { giornate: [], currentIdx: -1 };');
  pezzi.push('var votiGlobaliInMemoria = null; var consigliGlobaliInMemoria = null;');
  pezzi.push('var _giornataIdxCache = null; var _consigliCorrCache = null;');
  pezzi.push('var infermeriaState = { map: {}, ts: 0, fonte: null };');
  pezzi.push('var probabiliState = { map: {}, ts: 0 };');
  pezzi.push('var calendarioRealeState = { giornate: {}, ts: 0 };');
  pezzi.push(estraiFunzione(html, 'fetchWithTimeout'));
  FUNZIONI.forEach(n => pezzi.push(estraiFunzione(html, n)));
  vm.runInContext(pezzi.join('\n\n'), c, { filename: 'app.html (estratto)' });
  return c;
}

// Calendario del cloud (righe global_calendar.matches) → calendario.giornate,
// come fa applyGlobalListinoAndCalendar nel browser.
function giornateDaCalendarioCloud(c, matches) {
  const perG = {};
  (matches || []).forEach(m => {
    const num = parseInt(m.giornata) || 0;
    if (!perG[num]) perG[num] = { num, date: null, dateStr: '', matches: [] };
    if (m.data) {
      // come nel browser: data della giornata = la sua ultima partita
      const d = c.parseDateIT(m.data);
      if (d && (!perG[num].date || d > perG[num].date)) { perG[num].date = d; perG[num].dateStr = m.data; }
      else if (!d && !perG[num].dateStr) perG[num].dateStr = m.data;
    }
    perG[num].matches.push({ home: (m.casa || '').trim(), away: (m.ospite || '').trim() });
  });
  return Object.values(perG).filter(g => g.num > 0 && g.matches.length > 0).sort((a, b) => a.num - b.num);
}

// Carica nella sandbox i dati del cloud e quelli di Fantacalcio.it.
// dati: { calendario: [matches], voti: [{giornata, votes}], consigli: [{giornata, consigli}] }
async function preparaGiornata(c, dati) {
  c.calendario.giornate = giornateDaCalendarioCloud(c, dati.calendario);
  c.votiGlobaliInMemoria = Array.isArray(dati.voti) && dati.voti.length ? dati.voti : null;
  c.consigliGlobaliInMemoria = Array.isArray(dati.consigli) ? dati.consigli : null;
  c._giornataIdxCache = null; c._consigliCorrCache = null;
  vm.runInContext('_giornataIdxCache = null; _consigliCorrCache = null;', c);
  const [infOk, probOk, calOk] = await Promise.all([
    c.caricaInfermeria(true), c.caricaProbabili(true), c.caricaCalendarioReale(true),
  ]);
  vm.runInContext('_giornataIdxCache = null;', c); // il calendario reale puo spostare la giornata
  const idx = c.findCurrentGiornataIdx();
  const g = c.calendario.giornate[idx];
  const pc = c.primoCalcioCorrente();
  const stato = vm.runInContext('({ nProb: Object.keys(probabiliState.map || {}).length, nInf: Object.keys(infermeriaState.map || {}).length, reali: Object.keys(calendarioRealeState.giornate || {}) })', c);
  return {
    giornata: g ? parseInt(g.num, 10) : null,
    primoCalcio: pc && pc.ts ? { ts: pc.ts, iso: new Date(pc.ts).toISOString(), label: pc.label } : null,
    infermeriaOk: !!infOk, probabiliOk: !!probOk, calendarioRealeOk: !!calOk,
    probabili: stato.nProb, infermeria: stato.nInf, giornateReali: stato.reali.map(Number),
    consigliGiornata: !!c.consigliGiornataCorrente(),
  };
}

module.exports = { creaMotore, preparaGiornata, giornateDaCalendarioCloud, scartoFusoMin, estraiFunzione };
