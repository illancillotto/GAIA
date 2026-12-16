# Guida operativa

Schede di `/ruolo/scarichi`: **Prepara gli avvisi** (quella iniziale), **Riparto** e
**Avvisi**. **Gestione dati**, a destra, compare solo a chi ha il permesso di
approvazione e contiene **Annualità** (importazione, superfici, indici, contribuenti,
allegati, storico) e **Posizioni pluriennali** (consultazione per anni e importi già
richiesti).

## Dashboard del riparto

La scheda **Riparto** mostra le annualità dal 2021
al 2026, una per riquadro. Se ne manca qualcuna, **Predisponi …** le crea tutte con
un clic.

1. Scrivi la cifra da ripartire (`767.666,64` o `767666.64`). Dopo una breve pausa il
   riquadro mostra quanto si richiede e a quanti soggetti, senza salvare nulla.
2. Inserisci fonte e atto: servono per l'approvazione.
3. **Salva e calcola** salva cifra, fonte e atto e crea il riparto; se non hai
   cambiato nulla il pulsante è **Calcola**. Poi **Approva vN**.
4. Il cartellino in alto indica cosa manca: dati mancanti, da verificare, da
   classificare, da calcolare, calcolato, approvato. Passa il mouse per il dettaglio.
5. Clicca l'anno per vedere sotto l'elenco dei soggetti con superficie, peso e quota.
   Senza cifra scritta, l'elenco è quello del riparto approvato.

### Annualità a soli privati

Con **Solo privati** attivo (previsto per il 2021) il riparto si calcola su tutti i
soggetti, come se pagassero tutti, ma si richiede la quota ai soli privati. La parte
dei pubblici è mostrata come «Quota pubblici» e non viene richiesta né distribuita.

Prima del calcolo ogni soggetto va classificato (vedi sotto). Cambiare una
classificazione dopo il calcolo richiede di ricalcolare prima di approvare.

### Comuni, altri enti e privati

Nel dettaglio di ogni anno, accanto a ciascun soggetto, scegli **Comune**, **Ente**
(altro ente pubblico) o **Privato** (persone e imprese), poi premi
**Salva classificazione (N)**. La classe serve a due cose:

- sceglie il testo dell'avviso: Comuni, altri enti e privati ricevono ciascuno il
  proprio testo, scritto dall'ufficio in **Prepara gli avvisi**;
- negli anni **Solo privati** decide chi paga.

Le scelte in corsivo sono proposte di GAIA dal nome: «Comune …» come Comune;
Ministero, Regione, Provincia, Prefettura, Consorzio industriale e simili come ente;
tutti gli altri come privati. Non valgono finché non salvi. Le società a
partecipazione pubblica (per esempio gestori di acqua, strade o ferrovie) risultano
proposte come privati: decide l'ufficio.

Una scelta salvata vale anche negli altri anni aperti in cui lo stesso soggetto
non è ancora classificato o aveva la stessa classe: si classifica una volta, di
solito sul 2024. Gli anni chiusi e le scelte diverse già fatte non cambiano.

## Preparare un'annualità

Si lavora in **Gestione dati → Annualità**.

1. Crea l'anno.
2. Carica l'Excel e controlla le segnalazioni. Gli errori bloccano la conferma:
   correggi il file e ricaricalo. In alternativa copia i dati da un altro anno.
3. Inserisci importo, fonte e atto di riferimento.
4. Controlla superfici e indici, poi usa **Segna dati verificati**.
5. Calcola, controlla residuo, anomalie e confronto con l'Excel, quindi approva.

L'Excel deve avere un foglio con le colonne `Tipo`, `Nome`, `Competenza`,
`Superficie`, `Indice`, `Bacino`, `Ind_Bac`, `CF-PI`. I recapiti sono opzionali.

Dopo l'approvazione, una modifica ai dati richiede un nuovo calcolo e una nuova
approvazione. Il riparto precedente resta consultabile come «Superato».

## Recuperare gli arretrati

1. Raccogli l'elenco degli avvisi già emessi. Dal protocollo risultano
   accertamenti 2020-2023: senza questo elenco si rischia di chiedere due volte la stessa somma.
