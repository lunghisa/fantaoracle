const {test}=require('node:test');const assert=require('node:assert/strict');const vm=require('node:vm');const fs=require('node:fs');const html=fs.readFileSync('app.html','utf8');
const R=require('../assets/league-rules.js');
function fn(n){let i=html.indexOf('async function '+n+'(');if(i<0)i=html.indexOf('function '+n+'(');assert.ok(i>=0,n+' presente');return html.slice(i,html.indexOf('\n}',i)+2);}
const vicino=(a,b,tol,msg)=>assert.ok(Math.abs(a-b)<=tol,(msg||'')+' atteso '+b+' ± '+tol+', trovato '+a);
// 8/12/2026: fantavoto atteso accanto all'indice e totale dell'undici.
const ev=(o)=>Object.assign({vote:6,goals:0,penaltyGoals:0,assists:0,softAssists:0,goldAssists:0,goalsConceded:0,penaltiesSaved:0,penaltiesMissed:0,ownGoals:0,yellow:0,red:0,noVote:false,cleanSheet:false},o||{});
const rec=(team,o)=>({team,events:ev(o)});
// Campionato finto a 4 squadre: Forti segna molto e subisce poco, Deboli il contrario.
const ruoli={'p-forti':'P','p-deboli':'P','p-medi':'P','p-altri':'P','bomber':'A','gregario':'A','mediano':'C','terzino':'D','nuovo':'A'};
const squadraDi={'p-forti':'forti','p-deboli':'deboli','p-medi':'medi','p-altri':'altri','bomber':'forti','gregario':'deboli','mediano':'medi','terzino':'altri'};
const calendario={};const giorni=[];
for(let g=1;g<=12;g++){
  const pari=g%2===0;
  // Forti-Deboli e Medi-Altri, a campi invertiti una giornata si e una no
  calendario[g]={forti:{opp:'deboli',home:pari},deboli:{opp:'forti',home:!pari},medi:{opp:'altri',home:pari},altri:{opp:'medi',home:!pari}};
  giorni.push({giornata:g,votes:{
    'p-forti':rec('Forti',{vote:6.5,goalsConceded:0,cleanSheet:true}),
    'p-deboli':rec('Deboli',{vote:5.5,goalsConceded:3}),
    'p-medi':rec('Medi',{vote:6,goalsConceded:1}),
    'p-altri':rec('Altri',{vote:6,goalsConceded:1}),
    'bomber':rec('Forti',{vote:7,goals:g%2===0?2:1}),
    'gregario':rec('Deboli',{vote:5.5}),
    'mediano':rec('Medi',{vote:6,assists:g%3===0?1:0,yellow:g%4===0?1:0}),
    'terzino':rec('Altri',{vote:6}),
  }});
}
const norm=s=>String(s||'').toLowerCase();
const stat=(rules,fino)=>R.fantavotoStats(fino?giorni.filter(d=>d.giornata<=fino):giorni,(k)=>ruoli[k]||null,(g,t)=>(calendario[g]||{})[t]||null,rules,norm);

test('Fantavoto atteso: le statistiche contano voti, bonus con le regole della lega e gol delle squadre',()=>{
  const s=stat(R.premier);
  assert.equal(s.giornate,12);assert.equal(s.giocatori.bomber.n,12);vicino(s.giocatori.bomber.sv,84,1e-9);
  vicino(s.giocatori.bomber.sb,18*R.premier.goals.A,1e-9,'18 gol da attaccante');
  assert.equal(s.squadre.deboli.gc,36);assert.equal(s.squadre.forti.gf,36,'i gol subiti dai Deboli sono i gol fatti dai Forti');assert.equal(s.squadre.forti.gc,0);
  assert.equal(s.lega.n,48);assert.equal(s.lega.g,60);
  // Regole diverse, bonus diversi: in Premier il gol del centrocampista vale 3.5, l'assist 1
  const f=stat(R.fagioli);vicino(f.giocatori.mediano.sb,s.giocatori.mediano.sb,1e-9,'solo assist e gialli: uguale nelle due leghe');
  // chi non e nel listino non entra, e un record senza voto nemmeno
  const conSv=[{giornata:1,votes:{'bomber':{team:'Forti',events:ev({noVote:true,vote:null})},'sconosciuto':rec('Forti',{vote:9})}}];
  const v=R.fantavotoStats(conSv,(k)=>ruoli[k]||null,()=>null,R.premier,norm);assert.equal(v.giornate,0);assert.deepEqual(Object.keys(v.giocatori),[]);
});

