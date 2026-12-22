# FantaOracle — Note di lavoro / Handoff

> Documento di ripresa. Quando torni al progetto (anche dopo mesi), apri questo file
> e incollalo in chat: basta a ricostruire tutto il contesto in pochi secondi.

**Ultimo aggiornamento:** 16 agosto 2026
**Versione corrente:** v0.7 BETA · APK Android v3 (1.0.1)
**Dominio:** https://fantaoracle.ch — landing su `/`, app su `/app`
**Repo:** `lunghisa/fantaoracle` · **Cartella:** `~/Documents/claude/fantaoracle/`
**Hosting:** Vercel (progetto ancora chiamato `lunghi-fantacalcio`)

> I nomi vecchi — `lunghi.ch`, `lunghi-fantacalcio`, cartella su `~/Desktop/` —
> compaiono ancora qua e là in questo file: sono storia, non istruzioni.

---

## Cos'è FantaOracle

Web app di fantacalcio (Fantacalcio.it) con un motore predittivo che schiera per te.
- **Modalità Standard:** punteggi su fantamedia reale (numeri oggettivi).
- **Modalità Oracle:** previsioni per la prossima giornata, auto-correttive nel tempo.

## Architettura (vincoli da rispettare)

- ⚠️ **Aggiornato 16.08.2026 — i file si sono spostati.** `index.html` NON è più
  l'app: è la **landing di marketing** su `fantaoracle.ch/`. L'app è
  **`app.html`**, servita su `fantaoracle.ch/app` tramite una rewrite in
  `vercel.json`. Vedi `PAGAMENTI.md` per il quadro completo.
- **`app.html`** single-file: HTML/CSS/JS vanilla, nessun framework, offline-capable.
- **`api/feed.js`**: serverless function Vercel (proxy RSS affidabile).
- **`api/checkout.js`** e **`api/polar-webhook.js`**: pagamenti via Polar.
- Dipendenze esterne via CDN: SheetJS (xlsx) per i file Excel, Supabase JS per auth/cloud.
- Auth + cloud sync via Supabase. Stato namespacizzato per-lega in localStorage.
- Font: Bebas Neue + DM Sans. Stile dark premium.
- **Regola di lavoro:** modifiche incrementali, consegnare SEMPRE il file completo aggiornato.
- Sacha lavora in italiano.

## Workflow di deploy

La cartella è **`~/Documents/claude/fantaoracle/`** (non più `~/Desktop/`).
Il progetto è collegato a GitHub: **un `git push origin main` fa il deploy di
produzione**. `vercel --prod` resta un'alternativa.

```
cd ~/Documents/claude/fantaoracle
git add -A && git commit -m "..." && git push origin main
```

Dopo il deploy la CDN può servire ancora la versione vecchia per qualche
secondo: ricontrolla con un parametro tipo `?nc=123` prima di concludere che
qualcosa non ha funzionato.
Nota npm/Vercel: EACCES su `/usr/local/lib/node_modules` = permessi →
`sudo npm i -g vercel@latest` (o sposta il prefix npm in ~/.npm-global).

---

## Cosa è stato costruito (cronologia)

L'Oracle è passato da mockup a motore reale, in più passi:

1. **Oracle Engine v1 (reale).** Previsione per giocatore = fantamedia reale
   + forma (dai voti reali registrati, peso 35%) + forza avversario (rating
   attacco/difesa derivati dal listone) + casa/trasferta (±0.15) + bias appreso
   per ruolo (auto-correzione) − malus infortunio. Confidenza per ogni stima.
   Pagina Oracle reale: top picks con motivazioni, slot rischiosi, modulo
   ottimale ("Schiera Oracle" applica al campo), storico accuracy.
   Voti reali inseribili a mano o via file (FV diretto o Voto+bonus → fantavoto classic).

2. **Segnale titolarità a semaforo.** Dalle news di formazione, per ogni giocatore:
   🟢 titolare / 🟡 ballottaggio / 🔴 panchina. Influenza confidenza, punteggio
   atteso e slot rischiosi. Pallino sul campo + bordi nelle liste. Il bottone
   "Panchina auto rischi" sposta in panca infortunati E chi è dato verso la panchina.
   ⚠️ È euristico (parole chiave nelle news), non una % precisa.