2. Crea gli anni e copia superfici e indici dal 2024 solo come base di lavoro.
3. Correggi i dati secondo la situazione di ciascun anno.
4. Registra gli importi già richiesti da file (sezione seguente) o dalla scheda
   del contribuente; per quelli in riesame compila **Motivo di sospensione**.
5. Inserisci importo e atto propri di ogni anno, verifica, calcola e approva.
6. L'ufficio decide quali anni sono esigibili e autorizza gli avvisi anno per anno.

## Caricare gli importi già richiesti

1. In **Gestione dati → Posizioni pluriennali**, riquadro **Importi già richiesti**, scarica il modello.
2. Compila una riga per contribuente e anno. Esempio inventato:

   | CF/P.IVA | Anno | Importo | Riferimento |
   | --- | --- | --- | --- |
   | 00000000022 | 2021 | 1.234,56 | Prot. 10 del 12/05/2022 |

3. Carica il file e controlla l'anteprima: non registra nulla.
4. Se ci sono righe scartate o in conflitto, la conferma è bloccata. Correggi il
   file e ricaricalo; un valore già registrato si cambia dalla scheda contribuente.
5. Premi **Registra**. Ricaricare lo stesso file non cambia nulla.

Anni e contribuenti devono già esistere. Una riga viene scartata anche se
l'annualità è chiusa o se GAIA ha un avviso attivo, bozze comprese. Il CSV usa il
punto e virgola e la codifica UTF-8. Nel CSV `1.234` vale milleduecentotrentaquattro.

## Prepara gli avvisi (procedura guidata)

È la prima scheda della pagina Scarichi, pensata per chi non conosce GAIA. Parte dai
riparti già approvati: tre passaggi portano agli avvisi confermati, poi l'**invio** ha una
schermata a sé. Si va avanti solo quando il passaggio è completo e si può sempre tornare indietro.

La scheda si apre dove c'è lavoro da fare: su **Controlla e conferma** se ci sono bozze, sull'**Invio**
se gli avvisi sono già tutti confermati, altrimenti dal primo passaggio. Dall'invio si torna ai
passaggi con **Prepara altri avvisi** (per un nuovo anno o per rifare un avviso) e dai passaggi
all'invio con **Torna all'invio**.

1. **Anni**: si scelgono le annualità con riparto approvato (le altre non sono
   selezionabili). Ogni contribuente riceve un solo avviso con tutti gli anni che
   deve; gli importi vengono dal riparto e qui non si cambiano.
2. **Testo**: si scrive solo la pagina «Comunicazioni per il Contribuente», in quattro
   schede (Comuni, Altri enti, Privati, Pagamento per tutti). Prima pagina, tabelle e
   firma non cambiano. **Vedi l'anteprima** apre il PDF di un contribuente reale con il
   testo ancora da salvare; **Salva il testo** lo registra su tutti gli anni scelti
   (con il motivo «procedura guidata» nel registro) e ridisegna subito le bozze.
   Serve il permesso di approvazione. La scheda **Messaggio PEC** contiene oggetto e
   testo della PEC, uguali per tutti: GAIA propone un testo, che va letto e salvato
   (**Salva il messaggio PEC**) prima di poter scrivere le PEC.
3. **Controlla e conferma**: se manca qualche bozza GAIA mostra quali creare; **Crea N bozze**
   le prepara. Sotto c'è un solo elenco, in ordine alfabetico, con la colonna **Da
   controllare**: ogni bozza si apre con **Anteprima**. Se il testo non va si torna al passaggio 2.
   Per confermare si spunta **Ho controllato le bozze** (se un anno non è ancora autorizzato
   all'emissione, la stessa casella vale come autorizzazione dell'ufficio); **Conferma N avvisi**
   rende definitive le bozze e assegna il numero. La prima volta si conferma solo quando le bozze
   ci sono tutte. Un avviso confermato si corregge da **Avvisi confermati**, in fondo, con
   **Annulla e rifai la bozza**, scrivendo il motivo: resta traccia dell'annullamento.

### L'invio

