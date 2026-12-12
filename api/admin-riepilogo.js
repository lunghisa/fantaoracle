// ============================================================
// Riepilogo admin — lo stato del sito in una sola risposta
// ============================================================
//
// Serve alla routine mattutina "Controllo voti e ❄": cosi Sacha riceve ogni
// giorno un riassunto (voti, foto ❄, consigli, utenti, prove, abbonamenti)
// senza dover uscire dal suo account giocatore ed entrare come admin.
//
// SOLO LETTURA e SOLO NUMERI: nessun nome, email, id o contenuto di rose
// esce da qui. La lettura usa la service key lato server.
//
// Sicurezza: chiave in RIEPILOGO_KEY (env Vercel). Se non c'e, vale la
// chiave gia usata dalle routine (CONSIGLI_IMPORT_KEY), come per il ❄.
//
// Richiesta:  GET /api/admin-riepilogo   Authorization: Bearer <chiave>
// Risposta:   { ok, generato_il, utenti{...}, leghe{...}, abbonamenti{...},
//               voti{...}, previsioni{...}, consigli{...}, listone{...},
//               prossimo_calcio{...}, avvisi[] }

const TRIAL_DAYS = 30;          // come in app.html
const GIORNO = 86400000;

function db(path) {
  const url = `${process.env.SUPABASE_URL}/rest/v1/${path}`;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return fetch(url, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
}
async function leggi(path) {
  const r = await db(path);
  if (!r.ok) throw new Error('lettura ' + path.split('?')[0] + ' fallita: ' + r.status);
  return r.json();
}
const ts = v => { const t = v ? Date.parse(v) : NaN; return isFinite(t) ? t : null; };
const ultimi = (t, ora, giorni) => t != null && ora - t <= giorni * GIORNO && t <= ora;
// 'gift:AAAA-MM-GG' → data di fine regalo (stessa regola di scadenzaRegalo in app.html)
function fineRegalo(periodo) {
  const m = /^gift:(\d{4}-\d{2}-\d{2})$/.exec(String(periodo || ''));
  if (!m) return null;
  const t = Date.parse(m[1] + 'T23:59:59Z');
  return isFinite(t) ? t : null;
}

export function calcolaRiepilogo({ profili, leghe, abbonamenti, voti, previsioni, consigli, listoni, prossimo }, ora = Date.now()) {
  const avvisi = [];
  const giocatori = profili.filter(p => !p.is_admin);
  const utenti = {
    totale: giocatori.length,
    admin: profili.length - giocatori.length,
    nuovi_24h: giocatori.filter(p => ultimi(ts(p.created_at), ora, 1)).length,
    nuovi_7g: giocatori.filter(p => ultimi(ts(p.created_at), ora, 7)).length,
    attivi_24h: giocatori.filter(p => ultimi(ts(p.last_seen_at), ora, 1)).length,
    attivi_7g: giocatori.filter(p => ultimi(ts(p.last_seen_at), ora, 7)).length,
    disabilitati: giocatori.filter(p => p.disabled).length,
    con_piano: 0, regali_attivi: 0, regali_in_scadenza_30g: 0,
    in_prova: 0, prova_in_scadenza_7g: 0, prova_scaduta_senza_piano: 0,
  };
  giocatori.forEach(p => {
    if (p.disabled) return;
    const piano = p.plan || 'free';
    if (piano !== 'free') {
      const fine = fineRegalo(p.plan_period);
      if (fine == null) { utenti.con_piano++; return; }
      if (fine > ora) {
        utenti.regali_attivi++;
        if (fine - ora <= 30 * GIORNO) utenti.regali_in_scadenza_30g++;
        return;
      }
      // regalo finito: torna come chi non ha piano (sotto)
    }
    const inizio = ts(p.trial_started_at);
    if (inizio == null) return;
    const restano = TRIAL_DAYS - (ora - inizio) / GIORNO;
    if (restano > 0) { utenti.in_prova++; if (restano <= 7) utenti.prova_in_scadenza_7g++; }
    else utenti.prova_scaduta_senza_piano++;
  });

  const legheOut = {
    totale: leghe.length,
    aggiornate_7g: leghe.filter(l => ultimi(ts(l.updated_at), ora, 7)).length,
    nuove_7g: leghe.filter(l => ultimi(ts(l.created_at), ora, 7)).length,
  };

  const attivi = abbonamenti.filter(s => s.status === 'active');
  const abbOut = {
    attivi: attivi.length,
    in_scadenza_14g: attivi.filter(s => { const f = ts(s.ends_at); return f != null && f > ora && f - ora <= 14 * GIORNO; }).length,
    nuovi_7g: abbonamenti.filter(s => ultimi(ts(s.started_at || s.created_at), ora, 7)).length,
  };

  const ultimaRiga = righe => righe.reduce((m, r) => (!m || r.giornata > m.giornata ? r : m), null);
  const v = ultimaRiga(voti), pv = ultimaRiga(previsioni), cs = ultimaRiga(consigli);
  const votiOut = { ultima_giornata: v ? v.giornata : null, caricati_il: v ? v.uploaded_at : null, giocatori: v ? v.players_count : null };
  const prevOut = { ultima_giornata: pv ? pv.giornata : null, congelata_il: pv ? pv.frozen_at : null, giocatori: pv ? pv.players_count : null };
  const consOut = { ultima_giornata: cs ? cs.giornata : null, inviati_il: cs ? cs.uploaded_at : null, giocatori: cs ? cs.players_count : null };
  const l = listoni[0] || null;
  const listOut = { versione: l ? l.version_label : null, caricato_il: l ? l.uploaded_at : null, giocatori: l ? l.players_count : null };
  const pr = prossimo[0] || null;
  const prossOut = { giornata: pr ? pr.giornata : null, primo_calcio: pr ? pr.primo_calcio : null, letto_il: pr ? pr.aggiornato_il : null };

  // Avvisi semplici, solo su fatti certi del database (il resto lo valuta la routine).
  if (pr && pr.giornata && ts(pr.primo_calcio) != null && ts(pr.primo_calcio) < ora
      && !previsioni.some(r => r.giornata === pr.giornata)) {
    avvisi.push('G' + pr.giornata + ' iniziata senza foto ❄');
  }
  if (!l) avvisi.push('nessun listone attivo');
  if (utenti.prova_in_scadenza_7g) avvisi.push(utenti.prova_in_scadenza_7g + ' prove scadono entro 7 giorni');

  return { utenti, leghe: legheOut, abbonamenti: abbOut, voti: votiOut, previsioni: prevOut,
    consigli: consOut, listone: listOut, prossimo_calcio: prossOut, avvisi };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') { res.status(405).json({ error: 'solo GET' }); return; }
  const attesa = String(process.env.RIEPILOGO_KEY || process.env.CONSIGLI_IMPORT_KEY || '').trim();
  if (!attesa) { res.status(503).json({ error: 'chiave non configurata (RIEPILOGO_KEY o CONSIGLI_IMPORT_KEY)' }); return; }
  const grezzo = String(req.headers.authorization || '').trim();
  const token = (grezzo.toLowerCase().startsWith('bearer ') ? grezzo.slice(7) : grezzo).trim();
  if (token !== attesa) { res.status(401).json({ error: 'chiave mancante o errata' }); return; }
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    res.status(503).json({ error: 'Supabase non configurato' }); return;
  }
  try {
    const [profili, leghe, abbonamenti, voti, previsioni, consigli, listoni, prossimo] = await Promise.all([
      leggi('profiles?select=is_admin,created_at,last_seen_at,disabled,plan,plan_period,trial_started_at'),
      leggi('leagues?select=created_at,updated_at'),
      leggi('subscriptions?select=status,started_at,ends_at,created_at'),
      leggi('global_voti?select=giornata,uploaded_at,players_count'),
      leggi('global_previsioni?select=giornata,frozen_at,players_count'),
      leggi('global_consigli?select=giornata,uploaded_at,players_count'),
      leggi('global_listino?is_active=eq.true&select=version_label,uploaded_at,players_count&order=uploaded_at.desc&limit=1'),
      leggi('congela_prossimo?id=eq.1&select=giornata,primo_calcio,aggiornato_il'),
    ]);
    const r = calcolaRiepilogo({ profili, leghe, abbonamenti, voti, previsioni, consigli, listoni, prossimo });
    res.status(200).json({ ok: true, generato_il: new Date().toISOString(), ...r });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e && e.message || e).slice(0, 200) });
  }
}
