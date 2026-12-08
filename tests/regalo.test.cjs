const {test}=require('node:test');const assert=require('node:assert/strict');const vm=require('node:vm');const fs=require('node:fs');const html=fs.readFileSync('app.html','utf8');
function fn(n){let i=html.indexOf('async function '+n+'(');if(i<0)i=html.indexOf('function '+n+'(');assert.ok(i>=0,n+' presente');return html.slice(i,html.indexOf('\n}',i)+2);}
function riga(inizio){const i=html.indexOf(inizio);assert.ok(i>=0,inizio+' presente');return html.slice(i,html.indexOf('\n',i)+1);}
const GIORNO=86400000;

// ---------- lato app ----------
function app(utente,adesso){
  const c={currentUser:utente,TRIAL_DAYS:30,TRIAL_LOCAL_KEY:'k',localStorage:{getItem:()=>null},Date:class extends Date{static now(){return adesso;}}};
  vm.createContext(c);
  vm.runInContext(['scadenzaRegalo','dataRegaloLeggibile','codiceRegaloPulito','codiceRegaloDaFrammento','getTrialState','messaggioRegalo','linkRegalaHtml'].map(fn).join('\n')
    +'\n'+riga('const REGALO_LINK =')+riga('const REGALO_PREZZO =')+riga('const REGALO_POSTI_LEGA =')+'\nthis.REGALO_LINK=REGALO_LINK;this.REGALO_PREZZO=REGALO_PREZZO;',c);
  return c;
}
const il=(s)=>new Date(s).getTime();

test('Regalo: la scadenza si legge solo dalla forma esatta gift:AAAA-MM-GG',()=>{
  const c=app(null,il('2026-12-20'));
  assert.equal(c.scadenzaRegalo('gift:2027-06-30').toISOString(),'2027-06-30T23:59:59.000Z');
  for(const no of ['season','month',null,undefined,'','gift','gift:','gift:2027-6-30','gift:2027-06-30x','GIFT:2027-06-30','gift:2027-13-45'])assert.equal(c.scadenzaRegalo(no),null,String(no));
});

test('Regalo: il codice si pulisce dal copia-incolla e si rifiuta se non ha la forma giusta',()=>{
  const c=app(null,il('2026-12-20'));
  assert.equal(c.codiceRegaloPulito('  FO-ABCD1234-EF56 \n'),'FO-ABCD1234-EF56');
  assert.equal(c.codiceRegaloPulito('FO ABCD 1234'),'FOABCD1234');
  for(const no of ['','corto','con"virgolette12345','<script>alert(1)</script>','x'.repeat(101),null])assert.equal(c.codiceRegaloPulito(no),'',String(no));
  assert.equal(c.codiceRegaloDaFrammento('#regalo=FO-ABCD1234-EF56'),'FO-ABCD1234-EF56');
  assert.equal(c.codiceRegaloDaFrammento('#altro=1&regalo=FO-ABCD1234-EF56&x=2'),'FO-ABCD1234-EF56');
  assert.equal(c.codiceRegaloDaFrammento('#leghe=abc'),null,'nessun regalo nel link');
  assert.equal(c.codiceRegaloDaFrammento(''),null);
  assert.equal(c.codiceRegaloDaFrammento('#regalo=%3Cb%3E'),'','c\'e ma non si legge');
});

test('Regalo: accesso pieno fino alla data, poi si torna allo stato di chi non ha un piano',()=>{
  const provaVecchia='2026-09-01T10:00:00Z';
  let st=app({plan:'year',plan_period:'gift:2027-06-30',trial_started_at:provaVecchia},il('2027-03-01')).getTrialState();
  assert.equal(st.plan,'year');assert.equal(st.expired,false);assert.equal(st.regaloFino.toISOString(),'2027-06-30T23:59:59.000Z');
  // l'ultimo giorno vale ancora per intero
  st=app({plan:'year',plan_period:'gift:2027-06-30',trial_started_at:provaVecchia},il('2027-06-30T22:00:00Z')).getTrialState();
  assert.equal(st.plan,'year');assert.equal(st.expired,false);
  st=app({plan:'year',plan_period:'gift:2027-06-30',trial_started_at:provaVecchia},il('2027-07-01T00:00:01Z')).getTrialState();
  assert.equal(st.plan,'free');assert.equal(st.expired,true,'la prova era finita da mesi: Oracle torna in pausa');assert.ok(st.regaloScaduto);
  // regalo finito e prova mai partita: la prova resta da usare
  st=app({plan:'year',plan_period:'gift:2027-06-30'},il('2027-08-01')).getTrialState();
  assert.equal(st.plan,'free');assert.equal(st.started,false);assert.equal(st.expired,false);
});