In alto c'è il riepilogo, per esempio «59 avvisi · Da inviare con PEC: 50 · Da raccomandata: 6 ·
Inviati: 3»: ogni voce è un pulsante che lascia nell'elenco solo quegli avvisi. **Da verificare**
raccoglie le PEC da decidere, non consegnate o con esito incerto. Gli originali **Sostituiti dalle
copie** non entrano nel totale. Se ci sono bozze da confermare, un avviso porta a controllarle.

Se una PEC risulta **non consegnata**, leggi il motivo in **Ricevute** e correggi l'indirizzo del
contribuente in **Gestione dati**, scheda **Invii** (e in Utenze, se lì ce n'è uno diverso). Con un
indirizzo nuovo l'avviso torna tra quelli da inviare: **Scrivi PEC** prepara un'altra bozza da
controllare e inviare. La PEC respinta resta nello storico con le sue ricevute.

**Messaggio PEC** apre oggetto e testo comuni senza lasciare l'invio: valgono per le PEC ancora da
scrivere. In una PEC già scritta il testo nuovo entra con **Riparti dal messaggio comune**.

L'elenco degli avvisi confermati con lo stato di ciascuno (manca il
protocollo, pronto, scritta, in coda, consegnata, da raccomandata). **Scrivi PEC**
apre una finestra con l'avviso e gli allegati a sinistra e il messaggio già
compilato a destra.
- Se manca il protocollo, la finestra lo chiede per primo.
- Oggetto e testo si possono cambiare per quel solo contribuente, poi **Salva le
  modifiche**. **Riparti dal messaggio comune** annulla la bozza e la riscrive: serve
  anche quando sono cambiati la PEC, il protocollo o il messaggio comune.
- **Invia PEC** si attiva quando tutti i documenti sono stati mostrati e chiede una
  conferma con il destinatario. Dopo la conferma la PEC parte e non si può fermare.
- **Avviso successivo** passa al prossimo avviso da inviare.
- **Altre PEC**: se il contribuente ha PEC aggiuntive, la finestra le elenca con il
  loro stato. **Scrivi PEC a …** prepara un messaggio separato con lo stesso oggetto,
  testo e PDF della PEC principale; **Torna alla PEC principale** riapre quella. La
  conferma dell'invio nomina indirizzo e ruolo. Le PEC aggiuntive partono anche se la
  principale manca o è da decidere (la finestra lo segnala), ma l'avviso risulta
  notificato solo con la consegna alla PEC principale: nell'elenco il loro stato è a
  parte («Altre PEC: 1 di 2 consegnate · 1 da scrivere»).
- **Scarica ZIP**, su ogni riga, scarica l'avviso con i suoi allegati: gli stessi file
  che partirebbero con la PEC (come **Scarica pratica** nella scheda **Avvisi**). **Scarica tutti gli avvisi**, in fondo, scarica un solo
  ZIP con una cartella per avviso. Gli avvisi annullati non ci sono.

Per far controllare la PEC ai colleghi c'è il pulsante **PEC di prova a un collega**,
sopra l'elenco: apre un riquadro in cui si sceglie un avviso, si legge l'anteprima e si manda la prova a un
indirizzo dell'elenco o, con «Altro indirizzo», a uno scritto a mano (le PEC dei
contribuenti vengono rifiutate). L'oggetto inizia per «[TEST GAIA – NON È UNA
NOTIFICA]», il contribuente non riceve nulla e l'avviso resta da inviare. Serve il
permesso di approvazione.

Si invia un avviso alla volta: non esiste un invio di massa.

Le raccomandate si preparano dalla scheda **Avvisi**.

## Avvisi

Sopra la tabella, la barra di ricerca restringe l'elenco mentre scrivi: cerca nel nome e nel
codice fiscale o partita IVA del contribuente, nel numero dell'avviso, nell'intestatario (erede o
nuovo intestatario) e nel protocollo. Più parole devono comparire tutte; maiuscole e accenti non
contano. Sotto la barra compare quanti avvisi restano su quelli totali.

Gli avvisi annullati (le versioni rifatte) non compaiono nell'elenco né nello scorrimento
dell'anteprima: **Mostra annullati (N)** li aggiunge per consultare lo storico, **Nascondi
annullati** li toglie di nuovo. La ricerca vale sugli avvisi mostrati.

