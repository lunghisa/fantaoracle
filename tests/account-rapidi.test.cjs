// Cambio account rapido (menu utente): ricorda gli account aggiunti a mano,
// tiene allineati i token che ruotano, torna indietro se l'accesso salvato
// non vale piu, e "Esci" dimentica tutto.
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const html=fs.readFileSync('app.html','utf8');
const blocco=html.slice(html.indexOf('// ============ ACCOUNT RAPIDI'),html.indexOf('// ============ OSPITE (no cloud)'));
function memoria(){const m=new Map();return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),key:i=>[...m.keys()][i]??null,get length(){return m.size;},_m:m};}
function ambiente({sessioni={},valide=new Set()}={}){
 const ctx={localStorage:memoria(),sessionStorage:memoria(),toasts:[],alerts:[],vai:[],pushed:0,
  cloudSyncState:{pendingDebounce:null},currentUser:null,currentSession:null,window:{},
  document:{getElementById:id=>id==='userMenuAccounts'?ctx.box:null},box:{innerHTML:''},
  escapeHtmlSafe:s=>typeof s==='string'?s.replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';'):'',
  showToast:t=>ctx.toasts.push(t),alert:t=>ctx.alerts.push(t),console:{warn(){},log(){}},setTimeout,clearTimeout,Promise,JSON,Error,
  location:{replace:u=>ctx.vai.push(u),reload:()=>ctx.vai.push('reload')},
  pushAllToCloud:async()=>{ctx.pushed++;return true;},ensureSupabaseReady:async()=>ctx.supabaseClient};
 ctx.attiva=null;ctx.signOuts=[];
 ctx.supabaseClient={auth:{
  getSession:async()=>({data:{session:ctx.attiva}}),stopAutoRefresh(){},
  signOut:async o=>{ctx.signOuts.push(o);ctx.attiva=null;},
  setSession:async({access_token,refresh_token})=>{
   if(!valide.has(refresh_token)){ctx.attiva=null;return {data:{session:null},error:new Error('Invalid Refresh Token')};}
   const s=sessioni[refresh_token];ctx.attiva=s;return {data:{session:s},error:null};}}};
 vm.createContext(ctx);vm.runInContext(blocco+';this.ACCOUNT_RAPIDI_KEY=ACCOUNT_RAPIDI_KEY;',ctx);
 return ctx;
}
const sess=(id,n)=>({user:{id},access_token:'a'+id+n,refresh_token:'r'+id+n});
const entra=(c,id,admin,n=1)=>{c.currentUser={id,email:id+'@x.ch',name:id.toUpperCase(),is_admin:admin};c.currentSession=sess(id,n);c.attiva=c.currentSession;};
test('Account rapidi: nessuno viene ricordato senza averlo chiesto',()=>{
 const c=ambiente();entra(c,'gioc',false);c.ricordaAccountRapido();
 assert.equal(c.localStorage.getItem(c.ACCOUNT_RAPIDI_KEY),null);
 c.renderMenuAccountRapidi();assert.match(c.box.innerHTML,/Aggiungi un altro account/);assert.doesNotMatch(c.box.innerHTML,/Passa a/);
});
test('Account rapidi: aggiungi salva l\'attuale, NON chiude la sessione sul server e apre l\'accesso',async()=>{
 const c=ambiente();entra(c,'gioc',false);
 c.localStorage.setItem('sb-fhx-auth-token','{"x":1}');c.localStorage.setItem('sb-fhx-auth-token-code-verifier','v');c.localStorage.setItem('altro','1');
 await c.aggiungiAccountRapido();
 // signOut (anche scope local) revoca la sessione sul server: vietato
 assert.equal(c.signOuts.length,0);
 assert.equal(c.localStorage.getItem('sb-fhx-auth-token'),null);assert.equal(c.localStorage.getItem('sb-fhx-auth-token-code-verifier'),null);assert.equal(c.localStorage.getItem('altro'),'1');assert.equal(c.pushed,1);assert.equal(c.vai.join(),'/app?accedi=1');
 assert.equal(c.sessionStorage.getItem('fantaoracle_aggiungi_account'),'1');
 // al login del secondo account (pagina nuova) entra in lista
 c.window._cambioAccountInCorso=false;entra(c,'adm',true);c.ricordaAccountRapido();
 const l=JSON.parse(c.localStorage.getItem(c.ACCOUNT_RAPIDI_KEY));
 assert.deepEqual(l.map(a=>a.id).sort(),['adm','gioc']);assert.equal(c.sessionStorage.getItem('fantaoracle_aggiungi_account'),null);
 c.renderMenuAccountRapidi();assert.match(c.box.innerHTML,/Passa a GIOC/);assert.doesNotMatch(c.box.innerHTML,/Passa a ADM/);
});
test('Account rapidi: il token che ruota viene aggiornato, solo per chi e in lista',()=>{
 const c=ambiente();entra(c,'gioc',false);c.ricordaAccountRapido(true);
 c.aggiornaTokenAccountRapido(sess('gioc',2));c.aggiornaTokenAccountRapido(sess('estraneo',1));
 const l=JSON.parse(c.localStorage.getItem(c.ACCOUNT_RAPIDI_KEY));
 assert.equal(l.length,1);assert.equal(l[0].refresh_token,'rgioc2');
});
test('Account rapidi: il cambio usa le chiavi salvate e ricarica',async()=>{
 const c=ambiente({sessioni:{radm1:sess('adm',1)},valide:new Set(['radm1'])});
 entra(c,'adm',true);c.ricordaAccountRapido(true);entra(c,'gioc',false);c.ricordaAccountRapido(true);
 await c.passaAdAccountRapido('adm');
 assert.equal(c.attiva.user.id,'adm');assert.equal(c.vai.join(),'/app');assert.equal(c.alerts.length,0);assert.equal(c.pushed,1);
});
test('Account rapidi: accesso salvato scaduto → si torna all\'account di prima e lo si dimentica',async()=>{
 const c=ambiente({sessioni:{rgioc1:sess('gioc',1)},valide:new Set(['rgioc1'])});
 entra(c,'adm',true);c.ricordaAccountRapido(true);entra(c,'gioc',false);c.ricordaAccountRapido(true);
 await c.passaAdAccountRapido('adm');
 assert.equal(c.attiva.user.id,'gioc');assert.equal(c.alerts.length,1);assert.equal(c.window._cambioAccountInCorso,false);
 assert.deepEqual(JSON.parse(c.localStorage.getItem(c.ACCOUNT_RAPIDI_KEY)).map(a=>a.id),['gioc']);
});
test('Account rapidi: la chiave sopravvive alla pulizia del cambio utente e Esci la cancella',()=>{
 assert.match(html,/daTenere = \/\^\([^)]*fantaoracle_account_rapidi/);
 const logout=html.slice(html.indexOf('async function doLogout()'),html.indexOf('async function doLogout()')+400);
 assert.match(logout,/localStorage\.removeItem\(ACCOUNT_RAPIDI_KEY\)/);
});
test('Account rapidi: le chiavi scadono (admin dopo 12 ore, gli altri dopo 14 giorni)',()=>{
 const c=ambiente();const ora=Date.now();
 c.localStorage.setItem(c.ACCOUNT_RAPIDI_KEY,JSON.stringify([
  {id:'adm',is_admin:true,refresh_token:'r1',visto:ora-13*3600e3},
  {id:'adm2',is_admin:true,refresh_token:'r2',visto:ora-11*3600e3},
  {id:'g1',is_admin:false,refresh_token:'r3',visto:ora-15*86400e3},
  {id:'g2',is_admin:false,refresh_token:'r4',visto:ora-13*86400e3},
  {id:'vecchio',is_admin:false,refresh_token:'r5'}]));
 assert.deepEqual(c.leggiAccountRapidi().map(a=>a.id),['adm2','g2','vecchio']);
 // gli scaduti spariscono anche dal browser
 assert.deepEqual(JSON.parse(c.localStorage.getItem(c.ACCOUNT_RAPIDI_KEY)).map(a=>a.id),['adm2','g2','vecchio']);
 entra(c,'g2',false);c.ricordaAccountRapido();
 assert.ok(JSON.parse(c.localStorage.getItem(c.ACCOUNT_RAPIDI_KEY)).find(a=>a.id==='g2').visto>=ora);
});