test('Regalo: chi paga non ha scadenze lato app, e l\'admin resta admin',()=>{
  let st=app({plan:'year',plan_period:'season'},il('2030-01-01')).getTrialState();
  assert.equal(st.plan,'year');assert.equal(st.expired,false);assert.equal(st.regaloFino,undefined);
  st=app({plan:'year',plan_period:null},il('2030-01-01')).getTrialState();assert.equal(st.plan,'year');
  st=app({is_admin:true,plan:'year',plan_period:'gift:2020-01-01'},il('2030-01-01')).getTrialState();assert.equal(st.plan,'admin');
  // chi era in regalo e poi si abbona: il webhook rimette 'season' e la data sparisce
  st=app({plan:'year',plan_period:'season',trial_started_at:'2026-09-01T10:00:00Z'},il('2027-09-01')).getTrialState();assert.equal(st.expired,false);
  // utente senza piano: tutto come prima
  st=app({plan:'free',trial_started_at:new Date(il('2026-12-20')-5*GIORNO).toISOString()},il('2026-12-20')).getTrialState();
  assert.equal(st.plan,'free');assert.equal(st.expired,false);assert.equal(st.daysLeft,25);assert.equal(st.regaloScaduto,null);
});

test('Regalo: i bottoni per regalare non compaiono finche i link Polar sono vuoti',()=>{
  const c=app(null,il('2026-12-20'));
  assert.equal(c.linkRegalaHtml(),'');
  c.REGALO_LINK.singolo='https://buy.polar.sh/polar_cl_prova';
  const h=c.linkRegalaHtml();assert.match(h,/Per un amico · 4\.99 €/);assert.match(h,/href="https:\/\/buy\.polar\.sh\/polar_cl_prova"/);assert.doesNotMatch(h,/tutta la lega/);
  c.REGALO_LINK.lega='https://buy.polar.sh/polar_cl_lega';assert.match(c.linkRegalaHtml(),/Per tutta la lega, 10 posti/);
  // nel sorgente restano vuoti: metterli e una decisione di Sacha
  assert.match(riga('const REGALO_LINK ='),/singolo: '', lega: ''/);
});

test('Regalo: ogni risposta del server ha il suo messaggio, e nessuna promette cio che non e successo',()=>{
  const c=app(null,il('2026-12-20'));
  assert.match(c.messaggioRegalo({ok:true,plan_period:'gift:2027-06-30'}),/attivato.*30 giugno 2027/);
  assert.match(c.messaggioRegalo({error:'codice_non_valido'}),/non riconosciuto/);
  assert.match(c.messaggioRegalo({error:'codice_esaurito'}),/già stato usato/);
  assert.match(c.messaggioRegalo({error:'gia_abbonato'}),/passalo a un amico/);
  assert.match(c.messaggioRegalo({error:'gia_attivo',until:'2027-06-30'}),/fino al 30 giugno 2027/);
  for(const e of ['servizio_non_raggiungibile','non_configurato','errore',undefined])assert.match(c.messaggioRegalo({error:e}),/il codice resta valido/);
  for(const e of ['codice_non_valido','codice_esaurito','gia_abbonato','gia_attivo','errore'])assert.doesNotMatch(c.messaggioRegalo({error:e}),/attivato/);
});

