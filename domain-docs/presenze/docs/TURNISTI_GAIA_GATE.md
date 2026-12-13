# Turnisti GAIA e GATE

Per lo stato del rilascio precedente vedere il report operativo GATE
`docs/TURNISTI_RELEASE_2026-10-05.md`. L'estensione senza scadenza descritta qui
è ora applicata in produzione, dopo autorizzazione esplicita dell'utente.

Nelle Giornaliere GATE, **Gestisci turnisti** permette di selezionare collaboratore,
tipologia e date. Le date iniziali coprono tutto il mese; due date uguali assegnano
un singolo giorno. Le tipologie disponibili sono Acquaiolo, Adduttore, Telecontrollo,
Tecnico/Turnista e Non turnista. GATE mostra le date in `gg/mm/aaaa` e invia
date ISO. L’amministratore limitato può scegliere i membri e i responsabili
delle proprie squadre. La sola presenza in una giornaliera di squadra non
abilita l’assegnazione al collaboratore.
GAIA offre lo stesso controllo nel dettaglio della giornaliera e una T nella matrice.

## Regole

- Acquaiolo e Telecontrollo usano 420 minuti. Adduttore e i giorni di turno
  del Tecnico/Turnista usano il teorico INAZ giornaliero. Un teorico assente
  richiede verifica. Dal 26/08/2026 la soglia del buono è di 420 minuti
  effettivamente lavorati, anche quando parte del lavoro cade oltre il teorico.
- Timbrature INAZ complete e positive attestano il turno. Una durata inferiore al teorico lascia minuti mancanti.
  Sotto 420 minuti lavorati il buono automatico vale zero. Timbrature mancanti, incomplete o
  sovrapposte: verifica bloccante e nessun buono automatico.
- Una timbratura ripetuta nello stesso verso entro 10 minuti da una coppia
  completa non annulla il turno: valgono la prima uscita e l'ultima entrata, come
  in INAZ. Esempio: 06:52–14:01 più una seconda uscita alle 14:02 vale 06:52–14:01.
  La riga resta visibile e la diagnostica INAZ non viene rimossa. Oltre i 10
  minuti la giornata resta da verificare. GATE applica la stessa regola.
- Buono manuale e buono da turno danno complessivamente un solo buono nella giornata.
- Mattina e sera usano la stessa durata; non si deduce un'entrata obbligatoria né
  una pausa non timbrata. L'alternanza settimanale comunicata non richiede di
  cambiare il flag ogni settimana. Senza calendario e settimana di partenza
  attestati non si genera un'anomalia di rotazione presunta.
- Si preservano le categorie di ore notturne/festive. Oltre il teorico applicabile, i minuti
  sono separati come eccedenza: rimangono applicabili i controlli ordinari
  sull'autorizzazione dello straordinario.
- Una giornata senza timbrature con codice INAZ SAB/DOM/RIPTURN/SMONTO è riposo,
  senza ore lavorate né buono. Le assenze seguono il riconoscimento INAZ già
  esistente; non si accetta un generico numero di minuti come giustificazione.
- Adduttore sui codici fissi `ADD_` (decisione HR del 10/12/2026, che sostituisce
  l'arrotondamento alla mezz'ora del 9/12): contano le timbrature, non la griglia INAZ.
  Il turno parte dalla prima entrata e dura il teorico INAZ. I minuti timbrati dopo
  sono straordinario da autorizzare solo da 30 minuti in su, come per gli altri turnisti. Se il turno ricostruito differisce
  dalla griglia, la giornata resta in analisi finché HR non registra l'orario reale in
  INAZ. `ADD_4`, `ADD_5` (turni liberi) e `ADD_SM` (riposo) seguono la regola generale;
  i tecnici sui codici `ADD_` mantengono la propria. Serra e Ortu sono assegnati
  Adduttore dal 1/11 al 30/11/2026.
- Un’assegnazione esplicita Adduttore vale anche per un tecnico in una giornata
  ordinaria OPE. La revoca esplicita conserva la precedenza sul profilo.

## Persistenza e precedenza

Le assegnazioni sono intervalli persistenti, separati dai record importati:
valgono anche per giornate importate successivamente. GATE comanda; GAIA non può
modificare intervalli sovrapposti a un'assegnazione GATE, inclusa la revoca `none`.
Tra assegnazioni della stessa sorgente prevalgono timestamp e identificativo del
comando. GATE attesta identità, record e timestamp sul server e ordina anche due
modifiche nello stesso millisecondo. Entrambi i trasporti GAIA applicano lo stesso
servizio idempotente con lock sul collaboratore.

ACK, errori e snapshot nuovi non cancellano l'assegnazione GATE. Gli errori
rimangono visibili. Dopo una revoca contro uno snapshot ancora turnista, GATE
azzera il diritto automatico e invalida i conteggi fino al nuovo ricalcolo GAIA.

La migrazione GAIA `20261003_1200` aggiunge `presenze_shift_assignments`; dipende
dalla revisione `20261002_1030`. La catena è stata rilasciata, insieme alla nuova
`20261005_1500` per la durata senza scadenza. Il checkout contiene altre modifiche
locali: i rilasci mirati hanno preservato ed escluso il lavoro degli altri team.