3. **Cloud sync dello storico Oracle.** Voti reali e calibrazione sincronizzati
   su Supabase (tabella `oracle_states`), per-lega, cross-device.
   → RICHIEDE la migrazione SQL: vedi `oracle_states_setup.sql` (eseguire una
   volta nel SQL Editor di Supabase). Se la tabella manca, leghe/rose si
   sincronizzano comunque; l'Oracle resta locale.

4. **Fattore cold-start.** Accurato dalla 1ª giornata: regressione per piccoli
   campioni (FM su poche presenze → stima prudente), propensione al bonus
   (FM−MV → boom/bust vs costante), reidratazione dei metadati dal listone.

5. **Strategia scontro diretto.** Scegli l'avversario di giornata (dalle
   fantasquadre del listone): proiezione XI tuo vs suo, verdetto
   favorito/equilibrio/sfavorito + consiglio (gioca sicuro / alza la varianza),
   jolly dalla panchina, top 3 minacce avversarie.

6. **Post-partita "punti lasciati in panchina".** Confronta la formazione
   impostata con l'XI ottimale a posteriori (sui voti reali). Contatore
   stagionale + dettaglio per giornata con chi dovevi schierare.

7. **Onboarding / empty-state.** A rosa vuota: intro di benvenuto con value prop
   + 3 passi. Calendario empty-state reso informativo invece di "non disponibile".

8. **Proxy news affidabile.** `api/feed.js` su Vercel sostituisce i proxy CORS
   pubblici instabili (whitelist host, cache edge 5min). I proxy pubblici restano
   come fallback. Rende robusti news / allerte infortuni / titolarità.

9. **Clean sheet (P/D).** L'Oracle confronta il rating difensivo della propria
   squadra con quello offensivo dell'avversario (già calcolati in
   `computeTeamRatings`) e modula il punteggio atteso di conseguenza, con nota
   esplicita tra i motivi ("🛡️ clean sheet probabile..." / "difesa a rischio...").
   **Spento il 26/10/2026** insieme alla penalità -0.4 sul ballottaggio: la prima
   misura per fattore (foto G8 con le componenti) li dava entrambi in perdita.

11. **Probabilità di prendere voto (27/10/2026).** Infermeria, news e probabili non
    tolgono più punti fissi (-1.5 / -1.0): diventano una probabilità p di prendere
    voto (taratura dalle foto G7/G8: probabili ≥70% → 0.94, 40–69% → 0.70, <40% → 0.27,
    assente dalle probabili → ~0.1–0.2, infermeria → 0.05) e il numero pubblicato è la
    media pesata tra "se gioca" e un voto mancato (`VALORE_SENZA_VOTO` = 5.0, quello che
    le vecchie penalità implicavano). Sopra p 0.9 il numero non cambia. La foto ❄ salva
    `pv`; la misura mostra la calibrazione per fascia (prevista vs chi ha preso voto).

12. **Pesi ritoccati dopo la misura G9 (30/10/2026).** Consenso fonti: +0.1 ai
    consigliati (fascia 1 o score > 0), zero agli altri; prima ±0.3/±0.4. Le fonti
    distinguono (fascia 1 reale 6.48, fascia 3 5.82 in G9) ma la base storica lo sa
    già: col ±0.4 il consenso era il fattore peggiore in G8 e G9. Avversario dimezzato
    da ±0.5 a ±0.25 (−0.02 di MAE in entrambe le giornate). La riga base del pannello
    "misura" usa lo stesso `consAdjDi`, quindi le righe base delle giornate passate
    cambiano un po' rispetto al report precedente.

13. **Ritaratura pv (3/11/2026).** Dalle calibrazioni G9 e G10 (identiche): probabili
    50% → 46–50% in campo, 55% → 79%, 60% → 84%. In `PVOTO_CALIBRAZIONE` aggiunti
    [50, 0.48] e [55, 0.79] (prima 50% → 0.64 e 55% → 0.70): i ballottaggi vinti
    perdono 0.1 di penalità, il 50% secco resta un lancio di moneta.

