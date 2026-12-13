const {test}=require('node:test');const assert=require('node:assert/strict');const vm=require('node:vm');const fs=require('node:fs');
const html=fs.readFileSync('app.html','utf8');
function fn(n){let i=html.indexOf('async function '+n+'(');if(i<0)i=html.indexOf('function '+n+'(');assert.ok(i>=0,n+' presente');return html.slice(i,html.indexOf('\n}',i)+2);}
// 12/12/2026: i voti di giornata arrivano dal segnalibro "⚡ Voti a FantaOracle",
// premuto sulla pagina voti di Fantacalcio.it, nel frammento #voti=<giornata>~<xlsx base64>.
const XLSX=require('../assets/vendor/xlsx-0.20.3.full.min.js');
const fileVoti=fs.readFileSync('dati/Voti_Fantacalcio_Stagione_2026_27_Giornata_6.xlsx');
const atob=s=>Buffer.from(s,'base64').toString('binary');const btoa=s=>Buffer.from(s,'binary').toString('base64');

function listone(){
  const wb=XLSX.read(fs.readFileSync('dati/Quotazioni_Fantacalcio_Stagione_2026_27.xlsx'));
  const righe=XLSX.utils.sheet_to_json(wb.Sheets['Tutti'],{header:1}).slice(2);
  return righe.filter(r=>r[3]).map(r=>({name:String(r[3]),team:String(r[4]),codFanta:String(r[0])}));
}

test('Frammento #voti=: andata e ritorno del file vero; frammenti guasti riconosciuti',()=>{
  const c={atob};vm.createContext(c);vm.runInContext(fn('decodificaImportVoti'),c);
  const fr='#voti=6~'+encodeURIComponent(fileVoti.toString('base64'));
  const d=c.decodificaImportVoti(fr);
  assert.equal(d.giornata,6);
  assert.ok(Buffer.from(d.b64,'base64').equals(fileVoti),'stessi byte del file scaricato');
  assert.equal(c.decodificaImportVoti(''),null);assert.equal(c.decodificaImportVoti('#leghe=abc'),null);
  assert.equal(c.decodificaImportVoti('#voti=0~'+encodeURIComponent(fileVoti.toString('base64'))),undefined,'giornata 0');
  assert.equal(c.decodificaImportVoti('#voti=6~'+Buffer.from('<html>login</html>'.repeat(80)).toString('base64')),undefined,'pagina di login al posto del file');
  assert.equal(c.decodificaImportVoti('#voti=6~%%%'),undefined);
});

function paginaFinta(opz){
  const avvisi=[];const aggiunti=[];
  const c={avvisi,alert:m=>avvisi.push(m),setTimeout,console,encodeURIComponent,btoa,Uint8Array,String,
    location:Object.assign({hostname:'www.fantacalcio.it',pathname:'/voti-fantacalcio-serie-a/2026-27/15',href:''},opz.location||{}),
    document:{querySelectorAll:()=>opz.link?[{href:'https://www.fantacalcio.it'+opz.link,getAttribute:()=>opz.link}]:[],
      createElement:()=>({style:{},remove(){}}),body:{appendChild:e=>aggiunti.push(e)}},
    fetch:async()=>opz.risposta};
  vm.createContext(c);vm.runInContext(fn('lettoreVoti'),c);
  return c;
}
const attendi=()=>new Promise(r=>setTimeout(r,30));