test('Regalo: la casella c\'e nel riquadro abbonamento e nel blocco di fine prova, e l\'app la collega all\'ingresso',()=>{
  assert.ok(fn('renderPlanBanner').includes('boxRegaloHtml() + linkRegalaHtml()'));
  assert.ok(html.includes('<div id="trialGateRegalo"'));assert.ok(fn('openTrialGate').includes('boxRegaloHtml()'));
  assert.ok(html.includes('try { proponiRegaloInAttesa(); }'));
  const r=fn('riscattaCodiceRegalo');
  assert.ok(r.includes("fetch('/api/gift-redeem'")&&r.includes("Authorization: 'Bearer ' + currentSession.access_token"),'identita dal token, come nel pagamento');
  assert.ok(!r.includes('user_id')&&!r.includes('currentUser.id'),'il browser non dice mai per chi e il regalo');
});

// ---------- lato server ----------
const UID='11111111-1111-4111-8111-111111111111';const ORG='org-prod';const ORG_S='org-sand';const BEN='ben-regalo';
const CODICE='FO-ABCDEF12-3456-7890';
function server(risposte,env,adesso){
  const chiamate=[];const log=[];let code,body;
  const c={process:{env:Object.assign({SUPABASE_URL:'https://db.example',SUPABASE_ANON_KEY:'pub',SUPABASE_SERVICE_ROLE_KEY:'segretissima',POLAR_ORGANIZATION_ID:ORG,POLAR_GIFT_BENEFIT_IDS:BEN+', altro-ben'},env||{})},
    console:{log(){},warn(...a){log.push(a.join(' '))},error(...a){log.push(a.join(' '))}},AbortSignal:{timeout:()=>undefined},JSON,
    Date:class extends Date{static now(){return adesso||il('2026-12-20');}},
    fetch:async(url,options)=>{chiamate.push({url,options:options||{},corpo:options&&options.body?JSON.parse(options.body):null});const r=risposte.shift();assert.ok(r,'chiamata non prevista: '+url);if(r.rete)throw new Error('rete giu');
      return {ok:r.status>=200&&r.status<300,status:r.status,json:async()=>r.body};}};
  vm.createContext(c);
  vm.runInContext(fs.readFileSync('api/gift-redeem.js','utf8').replace('export default async function handler','async function handler'),c);
  const res={status(n){code=n;return this},json(x){body=x;return this},end(){return this}};
  return {run:async(req)=>{await c.handler(Object.assign({method:'POST',headers:{authorization:'Bearer tok'},body:{code:CODICE}},req||{}),res);return {code,body,chiamate,log,avanzate:risposte.length};}};
}
const utente={status:200,body:{id:UID,email:'a@b.c'}};
const profilo=(p)=>({status:200,body:[Object.assign({is_admin:false,plan:'free',plan_period:null},p||{})]});
const chiave=(p)=>({status:200,body:Object.assign({id:'lk-1',benefit_id:BEN,status:'granted',limit_activations:1,usage:0},p||{})});
const attiva={status:200,body:{id:'att-1',license_key_id:'lk-1'}};
const ok200=(b)=>({status:200,body:b});