test('Fantavoto atteso: il bomber vale piu del gregario, ma tirato verso la media del ruolo',()=>{
  const s=stat(R.premier);const p={opp:'altri',home:true};
  const b=R.expectedFantavoto(s,{key:'bomber',team:'forti',role:'A'},null,R.premier);
  const g=R.expectedFantavoto(s,{key:'gregario',team:'deboli',role:'A'},null,R.premier);
  assert.ok(b.atteso>g.atteso+1.5,'bomber '+b.atteso+' gregario '+g.atteso);
  // media vera del bomber: 7 + 1.5 gol x 3 = 11.5. La stima resta sotto: 12 partite non bastano a crederci del tutto
  assert.ok(b.atteso<11.5&&b.atteso>8,'tirato verso il ruolo: '+b.atteso);
  assert.ok(g.atteso>5.5,'e il gregario sopra la sua media di 5.5: '+g.atteso);
  vicino(b.voto+b.bonus,b.atteso,1e-9);assert.equal(b.presenze,12);assert.equal(b.contesto,false);
  // chi non ha mai giocato vale la media del ruolo
  const n=R.expectedFantavoto(s,{key:'nuovo',team:'medi',role:'A'},null,R.premier);
  const rr=s.ruoli.A;const M=R.FV_MODEL;const medio=(rr.sv+M.pesoPriori*M.priori.A.v)/(rr.n+M.pesoPriori)+(rr.sb+M.pesoPriori*M.priori.A.b)/(rr.n+M.pesoPriori);
  vicino(n.atteso,medio,1e-9);assert.equal(n.presenze,0);
  assert.equal(R.expectedFantavoto(s,{key:'bomber',team:'forti',role:'X'},p,R.premier),null);assert.equal(R.expectedFantavoto(null,{key:'bomber',team:'forti',role:'A'},p,R.premier),null);
});

test('Fantavoto atteso: l\'avversario sposta il bonus di chi attacca e il voto di chi difende',()=>{
  const s=stat(R.premier);
  const contro=(opp,home)=>R.expectedFantavoto(s,{key:'bomber',team:'forti',role:'A'},{opp,home},R.premier);
  assert.ok(contro('deboli',true).atteso>contro('medi',true).atteso,'contro chi subisce tanto vale di piu');
  // Nel campionato finto in casa si segna quanto fuori: il modello misura il vantaggio e qui non lo trova.
  vicino(contro('medi',true).atteso,contro('medi',false).atteso,1e-9,'nessun vantaggio casalingo nei dati, nessuno applicato');
  // Con poche partite (meno di 20) vale il valore di partenza: in casa si segna il 10% in piu.
  const pochi=stat(R.premier,4);const inizio=(home)=>R.expectedFantavoto(pochi,{key:'bomber',team:'forti',role:'A'},{opp:'medi',home},R.premier);
  assert.ok(inizio(true).atteso>inizio(false).atteso,'in casa piu che fuori');assert.ok(inizio(true).xGC<inizio(false).xGC);
  assert.ok(contro('deboli',true).xGF>contro('medi',true).xGF);
  const t=(opp)=>R.expectedFantavoto(s,{key:'terzino',team:'altri',role:'D'},{opp,home:true},R.premier);
  assert.ok(t('deboli').voto>t('forti').voto,'contro chi segna tanto il voto del difensore scende');
  // un bonus negativo (solo cartellini) non viene gonfiato dal contesto favorevole
  const soloGialli=[1,2,3,4,5,6].map(g=>({giornata:g,votes:{'terzino':rec('Altri',{vote:6,yellow:1}),'p-altri':rec('Altri',{vote:6,goalsConceded:1}),'p-medi':rec('Medi',{vote:6,goalsConceded:3})}}));
  const sg=R.fantavotoStats(soloGialli,(k)=>ruoli[k]||null,(g,tm)=>({altri:{opp:'medi',home:true},medi:{opp:'altri',home:false}})[tm]||null,R.premier,norm);
  const neg=R.expectedFantavoto(sg,{key:'terzino',team:'altri',role:'D'},{opp:'medi',home:true},R.premier);
  const negSenza=R.expectedFantavoto(sg,{key:'terzino',team:'altri',role:'D'},null,R.premier);
  assert.ok(neg.bonus<0);vicino(neg.bonus,negSenza.bonus,1e-9,'bonus negativo uguale con e senza contesto');
});