Su ogni riga **Anteprima** apre l'avviso in una finestra, senza scaricarlo: a sinistra il
PDF, a destra i punti da controllare, i recapiti e gli importi del contribuente. **Precedente** e
**Successivo** scorrono gli avvisi dell'elenco; **Chiudi** o il tasto Esc tornano alla tabella.

Per scaricare:

- **PDF**, su ogni riga, scarica il solo avviso (`scarichi_<CF>_<nome>.pdf`).
- **Scarica pratica**, su ogni riga di bozze e definitivi, scarica uno ZIP con l'avviso e
  i suoi allegati, gli stessi file che partirebbero con la PEC
  (`avviso_<numero o BOZZA>_<CF>_<nome>.zip`). Sugli avvisi annullati non compare.
- **Scarica ZIP solo PDF (N)**, sopra l'elenco, scarica in un solo ZIP i PDF degli avvisi
  non annullati, senza allegati.

Nei nomi dei file il nome del contribuente è senza accenti né simboli e al massimo di 40
caratteri: «THARROS AGRICOLA S.R.L.» diventa `THARROS_AGRICOLA_S_R_L`.

La colonna **Da controllare** segnala cosa guardare prima di confermare o inviare. Le stesse
voci, sopra l'elenco, dicono quanti avvisi riguardano: premendole restano solo quelli. Rosso:
da risolvere. Giallo: da verificare. Azzurro: nota. Le segnalazioni non bloccano e non
cambiano nulla. Quelle comuni a tutti gli avvisi sono contate sopra l'elenco e descritte
nell'anteprima, non ripetute su ogni riga.

| Segnalazione | Cosa significa |
| --- | --- |
| PEC diverse | Excel e Utenze hanno due PEC diverse: la PEC non parte finché non se ne sceglie una |
| PEC da confermare | La PEC è solo in Utenze: va confermata per usarla |
| Più PEC in Utenze | In Utenze ci sono più PEC attive |
| Senza PEC | Serve la raccomandata |
| Senza anagrafica | Non è collegato a Utenze: la PEC non si può confrontare |
| Indirizzo incompleto | Manca via, CAP, città o provincia. Rosso se non c'è nemmeno la PEC |
| Indirizzo cambiato | La scheda è stata corretta dopo il riparto: l'avviso riporta ancora il vecchio indirizzo |
| Secondo indirizzo | La scheda ha un secondo indirizzo per la raccomandata |
| Deceduto | Lo indica Utenze: verificare a chi intestare l'avviso (Invii → Destinatari → Intestazione; per un definitivo «Modifica destinatario») |
| Liquidazione o cessazione | Lo indica la denominazione: verificare a chi notificare (Intestazione) |
| Intestato a destinatario | Nota: l'avviso va all'erede, al coobbligato o al nuovo intestatario |
| Destinatario senza recapiti | Il destinatario non ha PEC in Utenze né un indirizzo completo (provincia compresa) |
| Allegati mancanti | Planimetria o dettaglio delle aree non caricati |
| Sospeso, Già richiesto, Riparto superato, Da classificare | Solo sulle bozze: da risolvere prima di renderle definitive |
| Testo mancante, Testo da completare | Solo sulle bozze: nel testo manca una parte o resta un segnaposto fra parentesi quadre. Mai ripetuto sulle righe |

| Formato | Risultato |
| --- | --- |
| Avviso cumulativo | Un documento con il riepilogo degli anni: è quello della procedura guidata |
| Un avviso per anno | Documenti separati con dettaglio delle superfici (solo via API) |
| Comunicazione con allegati annuali | Un documento con riepilogo e dettaglio di ogni anno (solo via API) |

L'avviso segue l'impostazione degli avvisi del ruolo. La prima pagina riassume
ente creditore, destinatario, quanto pagare, come pagare (primo paragrafo delle
modalità di pagamento) e importi per anno. La seconda, «Comunicazioni per il
Contribuente», riporta il testo dell'avviso, la tabella degli importi, le modalità
di pagamento e la firma. Il modello è in [MODELLO_LETTERA.md](MODELLO_LETTERA.md).