test('Server regalo: giro completo, e l\'identita viene dal token',async()=>{
  const r=await server([utente,profilo(),chiave(),attiva,ok200([]),{status:201,body:[{id:'riga-1'}]},ok200([{id:UID}])]).run({body:{code:' '+CODICE+' ',user_id:'un-altro'}});
  assert.equal(r.code,200);assert.equal(JSON.stringify(r.body),JSON.stringify({ok:true,until:'2027-06-30',plan_period:'gift:2027-06-30'}));assert.equal(r.avanzate,0);
  const [u,p,v,a,chiudi,ins,prof]=r.chiamate;
  assert.equal(u.url,'https://db.example/auth/v1/user');assert.equal(u.options.headers.Authorization,'Bearer tok');
  assert.ok(p.url.includes('profiles?id=eq.'+UID));
  assert.equal(v.url,'https://api.polar.sh/v1/customer-portal/license-keys/validate');assert.deepEqual(v.corpo,{key:CODICE,organization_id:ORG});
  assert.equal(a.url,'https://api.polar.sh/v1/customer-portal/license-keys/activate');assert.equal(a.corpo.label,'fantaoracle:'+UID);
  assert.ok(chiudi.url.includes('subscriptions?user_id=eq.'+UID+'&status=eq.active'));
  assert.equal(ins.corpo.user_id,UID);assert.equal(ins.corpo.provider,'gift');assert.equal(ins.corpo.provider_ref,'gift:lk-1:att-1');assert.equal(ins.corpo.price,0);assert.equal(ins.corpo.period,'season');assert.equal(ins.corpo.ends_at,'2027-06-30T23:59:59.000Z');
  assert.deepEqual(prof.corpo,{plan:'year',plan_tier:'base',plan_period:'gift:2027-06-30'});assert.ok(prof.url.endsWith('profiles?id=eq.'+UID));
  assert.ok(!JSON.stringify(r.body).includes('segretissima'));
});

test('Server regalo: senza token, con token falso o con un codice malformato non si chiama Polar',async()=>{
  let r=await server([]).run({headers:{}});assert.equal(r.code,401);assert.equal(r.chiamate.length,0);
  r=await server([{status:401,body:{}}]).run();assert.equal(r.code,401);assert.equal(r.chiamate.length,1);
  for(const body of [{},{code:'corto'},{code:'ha"virgolette-12345'},'non json',{code:12345678}]){r=await server([]).run({body});assert.equal(r.code,400,JSON.stringify(body));assert.equal(r.chiamate.length,0);}
  r=await server([]).run({method:'GET'});assert.equal(r.code,405);
});

test('Server regalo: chi ha gia accesso non consuma un posto',async()=>{
  let r=await server([utente,profilo({plan:'year',plan_period:'season'})]).run();assert.equal(r.code,409);assert.equal(r.body.error,'gia_abbonato');assert.equal(r.chiamate.length,2);
  r=await server([utente,profilo({plan:'year',plan_period:'gift:2027-06-30'})]).run();assert.equal(r.code,409);assert.equal(JSON.stringify(r.body),JSON.stringify({error:'gia_attivo',until:'2027-06-30'}));assert.equal(r.chiamate.length,2);
  // regalo di una stagione passata: se ne puo riscattare uno nuovo
  r=await server([utente,profilo({plan:'year',plan_period:'gift:2026-06-30'}),chiave(),attiva,ok200([]),{status:201,body:[{id:'riga-1'}]},ok200([{id:UID}])]).run();assert.equal(r.code,200);
});

test('Server regalo: codice sconosciuto, di un altro prodotto, esaurito o senza limite',async()=>{
  let r=await server([utente,profilo(),{status:404,body:{}}]).run();assert.equal(r.code,404);assert.equal(r.body.error,'codice_non_valido');assert.equal(r.chiamate.length,3);
  r=await server([utente,profilo(),chiave({benefit_id:'ben-di-altro'})]).run();assert.equal(r.code,404);assert.equal(r.chiamate.length,3,'mai attivato');
  r=await server([utente,profilo(),chiave(),{status:403,body:{}}]).run();assert.equal(r.code,409);assert.equal(r.body.error,'codice_esaurito');assert.equal(r.chiamate.length,4,'niente scritture');
  r=await server([utente,profilo(),chiave({limit_activations:null})]).run();assert.equal(r.code,500);assert.equal(r.body.error,'non_configurato');assert.equal(r.chiamate.length,3,'un codice senza limite non si attiva');
  r=await server([utente,profilo(),{status:503,body:{}}]).run();assert.equal(r.code,502,'Polar giu non e "codice sbagliato"');
  r=await server([utente,profilo(),{rete:true}]).run();assert.equal(r.code,502);
});

