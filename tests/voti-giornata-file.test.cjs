const {test}=require('node:test');const assert=require('node:assert/strict');const vm=require('node:vm');const fs=require('node:fs');
const html=fs.readFileSync('app.html','utf8');
function fn(n){let i=html.indexOf('async function '+n+'(');if(i<0)i=html.indexOf('function '+n+'(');return html.slice(i,html.indexOf('\n}',i)+2);}
// 22/12/2026: i voti della G16 erano stati pubblicati come G15 (la casella
// GIORNATA proponeva la prima giornata senza voti). Ora la giornata la dice il file.
function carica(){const c={};vm.createContext(c);vm.runInContext(fn('giornataDalFileVoti'),c);return c;}
const wb=a1=>({SheetNames:['Fantacalcio','Statistico'],Sheets:{Fantacalcio:{A1:{v:a1}},Statistico:{A1:{v:'Voti Statistici 3ª giornata di campionato'}}}});
test('Giornata letta dalla prima cella del file Fantacalcio.it',()=>{
  const c=carica();
  assert.equal(c.giornataDalFileVoti(wb('Voti Fantacalcio 16ª giornata di campionato'),'x.xlsx'),16);
  assert.equal(c.giornataDalFileVoti(wb('Voti Fantacalcio 6ª giornata di campionato'),''),6);
});
test('Senza cella utile si usa il nome del file; nulla se non c\'e',()=>{
  const c=carica();
  const vuoto={SheetNames:['S'],Sheets:{S:{A1:{v:'Nome'}}}};
  assert.equal(c.giornataDalFileVoti(vuoto,'Voti_Fantacalcio_Stagione_2026_27_Giornata_16.xlsx'),16);
  assert.equal(c.giornataDalFileVoti(vuoto,'voti.xlsx'),null);
  assert.equal(c.giornataDalFileVoti(null,'voti.xlsx'),null);
  assert.equal(c.giornataDalFileVoti({SheetNames:['S'],Sheets:{S:{A1:{v:'Voti 99ª giornata'}}}},''),null,'fuori 1-38');
});
test('Il file vero dell\'archivio (G6) viene riconosciuto',()=>{
  const XLSX=require('../assets/vendor/'+fs.readdirSync('assets/vendor').find(f=>/xlsx/i.test(f)));
  const w=XLSX.read(fs.readFileSync('dati/Voti_Fantacalcio_Stagione_2026_27_Giornata_6.xlsx'));
  assert.equal(carica().giornataDalFileVoti(w,'qualsiasi.xlsx'),6);
});
test('Pubblicare con giornata diversa dal file chiede conferma',()=>{
  const src=fn('publishGlobalVoti');
  assert.ok(src.includes('adminVotiGiornataFile !== num')&&src.includes('confirm('));
  assert.ok(fn('handleAdminVotiFile').includes('giornataDalFileVoti(wb, file.name)'));
});
