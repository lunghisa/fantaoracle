const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
function carica(env={SUPABASE_URL:'https://db.test',SUPABASE_SERVICE_ROLE_KEY:'srv',CONSIGLI_IMPORT_KEY:'chiave'},risposte){
 const ctx={process:{env},calls:[],fetch:async(url)=>{ctx.calls.push(url);const t=url.split('/rest/v1/')[1].split('?')[0];return {ok:true,status:200,json:async()=>risposte[t]||[]};}};
 vm.createContext(ctx);
 vm.runInContext(fs.readFileSync('api/admin-riepilogo.js','utf8').replace('export function calcolaRiepilogo','function calcolaRiepilogo').replace('export default async function handler','async function handler')+';this.handler=handler;this.calcolaRiepilogo=calcolaRiepilogo;',ctx);
 return ctx;
}
async function chiama(ctx,headers,method='GET'){let code,body;await ctx.handler({method,headers},{setHeader(){},status(n){code=n;return this;},json(b){body=b;}});return {code,body};}
const ORA=Date.parse('2026-12-12T10:00:00Z'),G=86400000,iso=d=>new Date(ORA-d*G).toISOString();
test('Riepilogo: senza chiave giusta niente dati',async()=>{
 const c=carica(undefined,{});
 assert.equal((await chiama(c,{})).code,401);
 assert.equal((await chiama(c,{authorization:'Bearer sbagliata'})).code,401);
 assert.equal((await chiama(c,{authorization:'Bearer chiave'},'POST')).code,405);
 assert.equal(c.calls.length,0);
 assert.equal((await chiama(carica({SUPABASE_URL:'x',SUPABASE_SERVICE_ROLE_KEY:'y'},{}),{authorization:'Bearer '})).code,503);
});
test('Riepilogo: conti giusti e nessun dato personale',async()=>{
 const profili=[
  {is_admin:true,created_at:iso(100),last_seen_at:iso(0.1),plan:'free'},
  {is_admin:false,created_at:iso(0.5),last_seen_at:iso(0.2),plan:'free',trial_started_at:iso(0.5),username:'Mario'},
  {is_admin:false,created_at:iso(40),last_seen_at:iso(3),plan:'free',trial_started_at:iso(25)},
  {is_admin:false,created_at:iso(60),last_seen_at:iso(20),plan:'free',trial_started_at:iso(45)},
  {is_admin:false,created_at:iso(10),plan:'year',plan_period:'gift:2027-01-05'},
  {is_admin:false,created_at:iso(10),plan:'year',plan_period:'season'},
  {is_admin:false,created_at:iso(10),plan:'free',disabled:true,trial_started_at:iso(1)}];
 const c=carica(undefined,{profiles:profili,leagues:[{created_at:iso(2),updated_at:iso(1)},{created_at:iso(30),updated_at:iso(30)}],
  subscriptions:[{status:'active',started_at:iso(3),ends_at:new Date(ORA+5*G).toISOString()}],
  global_voti:[{giornata:13,uploaded_at:iso(8),players_count:300},{giornata:14,uploaded_at:iso(1),players_count:310}],
  global_previsioni:[{giornata:14,frozen_at:iso(4),players_count:500}],global_consigli:[{giornata:15,uploaded_at:iso(0.6),players_count:350}],
  global_listino:[{version_label:'Dicembre',uploaded_at:iso(5),players_count:600}],congela_prossimo:[{giornata:15,primo_calcio:iso(0.5),aggiornato_il:iso(1)}]});
 const r=c.calcolaRiepilogo({profili,leghe:[],abbonamenti:[],voti:[],previsioni:[],consigli:[],listoni:[],prossimo:[]},ORA);
 assert.equal(r.utenti.totale,6);assert.equal(r.utenti.admin,1);assert.equal(r.utenti.nuovi_24h,1);
 assert.equal(r.utenti.attivi_24h,1);assert.equal(r.utenti.attivi_7g,2);assert.equal(r.utenti.disabilitati,1);
 assert.equal(r.utenti.in_prova,2);assert.equal(r.utenti.prova_in_scadenza_7g,1);assert.equal(r.utenti.prova_scaduta_senza_piano,1);
 assert.equal(r.utenti.regali_attivi,1);assert.equal(r.utenti.regali_in_scadenza_30g,1);assert.equal(r.utenti.con_piano,1);
 const {code,body}=await chiama(c,{authorization:'Bearer chiave'});
 assert.equal(code,200);assert.equal(body.voti.ultima_giornata,14);assert.equal(body.consigli.ultima_giornata,15);
 assert.equal(body.leghe.totale,2);assert.equal(body.abbonamenti.attivi,1);
 assert.ok(!JSON.stringify(body).includes('Mario'));
 assert.ok(c.calls.every(u=>u.includes('select=')&&!/email|username|players(?!_count)|votes|previsioni,|state/.test(u.split('select=')[1])),c.calls.join('\n'));
});
test('Riepilogo: giornata partita senza foto ❄ diventa un avviso',()=>{
 const c=carica(undefined,{});
 const r=c.calcolaRiepilogo({profili:[],leghe:[],abbonamenti:[],voti:[],previsioni:[{giornata:14}],consigli:[],listoni:[{version_label:'x'}],prossimo:[{giornata:15,primo_calcio:iso(0.1)}]},ORA);
 assert.deepEqual(Array.from(r.avvisi),['G15 iniziata senza foto ❄']);
});