test('Server regalo: se la scrittura fallisce il posto viene restituito',async()=>{
  // fallisce il registro
  let r=await server([utente,profilo(),chiave(),attiva,ok200([]),{status:500,body:{}},{status:204,body:null}]).run();
  assert.equal(r.code,502);let ultima=r.chiamate[r.chiamate.length-1];
  assert.equal(ultima.url,'https://api.polar.sh/v1/customer-portal/license-keys/deactivate');assert.deepEqual(ultima.corpo,{key:CODICE,organization_id:ORG,activation_id:'att-1'});
  // fallisce il profilo: la riga appena scritta viene chiusa, poi si restituisce
  r=await server([utente,profilo(),chiave(),attiva,ok200([]),{status:201,body:[{id:'riga-1'}]},ok200([]),ok200([]),{status:204,body:null}]).run();
  assert.equal(r.code,502);assert.equal(r.avanzate,0);
  const chiusura=r.chiamate[r.chiamate.length-2];assert.ok(chiusura.url.endsWith('subscriptions?id=eq.riga-1'));assert.deepEqual(chiusura.corpo,{status:'expired'});
  assert.ok(r.chiamate[r.chiamate.length-1].url.endsWith('/deactivate'));
  // se nemmeno la restituzione riesce, resta scritto nei log con attivazione e utente
  r=await server([utente,profilo(),chiave(),attiva,ok200([]),{status:500,body:{}},{status:500,body:{}}]).run();
  assert.equal(r.code,502);assert.ok(r.log.some(l=>l.includes('POSTO NON RESTITUITO')&&l.includes('att-1')&&l.includes(UID)));
});

test('Server regalo: i codici di prova valgono solo per l\'admin',async()=>{
  const env={POLAR_SANDBOX_ORGANIZATION_ID:ORG_S};
  // utente normale: si guarda solo la produzione
  let r=await server([utente,profilo(),{status:404,body:{}}],env).run();assert.equal(r.code,404);assert.equal(r.chiamate.length,3);
  // admin: produzione dice di no, la sandbox dice di si
  r=await server([utente,profilo({is_admin:true}),{status:404,body:{}},chiave(),attiva,ok200([]),{status:201,body:[{id:'riga-1'}]},ok200([{id:UID}])],env).run();
  assert.equal(r.code,200);
  assert.equal(r.chiamate[3].url,'https://sandbox-api.polar.sh/v1/customer-portal/license-keys/validate');assert.equal(r.chiamate[3].corpo.organization_id,ORG_S);
  assert.ok(r.chiamate[4].url.startsWith('https://sandbox-api.polar.sh/'));assert.equal(r.chiamate[6].corpo.provider,'gift-sandbox');
});

test('Server regalo: configurazione mancante o stagione finita fermano tutto prima di cominciare',async()=>{
  let r=await server([],{POLAR_ORGANIZATION_ID:''}).run();assert.equal(r.code,500);assert.equal(r.chiamate.length,0);
  r=await server([],{POLAR_GIFT_BENEFIT_IDS:' , '}).run();assert.equal(r.code,500);assert.equal(r.chiamate.length,0);
  r=await server([],{},il('2027-07-02')).run();assert.equal(r.code,500,'dopo il 30 giugno non si regala una stagione finita');
  r=await server([utente,profilo(),chiave(),attiva,ok200([]),{status:201,body:[{id:'riga-1'}]},ok200([{id:UID}])],{GIFT_ACCESS_UNTIL:'2028-06-30'},il('2027-09-01')).run();
  assert.equal(r.code,200);assert.equal(r.body.plan_period,'gift:2028-06-30');
});

test('Server regalo: il pagamento ordinario non e stato toccato',()=>{
  const w=fs.readFileSync('api/polar-webhook.js','utf8');
  assert.ok(w.includes("plan: 'year', plan_tier: 'base', plan_period: 'season'"),'chi si abbona dopo un regalo torna a season e perde la scadenza');
  assert.ok(!w.includes('gift'));
});

