// ============================================================
// Congelamento ❄ automatico — la foto delle previsioni senza browser
// ============================================================
//
// Fa quello che fa il bottone "❄ congela previsioni giornata" del pannello
// admin, ma lato server, cosi una routine puo chiamarlo prima del primo
// calcio d'inizio senza che Sacha apra il sito. Il calcolo e lo stesso del
// browser (motore estratto da app.html, vedi lib/motore-server.cjs).
//
// Sicurezza: chiave in CONGELA_KEY (env Vercel). Se non c'e, vale la chiave
// gia usata dalla routine per i consigli (CONSIGLI_IMPORT_KEY). Anche questa
// e a privilegio minimo: scrive SOLO la foto in global_previsioni, e mai a
// giornata iniziata. La scrittura usa la service key lato server.
//
// Richiesta:
//   POST /api/congela-previsioni
//   Authorization: Bearer <chiave>
//   { "prova": true }          → calcola e risponde, NON salva niente
//   { }                        → salva, ma se la giornata e gia congelata
//                                risponde 409 e non tocca la foto esistente
//   { "sovrascrivi": true }    → salva anche sopra una foto gia fatta
//                                (sempre e solo prima del primo calcio)
//   { "giornata": 15 }         → facoltativo: controllo di sicurezza, se la
//                                giornata corrente calcolata e un'altra si ferma
//   { "sostituisciSePrimaDiMinuti": 20 } → sostituisce una foto esistente solo
//                                se e stata fatta piu di 20 minuti prima del
//                                primo calcio (la foto a -15 vince su una fatta
//                                prima, ma chi chiama ogni 5 minuti non la
//                                rifa a -10 e a -5)
//   { "veloce": true }         → per l'orologio di Supabase che chiama ogni 5
//                                minuti: se l'orario del primo calcio letto da
//                                meno di 3 ore dice che siamo fuori finestra,
//                                risponde subito senza leggere Fantacalcio.it
//                                (cache nella tabella congela_prossimo)
//   { "entroMinuti": 180 }     → facoltativo: salva solo se mancano al massimo
//                                tanti minuti al primo calcio; prima risponde
//                                { ok, salvata: false, presto: true } e basta.
//                                Cosi chi chiama spesso non congela con giorni
//                                d'anticipo (le probabili si muovono fino al fischio)
//
// Risposta: { ok, giornata, salvata, giocatori, primoCalcio, probabili,
//   infermeria, consigli, minutiAlCalcio, ... }. Con "prova" anche
//   "campione" (qualche previsione, per controllo a occhio).
//
// Guardie, come nel browser: senza probabili (almeno 100 giocatori) o senza
// orario del primo calcio NON salva (il browser chiedeva conferma, qui non
// c'e nessuno a cui chiederla); a primo calcio passato rifiuta sempre.

// import di default di un modulo CommonJS: funziona sia in Node ESM sia
// quando Vercel trasforma la funzione in CommonJS (lo fa senza "type": "module",
// e li import.meta non esiste).
import motore from '../lib/motore-server.cjs';
const { creaMotore, preparaGiornata } = motore;
// linkedom si carica come modulo ES: il require() della sua versione CommonJS
// fallisce sul Node di Vercel (una sua dipendenza e solo ES).
async function domParser() { return (await import('linkedom')).DOMParser; }

function db(path, opts = {}) {
  const url = `${process.env.SUPABASE_URL}/rest/v1/${path}`;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return fetch(url, {
    ...opts,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
      ...(opts.headers || {}),
    },
  });
}
async function leggi(path) {
  const r = await db(path);
  if (!r.ok) throw new Error('lettura ' + path.split('?')[0] + ' fallita: ' + r.status);
  return r.json();
}

