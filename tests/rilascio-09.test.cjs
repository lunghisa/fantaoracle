const {test}=require('node:test');const assert=require('node:assert/strict');const vm=require('node:vm');const fs=require('node:fs');const html=fs.readFileSync('app.html','utf8');
function fn(n){let i=html.indexOf('async function '+n+'(');if(i<0)i=html.indexOf('function '+n+'(');assert.ok(i>=0,n+' presente');return html.slice(i,html.indexOf('\n}',i)+2);}
const formationsSrc=(()=>{const i=html.indexOf('const formations = {');return html.slice(i,html.indexOf('\n};',i)+3);})();
const R=require('../assets/league-rules.js');
const g=(name,role,extra)=>Object.assign({name,role},extra||{});
// 8/12/2026, chiusure prima della 0.9.
test('Cloud: sale il modulo dei titolari salvati, non quello mostrato dall\'Oracle',()=>{
  const c={};vm.createContext(c);vm.runInContext(formationsSrc+'\n'+fn('moduloDeiTitolari'),c);
  const undici=(d,cc,a)=>[g('P1','P'),...Array.from({length:d},(_,i)=>g('D'+i,'D')),...Array.from({length:cc},(_,i)=>g('C'+i,'C')),...Array.from({length:a},(_,i)=>g('A'+i,'A'))];
  assert.equal(c.moduloDeiTitolari(undici(4,4,2)),'4-4-2');assert.equal(c.moduloDeiTitolari(undici(4,5,1)),'4-5-1');assert.equal(c.moduloDeiTitolari(undici(3,4,3)),'3-4-3');
  assert.equal(c.moduloDeiTitolari(undici(4,4,2).slice(0,10)),null,'undici incompleto');
  assert.equal(c.moduloDeiTitolari(undici(4,4,2).map((p,i)=>i===5?{name:'---',role:'C',isEmpty:true}:p)),null,'slot vuoto');
  assert.equal(c.moduloDeiTitolari(undici(2,5,3)),null,'modulo che non esiste');
  const corpo=fn('readLocalLeaguesSnapshot');
  assert.ok(corpo.includes('const dalSalvato = moduloDeiTitolari(parsed.starters);')&&corpo.includes('if (dalSalvato) modulo = dalSalvato;'));
});
test('Undici: a decidere è l\'indice pieno, non quello arrotondato a un decimale',()=>{
  assert.ok(fn('oracleBestFormation').includes('p._oracleInfo.expected'));assert.ok(!fn('oracleBestFormation').includes('(p.oracle || p.score || 0) * (unavailable'));
  // stesso caso della G14 in Premier: Busio 6.16 prima in lista, Politano 6.24 dopo
  const rosa=[g('Portiere','P',{e:6.2}),g('D1','D',{e:6.4}),g('D2','D',{e:6.3}),g('D3','D',{e:6.2}),g('D4','D',{e:6.0}),
    g('Paz','C',{e:6.65}),g('Cristante','C',{e:6.42}),g('Busio','C',{e:6.16}),g('Politano','C',{e:6.24}),g('A1','A',{e:7.0}),g('A2','A',{e:6.6}),g('A3','A',{e:6.4})];
  const formazioni={'4-3-3':{requirements:{P:1,D:4,C:3,A:3}}};const regole=Object.assign({},R.premier,{modules:['4-3-3']});
  const scelta=f=>R.best(rosa,formazioni,regole,f,()=>6,()=>0.05).picks.map(p=>p.name);
  assert.ok(scelta(p=>Math.round(p.e*10)/10).includes('Busio'),'con l\'arrotondato vince l\'ordine in lista');
  const piena=scelta(p=>p.e);assert.ok(piena.includes('Politano')&&!piena.includes('Busio'),'con l\'indice pieno entra chi ha il valore piu alto');
});