test('Fantavoto atteso: il portiere dipende dai gol subiti attesi, non dal suo voto medio',()=>{
  const s=stat(R.premier);
  const forte=R.expectedFantavoto(s,{key:'p-forti',team:'forti',role:'P'},{opp:'medi',home:true},R.premier);
  const debole=R.expectedFantavoto(s,{key:'p-deboli',team:'deboli',role:'P'},{opp:'medi',home:true},R.premier);
  assert.ok(forte.atteso>debole.atteso+0.8,'forte '+forte.atteso+' debole '+debole.atteso);
  assert.equal(forte.voto,debole.voto,'stessa base per tutti i portieri');
  vicino(forte.bonus,-forte.xGC+R.premier.cleanSheet*Math.exp(-forte.xGC),1e-9,'meno i gol attesi, piu la porta inviolata per la sua probabilita');
  // regola di Sacha: un portiere difficilmente supera il 6
  assert.ok(forte.atteso<6.6&&debole.atteso<5.5);
  const controForti=R.expectedFantavoto(s,{key:'p-medi',team:'medi',role:'P'},{opp:'forti',home:false},R.premier);
  const controDeboli=R.expectedFantavoto(s,{key:'p-medi',team:'medi',role:'P'},{opp:'deboli',home:true},R.premier);
  assert.ok(controDeboli.atteso>controForti.atteso+0.5);
});

test('Fantavoto atteso: con pochi dati si cade sui valori di partenza, senza numeri assurdi',()=>{
  const vuoto=R.fantavotoStats([],()=>null,()=>null,R.premier,norm);
  for(const role of ['P','D','C','A']){const x=R.expectedFantavoto(vuoto,{key:'x',team:'y',role},{opp:'z',home:true},R.premier);assert.ok(x.atteso>4.5&&x.atteso<7.2,role+' '+x.atteso);}
  const p=R.expectedFantavoto(vuoto,{key:'x',team:'y',role:'P'},null,R.premier);vicino(p.atteso,6.1-1.3+Math.exp(-1.3),1e-9);
  // una sola giornata pazza non sposta quasi niente
  const una=R.fantavotoStats([{giornata:1,votes:{'bomber':rec('Forti',{vote:8,goals:3})}}],(k)=>ruoli[k]||null,()=>null,R.premier,norm);
  const b=R.expectedFantavoto(una,{key:'bomber',team:'forti',role:'A'},null,R.premier);assert.ok(b.atteso<8.6,'tripletta alla prima: '+b.atteso+' non 17');
});