14. **Misura della formazione, non solo del voto (9/11/2026).** Domanda di
    Sacha: "cosa misura l'Oracle?" — misurava il voto dei singoli, mai l'undici
    consigliato (caso Cristante, G10: 60% nelle probabili, quinto C, panchina,
    fa 11). Ora il tab Oracle dice quando ha calcolato e con quali probabili, e
    il ricalcolo silenzioso (apertura del tab) salva ora e snapshot — titolari,
    panchina nell'ordine dei cambi, undici ingenuo per fantamedia tra i
    disponibili, regole di lega — fino al primo calcio d'inizio; dopo, la foto
    della vigilia non si tocca. Lo snapshot va nel cloud con `oracle_states` e
    il martedì la misura (`misuraFormazioniLeghe`, che da admin legge TUTTE le
    leghe) lo confronta coi voti: punti Oracle con le sostituzioni, punti
    dell'ingenua, undici perfetto a posteriori. Il numero che conta è "vs
    ingenua". Attenzione: le leghe di Sacha stanno sul suo account giocatore
    (utente 0669ebfb), non su quello admin: per questo si misura dal cloud e
    non dal browser che preme il ❄. La formazione schierata davvero non è
    nell'app: si confronta a mano.
    Dal 10/11 lo snapshot tiene separati `consigliata` (proposta dell'Oracle) e
    campo (`lineup`/`bench`, che con un modulo scelto a mano è una scelta
    dell'utente): la misura usa `consigliata` e mostra il campo a parte.

15. **Modificatore difesa nella scelta del modulo (10/11/2026, decisione di
    Sacha).** Prima il confronto moduli accreditava 0.15 × la fascia stimata
    dalle medie voto, tetto 0.9: in Premier 0.15–0.30 punti, quando il
    modificatore vero vale in media 1.3–1.6 a partita con quattro difensori
    (G11: Sacha in 4-3-3 +4, Oracle in 3-4-3 zero). Ora in
    `assets/league-rules.js` il credito è il valore atteso (`expectedDefense`,
    costanti in `DEFENSE_MODEL`, tarate su 32.000 difese simulate dalle 11
    giornate giocate) meno 0.3 per ogni difensore oltre il terzo: nelle foto
    G6–G11 l'indice sottostima centrocampisti e attaccanti di circa 0.3 rispetto
    ai difensori, e senza quel netto il motore andrebbe sempre a quattro.
    Credito tipico: Premier +0.8/+1.0, Fagioli +0.25/+0.35. La stima puntuale
    conta poco (la media voto reale torna verso 6.17, pendenza 0.18): non ha
    senso scegliere i difensori per alzare la fascia stimata. Controprova sulle
    due rose di Sacha, G6–G11: Premier +1.0 a giornata, Fagioli −0.7, dodici
    casi dominati dal rumore; la base della modifica è la taratura, non questa.
    Da ricontrollare a fine andata con più giornate.

16. **Portieri e difensori: cosa l'indice sa distinguere (10/11/2026).** Misura
    per ruolo sulle foto: chi ha l'indice più alto prende poi più punti? Per
    attaccanti e centrocampisti sì (pendenza reale su indice 0.72 e 0.55), per
    i difensori poco (0.19), per i portieri no (0.04). Provati modelli con
    forza della squadra, attacco avversario, casa, media propria su G4–G11:
    per i difensori nessuno batte "tutti uguali" fuori campione, e dimezzare
    le correzioni non cambia l'ordine (corr 0.12 → 0.12): **lasciati com'erano,
    non è un difetto, c'è poco da distinguere**. Per i portieri la forma (voto
    degli ultimi tre turni) andava contro il risultato e l'avversario era
    l'unico fattore utile ma pesava poco: **dal 10/11 i portieri non hanno la
    forma e l'avversario pesa il doppio** (0.9 ×, tetto ±0.5). Sulle foto
    G8–G11, 69 portieri titolari: corr 0.11 → 0.22, meglio in tutte e quattro
    le giornate. Campione piccolo: ricontrollare con la misura del martedì.
    Resta vero che l'indice dei portieri sta intorno a 6.1 e il loro fantavoto
    medio a 5.0: non cambia nessuna scelta (se ne schiera uno) ma pesa sul MAE.

17. **Avversario spento per centrocampisti e attaccanti (10/11/2026, decisione di
    Sacha).** Con i rating ricostruiti giornata per giornata (G4–G11), "difesa
    avversaria debole" non spiega niente del fantavoto di chi attacca: corr
    0.01 su 898 centrocampisti, −0.01 su 444 attaccanti, uguale nelle due metà
    della serie. Il fattore valeva al massimo ±0.25 (±0.3 con l'amplificazione
    per chi ha alta propensione al bonus, tolta anche quella). Resta per
    difensori (±0.25) e portieri (±0.5). La Guida alla giornata, che misura
    cosa ogni difesa concede, resta: non entra nell'indice. Se un giorno la si
    volesse far entrare, va prima misurata allo stesso modo.

18. **Casa e trasferta a metà peso (10/11/2026, decisione di Sacha).** Da
    ±0.15 a ±0.075: fra casa e fuori il motore metteva 0.30 punti, lo scarto
    reale sui voti G4–G11 sta fra 0.11 e 0.27. Ora ne mette 0.15. La misura
    per fattore lo dava "indifferente" in tutte le giornate, quindi dal
    cambio non ci si aspetta un MAE diverso: solo un ordine meno spostato
    dal calendario. Stesso valore nella misura retro (`misuraOracleRetro`),
    che ricostruisce la previsione con i pesi del motore: se si cambia uno,
    cambiare l'altro.

19. **Dopo un cambio rosa l'Oracle valutava i nuovi da sconosciuti (corretto il
    24/11/2026).** `titolaritaSignals` teneva in cache i segnali con una chiave
    fatta di news, probabili e NUMERO dei giocatori in rosa. Uno scambio alla
    pari non cambiava la chiave: i nuovi arrivati restavano senza segnale e
    `pVotoDi` li trattava da "assenti dalle probabili" (voto al 30% circa).
    G12, lega Fagioli: rosa caricata sabato 21/11 alle 10:13, Belahyane
    (titolare al 100%) valutato 5.45 invece di 6.52, Zalewski 5.45 invece di
    6.36; l'undici proposto ha fatto 71, con i dati giusti 74. Ora la chiave
    contiene i nomi. Secondo difetto nello stesso punto: dopo il caricamento
    di un file di lega i rigoristi e la forma preseason (che cura l'admin)
    arrivavano solo al login successivo; ora il travaso si fa subito
    (`arricchisciConDatiAdmin` prima di `saveListinoToStorage`).
    Resta un fatto operativo, non di codice: il consenso G12 è stato
    pubblicato sabato alle 10:19 e non venerdì, e chi ha aperto l'Oracle prima
    ha visto numeri senza consenso.

20. **Al cambio lega il modulo restava quello della lega precedente (corretto
    il 24/11/2026).** `currentModulo` è un globale unico, la rosa è per lega,
    e `switchToLeague` ricaricava la rosa senza toccare il modulo. Due danni:
    `renderField` trovava la formazione disallineata e la ribilanciava sul
    modulo sbagliato (`rebalanceForFormation` rifà l'undici coi migliori per
    ruolo: un titolare scelto a mano poteva sparire), e la spinta al cloud
    scriveva quel modulo in `leagues.modulo` della lega attiva (10/11: Premier
    3-4-3 diventata 4-3-3). Ora `allineaModuloAllaRosa()` gira dopo ogni
    cambio della lega attiva (cambio lega, eliminazione della lega attiva):
    undici completo → modulo dai ruoli schierati; incompleto → quello scelto
    a mano se regge, poi quello attuale, poi il primo che regge; rosa vuota
    → 4-3-3. Non toccato l'avvio dell'app: lì il modulo arriva dal cloud al
    login (scenari B e C di `syncOnLogin`).

21. **Rigoristi nel file di lega: due buchi chiusi il 24/11/2026.** Rigoristi
    e forma preseason vivono nel listone globale dell'admin e vengono
    travasati nel file di lega dell'utente (`arricchisciConDatiAdmin`).
    (a) Il travaso girava solo per la lega attiva al login, o quando l'admin
    ripubblica: l'altra lega restava senza. Ora gira anche in
    `switchToLeague`, appena una lega diventa attiva, e subito dopo il
    caricamento di un file (voce 19). (b) La spinta del file al cloud aveva
    una firma fatta di nome del file, data e numero di giocatori: il travaso
    non cambia nessuno dei tre e restava nel browser. Ora la firma
    (`firmaListinoPersonale`) contiene anche rigoristi e forma. Caso reale:
    Fagioli, dopo la rosa caricata il 21/11, senza rigoristi nel cloud;
    rimessi a mano il 24/11 con una scrittura diretta sul database (copia
    dei due campi dal file di Premier, 20 rigoristi).

22. **Tre correzioni al motore dopo la misura G13 (1/12/2026, decisione di
    Sacha).** Misurate sulle foto G9–G13, 1256 titolari probabili con voto.
    (a) **Portieri: base uguale per tutti** (`BASE_PORTIERI` 6.2). Lo storico
    del portiere non spiega il suo fantavoto (voto medio corr −0.04,
    fantavoto medio 0.09, gol subiti medi 0.10 su 82 casi); lo spiega
    l'attacco avversario (0.44). Tra Caprile e Okoye l'indice di prima
    sceglieva bene 1 volta su 4, il solo avversario 3 su 4.
    (b) **Le probabili ufficiali vincono su infermeria, dubbio e news**
    (`pVotoDi`, `fermoSenzaProbabili`): con una percentuale nelle probabili
    decide quella. In infermeria ma titolari almeno al 70%: 15 volte su 15
    hanno preso voto e il motore li dava al 5%; tra 40 e 69%: 17 su 23. Per
    le news (taglio a 0.4) non c'è misura sulle foto, che non le contengono:
    seguono la stessa regola per coerenza, casi visti Okoye e Adopo al 90%.
    Vale anche nella scelta dell'undici e nell'ordine della panchina.
    (c) **Rigorista da +0.35 a +0.1** (`BONUS_RIGORISTA`, motore e misura
    retro): su 62 rigoristi titolari il fantavoto non supera l'indice più di
    quanto dica già la loro media; rispetto agli altri centrocampisti e
    attaccanti il +0.35 li gonfiava di 0.45.
    Non toccati: la forma (spenta migliora di poco in media ma peggiora in
    due giornate su cinque: da rimisurare dopo la G15) e casa/trasferta
    (scarto reale di stagione 0.10, il motore ne mette 0.15).
    **Misura:** la tabella per fattore contava i contributi da 0.1 in su e
    dal 10/11 non vedeva più casa/trasferta (±0.075): soglia portata a 0.05.
    **Da ricordare:** l'indice ha lo stesso errore medio della media di ruolo
    (0.64): serve a ordinare, non a indovinare il voto.

23. **Rose lette direttamente da Leghe Fantacalcio (8/12/2026, richiesta di
    Sacha).** In Fagioli il mercato è sempre aperto: col solo file l'Oracle
    lavorava su rose vecchie (G14: tre giocatori che l'app non conosceva).
    Vincoli verificati: dal server non si legge (risposta 403 alle richieste
    automatiche, pagina Rose dietro login) e la password dell'utente non si
    salva. Quindi si legge nel browser dell'utente, già loggato.
    - `lettoreLeghe` (in `app.html`, mai chiamato dall'app) diventa un
      segnalibro (`segnalibroLettoreLeghe`, pulsante nella guida all'import).
      Sulla pagina Rose scorre le squadre e legge ciò che la pagina mostra:
      codice del giocatore (`ui-player-card[data-id]` = `codFanta`), costo,
      nome, crediti della squadra. La mia squadra è la scheda `hero`. Non
      chiama i servizi di Fantacalcio. Poi apre `/app#leghe=<base64>`.
    - L'app mette da parte i dati al caricamento (`sessionStorage`), toglie il
      frammento dall'indirizzo, aspetta utente + leghe + listone ufficiale,
      mostra una conferma con chi entra e chi esce, e applica con
      `importaDaLeghe`: stessa strada del file (`righeRoseDaVoci` →
      `traduciExportRose` → `elaboraRigheListino`), più `creditiSquadre` e
      `lettoDaLeghe` nel listone di lega.
    - La lega si riconosce dall'identificativo dell'indirizzo
      (`fagioli-per-tutti`), che coincide con l'id della lega nell'app.
    - **Se Leghe Fantacalcio cambia la pagina il lettore si rompe**: i punti
      fragili sono i selettori `ui-team-card`, `ui-player-card`, la quarta
      colonna (costo) e la riga "Crediti". Il file resta la rete di sicurezza.
    - Da telefono il segnalibro è scomodo: lì resta il file.
    - **Pulsante "Aggiorna da Leghe"** (tab Oracle sotto "consiglio calcolato",
      e scheda squadra in Dashboard): dice quanto sono vecchie le rose (`etaRoseLega`,
      arancione dai 3 giorni) e apre la pagina Rose della lega (`urlRoseSuLeghe`:
      alias salvato all'import in `listone.legheAlias`, altrimenti l'id della lega).
      Non legge niente da solo: un sito non può leggere le pagine di un altro.
      Per un clic unico servirebbe un'estensione del browser, non fatta.

24. **Forma dimezzata (22/12/2026, misura G9–G16).** Peso dei voti recenti da
    0.35 a 0.175 (`PESO_FORMA`, motore e misura retro). Sui titolari di
    movimento con voto (1000 casi, foto G9–G16) togliere la forma migliora
    l'ordine in 5 giornate su 7 (corr 0.314 → 0.331, MAE 0.735 → 0.723), ma
    la G16 va nel verso opposto: differenza piccola, per questo dimezzata e
    non spenta. Caso G16 Fagioli: Højlund in panchina per forma −0.28, poi 9.5.
    Rimisurare alla G19 insieme al modificatore difesa (§15).

10. **Rigoristi designati.** Pannello in Admin → Listone ("🎯 RIGORISTI
    DESIGNATI"): righe `Squadra: Nome`. Il salvataggio aggiorna il listone
    attivo su Supabase (flag `rigorista` dentro il campo `players` già
    sincronizzato, nessuna tabella nuova); l'Oracle applica un bonus (+0.35)
    ai giocatori marcati.

---

## Stato / cose da ricordare

- Migrazioni SQL nel repo, da eseguire una volta nel SQL Editor di Supabase:
  `oracle_states_setup.sql`, `billing_setup.sql`, `admin_lockdown.sql`,
  `subscriptions_setup.sql`. Tutte già eseguite ad agosto 2026.
- I `.sql` e i `.md` restano in git ma **non** vanno sul web (`.vercelignore`):
  descrivono il modello di sicurezza, non sono contenuto del sito.
- La fonte di verità dell'app è **`app.html`** (dal 16.08.2026; prima era
  `index.html`, che ora è la landing).
- Leghe reali: *Fagioli per Tutti* (test) e *Premier Ticino League*.
- Sync del listone globale su cloud: verificato funzionante in produzione
  (530 giocatori sincronizzati) — nessun lavoro ulteriore necessario qui.

## Prossimi passi (candidati, in ordine)

1. **TEST SUL CAMPO** (priorità reale): caricare calendario + listone nell'Admin,
   importare la rosa, e dopo ogni giornata inserire i voti reali. Serve a far
   partire davvero l'auto-correzione e a vedere dove il modello sbaglia.
2. **Rating squadra dinamici**: oggi statici dal listone preseason; farli evolvere
   coi risultati reali (più complesso, dopo la validazione sul campo).

---

# ⚠️ DA FARE A INIZIO STAGIONE 2027/28

Cose che si rompono in silenzio quando cambia la stagione. Nessuna dà errore:
smettono solo di funzionare, e te ne accorgi settimane dopo.

## 1. Le venti squadre di Serie A (news)

In `app.html` c'è `SQUADRE_SERIE_A`, l'elenco delle 20 squadre. Serve a
riconoscere quali notizie riguardano il tuo campionato: quelle che non nominano
nessuna squadra di A vengono **scartate**, non retrocesse in fondo.

L'elenco è **copiato a mano** dal calendario, non letto dal CSV a ogni avvio.

**Quindi:** quando carichi `dati/calendario_serie_a_2027-28.csv`, aggiorna anche
`SQUADRE_SERIE_A` in `app.html`.

Se te ne dimentichi: le **neopromosse** vengono scambiate per squadre estere e
tutte le loro notizie spariscono, mentre le **retrocesse** continuano a passare.
Nessun messaggio di errore, solo notizie che mancano.

Per rigenerare l'elenco dal calendario nuovo:

```bash
cd ~/Documents/claude/fantaoracle
python3 -c "
import csv
t=set()
for r in list(csv.reader(open('dati/calendario_serie_a_2027-28.csv')))[1:]:
    t.add(r[2].strip()); t.add(r[3].strip())
print(sorted(t))
print(len(t),'squadre')
"
```

Controlla anche `RE_SERIE_MINORI` e `RE_ESTERO`: se una tua squadra retrocede,
il suo nome resta in `SQUADRE_SERIE_A` e va tolto, altrimenti le notizie di
Serie B che la nominano rientrerebbero (il veto sulle serie minori le blocca
comunque, ma meglio l'elenco pulito).

## 2. Le fonti news muoiono senza avvisare

Due sono già cadute così: **FantaGazzetta** (dominio morto, ago 2026) e
**Fantacalcio.it** (feed rimosso, ago 2026 — rispondeva `200 OK` servendo una
pagina "404 pagina non trovata", quindi zero notizie e nessun errore).

I siti fantacalcistici stanno chiudendo gli RSS per portare traffico al sito.
Se un giorno vedi meno pastiglie colorate del solito, è questo.

Per verificarle tutte in un colpo:

```bash
UA='FantaOracle/1.0 (+https://fantaoracle.ch)'
for u in \
  https://www.fantamaster.it/feed/ \
  https://www.sosfanta.com/feed/ \
  https://www.gazzetta.it/rss/calcio.xml \
  https://www.calciomercato.it/feed/ \
  https://www.ansa.it/sito/notizie/sport/calcio/calcio_rss.xml \
  https://www.spaziocalcio.it/feed ; do
  n=$(curl -s -L --max-time 10 -A "$UA" "$u" | grep -c "<item")
  echo "$n notizie — $u"
done
```

Una fonte con **0 notizie è morta**, anche se risponde 200. Aggiungerne di
nuove richiede due modifiche: `NEWS_FEEDS` in `app.html` **e** `ALLOWED_HOSTS`
in `api/feed.js`. Se salti la seconda, il proxy la blocca.

## 3. I formati di import delle rose

Esistono **due formati diversi** e l'app li gestisce diversamente:

| Origine | Formato | Stato |
|---|---|---|
| Fantacalcio.it | tutti i giocatori + colonna FantaSquadra | supportato da sempre |
| Leghe Fantacalcio `.xlsx` | squadre affiancate a coppie (nome, costo) | supportato dal 16.08.2026 |
| Leghe Fantacalcio `.csv` | solo ID numerici, niente nomi | supportato dall'8.12.2026 (i codici si traducono col listone ufficiale) |
| Leghe Fantacalcio, lettura diretta | segnalibro sulla pagina Rose | dall'8.12.2026, vedi voce 23 |

Il secondo non ha intestazioni, ruoli ne squadre di Serie A: l'app li ricava dal
listone incrociando per nome. **Quindi il listone va caricato prima**, altrimenti
l'import si ferma con un messaggio dedicato.

Il CSV usa gli ID di Fantacalcio.it (`7529` invece di `Koulierakis`). Il listone
ufficiale li conserva nel campo `codFanta`, e `righeRoseDaVoci` li traduce in nomi
prima di passare la mano a `traduciExportRose`.

Se a inizio stagione l'import smette di funzionare, la prima cosa da guardare e
se l'export ha cambiato struttura: le funzioni sono `sembraExportRose` e
`traduciExportRose` in `app.html`.

## 4. I calendari delle competizioni

Leghe Fantacalcio esporta **un calendario per competizione** (campionato, coppa,
ecc.). Si caricano dal bottone **📅 Calendari** in fondo alla Dashboard, e sotto
compare l'elenco di quelli importati.

Ogni file dice a quale **giornata di Serie A** corrisponde ogni giornata di lega:
e quella corrispondenza che permette all'Oracle di sapere contro chi si gioca.
Nella lega di prova il campionato va 1:1 (giornate 1-38) mentre la coppa occupa
le giornate **13-22** di Serie A.

I due formati sono diversi: la coppa ha una colonna girone in piu (le colonne
slittano) e righe `Riposa X` per chi sta fermo quel turno. Il lettore
(`leggiCalendarioLega`) gestisce entrambi.

La competizione in uso si sceglie dall'alberatura in **LE MIE LEGHE**.

⚠️ **A inizio stagione i calendari vanno ricaricati**, come il listone: sono
salvati per lega e riferiti alle giornate di quella stagione.

## 5. La casella di posta

`support@fantaoracle.ch` — creata il 16.08.2026 su **Infomaniak**, pacchetto
**Starter** (1 indirizzo), **gratuito, durata 1 anno**.

**Controlla ad agosto 2027 che non si rinnovi a pagamento** senza accorgertene.
Il servizio mail è separato da quello di `milliemes.ch`, quindi i due progetti
restano indipendenti.

L'indirizzo è quello dichiarato a Polar come contatto di supporto: se lo cambi
qui, cambialo anche là, altrimenti i clienti scrivono a una casella morta.

## 6. La prova gratuita e i prezzi

- `TRIAL_DAYS` in `app.html` (oggi 30 giorni) deve restare coerente con i testi
  della landing in `index.html`, che dicono "1 mese" in tre punti.
- Il prezzo 9.90 è scritto sia nelle card dell'app sia su Polar: se lo cambi,
  cambialo in entrambi. Chi ha già pagato tiene il suo, il prezzo è congelato
  nella tabella `subscriptions` (vedi `PAGAMENTI.md`).

## Fonte unica Oracle — decisione utente

Oracle deve usare per tutte le leghe i voti Fantacalcio caricati dall'admin, anche quando il regolamento indica Italia o altra fonte. L'utente accetta l'approssimazione nelle previsioni: nessun caricamento aggiuntivo per fonte è richiesto. La fonte ufficiale del regolamento resta registrata come informazione e il pannello dichiara la differenza. Bonus, moduli e modificatori rimangono specifici della lega. Gli eventi completi permettono il ricalcolo dei bonus; in loro assenza si usano i fantavoti admin disponibili, senza spacciare un fantavoto per voto base. Il modificatore può usare i voti base Fantacalcio o la media voto del listone admin.

Oracle andamento (2026-09-08): fonte admin Fantacalcio unica; indice euristico indipendente dal profilo lega. Eventi: voto base + segnale attività limitato (gol 0.6, assist 0.4, tetto 1.5), non bonus regolamentari né previsione in punti. Fantavoti legacy usati come proxy dichiarato. Modificatore separato come preferenza contenuta per formazione (0.15 del bonus storico, massimo 0.9). Rimossi risultati esatti H2H e precisione in fantapunti; snapshot form-v2 esclusi dalla calibrazione legacy. 33 test superati. Occorre ricaricare i file admin esistenti per avere eventi nel cloud; non effettuato automaticamente.

0.8 Beta: dettagli del rilascio e limiti dei controlli in reports/verifica-lancio-0.8.md. Test carico limitato alle pagine pubbliche; 100/100 percorsi riusciti. Contatti di entrambe le leghe mascherati.

0.9 Beta (8/12/2026): dettagli del rilascio, prove e limiti in reports/verifica-lancio-0.9.md. Etichetta nel piè di pagina di `app.html`. 100 test locali. **Non rifare la prova di carico a raffica contro la produzione**: 600 richieste in due raffiche da una macchina hanno fatto scattare il controllo di sicurezza di Vercel sulla home (403 per i client automatici; i browser veri passano).

Codici regalo (8/12/2026): `api/gift-redeem.js` + casella in Dashboard e nel blocco di fine prova. Impianto, variabili e limiti in `PAGAMENTI.md`, sezione "Codici regalo". Nessuna migrazione SQL: la scadenza viaggia in `profiles.plan_period` come `gift:AAAA-MM-GG`. Spento finché mancano le variabili su Vercel e i link in `REGALO_LINK`.

Fantavoto atteso (8/12/2026): modello in `assets/league-rules.js` (`fantavotoStats`, `expectedFantavoto`, `expectedTotal`, costanti in `FV_MODEL`), con la misura nel commento. È una stima in fantapunti con le regole della lega, se il giocatore prende voto: **non entra nell'indice né nella scelta dell'undici**. In app: `fv` accanto all'indice nella lista dei titolari, nelle carte dei migliori e nella scheda; totale dell'undici sotto il campo con forchetta e fasce gol (`totaleAttesoDi`), e totale dell'undici consigliato nel riquadro del modulo. Leghe senza regolamento verificato: regole classiche, dichiarate. Misura: pannello admin, blocco "Fantavoto atteso contro fantavoto vero" (`misuraFantavotoAtteso`), ricostruito coi soli voti precedenti. Limite noto: chi ha meno di 3 presenze è sovrastimato di circa 0.25.
