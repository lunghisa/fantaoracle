/* Regole osservate in sola lettura su Leghe Fantacalcio. Nessun accesso alla sessione esterna. */
(function(root) {
  'use strict';
  const premier = Object.freeze({
    id: 'premier-ticino-league-v1', name: 'Premier Ticino League',
    source: 'https://leghe.fantacalcio.it/premier-ticino-league/settings',
    voteSource:'Fantacalcio', yellowWithoutVote:false, benchLimit:null,
    modules: ['3-4-3','3-5-2','4-3-3','4-4-2','4-5-1','5-2-3','5-3-2','5-4-1'],
    goals: {P:20,D:4,C:3.5,A:3}, penalties:3,
    assists: {normal:1,soft:0.5,gold:1.5}, cleanSheet:1,
    substitutions:5, substitutionMode:'Traditional', switchMode:'Plus',
    defenseBands:[[6,1],[6.25,2],[6.5,3],[6.75,4],[7,6],[7.25,6]],
    firstGoal:66, goalStep:6, drawGap:4,
  });
  const fagioli = Object.freeze({
    id:'fagioli-per-tutti-v1', name:'Fagioli per tutti',
    source:'https://leghe.fantacalcio.it/fagioli-per-tutti/settings', voteSource:'Italia',
    modules:['3-4-3','3-5-2','4-3-3','4-4-2','4-5-1','5-3-2','5-4-1'],
    goals:{P:5,D:4,C:3,A:3}, penalties:3, assists:{normal:1,soft:1,gold:1},cleanSheet:1,
    substitutions:5,substitutionMode:'Traditional',switchMode:'Disattivato',benchLimit:14,
    yellowWithoutVote:true,defenseBands:[[6,0.5],[6.25,1],[6.5,1.5],[6.75,2],[7,2.5],[7.25,3]],
    firstGoal:66,goalStep:6,drawGap:4,
  });
  function resolve(name, id) {
    const profiles=[premier,fagioli];
    const normalize=s=>String(s||'').trim().toLowerCase().replace(/\s+/g,' ');
    // Un nome verificato ha precedenza su un eventuale riferimento vecchio.
    return profiles.find(p=>normalize(p.name)===normalize(name)) || profiles.find(p=>p.id===id) || null;
  }
  function eventsForRecord(record,rules) {
    if(!record||!rules)return null;
    // Fonte unica decisa dall'utente: i voti Fantacalcio pubblicati dall'admin.
    // voteSource del profilo resta la fonte ufficiale della lega, solo informativa.
    if(record.sources && record.sources.Fantacalcio)return record.sources.Fantacalcio.events || null;
    if(!record.voteSource || record.voteSource==='Fantacalcio')return record.events || null;
    return null;
  }
  function score(events, role, rules) {
    if (!rules || !events || !['P','D','C','A'].includes(role)) return null;
    if(events.noVote===true && events.vote===null && rules.yellowWithoutVote && events.yellow>0 && events.red===0) return 5.5;
    const needed=['vote','goals','penaltyGoals','assists','softAssists','goldAssists','goalsConceded','penaltiesSaved','penaltiesMissed','ownGoals','yellow','red'];
    if (needed.some(k=>typeof events[k]!=='number'||!Number.isFinite(events[k]))) return null;
    if (events.vote<1 || events.vote>10 || needed.slice(1).some(k=>events[k]<0||!Number.isInteger(events[k]))) return null;
    if (events.penaltyGoals>events.goals) return null;
    if (role==='P' && typeof events.cleanSheet!=='boolean') return null;
    return events.vote + (events.goals-events.penaltyGoals)*rules.goals[role]
      + events.penaltyGoals*rules.penalties + events.assists*rules.assists.normal
      + events.softAssists*rules.assists.soft + events.goldAssists*rules.assists.gold
      + (role==='P' && events.cleanSheet ? rules.cleanSheet : 0)
      - events.goalsConceded + events.penaltiesSaved*3 - events.penaltiesMissed*3
      - events.ownGoals*2 - events.yellow*0.5 - events.red;
  }
  function readEvents(row, headers) {
    const h=headers.map(v=>String(v).trim().toLowerCase());
    const fields={vote:['voto','v'],goals:['gf','gol segnati'],penaltyGoals:['rf','rigori segnati'],
      assists:['assist normali','ass'],softAssists:['assist soft'],goldAssists:['assist gold'],
      goalsConceded:['gs','gol subiti'],penaltiesSaved:['rp','rigori parati'],penaltiesMissed:['rs','rigori sbagliati'],
      ownGoals:['au','autogol'],yellow:['amm','ammonizioni'],red:['esp','espulsioni'],cleanSheet:['porta inviolata']};
    const events={};
    Object.entries(fields).forEach(([key,names])=>{
      const idx=h.findIndex(v=>names.includes(v));
      const raw=idx<0?null:row[idx];
      const n=raw===null||raw===undefined||String(raw).trim()===''?null:Number(String(raw).replace(',','.').replace(/\*$/, '').trim());
      events[key]=n!==null&&Number.isFinite(n)?n:null;
    });
    // Nel tracciato compatto Gf indica i gol su azione e Rf i rigori realizzati.
    if(h.includes('gf') && h.includes('rf') && events.goals!==null && events.penaltyGoals!==null) events.goals += events.penaltyGoals;
    // Ass è un totale aggregato: non contiene la classificazione soft/gold.
    if(h.includes('ass') && !h.includes('assist normali') && !h.includes('assist soft') && !h.includes('assist gold') && events.assists!==null) {
      events.softAssists=0;events.goldAssists=0;events.assistsAggregated=true;
    }
    const voteIndex=h.findIndex(v=>fields.vote.includes(v));
    events.noVote=voteIndex>=0 && /^(sv|s\.v\.?)$/i.test(String(row[voteIndex]).trim());
    events.cleanSheet=events.cleanSheet===1?true:events.cleanSheet===0?false:null;
    if(!h.includes('porta inviolata') && typeof events.vote==='number' && events.vote>=1 && events.vote<=10 && events.goalsConceded!==null) {
      events.cleanSheet=events.goalsConceded===0;events.cleanSheetDerived=true;
    }
    return events;
  }
  // Pesi euristici identici per ogni lega; non rappresentano fantapunti attesi.
  function formSignal(record) {
    const e=eventsForRecord(record,premier);
    const valid=v=>typeof v==='number'&&Number.isFinite(v);
    if(e&&valid(e.vote)&&e.vote>=1&&e.vote<=10) {
      const fields=['goals','assists','softAssists','goldAssists'];
      const complete=fields.every(k=>valid(e[k])&&e[k]>=0);
      const activity=complete?Math.min(1.5,0.6*e.goals+0.4*(e.assists+e.softAssists+e.goldAssists)):0;
      return {score:Math.max(4,Math.min(9.5,e.vote+activity)),proxy:!complete};
    }
    if(valid(record?.v)) return {score:Math.max(4,Math.min(9.5,6+(record.v-6)*0.5)),proxy:true};
    return null;
  }
  function defense(picks, rules, voteOf) {
    if (!rules) return {bonus:0,available:true};
    const defenders=picks.filter(p=>p.role==='D');
    if (defenders.length<4) return {bonus:0,available:true};
    const keeper=picks.find(p=>p.role==='P');
    const valid=v=>typeof v==='number'&&Number.isFinite(v)&&v>=1&&v<=10;
    const votes=defenders.map(voteOf).filter(valid).sort((a,b)=>b-a);
    const kv=keeper ? voteOf(keeper) : null;
    if (votes.length<4 || !valid(kv)) return {bonus:0,available:false};
    const mean=(kv+votes.slice(0,3).reduce((a,b)=>a+b,0))/4;
    let bonus=0;rules.defenseBands.forEach(([min,b])=>{if(mean>=min)bonus=b;});
    return {bonus,mean,available:true};
  }
  // VALORE ATTESO del modificatore, in fantapunti (10/11/2026, decisione di Sacha:
  // "fai pesare di piu il modificatore difesa nella scelta del modulo").
  // Fino al 10/11 il confronto moduli accreditava 0.15 x la fascia stimata dalle
  // medie voto, con tetto 0.9: in Premier 0.15-0.30 punti. Taratura su 11
  // giornate 2026/27 (32.000 difese simulate: portiere + 4 o 5 difensori con
  // almeno 3 voti e media >= 5.9): il modificatore reale vale in media 1.3-1.6
  // punti a partita in Premier con 4 difensori (1.7-1.9 con 5), la meta in
  // Fagioli, e dipende poco dalla stima: la media voto reale della difesa torna
  // verso 6.17 (pendenza 0.18 sulla media prevista, scarto 0.26).
  // Il modello: media attesa = base + pendenza x (media prevista - centro), poi
  // probabilita normale di superare ogni soglia. Resta un 15% sotto il reale
  // (coda destra piu grassa della normale): prudenza voluta, perche nelle
  // simulazioni tutti i difensori prendono voto.
  // costoDifensore: nelle foto G6-G11 l'indice sottostima centrocampisti e
  // attaccanti di ~0.3 punti rispetto ai difensori (reale - indice: D +0.30,
  // C +0.6, A +0.61): ogni difensore oltre il terzo costa quei 0.3 punti che
  // l'indice non vede, e il credito del modificatore e al netto.
  const DEFENSE_MODEL=Object.freeze({centro:6.2,base4:6.17,base5:6.26,pendenza:0.18,sd:0.26,costoDifensore:0.3});
  function normCdf(z) {
    const t=1/(1+0.2316419*Math.abs(z)),d=0.3989423*Math.exp(-z*z/2);
    const p=d*t*(0.3193815+t*(-0.3565638+t*(1.781478+t*(-1.821256+t*1.330274))));
    return z>0?1-p:p;
  }
  function expectedDefense(modifier,defenders,rules) {
    if(!rules||!modifier||!modifier.available||typeof modifier.mean!=='number'||defenders<4)return 0;
    const m=(defenders>=5?DEFENSE_MODEL.base5:DEFENSE_MODEL.base4)+DEFENSE_MODEL.pendenza*(modifier.mean-DEFENSE_MODEL.centro);
    let prev=0,tot=0;
    rules.defenseBands.forEach(([min,b])=>{tot+=(b-prev)*normCdf((m-min)/DEFENSE_MODEL.sd);prev=b;});
    return tot;
  }
  function matchScore(home,away,rules) {
    if(!rules||![home,away].every(Number.isFinite))return null;
    const goals=n=>n<rules.firstGoal?0:1+Math.floor((n-rules.firstGoal)/rules.goalStep);
    let h=goals(home),a=goals(away);
    if(h===a&&h>0&&Math.abs(home-away)>=rules.drawGap){if(home>away)h++;else a++;}
    return {home:h,away:a};
  }
  function combinations(items,n) {
    if(items.length<n)return [items.slice()];
    const out=[];
    function walk(at,picks){if(picks.length===n){out.push(picks);return;}
      for(let i=at;i<=items.length-(n-picks.length);i++)walk(i+1,picks.concat(items[i]));}
    walk(0,[]);return out;
  }
  // Copertura panchina: quante assenze ATTESE per ruolo (somma delle
  // probabilita di forfait dei titolari) restano senza un cambio sano.
  // Un buco atteso costa come uno slot vuoto: giocare in 10 azzera il voto.
  // Nato da un caso vero (set 2026): 8 C di cui 4 infortunati, il 3-4-3
  // schierava i 4 sani lasciando in panchina solo infortunati — bastava un
  // forfait per restare in 10, e il confronto moduli non lo vedeva.
  function copertura(picks,by,riskOf) {
    if(typeof riskOf!=='function')return null;
    const perRuolo={};let penalita=0;
    ['P','D','C','A'].forEach(r=>{
      const rischio=x=>Math.max(0,Math.min(1,riskOf(x)||0));
      const attese=picks.filter(x=>x.role===r).reduce((s,x)=>s+rischio(x),0);
      const sani=by[r].filter(x=>!picks.includes(x)&&rischio(x)<0.5).length;
      const scoperte=Math.max(0,attese-sani);
      perRuolo[r]={sani,attese,scoperte};
      penalita+=scoperte*6;
    });
    return {perRuolo,penalita};
  }
  // Solo P e D interagiscono col modificatore: esploriamo le loro combinazioni.
  function best(roster,formations,rules,scoreOf,voteOf,riskOf) {
    const by={P:[],D:[],C:[],A:[]};roster.forEach(p=>{if(by[p.role])by[p.role].push(p);});
    Object.values(by).forEach(a=>a.sort((x,y)=>scoreOf(y)-scoreOf(x)));
    let result=null;
    const modules=rules?rules.modules:Object.keys(formations).filter(m=>m!=='5-2-3');
    for(const modulo of modules){
      const req=formations[modulo]?.requirements;if(!req)continue;
      const others=by.C.slice(0,req.C).concat(by.A.slice(0,req.A));
      const ds=rules&&req.D>=4?combinations(by.D,req.D):[by.D.slice(0,req.D)];
      const ps=rules&&req.D>=4?combinations(by.P,1):[by.P.slice(0,1)];
      for(const d of ds)for(const p of ps){
        const picks=p.concat(d,others),filled=picks.length,needed=11;
        const modifier=defense(picks,rules,voteOf);
        const formTotal=picks.reduce((s,x)=>s+scoreOf(x),0);
        // Credito del modificatore: valore atteso in fantapunti, al netto del
        // costo dei difensori in piu (vedi DEFENSE_MODEL), separato dalla forma.
        const defenders=picks.filter(x=>x.role==='D').length;
        const atteso=expectedDefense(modifier,defenders,rules);
        const leagueAdjustment=Math.max(0,atteso-DEFENSE_MODEL.costoDifensore*(defenders-3));
        const cov=copertura(picks,by,riskOf);
        const total=formTotal-(needed-filled)*6+leagueAdjustment-(cov?cov.penalita:0);
        if(!result||total>result.total)result={modulo,total,formTotal,leagueAdjustment,filled,needed,picks,modifier:Object.assign({},modifier,{atteso}),copertura:cov};
      }
    }
    return result;
  }
  // ============================================================
  // FANTAVOTO ATTESO (8/12/2026, richiesta di Sacha: "il fantavoto atteso
  // insieme all'indice, col totale di squadra").
  // E una cosa diversa dall'indice: l'indice serve a ORDINARE i giocatori ed
  // e uguale per tutte le leghe; questo e una stima in fantapunti con le
  // regole della lega, SE il giocatore prende voto. Non decide chi schierare.
  //
  // Come e fatto. Per ogni giocatore due medie tenute separate, perche si
  // fidano in modo diverso dei pochi dati: il voto puro (stabile) e il bonus
  // netto, cioe fantavoto meno voto (rumoroso: un gol alla seconda giornata
  // non fa un bomber). Ognuna e tirata verso la media del ruolo con un peso
  // fisso: Kv e Kb sono "quante partite vale la media del ruolo".
  // Poi il contesto, dai gol veri delle squadre: gol subiti attesi
  // (difesa propria x attacco avversario / media, corretto casa-fuori) e
  // gol fatti attesi. Il bonus positivo cresce con la radice dei gol fatti
  // attesi, il voto scende di 0.15 per ogni gol subito atteso in piu.
  // Portieri a parte, come osservato da Sacha ("se non para un rigore
  // difficilmente passa il 6 e a ogni gol perde un punto"): voto medio dei
  // portieri meno i gol subiti attesi, piu la porta inviolata per la sua
  // probabilita (Poisson: e^-gol attesi).
  //
  // Retro-calcolo G6-G14 con QUESTE funzioni e questi pesi, giornata per
  // giornata e coi soli dati precedenti (2826 casi, regole Premier): livello
  // centrato in ogni quinto (previsto 5.85/6.10/6.28/6.50/7.00, reale 5.83/
  // 6.01/6.22/6.43/6.98); correlazione col reale P 0.18, D 0.18, C 0.17,
  // A 0.25; errore medio 1.08 punti contro 1.09 di "media del ruolo per
  // tutti". Vale quindi come LIVELLO, non come pronostico del singolo: da
  // mostrare sempre con la forchetta.
  // Limiti misurati: chi ha meno di 3 presenze e sovrastimato di 0.24 (250
  // casi: chi entra poco prende voti piu bassi della media); i portieri sono
  // sottostimati di 0.2 in media e di 0.4 nel terzo con piu gol attesi (178
  // casi, dentro il rumore: da riguardare con piu giornate).
  // Kt (quanto si crede ai gol di una squadra): a 4 i gol subiti attesi alti
  // erano esagerati (quarto piu alto: 2.14 previsti, 1.88 veri); a 8 tornano
  // in tutti i quarti (1.04/1.31/1.59/1.98 previsti, 1.06/1.39/1.73/1.86 veri).
  // Totale di un undici (2700 undici per modulo, pescati tra i meglio
  // previsti di squadre diverse): 4-3-3 atteso 72.0, reale 71.7, scarto
  // tipico 6.5 punti (modello 6.5); il reale cade nella forchetta 81 volte
  // su 100. Soglie gol: >=66 previsto 82% reale 81, >=72 50/46, >=78 18/17.
  // Gli scarti per ruolo (sd) sono quelli misurati: P 2.0, D 1.3, C 1.7, A 2.2.
  // ============================================================
  const FV_MODEL=Object.freeze({Kv:4,Kb:16,Kt:8,pesoPriori:20,golMedi:1.3,casa:1.1,gamma:0.5,votoPerGol:0.15,
    priori:Object.freeze({P:{v:6.1,b:-1.1},D:{v:6.0,b:0},C:{v:6.05,b:0.35},A:{v:6.0,b:0.75}}),
    sd:Object.freeze({P:2.0,D:1.3,C:1.7,A:2.3}),legame:1.09,quantile:1.2816});
  // Regole classiche, per le leghe di cui non conosciamo il regolamento.
  const classiche=Object.freeze({
    id:'classiche-v1', name:'Regole classiche', voteSource:'Fantacalcio', yellowWithoutVote:false,
    goals:{P:3,D:3,C:3,A:3}, penalties:3, assists:{normal:1,soft:1,gold:1}, cleanSheet:1,
    defenseBands:[], firstGoal:66, goalStep:6, drawGap:4,
  });
  // Riassunto dei voti pubblicati. giorni: [{giornata, votes:{chiave:record}}];
  // ruoloDi(chiave, squadra) → 'P'|'D'|'C'|'A'|null; partitaDi(giornata, squadra)
  // → {opp, home}|null; norm: come si normalizza il nome di una squadra.
  function fantavotoStats(giorni,ruoloDi,partitaDi,rules,norm) {
    const n=typeof norm==='function'?norm:(x=>String(x||'').trim().toLowerCase());
    const st={giocatori:{},ruoli:{P:{n:0,sv:0,sb:0},D:{n:0,sv:0,sb:0},C:{n:0,sv:0,sb:0},A:{n:0,sv:0,sb:0}},
      squadre:{},lega:{n:0,g:0},casa:{n:0,g:0},giornate:0};
    if(!rules||!Array.isArray(giorni))return st;
    giorni.slice().sort((a,b)=>a.giornata-b.giornata).forEach(d=>{
      const subiti={};let visti=0;
      Object.keys(d.votes||{}).forEach(k=>{
        const rec=d.votes[k],t=n(rec&&rec.team),ro=ruoloDi(k,t);
        if(!ro||!st.ruoli[ro])return;
        const e=eventsForRecord(rec,rules);
        if(!e||e.noVote||typeof e.vote!=='number')return;
        const fv=score(e,ro,rules);if(fv===null)return;
        if(ro==='P')subiti[t]=(subiti[t]||0)+e.goalsConceded;
        const h=st.giocatori[k]||(st.giocatori[k]={n:0,sv:0,sb:0});
        h.n++;h.sv+=e.vote;h.sb+=fv-e.vote;
        const r=st.ruoli[ro];r.n++;r.sv+=e.vote;r.sb+=fv-e.vote;visti++;
      });
      if(visti)st.giornate++;
      // I gol subiti da una squadra sono i gol fatti dalla sua avversaria.
      Object.keys(subiti).forEach(t=>{
        const c=partitaDi(d.giornata,t);if(!c||!c.opp)return;
        const s=st.squadre[t]||(st.squadre[t]={n:0,gf:0,gc:0});s.n++;s.gc+=subiti[t];
        const o=st.squadre[c.opp]||(st.squadre[c.opp]={n:0,gf:0,gc:0});o.gf+=subiti[t];
        st.lega.n++;st.lega.g+=subiti[t];
        if(!c.home){st.casa.n++;st.casa.g+=subiti[t];} // subiti da chi e fuori = segnati da chi e in casa
      });
    });
    return st;
  }
  // chi: {key, team, role}; partita: {opp, home} oppure null (senza
  // calendario: nessuna correzione di contesto). Sempre "se prende voto".
  function expectedFantavoto(stats,chi,partita,rules) {
    if(!stats||!rules||!chi||!FV_MODEL.priori[chi.role])return null;
    const M=FV_MODEL,pr=M.priori[chi.role],rr=stats.ruoli[chi.role];
    const mv=(rr.sv+M.pesoPriori*pr.v)/(rr.n+M.pesoPriori),mb=(rr.sb+M.pesoPriori*pr.b)/(rr.n+M.pesoPriori);
    const mu=stats.lega.n>=20&&stats.lega.g>0?stats.lega.g/stats.lega.n:M.golMedi;
    const casa=stats.casa.n>=20?Math.max(1,Math.min(1.3,(stats.casa.g/stats.casa.n)/mu)):M.casa;
    const tasso=(t,f)=>{const s=stats.squadre[t];return s?(s[f]+M.Kt*mu)/(s.n+M.Kt):mu;};
    let xGC=mu,xGF=mu,spinta=1;
    if(partita&&partita.opp){
      xGC=tasso(chi.team,'gc')*tasso(partita.opp,'gf')/mu*(partita.home?2-casa:casa);
      xGF=tasso(chi.team,'gf')*tasso(partita.opp,'gc')/mu*(partita.home?casa:2-casa);
      spinta=Math.pow(Math.max(0.2,xGF/tasso(chi.team,'gf')),M.gamma);
    }
    const h=stats.giocatori[chi.key]||{n:0,sv:0,sb:0};
    let voto,bonus;
    if(chi.role==='P'){
      voto=mv;bonus=-xGC+rules.cleanSheet*Math.exp(-xGC);
    }else{
      voto=(h.sv+M.Kv*mv)/(h.n+M.Kv)-M.votoPerGol*(xGC-mu);
      bonus=(h.sb+M.Kb*mb)/(h.n+M.Kb);
      if(bonus>0)bonus*=spinta;
    }
    return {atteso:voto+bonus,voto,bonus,presenze:h.n,xGC,xGF,contesto:!!(partita&&partita.opp)};
  }
  // voci: [{role, atteso}] dei giocatori che contano per il totale (undici).
  // → totale, forchetta in cui cade 8 volte su 10, probabilita di ogni fascia gol.
  function expectedTotal(voci,modificatore,rules) {
    if(!rules||!Array.isArray(voci))return null;
    const buone=voci.filter(v=>v&&FV_MODEL.sd[v.role]&&Number.isFinite(v.atteso));
    if(!buone.length)return null;
    const mod=Number.isFinite(modificatore)?modificatore:0;
    const totale=buone.reduce((s,v)=>s+v.atteso,0)+mod;
    const sd=FV_MODEL.legame*Math.sqrt(buone.reduce((s,v)=>s+FV_MODEL.sd[v.role]*FV_MODEL.sd[v.role],0));
    const fasce=[1,2,3,4].map(gol=>{const soglia=rules.firstGoal+(gol-1)*rules.goalStep;return {gol,soglia,p:1-normCdf((soglia-totale)/sd)};});
    return {totale,modificatore:mod,sd,basso:totale-FV_MODEL.quantile*sd,alto:totale+FV_MODEL.quantile*sd,fasce,giocatori:buone.length};
  }
  const api={formSignal,premier,fagioli,classiche,eventsForRecord,resolve,score,defense,expectedDefense,matchScore,best,readEvents,
    fantavotoStats,expectedFantavoto,expectedTotal,FV_MODEL};
  if(typeof module==='object'&&module.exports)module.exports=api;else root.FantaLeagueRules=api;
})(typeof globalThis!=='undefined'?globalThis:this);