test('Totale atteso: somma, modificatore, forchetta e fasce gol coerenti',()=>{
  const undici=(d,c,a,v)=>[{role:'P',atteso:5.2},...Array(d).fill({role:'D',atteso:v||6}),...Array(c).fill({role:'C',atteso:(v||6)+0.4}),...Array(a).fill({role:'A',atteso:(v||6)+0.8})];
  const t=R.expectedTotal(undici(4,3,3),1.5,R.premier);
  vicino(t.totale,5.2+24+19.2+20.4+1.5,1e-9);assert.equal(t.giocatori,11);assert.equal(t.modificatore,1.5);
  vicino(t.sd,1.09*Math.sqrt(4+4*1.69+3*2.89+3*5.29),1e-9);
  vicino(t.alto-t.totale,t.totale-t.basso,1e-9);vicino(t.alto-t.totale,1.2816*t.sd,1e-9);
  assert.deepEqual(t.fasce.map(f=>f.soglia),[66,72,78,84]);
  for(let i=1;i<t.fasce.length;i++)assert.ok(t.fasce[i].p<t.fasce[i-1].p,'ogni gol in piu e meno probabile');
  const alla=R.expectedTotal(undici(4,3,3).map(v=>v.role==='P'?{role:'P',atteso:66-(24+19.2+20.4)}:v),0,R.premier);vicino(alla.totale,66,1e-9);vicino(alla.fasce[0].p,0.5,0.001,'esattamente sulla soglia: una volta su due');
  // piu attaccanti, piu incertezza
  assert.ok(R.expectedTotal(undici(3,4,3),0,R.premier).sd>R.expectedTotal(undici(5,4,1),0,R.premier).sd);
  // slot vuoti: semplicemente non contano, e si sa quanti sono
  const dieci=R.expectedTotal(undici(4,3,3).slice(0,10).concat([null,{role:'A',atteso:NaN}]),0,R.premier);assert.equal(dieci.giocatori,10);
  assert.equal(R.expectedTotal([],0,R.premier),null);assert.equal(R.expectedTotal(undici(4,3,3),0,null),null);
  // regole classiche per le leghe non verificate
  assert.equal(R.classiche.firstGoal,66);assert.equal(R.score(ev({vote:6,goals:1}),'D',R.classiche),9);assert.equal(R.resolve('Lega sconosciuta',null),null);
});

// ---------- lato app ----------
function appTotale(extra){
  const c=Object.assign({FantaLeagueRules:R,activeLeagueRules:()=>R.premier,leagueExpectedVote:p=>p.vb||6,isFinite},extra||{});
  vm.createContext(c);vm.runInContext([fn('regoleFantavoto'),fn('totaleAttesoDi'),fn('fasceGolTesto'),fn('totaleAttesoHtml')].join('\n'),c);return c;
}
const gioc=(name,role,fv,extra)=>Object.assign({name,role,_oracleInfo:{fv:fv==null?null:{atteso:fv,voto:6,bonus:fv-6},pVoto:1}},extra||{});
const campo433=()=>[gioc('P1','P',5.2),gioc('D1','D',6),gioc('D2','D',6),gioc('D3','D',6),gioc('D4','D',6),gioc('C1','C',6.4),gioc('C2','C',6.4),gioc('C3','C',6.4),gioc('A1','A',6.8),gioc('A2','A',6.8),gioc('A3','A',6.8)];

test('Totale dell\'undici in campo: segue i giocatori scelti e mette il modificatore della lega',()=>{
  const c=appTotale();const campo=campo433();
  const t=c.totaleAttesoDi(campo,[]);
  const mod=R.expectedDefense(R.defense(campo,R.premier,()=>6),4,R.premier);
  vicino(t.totale,5.2+24+19.2+20.4+mod,1e-9);assert.equal(t.regoleNote,true);assert.equal(t.mancanti,0);assert.equal(t.incerti,0);
  // cambio un attaccante con uno piu forte: il totale sale di quanto vale lo scambio
  const campo2=campo433();campo2[10]=gioc('Bomber','A',8.3);vicino(c.totaleAttesoDi(campo2,[]).totale-t.totale,1.5,1e-9);
  // con tre difensori il modificatore sparisce
  const campo343=campo433();campo343[4]=gioc('C4','C',6.4);const t3=c.totaleAttesoDi(campo343,[]);assert.equal(t3.modificatore,0);
  // slot vuoti e giocatori senza stima
  const dieci=campo433();dieci[10]={name:'---',role:'A',isEmpty:true};assert.equal(c.totaleAttesoDi(dieci,[]).mancanti,1);
  const senza=campo433();senza[3]=gioc('D3','D',null);assert.equal(c.totaleAttesoDi(senza,[]),null,'se manca una stima non si inventa il totale');
  assert.equal(c.totaleAttesoDi([],[]),null);
});

