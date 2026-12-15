// 15/12/2026: la formazione schierata davvero su Leghe Fantacalcio arriva
// col segnalibro "⚡ Formazione a FantaOracle" (lettoreFormazione), nel
// frammento #formazione=, e finisce in oracleState.schierate[giornata].
// La pagina partita qui NON e quella vera (e dietro login): la fixture
// riproduce la struttura documentata a novembre 2026 (ui-match-showcase,
// ui-match-players, ui-match-player data-player-id, riga "Panchina").
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '..', 'app.html'), 'utf8');
function fn(n) {
  let i = html.indexOf('async function ' + n + '(');
  if (i < 0) i = html.indexOf('function ' + n + '(');
  assert.ok(i >= 0, n + ' presente');
  return html.slice(i, html.indexOf('\n}', i) + 2);
}
function contesto(extra) {
  const c = Object.assign({ console, escape, unescape,
    atob: s => Buffer.from(s, 'base64').toString('binary'), btoa: s => Buffer.from(s, 'binary').toString('base64') }, extra || {});
  vm.createContext(c);
  for (const n of ['rosterNormalizeName', 'decodificaImportFormazione', 'squadreDaPartita', 'abbinaAllaRosa', 'formazioneMiaDaPartita',
    'giornataPerFormazione', 'puntiFormazione', 'ottimoAPosteriori', 'misuraFormazioniLeghe']) vm.runInContext(fn(n), c);
  return c;
}
const MIA = [['P', 'Mandas'], ['D', 'De Winter'], ['D', 'Valeri'], ['D', 'Bartesaghi'], ['D', 'Kamara'], ['C', 'Cristante'], ['C', 'Samardzic'], ['C', 'Calhanoglu'],
  ['A', 'Lontani'], ['A', 'Kvernadze'], ['A', 'Hojlund']];
const MIA_PANCA = [['A', 'Mota'], ['C', 'Pellegrini Lo.'], ['D', 'Bisseck'], ['P', 'Provedel']];
const LORO = [['P', 'Sommer'], ['D', 'Bastoni'], ['D', 'Acerbi'], ['D', 'Dumfries'], ['C', 'Barella'], ['C', 'Frattesi'], ['C', 'Mkhitaryan'], ['C', 'Dimarco'],
  ['C', 'Zielinski'], ['A', 'Thuram'], ['A', 'Martinez L.']];
const LORO_PANCA = [['A', 'Taremi'], ['D', 'Darmian']];
// [id, ruolo, nome, attenuato, dopoPanchina, colonna]
function giocatori() {
  let id = 1000; const g = [];
  MIA.forEach(([r, n]) => g.push([String(id++), r, n, 0, 0, 0]));
  LORO.forEach(([r, n]) => g.push([String(id++), r, n, 0, 0, 1]));
  MIA_PANCA.forEach(([r, n]) => g.push([String(id++), r, n, 1, 1, 2]));
  LORO_PANCA.forEach(([r, n]) => g.push([String(id++), r, n, 1, 1, 3]));
  return g;
}
const rosa = () => MIA.concat(MIA_PANCA).map(([role, n]) => ({ name: n.toUpperCase(), role }));

test('Frammento #formazione=: andata e ritorno, accenti compresi; dati guasti riconosciuti', () => {
  const c = contesto();
  const dati = { v: 1, lega: 'fagioli-per-tutti', letto: 1, url: '/x', turno: '7', g: '', panchina: true, squadre: ['SSC Dinomite', 'Società È'], moduli: ['4-3-3', '3-5-2'], giocatori: giocatori() };
  const fr = '#formazione=' + encodeURIComponent(Buffer.from(JSON.stringify(dati), 'utf8').toString('base64'));
  assert.deepEqual(JSON.parse(JSON.stringify(c.decodificaImportFormazione(fr))), dati);
  assert.equal(c.decodificaImportFormazione('#leghe=abc'), null);
  assert.equal(c.decodificaImportFormazione('#formazione=%%%'), undefined);
  assert.equal(c.decodificaImportFormazione('#formazione=' + Buffer.from('{"v":1,"lega":"x","giocatori":[]}').toString('base64')), undefined);
});

