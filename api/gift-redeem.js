// ============================================================
// FantaOracle · Riscatta un codice regalo
// ------------------------------------------------------------
// Il regalo e un prodotto Polar che consegna una License Key. Chi compra
// non ha bisogno di un account qui: paga su Polar, riceve il codice, lo
// passa a chi vuole. Chi lo riceve lo scrive nell'app e arriva qui.
//
// Regole di sicurezza:
//  - chi riscatta lo decide il SERVER leggendo il token Supabase, come nel
//    pagamento: il browser non puo attivare il regalo "per l'utente X";
//  - che il codice sia vero lo dice Polar, non noi: prima si chiede se
//    esiste (non consuma niente), poi lo si attiva (consuma un posto);
//  - un codice vale solo se nasce da un beneficio regalo che conosciamo
//    (POLAR_GIFT_BENEFIT_IDS): altrimenti qualunque chiave futura
//    dell'organizzazione aprirebbe l'app;
//  - se dopo aver consumato il posto la scrittura sul database fallisce,
//    il posto viene restituito: un regalo non si brucia per un nostro guasto.
//
// L'accesso regalato finisce a fine stagione. La data viaggia dentro
// profiles.plan_period come 'gift:AAAA-MM-GG' (colonna gia protetta dal
// trigger: l'utente non puo scriversela). Chi poi si abbona torna a
// 'season' dal webhook e la scadenza sparisce da sola.
//
// Variabili d'ambiente:
//   SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY   (gia presenti)
//   POLAR_ORGANIZATION_ID          id dell'organizzazione Polar di produzione
//   POLAR_GIFT_BENEFIT_IDS         id dei benefici "codice regalo", separati da virgola
//   POLAR_SANDBOX_ORGANIZATION_ID  opzionale: i codici di prova valgono SOLO per l'admin
//   GIFT_ACCESS_UNTIL              opzionale, AAAA-MM-GG (default 2027-06-30)
// ============================================================

const POLAR_API = {
  production: 'https://api.polar.sh',
  sandbox: 'https://sandbox-api.polar.sh',
};
// Senza questo header Polar usa la versione di default, che cambia a ogni
// rilascio trimestrale (il prossimo: gennaio 2027, con rotture annunciate).
const POLAR_VERSION = '2026-10';
const FINE_STAGIONE = '2027-06-30';
const ATTESA_MS = 8000;

function leggiCodice(body) {
  let b = body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = null; } }
  const grezzo = b && typeof b.code === 'string' ? b.code : '';
  const codice = grezzo.replace(/\s+/g, '');
  return /^[A-Za-z0-9_-]{8,100}$/.test(codice) ? codice : '';
}

// 'gift:2027-06-30' → Date di fine giornata (UTC), altrimenti null.
function scadenzaRegalo(planPeriod) {
  const m = /^gift:(\d{4}-\d{2}-\d{2})$/.exec(String(planPeriod || ''));
  if (!m) return null;
  const d = new Date(m[1] + 'T23:59:59Z');
  return isNaN(d.getTime()) ? null : d;
}

function db(path, opts = {}) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return fetch(`${process.env.SUPABASE_URL}/rest/v1/${path}`, {
    ...opts,
    signal: AbortSignal.timeout(ATTESA_MS),
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
      ...(opts.headers || {}),
    },
  });
}