test('Totale dell\'undici: chi e in dubbio pesa per la sua probabilita, col primo cambio di ruolo',()=>{
  const c=appTotale();const base=c.totaleAttesoDi(campo433(),[]).totale;
  const campo=campo433();campo[8]=gioc('A1','A',6.8);campo[8]._oracleInfo.pVoto=0.4;
  // senza cambio in panchina: il 60% delle volte si gioca in dieci
  const solo=c.totaleAttesoDi(campo,[gioc('Dx','D',6)]);vicino(solo.totale,base-0.6*6.8,1e-9);assert.equal(solo.incerti,1);
  // con un attaccante sano in panchina entra lui
  const conCambio=c.totaleAttesoDi(campo,[gioc('Ax','A',6.1)]);vicino(conCambio.totale,base-0.6*6.8+0.6*6.1,1e-9);
  // un cambio a sua volta improbabile non conta, e uno stesso cambio non copre due titolari
  const cambioFermo=gioc('Ay','A',6.1);cambioFermo._oracleInfo.pVoto=0.2;vicino(c.totaleAttesoDi(campo,[cambioFermo]).totale,solo.totale,1e-9);
  const due=campo433();due[8]._oracleInfo.pVoto=0.4;due[9]._oracleInfo.pVoto=0.4;
  vicino(c.totaleAttesoDi(due,[gioc('Ax','A',6.1)]).totale,base-2*0.6*6.8+0.6*6.1,1e-9);
  // sopra il 90% non si tocca niente
  const quasi=campo433();quasi[8]._oracleInfo.pVoto=0.92;vicino(c.totaleAttesoDi(quasi,[]).totale,base,1e-9);
});

test('Totale dell\'undici: lega senza regolamento verificato usa le regole classiche e lo dice',()=>{
  const c=appTotale({activeLeagueRules:()=>null});const t=c.totaleAttesoDi(campo433(),[]);
  assert.equal(t.regoleNote,false);assert.equal(t.modificatore,0);
  const h=c.totaleAttesoHtml(t);assert.match(h,/regole classiche/);assert.match(h,/TOTALE ATTESO/);assert.match(h,/probabile tra \d+ e \d+/);assert.match(h,/1 gol \d+% · 2 gol \d+% · 3 gol \d+%/);
  const p=appTotale();const hp=p.totaleAttesoHtml(p.totaleAttesoDi(campo433(),[]));assert.match(hp,/della tua lega/);assert.match(hp,/modificatore difesa atteso \+\d\.\d compreso/);assert.match(hp,/otto volte su dieci/);
});