test('Due squadre dalle colonne: casa a sinistra, panchine divise', () => {
  const c = contesto();
  const r = c.squadreDaPartita({ panchina: true, squadre: ['SSC Dinomite', 'Inter Club'], moduli: ['4-3-3', '3-5-2'], giocatori: giocatori() });
  assert.equal(r.panchinaDivisa, true);
  assert.equal(r.squadre[0].titolari.length, 11); assert.equal(r.squadre[1].titolari.length, 11);
  assert.equal(r.squadre[0].titolari[0].nome, 'Mandas'); assert.equal(r.squadre[1].panchina[0].nome, 'Taremi');
  assert.equal(r.squadre[1].modulo, '3-5-2');
  assert.equal(r.avvisi.length, 0);
});

test('Colonne non riconosciute: i primi 11 sono di casa; panchina comune filtrata con la rosa', () => {
  const c = contesto();
  const g = giocatori().map(x => { const y = x.slice(); y[5] = x[4] ? 9 : 0; return y; });
  const dati = { panchina: true, squadre: ['SSC Dinomite', 'Inter Club'], moduli: [], giocatori: g };
  const f = c.formazioneMiaDaPartita(dati, rosa(), 'SSC Dinomite', new Map());
  assert.equal(f.trovata, true);
  assert.equal(f.titolari.length, 11);
  assert.deepEqual(Array.from(f.panchina.map(x => x.name)), ['MOTA', 'PELLEGRINI LO.', 'BISSECK', 'PROVEDEL'], 'Taremi e Darmian non sono miei');
  assert.equal(f.modulo, '4-3-3', 'modulo dai ruoli se la pagina non lo dice');
});

test('La mia squadra: per nome; senza nome, per giocatori della rosa (anche in trasferta)', () => {
  const c = contesto();
  // Io in trasferta: colonne invertite.
  const g = [];
  let id = 1;
  LORO.forEach(([r, n]) => g.push([String(id++), r, n, 0, 0, 0]));
  MIA.forEach(([r, n]) => g.push([String(id++), r, n, 0, 0, 1]));
  LORO_PANCA.forEach(([r, n]) => g.push([String(id++), r, n, 1, 1, 2]));
  MIA_PANCA.forEach(([r, n]) => g.push([String(id++), r, n, 1, 1, 3]));
  const dati = { panchina: true, squadre: ['Inter Club', 'SSC Dinomite'], moduli: ['3-5-2', '4-3-3'], giocatori: g };
  const perNome = c.formazioneMiaDaPartita(dati, rosa(), 'ssc dinomite', new Map());
  assert.equal(perNome.lato, 1); assert.equal(perNome.avversario, 'Inter Club'); assert.equal(perNome.modulo, '4-3-3');
  const perRosa = c.formazioneMiaDaPartita(dati, rosa(), 'Nome che non c\'e', new Map());
  assert.equal(perRosa.lato, 1);
  assert.equal(perRosa.titolari[0].key, 'mandas');
  assert.equal(perRosa.panchina[1].key, 'pellegrinilo');
});

test('Abbinamento: nome, codice, cognome unico; fuori rosa segnalato', () => {
  const c = contesto();
  const r = [{ name: 'MARTINEZ L.', role: 'A' }, { name: 'MARTINEZ JO.', role: 'P' }, { name: 'DE WINTER', role: 'D' }, { name: 'PELLEGRINI LO.', role: 'C' }];
  assert.equal(c.abbinaAllaRosa({ nome: 'Martinez L.', id: '1' }, r, new Map()).name, 'MARTINEZ L.');
  assert.equal(c.abbinaAllaRosa({ nome: 'Lautaro', id: '2764' }, r, new Map([['2764', 'MARTINEZ L.']])).name, 'MARTINEZ L.', 'codice');
  assert.equal(c.abbinaAllaRosa({ nome: 'Martinez', id: '9' }, r, new Map()), null, 'due Martinez: ambiguo');
  assert.equal(c.abbinaAllaRosa({ nome: 'De Winter *', id: '9' }, r, new Map()).name, 'DE WINTER', 'asterisco di chi ha lasciato la A');
  assert.equal(c.abbinaAllaRosa({ nome: 'Pellegrini', id: '9' }, r, new Map()).name, 'PELLEGRINI LO.', 'cognome unico');
  const g = giocatori(); g[3] = ['77', 'D', 'Nuovo Acquisto', 0, 0, 0];
  const f = c.formazioneMiaDaPartita({ panchina: true, squadre: ['SSC Dinomite', 'X'], moduli: ['4-3-3'], giocatori: g }, rosa(), 'SSC Dinomite', new Map());
  assert.deepEqual(Array.from(f.sconosciuti), ['Nuovo Acquisto']);
  assert.equal(f.titolari[3].fuoriRosa, true);
});