export default async function handler(req, res) {
  // GET: controllo di salute senza chiave. Prepara il motore (legge app.html
  // e compila le funzioni) ma non scarica niente e non tocca il database.
  if (req.method === 'GET') {
    try {
      const c = creaMotore({ DOMParser: await domParser(), fetch: async () => { throw new Error('rete spenta nel controllo'); } });
      res.status(200).json({ ok: true, motore: typeof c.fotoPrevisioniDaListone === 'function',
        chiave: !!String(process.env.CONGELA_KEY || process.env.CONSIGLI_IMPORT_KEY || '').trim(),
        supabase: !!(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) });
    } catch (e) {
      res.status(500).json({ ok: false, error: String(e && e.message || e).slice(0, 200) });
    }
    return;
  }
  if (req.method !== 'POST') { res.status(405).json({ error: 'solo POST o GET' }); return; }

  const attesa = String(process.env.CONGELA_KEY || process.env.CONSIGLI_IMPORT_KEY || '').trim();
  if (!attesa) { res.status(503).json({ error: 'chiave non configurata (CONGELA_KEY o CONSIGLI_IMPORT_KEY)' }); return; }
  const grezzo = String(req.headers.authorization || '').trim();
  const token = (grezzo.toLowerCase().startsWith('bearer ') ? grezzo.slice(7) : grezzo).trim();
  if (token !== attesa) { res.status(401).json({ error: 'chiave mancante o errata' }); return; }
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    res.status(503).json({ error: 'Supabase non configurato' }); return;
  }

  const body = req.body || {};
  const prova = body.prova === true || body.prova === 'true' || body.prova === 1;
  const sovrascrivi = body.sovrascrivi === true || body.sovrascrivi === 'true';
  const giornataAttesa = body.giornata != null ? parseInt(body.giornata, 10) : null;
  const entroMinuti = body.entroMinuti != null ? Number(body.entroMinuti) : null;
  const sostituisciPrima = body.sostituisciSePrimaDiMinuti != null ? Number(body.sostituisciSePrimaDiMinuti) : null;
  const veloce = body.veloce === true || body.veloce === 'true';

  try {
    // Scorciatoia per chi chiama spesso: l'orario del primo calcio letto
    // l'ultima volta (meno di 3 ore fa) basta a dire che non c'e niente da fare.
    if (veloce && !prova && entroMinuti != null && isFinite(entroMinuti)) {
      let cache = null;
      try { cache = (await leggi('congela_prossimo?id=eq.1&select=giornata,primo_calcio,aggiornato_il'))[0] || null; } catch (e) { cache = null; }
      if (cache && cache.primo_calcio && cache.aggiornato_il && Date.now() - Date.parse(cache.aggiornato_il) < 3 * 3600000) {
        const m = Math.round((Date.parse(cache.primo_calcio) - Date.now()) / 60000);
        if (m > entroMinuti || m < 0) {
          res.status(200).json({ ok: true, salvata: false, presto: m > entroMinuti, iniziata: m < 0, daCache: true,
            giornata: cache.giornata, minutiAlCalcio: m });
          return;
        }
      }
    }

    // Dati del cloud: gli stessi che il browser admin ha in memoria.
    const [listini, calendari, voti, consigli] = await Promise.all([
      leggi('global_listino?is_active=eq.true&select=players&order=uploaded_at.desc&limit=1'),
      leggi('global_calendar?is_active=eq.true&select=matches&order=uploaded_at.desc&limit=1'),
      leggi('global_voti?select=giornata,votes&order=giornata.asc'),
      leggi('global_consigli?select=giornata,consigli&order=giornata.asc'),
    ]);
    const grezzi = (listini[0] && listini[0].players) || [];
    const matches = (calendari[0] && calendari[0].matches) || [];
    if (grezzi.length < 100) { res.status(409).json({ error: 'listone attivo assente o troppo corto (' + grezzi.length + ')' }); return; }
    if (!matches.length) { res.status(409).json({ error: 'calendario attivo assente' }); return; }

    const c = creaMotore({ DOMParser: await domParser() });
    const info = await preparaGiornata(c, { calendario: matches, voti, consigli });
    const minuti = info.primoCalcio ? Math.round((info.primoCalcio.ts - Date.now()) / 60000) : null;
    const base = { giornata: info.giornata, primoCalcio: info.primoCalcio, minutiAlCalcio: minuti,
      probabili: info.probabili, infermeria: info.infermeria, consigli: info.consigliGiornata,
      calendarioReale: info.giornateReali };

    // Aggiorna la cache dell'orario (best effort: senza tabella si va avanti).
    if (info.giornata && info.primoCalcio) {
      try {
        await db('congela_prossimo?on_conflict=id', { method: 'POST',
          headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
          body: JSON.stringify({ id: 1, giornata: info.giornata, primo_calcio: new Date(info.primoCalcio.ts).toISOString(), aggiornato_il: new Date().toISOString() }) });
      } catch (e) { /* cache facoltativa */ }
    }

    if (!info.giornata) { res.status(409).json({ ok: false, error: 'giornata corrente non trovata', ...base }); return; }
    if (giornataAttesa && giornataAttesa !== info.giornata) {
      res.status(409).json({ ok: false, error: 'la giornata corrente e la G' + info.giornata + ', non la G' + giornataAttesa, ...base }); return;
    }
    // Guardia deadline: mai una foto a giochi iniziati.
    if (info.primoCalcio && Date.now() > info.primoCalcio.ts) {
      res.status(409).json({ ok: false, error: 'primo match gia iniziato: foto rifiutata, sarebbe contaminata', ...base }); return;
    }

    if (!prova && entroMinuti != null && isFinite(entroMinuti) && minuti != null && minuti > entroMinuti) {
      res.status(200).json({ ok: true, salvata: false, presto: true,
        messaggio: 'mancano ' + minuti + ' minuti al primo calcio: troppo presto, nessuna foto', ...base });
      return;
    }

    const previsioni = c.fotoPrevisioniDaListone(grezzi);
    const count = Object.keys(previsioni).length;
    const completa = info.probabiliOk && info.probabili >= 100 && !!info.primoCalcio;
    base.giocatori = count;

    if (prova) {
      const campione = Object.keys(previsioni).slice(0, 5).reduce((o, k) => { o[k] = previsioni[k]; return o; }, {});
      res.status(200).json({ ok: true, prova: true, salvata: false, completa, ...base, campione });
      return;
    }
    if (!completa) {
      const manca = !(info.probabiliOk && info.probabili >= 100) ? 'probabili formazioni non caricate' : 'orario del primo calcio d\'inizio non trovato';
      res.status(409).json({ ok: false, error: manca + ': non salvo, riprova tra qualche minuto', ...base }); return;
    }
    if (count < 100) { res.status(422).json({ ok: false, error: 'solo ' + count + ' previsioni calcolate: non salvo', ...base }); return; }

    const esiste = await leggi('global_previsioni?giornata=eq.' + info.giornata + '&select=giornata,frozen_at');
    const vecchiaPrima = esiste.length && sostituisciPrima != null && isFinite(sostituisciPrima) && info.primoCalcio
      && Date.parse(esiste[0].frozen_at) < info.primoCalcio.ts - sostituisciPrima * 60000;
    if (esiste.length && !sovrascrivi && !vecchiaPrima) {
      res.status(409).json({ ok: false, giaCongelata: true, frozen_at: esiste[0].frozen_at,
        error: 'G' + info.giornata + ' gia congelata: per sostituirla passa "sovrascrivi": true', ...base });
      return;
    }

    const up = await db('global_previsioni?on_conflict=giornata', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({ giornata: info.giornata, previsioni, players_count: count,
        frozen_at: new Date().toISOString(), frozen_by: null }),
    });
    if (!up.ok) throw new Error('scrittura fallita: ' + up.status + ' ' + (await up.text()).slice(0, 200));
    // verifica di riscontro: la riga deve esserci davvero (lezione rigoristi)
    const check = await leggi('global_previsioni?giornata=eq.' + info.giornata + '&select=players_count,frozen_at');
    if (!check.length || check[0].players_count !== count) throw new Error('scrittura non riscontrata');

    console.log('[congela] G' + info.giornata + ': ' + count + ' previsioni, ' + minuti + ' min al primo calcio');
    res.status(200).json({ ok: true, salvata: true, sovrascritta: !!esiste.length, frozen_at: check[0].frozen_at, ...base });
  } catch (e) {
    console.error('[congela]', e && e.message || e);
    res.status(500).json({ ok: false, error: 'errore interno: ' + String(e && e.message || e).slice(0, 200) });
  }
}