test('Fantavoto atteso: non entra nella scelta dell\'undici e compare accanto all\'indice',()=>{
  const best=fn('oracleBestFormation');assert.ok(!best.includes('.fv'),'la scelta resta sull\'indice');
  const motore=fn('runOracleEngine');assert.ok(motore.indexOf('calcolaFantavotiAttesi(all)')>motore.indexOf('p._oracleInfo = r;'));assert.ok(motore.indexOf('calcolaFantavotiAttesi(all)')<motore.indexOf('alignOracleFormation();'));
  assert.ok(!fn('oraclePredictPlayer').includes('expectedFantavoto'),'l\'indice non lo usa');
  assert.ok(fn('calcolaFantavotiAttesi').includes('stats.giornate >= 3'));
  assert.ok(fn('renderLists').includes('fv ${p._oracleInfo.fv.atteso.toFixed(1)}'));assert.ok(fn('renderOraclePicks').includes('Fantavoto atteso'));
  assert.ok(fn('renderField').includes('class="token-fv"')&&fn('renderField').includes("currentMode === 'oracle' && p._oracleInfo && p._oracleInfo.fv"),'sotto il nome sul campo, solo in modalita Oracle');
  assert.ok(html.includes('<div id="totaleAtteso"'));assert.ok(fn('renderField').includes('renderTotaleAtteso()'));assert.ok(fn('renderOracleModulo').includes('totaleConsigliatoHtml(best)'));
});

test('Misura del martedi: fantavoto atteso contro vero, giornata per giornata e coi soli voti precedenti',()=>{
  const c={FantaLeagueRules:R,rosterNormalizeName:s=>String(s).toLowerCase(),normTeamName:norm,escapeHtml:s=>String(s),
    calendario:{giornate:Object.keys(calendario).map(g=>({num:String(g),matches:[calendario[g].forti.home?{home:'Forti',away:'Deboli'}:{home:'Deboli',away:'Forti'},calendario[g].medi.home?{home:'Medi',away:'Altri'}:{home:'Altri',away:'Medi'}]}))}};
  vm.createContext(c);vm.runInContext(fn('misuraFantavotoAtteso')+'\n'+fn('misuraFantavotoAttesoHtml'),c);
  // listino: 60 giocatori finti per superare la soglia dei 50 casi a giornata
  const listino=[];const tanti=giorni.map(d=>({giornata:d.giornata,votes:Object.assign({},d.votes)}));
  Object.keys(ruoli).forEach(k=>{if(squadraDi[k])listino.push({name:k,team:squadraDi[k],role:ruoli[k]});});
  for(let i=0;i<56;i++){const nome='comparsa'+i,squadra=['Forti','Deboli','Medi','Altri'][i%4];listino.push({name:nome,team:squadra,role:['D','C','A'][i%3]});tanti.forEach(d=>{d.votes[nome]=rec(squadra,{vote:6+((i+d.giornata)%3)*0.5});});}
  const righe=c.misuraFantavotoAtteso(tanti,listino,R.premier);
  assert.equal(righe.length,9,'dalla quarta giornata in poi: le prime tre fanno da base');assert.equal(righe[0].g,4);assert.equal(righe[0].n,64);
  righe.forEach(r=>{assert.ok(r.mae>0&&r.mae<1.5);assert.ok(Math.abs(r.scarto)<0.6,'G'+r.g+' scarto '+r.scarto);assert.equal(r.perRuolo.P.n,4);assert.ok(r.maeMediaRuolo>0);});
  // nessuno sguardo al futuro: la riga della G4 non cambia se cambio i voti dalla G5 in poi
  const truccati=tanti.map(d=>d.giornata>=5?{giornata:d.giornata,votes:Object.fromEntries(Object.entries(d.votes).map(([k,v])=>[k,rec(v.team,{vote:9})]))}:d);
  assert.equal(JSON.stringify(c.misuraFantavotoAtteso(truccati,listino,R.premier)[0]),JSON.stringify(righe[0]));
  const h=c.misuraFantavotoAttesoHtml(righe,'Premier Ticino League');assert.match(h,/Fantavoto atteso contro fantavoto vero/);assert.match(h,/G12/);assert.ok(!h.includes('G4<'),'solo le ultime otto');
  assert.equal(c.misuraFantavotoAttesoHtml([], 'x'),'');
  assert.ok(fn('misuraOracleRetro').includes('misuraFantavotoAtteso(giornate, giocatoriFv, FantaLeagueRules.premier)'));
});