test('Partita senza la mia squadra: non trovata', () => {
  const c = contesto();
  const f = c.formazioneMiaDaPartita({ panchina: true, squadre: ['A', 'B'], moduli: [], giocatori: giocatori() }, [{ name: 'NESSUNO', role: 'P' }], 'SSC Dinomite', new Map());
  assert.equal(f.trovata, false);
});

test('Giornata: quella scritta sulla pagina, altrimenti l\'ultima gia cominciata', () => {
  const giorno = 86400000; const ora = Date.UTC(2026, 11, 15, 12);
  const c = contesto({ calendario: { giornate: [{ num: '14', date: '2026-12-07' }, { num: '15', date: '2026-12-13' }, { num: '16', date: '2026-12-20' }] },
    finestraRealeGiornata: n => (n === 15 ? { primo: ora - 4 * giorno } : n === 16 ? { primo: ora + 4 * giorno } : null), findCurrentGiornataIdx: () => 2 });
  assert.equal(c.giornataPerFormazione({ g: '12' }, ora), 12);
  assert.equal(c.giornataPerFormazione({ g: '' }, ora), 15);
});

test('Misura del martedi: colonna "tu" con la formazione schierata, sostituzioni comprese', async () => {
  const voce = (role, n) => ({ key: n.toLowerCase().replace(/[^a-z0-9]/g, ''), role, name: n.toUpperCase() });
  const tit = MIA.map(([r, n]) => voce(r, n)), pan = MIA_PANCA.map(([r, n]) => voce(r, n));
  // L'Oracle mette Bisseck al posto di Kamara; io ho schierato Kamara, che fa 7.
  const consTit = tit.map(x => (x.key === 'kamara' ? voce('D', 'Bisseck') : x));
  const consPan = pan.map(x => (x.key === 'bisseck' ? voce('D', 'Kamara') : x));
  const voti = {}; tit.forEach(x => { voti[x.key] = 6; }); voti.kamara = 7; voti.bisseck = 5;
  voti.lontani = undefined; delete voti.lontani; voti.mota = 6.5;           // Lontani s.v., entra Mota
  const state = {
    snapshots: { 15: { lineup: consTit, bench: consPan, consigliata: { modulo: '4-3-3', titolari: consTit, panchina: consPan }, moduli: ['4-3-3', '3-5-2'], sostituzioni: 5, dopoCalcio: false } },
    schierate: { 15: { modulo: '4-3-3', titolari: tit, panchina: pan } },
  };
  const client = { from: t => ({ select: async () => (t === 'oracle_states' ? { data: [{ league_id: 'L1', user_id: 'u', state }], error: null } : { data: [{ id: 'L1', league_name: 'Fagioli', team_name: 'SSC Dinomite' }] }) }) };
  const c = contesto({ currentUser: { id: 'u' }, formations: { '4-3-3': { requirements: { P: 1, D: 4, C: 3, A: 3 } }, '3-5-2': { requirements: { P: 1, D: 3, C: 5, A: 2 } } } });
  const votesG = {}; Object.keys(voti).forEach(k => { votesG[k] = { v: voti[k] }; });
  const out = await c.misuraFormazioniLeghe([{ giornata: 15, votes: votesG }], client);
  assert.equal(out.length, 1);
  const r = out[0];
  // Oracle: 9 titolari da 6 + Bisseck 5 + Lontani sv sostituito da Mota 6.5
  assert.equal(r.oracle.punti, 6 * 9 + 5 + 6.5);
  // Tu: Kamara 7 al posto di Bisseck, stesso cambio Lontani → Mota: 2 punti in piu
  assert.equal(r.tu.punti, 6 * 9 + 7 + 6.5);
  assert.equal(r.tu.sostituzioni, 1);
  assert.equal(r.tu.modulo, '4-3-3');
  // Senza formazione salvata la colonna resta vuota.
  delete state.schierate;
  const out2 = await c.misuraFormazioniLeghe([{ giornata: 15, votes: votesG }], client);
  assert.equal(out2[0].tu, null);
});