test('Segnalibro su un altro sito: avvisa e porta alla pagina voti',async()=>{
  const c=paginaFinta({location:{hostname:'leghe.fantacalcio.it',pathname:'/lega/view/rosters'}});
  c.lettoreVoti('https://fantaoracle.ch');await attendi();
  assert.equal(c.avvisi.length,1);assert.match(c.avvisi[0],/pagina dei voti/);
  assert.equal(c.location.href,'https://www.fantacalcio.it/voti-fantacalcio-serie-a');
});
test('Segnalibro senza login: il file non arriva, lo dice e non apre FantaOracle',async()=>{
  const c=paginaFinta({link:'/api/v1/Excel/votes/21/15',risposta:{ok:true,arrayBuffer:async()=>new TextEncoder().encode('<html>Accedi</html>'.repeat(100)).buffer}});
  c.lettoreVoti('https://fantaoracle.ch');await attendi();
  assert.equal(c.avvisi.length,1);assert.match(c.avvisi[0],/accesso a Fantacalcio\.it/);
  assert.equal(c.location.href,'');
});
test('Segnalibro con login: porta a FantaOracle giornata e file, che si rileggono uguali',async()=>{
  const ab=fileVoti.buffer.slice(fileVoti.byteOffset,fileVoti.byteOffset+fileVoti.length);
  const c=paginaFinta({link:'/api/v1/Excel/votes/21/15',risposta:{ok:true,arrayBuffer:async()=>ab}});
  c.lettoreVoti('https://fantaoracle.ch');await attendi();
  assert.equal(c.avvisi.length,0,c.avvisi.join(' | '));
  assert.match(c.location.href,/^https:\/\/fantaoracle\.ch\/app#voti=15~/);
  const d={atob};vm.createContext(d);vm.runInContext(fn('decodificaImportVoti'),d);
  const r=d.decodificaImportVoti(c.location.href.split('/app')[1]);
  assert.equal(r.giornata,15);assert.ok(Buffer.from(r.b64,'base64').equals(fileVoti));
});
test('Il segnalibro non usa niente dell\'app',()=>{
  const c2={location:{origin:'https://fantaoracle.ch'},encodeURIComponent,JSON};vm.createContext(c2);
  vm.runInContext(fn('lettoreVoti')+'\n'+fn('segnalibroLettoreVoti'),c2);
  const s=c2.segnalibroLettoreVoti();assert.match(s,/^javascript:/);
  const codice=decodeURIComponent(s.slice(11));
  for(const parola of ['currentUser','supabase','showToast','XLSX'])assert.ok(!codice.includes(parola),parola+' non deve stare nel segnalibro');
});

test('Chi non e admin: i voti arrivati si buttano, con un avviso',()=>{
  const store={};const toast=[];
  const c={location:{hash:'',pathname:'/app',search:''},history:{replaceState(){}},showToast:m=>toast.push(m),
    sessionStorage:{getItem:k=>store[k]||null,setItem:(k,v)=>{store[k]=v;},removeItem:k=>{delete store[k];}},
    currentUser:{is_admin:false},atob,JSON,setInterval:()=>assert.fail('non deve aspettare nulla')};
  vm.createContext(c);
  vm.runInContext(['decodificaImportVoti','raccogliImportVotiDaUrl','importVotiInAttesa','scartaImportVoti','avviaAttesaImportVoti'].map(fn).join('\n')+'\nconst IMPORT_VOTI_KEY="k";',c);
  c.location.hash='#voti=6~'+encodeURIComponent(fileVoti.toString('base64'));
  c.avviaAttesaImportVoti();
  assert.deepEqual(Object.keys(store),[],'niente resta da parte');
  assert.match(toast[0],/solo l'amministratore/);
});

test('Admin: il file arrivato riempie il pannello Voti (giornata + voti abbinati), senza pubblicare',()=>{
  const store={k:JSON.stringify({giornata:6,b64:fileVoti.toString('base64')})};
  const el={adminVotiGiornata:{value:''},adminVotiPublishBtn:{scrollIntoView(){}}};const fb=[];const chiamate=[];
  const c={XLSX,atob,Uint8Array,Object,Math,Array,Set,String,Number,parseFloat,isNaN,console,
    sessionStorage:{getItem:k=>store[k]||null,removeItem:k=>{delete store[k];}},
    currentUser:{is_admin:true},adminVotiDaFile:{},
    adminState:{activeListinoFull:{players:listone()}},
    rosterNormalizeName:s=>String(s||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^a-z0-9]/g,''),
    FantaLeagueRules:{readEvents:()=>({})},
    document:{getElementById:id=>el[id]||null},
    switchAdminTab:t=>chiamate.push('tab:'+t),showAdminFeedback:(s,m,t)=>fb.push([s,m,t]),
    aggiornaAdminVotiCount:()=>chiamate.push('conta'),publishGlobalVoti:()=>assert.fail('non deve pubblicare da solo')};
  vm.createContext(c);
  vm.runInContext(['importVotiInAttesa','scartaImportVoti','giocatoriListoneAdmin','estraiVotiDaWorkbook','applicaImportVoti'].map(fn).join('\n')+'\nconst IMPORT_VOTI_KEY="k";\nvar adminVotiDaFile={};',c);
  c.applicaImportVoti();
  assert.equal(el.adminVotiGiornata.value,6);
  const n=Object.keys(c.adminVotiDaFile).length;
  assert.ok(n>200,'voti abbinati: '+n+' — '+(fb[0]&&fb[0][1]));
  assert.match(fb[0][1],/giornata 6: \d+ abbinati/);assert.match(fb[0][1],/premi PUBBLICA/);
  assert.deepEqual(chiamate,['tab:voti','conta']);
  assert.deepEqual(Object.keys(store),[],'usato una volta sola');
});
