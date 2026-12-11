const {test}=require('node:test');const assert=require('node:assert/strict');const vm=require('node:vm');const fs=require('node:fs');const html=fs.readFileSync('app.html','utf8');
function fn(n){let i=html.indexOf('async function '+n+'(');if(i<0)i=html.indexOf('function '+n+'(');assert.ok(i>=0,n+' presente');return html.slice(i,html.indexOf('\n}',i)+2);}
// 8/12/2026: le rose si leggono direttamente da Leghe Fantacalcio, dentro il
// browser dell'utente, e arrivano all'app nel frammento #leghe= dell'indirizzo.
const globale=[{name:'MANDAS',role:'P',team:'Lazio',codFanta:'6482',quotazione:18},{name:'PROVSTGAARD',role:'D',team:'Lazio',codFanta:'7012',quotazione:12},
  {name:'MOTA',role:'A',team:'Monza',codFanta:'5882',quotazione:14},{name:'KVERNADZE',role:'A',team:'Frosinone',codFanta:'7467',quotazione:18},{name:'VARELA G.',role:'A',team:'Monza',codFanta:'7625',quotazione:16}];
function contesto(extra){
  const c=Object.assign({listinoGlobaleInMemoria:globale.map(p=>({...p})),listone:{source:'uploaded',players:[]},toast:[],showToast(m){c.toast.push(m);},console:{log(){},warn(){}},
    rosterNormalizeName:s=>String(s||'').toLowerCase().replace(/[^a-z0-9]/g,''),atob:s=>Buffer.from(s,'base64').toString('binary'),btoa:s=>Buffer.from(s,'binary').toString('base64'),escape,unescape},extra||{});
  vm.createContext(c);
  for(const n of ['nomePulitoLeghe','righeRoseDaVoci','traduciExportRose','decodificaImportLeghe','legaPerImportLeghe','anteprimaImportLeghe','importaDaLeghe','sembraExportRoseCSV'])vm.runInContext(fn(n),c);
  return c;
}
test('Codici di Fantacalcio → righe nel formato dell\'export rose, poi tabella con fantasquadra e costo',()=>{
  const c=contesto();
  const righe=c.righeRoseDaVoci([{squadra:'SSC Dinomite',id:'6482',costo:30},{squadra:'SSC Dinomite',id:'7012',costo:1},{squadra:'New Team',id:'7625',costo:20},
    {squadra:'New Team',id:'9999',costo:3,nome:'Nuovo Arrivato'},{squadra:'New Team',id:'8888',costo:1}]);
  assert.deepEqual(Array.from(righe[0]),['SSC Dinomite','Costo','','New Team','Costo','']);
  assert.deepEqual(Array.from(righe[1]),['MANDAS','30','','VARELA G.','20','']);
  assert.deepEqual(Array.from(righe[2]),['PROVSTGAARD','1','','NUOVO ARRIVATO','3','']);
  assert.equal(righe[3][3],'#8888','codice sconosciuto senza nome: resta riconoscibile');
  const tab=c.traduciExportRose(righe);
  const col=n=>Array.from(tab[0]).indexOf(n);const riga=nome=>tab.find(r=>r[0]===nome);
  assert.equal(riga('MANDAS')[col('FantaSquadra')],'SSC Dinomite');assert.equal(riga('MANDAS')[col('Costo')],'30');
  assert.equal(riga('VARELA G.')[col('FantaSquadra')],'New Team');
  assert.equal(riga('KVERNADZE')[col('FantaSquadra')],'','chi non e in nessuna rosa resta svincolato');
  assert.equal(riga('NUOVO ARRIVATO')[col('Fuori lista')],'SI','sconosciuto al listone: fuori lista, non scartato');
});
test('Senza listone ufficiale non si traduce niente e lo si dice',()=>{
  const c=contesto({listinoGlobaleInMemoria:null});
  assert.equal(c.righeRoseDaVoci([{squadra:'A',id:'1',costo:1}]),null);
  assert.match(c.toast[0],/listone ufficiale/);
});
test('Frammento #leghe=: andata e ritorno, anche con accenti; dati guasti riconosciuti',()=>{
  const c=contesto();
  const dati={v:1,lega:'fagioli-per-tutti',letto:1796700000000,mia:'SSC Dinomite',squadre:[{n:'SSC Dinomite',c:110,g:[['6482','30','Mandas'],['7012','1','Provstgaard']]},{n:'Società È',c:17,g:[['7625','20','Varela G.']]}]};
  const fr='#leghe='+encodeURIComponent(Buffer.from(JSON.stringify(dati),'utf8').toString('base64'));
  assert.deepEqual(JSON.parse(JSON.stringify(c.decodificaImportLeghe(fr))),dati);
  assert.equal(c.decodificaImportLeghe(''),null);assert.equal(c.decodificaImportLeghe('#altro=1'),null);
  assert.equal(c.decodificaImportLeghe('#leghe=%%%'),undefined);
  assert.equal(c.decodificaImportLeghe('#leghe='+Buffer.from('{"v":2}').toString('base64')),undefined,'versione sconosciuta');
  assert.equal(c.decodificaImportLeghe('#leghe='+Buffer.from('{"v":1,"lega":"x","squadre":[{"n":"A"}]}').toString('base64')),undefined,'squadra senza giocatori');
});
test('Anteprima: chi entra e chi esce dalla mia rosa; lega sconosciuta rifiutata',()=>{
  const c=contesto({leagues:[{id:'fagioli-per-tutti',name:'Fagioli Per Tutti'}],activeLeagueId:'fagioli-per-tutti',slugifyLeague:s=>String(s).toLowerCase().replace(/\s+/g,'-'),
    getMyTeamName:()=>'SSC Dinomite',players:{starters:[{name:'MANDAS'},{name:'KVERNADZE'}],bench:[{name:'---',isEmpty:true}]}});
  const dati={v:1,lega:'fagioli-per-tutti',squadre:[{n:'SSC Dinomite',c:110,g:[['6482','30','Mandas'],['7012','1','Provstgaard'],['5882','1','Mota']]}]};
  const a=c.anteprimaImportLeghe(dati);
  assert.equal(a.trovata,true);assert.deepEqual(Array.from(a.entrano),['PROVSTGAARD','MOTA']);assert.deepEqual(Array.from(a.escono),['KVERNADZE']);assert.equal(a.crediti,110);
  assert.equal(c.legaPerImportLeghe({lega:'fagioli-per-tutti'}).id,'fagioli-per-tutti');
  assert.equal(c.legaPerImportLeghe({lega:'altra-lega'}),null);
  assert.equal(c.importaDaLeghe({v:1,lega:'altra-lega',squadre:[]}),false);assert.match(c.toast[0],/non c'e la lega/);
});
test('Import: stessa strada del file, più crediti e ora di lettura',()=>{
  const chiamate=[];
  const c=contesto({leagues:[{id:'fagioli-per-tutti',name:'Fagioli Per Tutti'}],activeLeagueId:'premier-ticino-league',slugifyLeague:s=>s,switchToLeague(id){chiamate.push('lega:'+id);c.activeLeagueId=id;},
    elaboraRigheListino(rows,nome){chiamate.push('righe:'+rows.length+':'+nome);},saveListinoToStorage(){chiamate.push('salva');},scheduleCloudSync(){chiamate.push('sync');}});
  const g=[];for(let i=0;i<11;i++)g.push([String(i===0?6482:i===1?7012:5000+i),'1','G'+i]);
  const ok=c.importaDaLeghe({v:1,lega:'fagioli-per-tutti',letto:1796700000000,squadre:[{n:'SSC Dinomite',c:110,g},{n:'New Team',c:17,g:[['7625','20','Varela G.']]}]});
  assert.equal(ok,true);
  assert.equal(chiamate[0],'lega:fagioli-per-tutti','prima si passa alla lega giusta');
  assert.match(chiamate[1],/^righe:\d+:fagioli-per-tutti-rosters-leghe\.xlsx$/);
  assert.deepEqual(JSON.parse(JSON.stringify(c.listone.creditiSquadre)),{'SSC Dinomite':110,'New Team':17});
  assert.equal(c.listone.lettoDaLeghe,new Date(1796700000000).toISOString());
  assert.deepEqual(chiamate.slice(2),['salva','sync']);
});
test('CSV delle rose (solo codici): non viene piu rifiutato',()=>{
  const corpo=fn('elaboraRigheListino');
  assert.ok(corpo.includes('righeRoseDaVoci(voci)'));assert.ok(!corpo.includes('contiene solo codici numerici'));
  const c=contesto();
  assert.equal(c.sembraExportRoseCSV([['$','$','$'],['A','1','2'],['A','3','4'],['$','$','$'],['B','5','6'],['B','7','8'],['B','9','1'],['B','2','1'],['B','4','1'],['B','6','1'],['B','8','1'],['B','10','1']]),true);
});
test('Il lettore basta a se stesso: nessun riferimento all\'app, e su una pagina sbagliata avvisa e si ferma',async()=>{
  const src=fn('lettoreLeghe');const avvisi=[];
  const c={location:{pathname:'/login',hostname:'leghe.fantacalcio.it'},alert:m=>avvisi.push(m),setTimeout,document:{},window:{},history:{},console};
  vm.createContext(c);vm.runInContext(src,c);
  c.lettoreLeghe('https://fantaoracle.ch');await new Promise(r=>setTimeout(r,20));
  assert.equal(avvisi.length,1);assert.match(avvisi[0],/apri prima la tua lega/);
  c.location={pathname:'/fagioli-per-tutti/view/rosters',hostname:'esempio.it'};c.lettoreLeghe('x');await new Promise(r=>setTimeout(r,20));assert.equal(avvisi.length,2);
  // premuto fuori dalla pagina Rose (dashboard della competizione): porta alle Rose e si ferma
  c.location={pathname:'/fagioli-per-tutti/view/competition/551167/dashboard',hostname:'leghe.fantacalcio.it'};c.lettoreLeghe('x');await new Promise(r=>setTimeout(r,20));
  assert.equal(avvisi.length,3);assert.match(avvisi[2],/pagina Rose/);assert.equal(c.location.href,'/fagioli-per-tutti/view/rosters');
  // il segnalibro e codice valido e porta l'origine dell'app
  const c2={location:{origin:'https://fantaoracle.ch'},encodeURIComponent,JSON};vm.createContext(c2);vm.runInContext(src+'\n'+fn('segnalibroLettoreLeghe'),c2);
  const href=c2.segnalibroLettoreLeghe();assert.ok(href.startsWith('javascript:'));
  const codice=decodeURIComponent(href.slice('javascript:'.length));assert.doesNotThrow(()=>new vm.Script(codice));assert.ok(codice.endsWith('("https://fantaoracle.ch");'));
  // legge solo la pagina: nessuna chiamata di rete
  assert.ok(!/fetch\(|XMLHttpRequest|apileague/.test(src));
});
test('Pulsante "Aggiorna da Leghe": pagina Rose della lega giusta e eta delle rose',()=>{
  const c={listone:{source:'uploaded',legheAlias:'fagioli-per-tutti',lettoDaLeghe:'2026-12-08T10:49:50.000Z'},activeLeagueId:'altra',currentUser:{id:'u'},encodeURIComponent};
  vm.createContext(c);for(const n of ['urlRoseSuLeghe','etaRoseLega','rigaRoseLegaHtml'])vm.runInContext(fn(n),c);
  assert.equal(c.urlRoseSuLeghe(),'https://leghe.fantacalcio.it/fagioli-per-tutti/view/rosters');
  const t=new Date('2026-12-08T10:49:50.000Z').getTime();
  let e=c.etaRoseLega(t+3600e3);assert.equal(e.origine,'rose lette da Leghe Fantacalcio');assert.match(e.quando,/^oggi alle /);assert.equal(e.vecchie,false);
  e=c.etaRoseLega(t+86400e3);assert.match(e.quando,/^ieri alle /);
  e=c.etaRoseLega(t+4*86400e3);assert.equal(e.quando,'4 giorni fa');assert.equal(e.vecchie,true);
  assert.match(c.rigaRoseLegaHtml(),/Aggiorna da Leghe/);
  // senza lettura diretta: vale la data del file, e l'indirizzo ripiega sull'id della lega
  c.listone={source:'uploaded',uploadedDate:'2026-11-21T09:13:12.392Z'};
  assert.equal(c.etaRoseLega(new Date('2026-12-08T12:00:00Z').getTime()).origine,'rose dal file caricato');
  assert.equal(c.urlRoseSuLeghe(),'https://leghe.fantacalcio.it/altra/view/rosters');
  // listone ufficiale (nessun file di lega) o admin: niente riga
  c.listone={source:'cloud_admin'};assert.equal(c.etaRoseLega(),null);assert.equal(c.rigaRoseLegaHtml(),'');
  c.listone={source:'uploaded',uploadedDate:'2026-11-21T09:13:12.392Z'};c.currentUser={is_admin:true};assert.equal(c.rigaRoseLegaHtml(),'');
});
test('Giocatore fuori dalla Serie A: l\'asterisco di Leghe non entra nel nome',()=>{
  const c=contesto();
  assert.equal(c.nomePulitoLeghe('Piana *'),'Piana');assert.equal(c.nomePulitoLeghe('Paz N.'),'Paz N.');
  const righe=c.righeRoseDaVoci([{squadra:'SSC Dinomite',id:'2845',costo:0,nome:'Piana *'},{squadra:'SSC Dinomite',id:'6482',costo:30}]);
  assert.equal(righe[1][0],'PIANA');
});
test('Da telefono: "Aggiorna da Leghe" apre le Rose e al ritorno propone il file',()=>{
  const aperti=[],toast=[],creati=[];let tocco=true;
  const el=()=>({style:{},set innerHTML(v){this._h=v;},get innerHTML(){return this._h;},remove(){this.rimosso=true;},click(){this.cliccato=true;}});
  const nodi={};
  const c={window:null,listone:{legheAlias:'fagioli-per-tutti'},activeLeagueId:'x',encodeURIComponent,showToast:m=>toast.push(m),Date,
    document:{visibilityState:'visible',getElementById:id=>nodi[id]||null,createElement:()=>{const e=el();creati.push(e);return e;},body:{appendChild:e=>{nodi[e.id]=e;nodi.fileLegheNo=el();nodi.fileLegheSi=el();}},addEventListener(){}}};
  c.window={open:u=>aperti.push(u),matchMedia:q=>({matches:q.includes('coarse')?tocco:false})};
  vm.createContext(c);for(const n of ['urlRoseSuLeghe','suTelefono','apriRoseSuLeghe','proponiFileDopoLeghe'])vm.runInContext(fn(n),c);
  c.apriRoseSuLeghe();
  assert.equal(aperti[0],'https://leghe.fantacalcio.it/fagioli-per-tutti/view/rosters');assert.match(toast[0],/Esporta XLSX/);assert.ok(c.window._attesaFileLeghe>0);
  c.proponiFileDopoLeghe();
  assert.equal(creati.length,1,'compare il pannello');assert.match(creati[0].innerHTML,/SCEGLI IL FILE/);assert.equal(c.window._attesaFileLeghe,null);
  nodi.listinoUploadInput=el();nodi.fileLegheSi.onclick();assert.equal(nodi.listinoUploadInput.cliccato,true,'il pulsante apre la scelta del file');
  delete nodi.fileLegheSheet;c.proponiFileDopoLeghe();assert.equal(creati.length,1,'senza un\'attesa aperta non compare niente');
  // da computer: nessuna attesa, si parla del preferito
  tocco=false;c.apriRoseSuLeghe();assert.match(toast[1],/preferito/);assert.equal(c.window._attesaFileLeghe,null);
});