Le bozze conservano il PDF di quando sono state create. Dopo aver cambiato i
testi, o con una nuova grafica, premi **Aggiorna le bozze** in **Avvisi**: GAIA
ridisegna tutte le bozze con grafica e testi attuali. Gli avvisi definitivi non
cambiano.

Nei testi dell'anno puoi scrivere `{nome}`, `{codice_fiscale}`, `{anni}`,
`{totale}` e `{numero_avviso}`: GAIA li sostituisce con i dati di ogni contribuente.
`{destinatario}` e `{qualifica}` nominano l'erede, il coobbligato o il nuovo
intestatario a cui l'avviso è intestato (senza intestazione: il contribuente e niente).
Una riga con `{firma}` separa il blocco della firma, stampato a destra. Altre parentesi
graffe vengono rifiutate al salvataggio. Ogni testo può avere 20.000 caratteri.

### Quali avvisi crea la procedura guidata

Le bozze si creano solo da **Prepara gli avvisi**, sempre come avviso cumulativo. Al
passaggio **Controlla e conferma** l'anteprima mostra un avviso per contribuente con i soli anni che
deve (negli anni a soli privati Comuni ed enti non compaiono), classe, totale e stato.
Le bozze già pronte non compaiono nell'anteprima e non si ricreano; «Avviso diverso già attivo» va annullato prima; gli
anni sospesi o già richiesti sono elencati a parte. Se un avviso dà errore gli altri
vengono creati lo stesso: ripetendo il comando si riprende da dove manca.

Numero, definitivo, protocollo e invio restano passaggi distinti, avviso per avviso.

La bozza riporta la filigrana. Per il definitivo servono autorizzazione
dell'anno, classe del contribuente (Comune, ente o privato, uguale in tutti gli anni
dell'avviso), il testo dell'avviso per quella classe, modalità di pagamento e
riparto ancora valido.
Al definitivo GAIA assegna il numero avviso (`2` + anno di emissione +
annualità + progressivo) e congela mappe e dettaglio aree del contribuente.
Il protocollo si assegna fuori da GAIA; registrarlo inserisce l'avviso nel
Registro avvisi e lo stampa sul PDF, in basso a destra nella prima pagina («Prot. n. …»). Scrivi solo
numero e data, per esempio «15801 del 16/12/2026». Un avviso già spedito non cambia.

## Invii

Prima di tutto, in **Gestione dati → Annualità**, nell'anno, scheda **Invii**:

1. **Allegati**: carica i PDF delle planimetrie e dei dettagli aree, anche dentro
   ZIP, fino a 120 MB per file. Si fa una volta sola, da un anno qualsiasi: valgono
   per tutti gli anni. Un file nuovo con lo stesso nome sostituisce il precedente. Il dettaglio si abbina dal codice fiscale
   stampato; la mappa dal nome uguale a quello del dettaglio. Quelli rimasti
   «Non abbinati» si assegnano a mano. Un file già congelato in un avviso
   definitivo non si modifica più. Se gli allegati di un contribuente superano 70 MB,
   al definitivo GAIA li riduce a 150 dpi per farli stare in una PEC: nella lista
   la copia ridotta riporta «Copia a 150 dpi» e l'originale risulta sostituito.
2. **Destinatari**: con *Crea/collega anagrafiche* GAIA mostra cosa farebbe e
   crea i soggetti mancanti in Utenze solo dopo la conferma; i privati il cui
   nome non torna con il codice fiscale vanno creati a mano. Se la PEC
   dell'Excel e quella di Utenze sono diverse, un admin sceglie quale usare
   indicando il motivo. Nella colonna **PEC aggiuntive** chi ha il permesso di
   approvazione aggiunge fino a 3 indirizzi in più (liquidatore, curatore…) con
   **Aggiungi PEC**: indirizzo, ruolo, riferimento del documento e motivo, tutti
   obbligatori. Valgono per tutte le annualità del contribuente e non entrano in
   Utenze. **Ritira** chiede il motivo: le PEC già partite restano nello storico,
   quelle scritte e non ancora partite non partono più.

Poi, nella scheda **Avvisi**, solo per avvisi definitivi e protocollati:

| Canale | Cosa fa GAIA | Cosa fa l'ufficio |
| --- | --- | --- |
| PEC | *Prepara PEC* crea la bozza con avviso, dettaglio e mappe | Apre la bozza, controlla ogni PDF, approva e accoda |
| Email | Solo cortesia, stessa procedura | Come sopra |
| Raccomandata | *Prepara raccomandate* crea un lotto Posta Online con un PDF A4 per avviso (mappe ridotte, oltre 7 MB rifiuta); «Raccomandate a» sceglie l'indirizzo dell'avviso, il secondo indirizzo o entrambi | Controlla indirizzi e bozze e preme INVIA su Posta Online |

PEC e raccomandata possono partire per lo stesso avviso. Ricevute PEC e
raccomandate spedite tornano nel Registro avvisi. Un avviso in invio o
inviato non si può più annullare.

### Intestare gli avvisi a un erede, un coobbligato o un nuovo intestatario

In **Invii → Destinatari**, colonna **Intestazione**, **Intesta a un destinatario**
(serve il permesso di approvazione e l'accesso a Utenze):

1. Cerca il destinatario in Utenze per nome, CF o P.IVA; se manca, **Crea destinatario
   in Utenze**.
2. Scegli la qualifica (Erede, Coobbligato, Nuovo intestatario) e scrivi il motivo. Per
   Comuni e altri enti va spuntata la conferma.
3. **Salva l'intestazione**: GAIA ridisegna subito le bozze del contribuente. Il PDF è
   intestato al destinatario con la qualifica, il suo indirizzo, CF e PEC, e riporta
   «Intestatario: nome – CF»; numero, importi e allegati restano quelli del contribuente.

La PEC parte alla PEC del destinatario in Utenze, la raccomandata al suo indirizzo (mai
al secondo indirizzo del contribuente); le PEC aggiuntive del contribuente partono come
sempre. Un contribuente ha un solo destinatario: per cambiarlo **Ritira intestazione**
(con motivo) e intesta di nuovo. Gli avvisi già definitivi non cambiano: per loro si
usa **Modifica destinatario**.

### Liquidatore o ente coinvolto (secondo indirizzo)

Chi deve ricevere lo stesso avviso insieme al contribuente (il liquidatore di una società
in liquidazione, il Ministero per una Casa Circondariale) si inserisce nella scheda
**Invii** come **secondo indirizzo** (con il nome nel campo nome) e, se ha una PEC, come
**PEC aggiuntiva**. L'avviso resta uno, al contribuente, e lo nomina nel riquadro
«Destinatario avviso»: se il nome finisce con «(liquidatore)» compare «in persona del
liquidatore pro tempore NOME» con il suo recapito, altrimenti una riga «e p.c.». La PEC
aggiuntiva riceve lo stesso avviso e la raccomandata può andare anche al secondo indirizzo
(«Raccomandate a»). Vale per le bozze disegnate da quel momento: per un avviso già
definitivo serve annullarlo e rifarlo.

Quando il riquadro va scritto in un modo che la scheda non sa esprimere (nome dell'ente
diverso, «Sede legale», «E, per conoscenza», maiuscole), un approvatore usa la colonna
**Riquadro avviso** del pannello destinatari: **Scrivi riquadro**, le righe esattamente
come vanno stampate (la prima è il nome in grassetto, una riga vuota lascia spazio, al
massimo 20 righe di 120 caratteri, deve comparire il codice fiscale del contribuente) e
il motivo. Le bozze si ridisegnano subito e stampano solo quelle righe; **Ritira
riquadro** torna ai dati della scheda. Non cambia PEC, raccomandate né elenchi; un
avviso intestato a un erede o nuovo intestatario lo ignora.

### Modificare il destinatario di un avviso definitivo

In **Avvisi**, sulla riga di un avviso definitivo, **Modifica destinatario** (permesso di
approvazione e accesso a Utenze):

1. Cerca o crea il destinatario in Utenze e scegli la qualifica; per Comuni ed enti
   spunta la conferma.
2. **Genera anteprima** e controlla il PDF: destinatario, qualifica e «Intestatario:
   nome – CF»; numero, importi e allegati sono quelli dell'avviso. Se il contribuente è
   registrato come «NOME eredi», la qualifica degli eredi dice «erede di NOME».
3. **Salva copia e ritira originale**. La copia compare sotto l'originale, che diventa
   «Sostituito dalle copie»: le sue bozze PEC e raccomandata non partite vengono
   annullate, gli invii già fatti restano nello storico. Se la raccomandata
   dell'originale si sta eliminando su Posta Online, la copia potrà partire dopo.
4. Per un altro erede: **Aggiungi un destinatario**.
5. Registra il **protocollo della copia**, poi PEC (alla PEC del destinatario) o
   raccomandata (al suo indirizzo, mai il secondo indirizzo). Le PEC aggiuntive restano
   sull'originale.

Una copia non partita si annulla da sola; l'originale si annulla solo se nessuna copia
è partita.

## Problemi frequenti

| Messaggio | Azione |
| --- | --- |
| «contiene già superfici o indici» | Annulla l'importazione precedente |
| «I dati dell'annualità sono cambiati» | Ricalcola il riparto |
| «riparto superato» | Annulla l'avviso e preparane uno nuovo |
| «Chromium non disponibile» | Verifica il browser nel container backend |
| «PEC da decidere» | Scegli la PEC in Invii → Destinatari |
| «Contribuente senza PEC» | Usa la raccomandata |
| «PEC aggiuntiva ritirata o non registrata per il contribuente» | La PEC aggiuntiva è stata ritirata: il messaggio non parte. Riaggiungila in Invii → Destinatari se serve |
| «L'indirizzo è ora la PEC principale» | Usa la PEC dell'avviso: l'indirizzo non è più aggiuntivo |
| «Al massimo 3 PEC aggiuntive attive per contribuente» | Ritira una PEC aggiuntiva prima di aggiungerne un'altra |
| Indirizzo postale «Incompleto» | Leggi «Manca: …» in Invii → Destinatari; per la provincia usa *Usa provincia XX* o la scheda del contribuente |
| «Classificare il contribuente come Comune, altro ente o privato» | Classificalo nel dettaglio dell'anno, scheda Riparto |
| «testo dell'avviso per gli altri enti (o per i privati) … mancanti» | Scrivi quel testo in Prepara gli avvisi, passaggio 2 |
| «allegati oltre 70 MB non riducibili» | Ghostscript manca nel container backend: ricostruisci l'immagine |
| Lotto Poste rifiutato oltre 7 MB | Usa la PEC o crea il lotto senza mappe |
| «Scegliere l'account Poste del lotto» | Indica l'account Posta Online |

## Rilascio e ritorno indietro

1. Backup del database.
2. Migrazioni `20261207_1000`, poi `20261209_1200` e `20261209_1300` per gli
   invii (nuove colonne e tabelle; `batch_item_id` delle prenotazioni Poste
   diventa facoltativo); `20261210_1000` per la dashboard (`scope` dell'anno,
   `private` del contribuente; valori nulli, nessun dato riscritto); `20261210_1200`
   per Comuni, enti e privati (`category` del contribuente, testi
   `notice_text_ente` e `notice_text_privato` dell'anno; i contribuenti già privati
   diventano `privato`, i pubblici tornano da classificare).
   `20261210_1600` per il secondo indirizzo postale (cinque colonne `second_*` del
   contribuente, vuote). `20261214_1000` per le PEC aggiuntive (nuova tabella
   `ruolo_scarichi_extra_pecs`) e `20261214_1100` per PEC e raccomandata dello
   stesso avviso (funzione del trigger `gaia_comm_cross_channel`); il worker
   communications deve leggere la nuova tabella (`deploy/communications/worker-grants.sql`).
3. Per la PEC: aggiungere `scarichi` agli `allowed_modules` dell'account PEC e
   verificare il limite di dimensione del gestore (fino a ~135 MB di messaggio).
4. `make bootstrap-sections` per i tre permessi.
5. Controllo di `/ruolo/scarichi` con un utente viewer e uno admin.

Per tornare indietro basta ripubblicare la versione precedente: le tabelle
restano inutilizzate. Il downgrade **elimina** dati e avvisi degli scarichi.