La revisione `20261119_1600` estende il vincolo sui tipi di assegnazione nel
ramo Alembic Presenze dopo `20261119_1200`. Il downgrade si ferma se esistono
assegnazioni Adduttore. L’API LAN e il job outbound applicano lo stesso comando
datato. Prima del rilascio della console GATE, entrambi i consumer e il
database devono accettare il nuovo tipo.

## Verifiche storiche di ottobre

Esiti, coverage full-file, matrice comportamento→test e problemi residui sono nel
[report coordinato](TURNISTI_COORDINATED_VERIFICATION_2026-10-05.md).
I risultati del report del 3 ottobre sono storici: non certificano il checkout
attuale. La coverage GATE legacy è stata chiusa; le regressioni del ciclo turnisti
sono state risolte nel [report slice](TURNISTI_COMPLEXITY_SLICES_2026-10-05.md).
Il gate globale osservato include regressioni Wiki dell'altro team, non assorbite
nella baseline. La verifica e l'applicazione operative senza scadenza sono nel
[report corrente](TURNISTI_OPEN_ENDED_2026-10-05.md).

## Contratto API

GATE usa `POST /api/admin/presenze/pending-actions`, con `action_type` =
`patch_daily_record`, `target_type` = `daily_record` e `target_id` della
 giornaliera autorizzata. Nel `payload`: `operation` = `set_shift_worker`,
`shift_worker_type`, `date_from`, `date_to` (date ISO nello stesso mese).
Per un'assegnazione senza scadenza inviare esplicitamente `date_to: null`:
la decorrenza vale anche nei mesi e negli anni successivi. Il campo non può
essere omesso. Gli intervalli con data finale restano ordinati nello stesso
mese. I dialoghi esistenti continuano a proporre intervalli mensili; la durata
senza scadenza è disponibile nel contratto API, non come nuovo controllo UI.
Identità, timestamp e command ID vengono attestati dal server: i valori
presentati dal client non possono cambiarli. Risposte: 201 salvato, 400 input
non valido/target assente, 401 non autenticato, 403 fuori scope o ruolo
insufficiente. L’assegnazione richiede console_admin/gateway_admin;
team_manager non può modificare questo attributo globale.

GAIA espone `POST /presenze/giornaliere/{record_id}/turnista` con body
`{"shift_worker_type":"acquaiolo","date_from":"2026-10-01","date_to":"2026-10-31"}`.
Risposta 200: giornaliera ricalcolata; 422 input non valido, 401 non autenticato,
403 permessi insufficienti, 404 record non visibile/assente, 409 intervallo GATE.
Il comando GAIA richiede ruolo admin/super_admin/hr_manager, modulo Presenze
e record visibile. Essere proprietario della sola giornata non autorizza
l’assegnazione della persona su un intervallo. UI e API applicano lo stesso limite.
LAN e outbound applicano lo stesso servizio con metadati GATE attestati.
I record restituiscono tipo, sorgente, versione delle regole e provenienza del
buono; `shift_covered_absence_minutes` trasporta la copertura riconosciuta da GAIA.

La migrazione aggiuntiva `20261005_1500`, dopo `20261003_1200`, rende nullable
la data finale. Il downgrade rifiuta di procedere se esistono assegnazioni
senza scadenza: occorre prima chiuderle esplicitamente, senza perdita silenziosa
dei dati. Sovrapposizioni, revoche, precedenza GATE e retry conservano la
semantica precedente anche con estremi aperti.

La richiesta corrente è di assegnare nove acquaioli dal **01/09/2026**, senza
scadenza. È **DONE**: rilascio e inserimento reale completati, snapshot settembre
e ottobre verificati e agosto senza flag. Il dettaglio dei controlli è nel
[report assegnazioni permanenti](TURNISTI_OPEN_ENDED_2026-10-05.md).

## Piano storico del ciclo di ottobre

- [x] Modelli, API, regole, sincronizzazione, UI e test implementati e rilasciati.
- [x] Review architetturale: nessuna dipendenza applicativa nuova, nessuno stack parallelo.
- [x] Verifica funzionale e coverage full-file completate.
- [ ] Quality gate globale GAIA: regressioni Wiki dell'altro team fuori scope;
  il perimetro turnisti passa. Vedere il report corrente sulle assegnazioni permanenti.
- [x] Rilascio coordinato autorizzato; catena Alembic applicata fino a `20261005_1500`.
- [x] Verifica live dei nove collaboratori richiesti: flag settembre/ottobre presente,
  agosto senza flag, decorrenza e scadenza NULL confermate nella persistenza GAIA.

L'alternanza settimanale è una pratica comunicata, non un calendario attestato.
Le eccezioni per tipologia e più turni nella stessa giornata non sono state
richieste né introdotte; il conteggio attuale resta massimo un buono/giornata.


## Correzione slice successiva

Il 2026-10-05 sono state rimosse le19regressioni del ciclo, senza cambiare
baseline/soglie. Risultati e stato corrente: [report slice](TURNISTI_COMPLEXITY_SLICES_2026-10-05.md).
Gli esiti precedenti restano storici; il gate globale include lavoro Wiki unrelated.
