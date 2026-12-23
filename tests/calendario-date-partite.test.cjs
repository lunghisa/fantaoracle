// Calendario con la data vera di ogni partita (dic 2026: G17 da sabato 2/1
// a domenica 3/1). La giornata prende la data dell'ULTIMA partita, cosi
// senza calendario reale resta aperta fino al posticipo; con una data sola
// per giornata (il csv di prima) non cambia niente.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { creaMotore, giornateDaCalendarioCloud } = require('../lib/motore-server.cjs');

function righeCsv() {
  const testo = fs.readFileSync(path.join(__dirname, '../dati/calendario_serie_a_2026-27.csv'), 'utf8');
  return testo.trim().split(/\r?\n/).slice(1).map(r => {
    const [giornata, data, casa, ospite] = r.split(',');
    return { giornata: +giornata, data, casa, ospite };
  });
}

test('Il csv ha 38 giornate da 10 partite e la G17 parte sabato 2/1', () => {
  const righe = righeCsv();
  assert.equal(righe.length, 380);
  for (let g = 1; g <= 38; g++) assert.equal(righe.filter(r => r.giornata === g).length, 10, 'G' + g);
  const g17 = righe.filter(r => r.giornata === 17).map(r => r.data).sort();
  assert.equal(g17[0], '02/01/2027');
  assert.ok(g17.includes('03/01/2027'));
});

test('Server: data della giornata = ultima partita, in qualunque ordine siano le righe', () => {
  const c = creaMotore({ DOMParser: class {} });
  const giornate = giornateDaCalendarioCloud(c, righeCsv());
  const per = n => giornate.find(g => g.num === n);
  const ts = s => c.parseDateIT(s).getTime();
  assert.equal(per(17).dateStr, '03/01/2027');
  assert.equal(per(17).date.getTime(), ts('03/01/2027'));
  assert.equal(per(18).dateStr, '07/01/2027');
  assert.equal(per(19).dateStr, '11/01/2027');
  assert.equal(per(20).dateStr, '18/01/2027');
  assert.equal(per(16).dateStr, '20/12/2026'); // data unica: come prima
  const invertite = giornateDaCalendarioCloud(c, righeCsv().reverse());
  assert.equal(invertite.find(g => g.num === 19).date.getTime(), ts('11/01/2027'));
});

test('Browser: stesso raggruppamento in applyGlobalListinoAndCalendar', () => {
  const html = fs.readFileSync(path.join(__dirname, '../app.html'), 'utf8');
  assert.match(html, /d > byGiornata\[num\]\.date/);
  assert.doesNotMatch(html, /if \(m\.data && !byGiornata\[num\]\.dateStr\)/);
});
