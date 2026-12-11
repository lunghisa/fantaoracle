// ============================================================
// FantaOracle · Immagini delle news dal nostro dominio
// ------------------------------------------------------------
// Prima le anteprime delle news arrivavano direttamente da static.sosfanta.com,
// fantamaster.b-cdn.net ecc.: ogni visitatore mandava il proprio indirizzo IP
// a quei server (lo stesso problema gia risolto per i Google Font, audit
// 11/12/2026). Ora le scarica Vercel e le serve da fantaoracle.ch.
//
// Uso: /api/news-img?u=<url immagine>
// Solo host noti (niente proxy aperto), solo immagini, massimo 3 MB.
// Le risposte restano in cache sulla CDN di Vercel per un giorno.
// ============================================================

// Host da cui arrivano le immagini dei feed in NEWS_SOURCES (app.html).
// Se si aggiunge una fonte, aggiungere qui il suo host delle immagini:
// altrimenti la news si vede lo stesso, con l'icona al posto della foto.
const HOST_IMMAGINI = [
  'static.sosfanta.com', 'www.sosfanta.com', 'sosfanta.com',
  'fantamaster.b-cdn.net', 'www.fantamaster.it', 'fantamaster.it',
  'www.gazzetta.it', 'gazzetta.it',
  'www.calciomercato.it', 'calciomercato.it',
  'www.ansa.it', 'ansa.it',
  'www.spaziocalcio.it', 'spaziocalcio.it',
];
// Sottodomini di CDN delle testate (es. images2.gazzettaobjects.it)
const SUFFISSI_IMMAGINI = ['.gazzettaobjects.it', '.sosfanta.com', '.ansa.it', '.calciomercato.it'];
const MAX_BYTE = 3 * 1024 * 1024;

function hostConsentito(h) {
  return HOST_IMMAGINI.includes(h) || SUFFISSI_IMMAGINI.some(s => h.endsWith(s));
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.status(405).json({ error: 'metodo non consentito' });
    return;
  }
  const target = req.query && req.query.u;
  let parsed;
  try { parsed = new URL(String(target || '')); }
  catch (e) { res.status(400).json({ error: 'url non valido' }); return; }
  if (!['http:', 'https:'].includes(parsed.protocol) || !hostConsentito(parsed.hostname)) {
    res.status(403).json({ error: 'host non consentito' });
    return;
  }
  if (parsed.protocol === 'http:') parsed.protocol = 'https:';

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const upstream = await fetch(parsed.toString(), {
      signal: controller.signal,
      headers: {
        'User-Agent': 'FantaOracle/1.0 (+https://fantaoracle.ch)',
        'Accept': 'image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8',
      },
    });
    clearTimeout(timer);
    // anche dopo eventuali redirect si resta sugli host noti
    try {
      const finale = new URL(upstream.url).hostname;
      if (!hostConsentito(finale)) { res.status(403).json({ error: 'redirect fuori dagli host consentiti' }); return; }
    } catch (e) {}
    if (!upstream.ok) { res.status(502).json({ error: 'immagine non raggiungibile', status: upstream.status }); return; }
    const tipo = String(upstream.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    // niente SVG: puo contenere script
    if (!tipo.startsWith('image/') || tipo.includes('svg')) { res.status(415).json({ error: 'non e un\'immagine' }); return; }
    const dichiarati = parseInt(upstream.headers.get('content-length') || '0', 10);
    if (dichiarati > MAX_BYTE) { res.status(413).json({ error: 'immagine troppo grande' }); return; }
    const buf = Buffer.from(await upstream.arrayBuffer());
    if (buf.length > MAX_BYTE) { res.status(413).json({ error: 'immagine troppo grande' }); return; }
    res.setHeader('Content-Type', tipo);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800');
    res.status(200).send(buf);
  } catch (e) {
    console.warn('[news-img] lettura fallita:', String((e && e.message) || e));
    res.status(504).json({ error: 'lettura immagine fallita' });
  }
}