// ---------- codice in attesa: deve sopravvivere alla conferma via mail ----------
function memoria(){const m=new Map();return{getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>{m.set(k,String(v));},removeItem:k=>{m.delete(k);},_m:m};}
function attesa(locale,scheda,adesso){
  const c={localStorage:locale,sessionStorage:scheda,Date:class extends Date{static now(){return adesso;}},JSON,Number,String};
  vm.createContext(c);
  vm.runInContext(['codiceRegaloPulito','mettiDaParteRegalo','dimenticaRegalo','regaloInAttesa'].map(fn).join('\n')+'\n'+riga('const REGALO_KEY =')+riga('const REGALO_ATTESA_GIORNI ='),c);
  return c;
}

test('Regalo in attesa: il codice si ritrova in una scheda nuova dello stesso browser',()=>{
  const browser=memoria();const t0=il('2026-12-09T10:00:00Z');
  attesa(browser,memoria(),t0).mettiDaParteRegalo(' FO-ABCD1234-EF56 ');
  // la mail di conferma apre un'altra scheda: memoria di scheda vuota
  assert.equal(attesa(browser,memoria(),t0+10*60000).regaloInAttesa(),'FO-ABCD1234-EF56');
  assert.equal(attesa(browser,memoria(),t0+6*GIORNO).regaloInAttesa(),'FO-ABCD1234-EF56','ancora buono al sesto giorno');
});

test('Regalo in attesa: dopo sette giorni viene dimenticato',()=>{
  const browser=memoria();const t0=il('2026-12-09T10:00:00Z');
  attesa(browser,memoria(),t0).mettiDaParteRegalo('FO-ABCD1234-EF56');
  assert.equal(attesa(browser,memoria(),t0+8*GIORNO).regaloInAttesa(),'');
  assert.equal(browser._m.size,0,'la voce scaduta viene tolta');
});

test('Regalo in attesa: una voce rovinata o con data nel futuro non vale e viene tolta',()=>{
  const t0=il('2026-12-09T10:00:00Z');
  for(const rotto of ['non json','{"c":"<script>","t":'+t0+'}','{"c":"FO-ABCD1234-EF56"}','{"c":"FO-ABCD1234-EF56","t":'+(t0+GIORNO)+'}','null','[]']){
    const browser=memoria();browser.setItem('fantaoracle_regalo_v1',rotto);
    assert.equal(attesa(browser,memoria(),t0).regaloInAttesa(),'',rotto);
    assert.equal(browser._m.size,0,rotto);
  }
});

test('Regalo in attesa: se il browser rifiuta la memoria resta quella di scheda',()=>{
  const chiuso={getItem(){throw new Error('no');},setItem(){throw new Error('no');},removeItem(){throw new Error('no');}};
  const scheda=memoria();const c=attesa(chiuso,scheda,il('2026-12-09'));
  c.mettiDaParteRegalo('FO-ABCD1234-EF56');
  assert.equal(c.regaloInAttesa(),'FO-ABCD1234-EF56');
  c.dimenticaRegalo();
  assert.equal(c.regaloInAttesa(),'');
});

test('Regalo in attesa: dimenticare svuota entrambe le memorie, e un codice senza forma non si salva',()=>{
  const browser=memoria(),scheda=memoria();const c=attesa(browser,scheda,il('2026-12-09'));
  c.mettiDaParteRegalo('corto');
  assert.equal(browser._m.size+scheda._m.size,0);
  c.mettiDaParteRegalo('FO-ABCD1234-EF56');
  assert.equal(browser._m.size+scheda._m.size,2);
  c.dimenticaRegalo();
  assert.equal(browser._m.size+scheda._m.size,0);
  assert.equal(c.regaloInAttesa(),'');
});

test('Regalo in attesa: nessuna scrittura diretta della chiave fuori dalle tre funzioni',()=>{
  const fuori=html.replace(fn('mettiDaParteRegalo'),'').replace(fn('dimenticaRegalo'),'').replace(fn('regaloInAttesa'),'');
  assert.equal((fuori.match(/sessionStorage\.(setItem|removeItem)\(REGALO_KEY/g)||[]).length,0);
  assert.equal((fuori.match(/localStorage\.setItem\(REGALO_KEY/g)||[]).length,0);
});
