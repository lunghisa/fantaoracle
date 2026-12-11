// Raccoglie i report della Content-Security-Policy in modalita "report-only"
// (vercel.json). La policy non blocca nulla: serve a vedere, nei log di
// Vercel, se qualche risorsa legittima resterebbe fuori prima di attivarla
// davvero. Si registra solo cosa e stato bloccato e dove: niente IP, niente
// dati dell'utente.
export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.status(405).end(); return; }
  let body = req.body;
  try { if (typeof body === 'string') body = JSON.parse(body); } catch (e) { body = null; }
  if (Buffer.isBuffer(body)) { try { body = JSON.parse(body.toString('utf8')); } catch (e) { body = null; } }
  const r = body && (body['csp-report'] || (Array.isArray(body) && body[0] && body[0].body) || body);
  if (!r || typeof r !== 'object') { res.status(204).end(); return; }
  const taglia = v => (typeof v === 'string' ? v.slice(0, 200) : undefined);
  const pagina = taglia(r['document-uri'] || r.documentURL);
  console.warn('[FantaOracle CSP]', JSON.stringify({
    direttiva: taglia(r['effective-directive'] || r.effectiveDirective || r['violated-directive']),
    bloccato: taglia(r['blocked-uri'] || r.blockedURL),
    pagina: pagina ? pagina.split('?')[0].split('#')[0] : undefined,
  }));
  res.status(204).end();
}