function polar(base, azione, corpo) {
  return fetch(`${base}/v1/customer-portal/license-keys/${azione}`, {
    method: 'POST',
    signal: AbortSignal.timeout(ATTESA_MS),
    headers: { 'Content-Type': 'application/json', 'Polar-Version': POLAR_VERSION },
    body: JSON.stringify(corpo),
  });
}

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }
  if (req.method !== 'POST') { res.status(405).json({ error: 'metodo non consentito' }); return; }

  const SUPABASE_URL = process.env.SUPABASE_URL;
  const ANON = process.env.SUPABASE_ANON_KEY;
  const ORG = String(process.env.POLAR_ORGANIZATION_ID || '').trim();
  const ORG_PROVA = String(process.env.POLAR_SANDBOX_ORGANIZATION_ID || '').trim();
  const BENEFICI = String(process.env.POLAR_GIFT_BENEFIT_IDS || '').split(',').map(s => s.trim()).filter(Boolean);
  const fineEnv = String(process.env.GIFT_ACCESS_UNTIL || '').trim();
  const fine = /^\d{4}-\d{2}-\d{2}$/.test(fineEnv) ? fineEnv : FINE_STAGIONE;
  const scadenza = scadenzaRegalo('gift:' + fine);

  if (!SUPABASE_URL || !ANON || !process.env.SUPABASE_SERVICE_ROLE_KEY || !ORG || BENEFICI.length === 0) {
    console.error('[regalo] configurazione incompleta: servono POLAR_ORGANIZATION_ID e POLAR_GIFT_BENEFIT_IDS');
    res.status(500).json({ error: 'non_configurato' });
    return;
  }
  if (!scadenza || scadenza.getTime() <= Date.now()) {
    console.error('[regalo] la data di fine accesso e passata o illeggibile:', fine);
    res.status(500).json({ error: 'non_configurato' });
    return;
  }

  // 1) Chi sei davvero? Lo dice Supabase, non il browser.
  const token = String((req.headers && req.headers.authorization) || '').replace(/^Bearer\s+/i, '').trim();
  if (!token) { res.status(401).json({ error: 'non_autenticato' }); return; }

  const codice = leggiCodice(req.body);
  if (!codice) { res.status(400).json({ error: 'codice_non_valido' }); return; }

  let user;
  try {
    const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      signal: AbortSignal.timeout(ATTESA_MS),
      headers: { apikey: ANON, Authorization: `Bearer ${token}` },
    });
    if (!r.ok) { res.status(401).json({ error: 'non_autenticato' }); return; }
    user = await r.json();
  } catch (e) {
    console.error('[regalo] Supabase non raggiungibile:', e.message);
    res.status(502).json({ error: 'servizio_non_raggiungibile' });
    return;
  }
  if (!user || !user.id) { res.status(401).json({ error: 'non_autenticato' }); return; }

  try {
    // 2) Stato attuale. Chi ha gia accesso non deve consumare un posto:
    //    il codice resta buono per un amico.
    const rp = await db(`profiles?id=eq.${user.id}&select=is_admin,plan,plan_period`);
    const profili = rp.ok ? await rp.json().catch(() => null) : null;
    if (!Array.isArray(profili) || profili.length === 0) {
      console.error('[regalo] profilo non leggibile per', user.id, '— stato', rp.status);
      res.status(502).json({ error: 'servizio_non_raggiungibile' });
      return;
    }
    const profilo = profili[0];
    const admin = profilo.is_admin === true;
    if (!admin && (profilo.plan === 'month' || profilo.plan === 'year')) {
      const gia = scadenzaRegalo(profilo.plan_period);
      if (!gia) { res.status(409).json({ error: 'gia_abbonato' }); return; }
      if (gia.getTime() > Date.now()) {
        res.status(409).json({ error: 'gia_attivo', until: String(profilo.plan_period).slice(5) });
        return;
      }
      // regalo di una stagione passata: se ne puo riscattare uno nuovo
    }

    // 3) Il codice esiste? Lo si chiede a Polar senza consumare niente.
    //    I codici di prova (sandbox) si guardano solo per l'admin.
    const ambienti = [{ nome: 'production', org: ORG }];
    if (admin && ORG_PROVA) ambienti.push({ nome: 'sandbox', org: ORG_PROVA });

    let trovato = null;
    for (const amb of ambienti) {
      const r = await polar(POLAR_API[amb.nome], 'validate', { key: codice, organization_id: amb.org });
      if (r.ok) { trovato = { amb, chiave: await r.json() }; break; }
      if (r.status === 404 || r.status === 422) continue; // non e di questo ambiente
      console.error('[regalo] Polar validate ha risposto', r.status, 'in', amb.nome);
      res.status(502).json({ error: 'servizio_non_raggiungibile' });
      return;
    }
    if (!trovato) { res.status(404).json({ error: 'codice_non_valido' }); return; }

    const { amb, chiave } = trovato;
    if (!BENEFICI.includes(chiave.benefit_id)) {
      console.warn('[regalo] chiave valida ma di un beneficio non in elenco:', chiave.benefit_id);
      res.status(404).json({ error: 'codice_non_valido' });
      return;
    }
    if (chiave.limit_activations == null) {
      // Senza limite di attivazioni lo stesso codice aprirebbe l'app a
      // chiunque lo riceva: meglio fermarsi che regalare all'infinito.
      console.error('[regalo] il beneficio', chiave.benefit_id, 'non ha un limite di attivazioni: va impostato su Polar');
      res.status(500).json({ error: 'non_configurato' });
      return;
    }

    // 4) Si consuma un posto.
    const ra = await polar(POLAR_API[amb.nome], 'activate', {
      key: codice,
      organization_id: amb.org,
      label: 'fantaoracle:' + user.id,
      meta: { supabase_user_id: user.id },
    });
    if (ra.status === 403) { res.status(409).json({ error: 'codice_esaurito' }); return; }
    if (ra.status === 404) { res.status(404).json({ error: 'codice_non_valido' }); return; }
    const attivazione = ra.ok ? await ra.json().catch(() => null) : null;
    if (!attivazione || !attivazione.id) {
      console.error('[regalo] Polar activate ha risposto', ra.status);
      res.status(502).json({ error: 'servizio_non_raggiungibile' });
      return;
    }

    // 5) Si scrive l'accesso. Se qualcosa va storto si restituisce il posto.
    const restituisci = async (perche) => {
      console.error('[regalo] scrittura fallita (' + perche + '): restituisco il posto', attivazione.id);
      try {
        const rd = await polar(POLAR_API[amb.nome], 'deactivate', {
          key: codice, organization_id: amb.org, activation_id: attivazione.id,
        });
        if (!rd.ok) console.error('[regalo] POSTO NON RESTITUITO — attivazione', attivazione.id, 'utente', user.id, 'stato', rd.status);
      } catch (e) {
        console.error('[regalo] POSTO NON RESTITUITO — attivazione', attivazione.id, 'utente', user.id, e.message);
      }
    };

    const riferimento = `gift:${chiave.id || attivazione.license_key_id}:${attivazione.id}`;
    let rigaId = null;
    try {
      // Un solo abbonamento attivo per persona (indice unico): si chiudono
      // le righe rimaste aperte, per esempio il regalo della stagione prima.
      await db(`subscriptions?user_id=eq.${user.id}&status=eq.active`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'expired' }),
      });
      const rs = await db('subscriptions', {
        method: 'POST',
        body: JSON.stringify({
          user_id: user.id,
          tier: 'base',
          period: 'season',
          price: 0,                 // chi riscatta non paga: l'incasso e sull'ordine Polar di chi regala
          currency: 'EUR',
          status: 'active',
          ends_at: scadenza.toISOString(),
          provider: amb.nome === 'sandbox' ? 'gift-sandbox' : 'gift',
          provider_ref: riferimento,
        }),
      });
      const righe = rs.ok ? await rs.json().catch(() => null) : null;
      if (!Array.isArray(righe) || !righe[0] || !righe[0].id) throw new Error('registro: stato ' + rs.status);
      rigaId = righe[0].id;

      const ru = await db(`profiles?id=eq.${user.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ plan: 'year', plan_tier: 'base', plan_period: 'gift:' + fine }),
      });
      const aggiornati = ru.ok ? await ru.json().catch(() => null) : null;
      if (!Array.isArray(aggiornati) || aggiornati.length === 0) throw new Error('profilo: stato ' + ru.status);
    } catch (e) {
      if (rigaId) {
        try {
          await db(`subscriptions?id=eq.${rigaId}`, { method: 'PATCH', body: JSON.stringify({ status: 'expired' }) });
        } catch (e2) {}
      }
      await restituisci(e.message);
      res.status(502).json({ error: 'servizio_non_raggiungibile' });
      return;
    }

    console.log('[regalo] attivato per', user.id, '· ambiente', amb.nome, '· fino al', fine);
    res.status(200).json({ ok: true, until: fine, plan_period: 'gift:' + fine });
  } catch (e) {
    console.error('[regalo] errore:', e.message);
    res.status(502).json({ error: 'servizio_non_raggiungibile' });
  }
}
