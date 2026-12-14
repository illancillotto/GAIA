# Destinatari delle copie singole e degli avvisi cumulativi

Da **Modifica avviso**, aprire un avviso definitivo GAIA e scegliere
**Avviso cumulativo**. **Copia singola** prepara invece una copia
dell’avviso di partenza per il destinatario scelto. La ricerca degli avvisi
da includere nel cumulativo accetta numero, codice CNC, numero inCASS
collegato, codice utenza, nominativo e codice fiscale. Si possono
aggiungere anche posizioni importate nel Ruolo e collegate a Utenze, comprese
quelle di altre annualità e utenze. Gli avvisi scelti sono contrassegnati con
**Incluso** nei risultati. Il **Riepilogo cumulativo** mostra il numero di
avvisi, le posizioni e la somma dei residui prima delle spese di notifica.

La ricerca del destinatario per nome, codice fiscale o partita IVA comprende
tutta l’anagrafica Utenze. Le schede inattive e duplicate mostrano il relativo
stato. Con più di 20 risultati, **Successiva** e **Precedente** scorrono le
pagine della stessa ricerca. Per la copia singola e per il cumulativo si seleziona una scheda attiva
e si indica la qualifica **Erede**, **Coobbligato** o **Nuovo intestatario**.
Con **Nuovo intestatario**, il PDF indica «in qualità di nuovo intestatario
in sostituzione di» seguito dal nome dell’intestatario originario.
Se il destinatario manca,
**Crea destinatario in Utenze** lo inserisce nell’anagrafica e lo seleziona
dopo il salvataggio. Per ogni destinatario, indicare il rapporto con ciascun
intestatario originario. Ogni posizione inclusa deve avere lo stesso insieme
di destinatari. Se gli insiemi differiscono, preparare cumulativi distinti.
Se una posizione compare anche in un altro avviso GAIA ancora attivo,
risolvere la sovrapposizione prima di preparare il cumulativo. Sotto l'errore,
il riquadro **Avvisi doppi** elenca gli altri avvisi attivi con le stesse
posizioni. **Annulla doppione mai spedito** richiede un motivo e vale solo per
un doppione che riporta soltanto posizioni dell'avviso aperto e che non ha
pratiche Poste, invii PEC o email non annullati, tentativi o prove di notifica
(la prova «documento generato» non conta). Il doppione non viene cancellato:
diventa archiviato, il suo documento nel Registro viene riconciliato nell'avviso
aperto e lo storico di entrambi registra l'azione `cancel_unsent_duplicate`.
Un doppione già in spedizione mostra il motivo per cui non è annullabile.
Le posizioni affidate a STEP possono essere incluse nel cumulativo e
inviate ai destinatari selezionati. Nei candidati PEC ed email il badge
continua a indicare la gestione STEP. Restano applicabili le verifiche di
saldo, collegamenti e storico previste per l’invio.

Nel campo **Numero del nuovo avviso** si può indicare un numero manuale da
1 a 15 cifre, con almeno una cifra diversa da zero. GAIA verifica la
disponibilità del numero e del codice di pagamento TD 896, anche in presenza
di zeri iniziali. Con il campo vuoto, la bozza riserva un nuovo numero dal
progressivo GAIA dell’anno di emissione. Con una sola annualità il numero
automatico contiene le sue ultime due cifre. Con due
o più annualità contiene la prima e l’ultima secondo la regola multiannualità
GAIA, per esempio `2225` per il periodo 2022–2025. Il documento conserva tutte
le annualità incluse. **Prepara anteprime del cumulativo** apre la verifica
delle copie con il totale comprensivo delle spese di notifica. Il contatore
indica quante anteprime sono state aperte. **Torna alla selezione** permette
di rivedere avvisi, destinatari e qualifiche prima di preparare una nuova
bozza. Dopo aver aperto l’anteprima di ogni copia, è disponibile
**Salva cumulativo e ritira originali**. Il bollettino TD 896 riporta il nominativo
nel campo **Eseguito da** con la qualifica per ciascun intestatario.
La pubblicazione controlla l’impronta delle anteprime e rilegge le posizioni
prima di ritirare gli originali dalle code. Lo storico degli invii resta nel
Registro. Le copie sono disponibili nei flussi Poste, PEC ed email secondo
i recapiti registrati e le verifiche di ciascun canale. Per Poste occorre
attendere l’esito della rimozione delle eventuali bozze originali.
Le bozze private ordinarie 2022/2023 continuano a seguire la verifica dedicata.

Le qualifiche devono entrare per intero nel riquadro di entrambi i tagliandi
TD 896. Se il PDF segnala che il testo non entra, ridurre il numero di
intestatari inclusi nel cumulativo.

## Dettaglio degli avvisi inclusi

Sotto il residuo di ogni posizione l'elenco «Avvisi inclusi» mostra le voci
diverse da zero: tributi 0648 manutenzione, 0668 irrigazione, 0985 istituzionale,
maggiorazione, interessi e, in negativo, il pagato. Sono i valori della
fotografia salvata dall'avviso (`importo_totale_*`) e del conto attuale.

## Maggiorazioni e interessi

Nel riepilogo del cumulativo la casella **Includi maggiorazioni e interessi** è
attiva per default. Spenta, la bozza (`include_surcharges: false`) chiede per
ogni posizione il residuo meno maggiorazione e interessi (mai sotto zero): il
PDF li riporta a zero, la fotografia salva la quota esclusa in `waived_amount` e
`surcharges_waived: true`. Il pagamento del cumulativo salda comunque le
posizioni originali; al momento dell'incasso il saldo attuale di ogni posizione
deve valere ancora importo del cumulativo + quota esclusa.

## Avvisi senza intestatario collegato

Il Ruolo collega gli avvisi a Utenze per codice fiscale. Con un codice non valido
(«M», «C», ...) l'avviso resta senza intestatario e il cumulativo lo rifiuta
(«L'avviso deve avere un intestatario ... collegato a Utenze»). Sotto l'errore il
pannello **Collega a un'anagrafica** cerca il soggetto in Utenze, anche con CF
fittizio `CODFISCASS` (vedi `CREA_AVVISO.md`), e lo assegna alle posizioni senza
intestatario (`POST /ruolo/tributi/solleciti/cumulativi/avvisi/{id}/intestatario`).
Vale per gli avvisi GAIA e per le posizioni importate. Non collega posizioni con
codice fiscale valido né sostituisce un intestatario già presente. Audit
`ruolo_avviso_collegato` sull'anagrafica scelta.

## Relazioni e pagamento

Il cumulativo conserva numero e codice cliente TD 896, importo e spesa di
notifica. Ogni posizione punta all’avviso tributario del Ruolo. Per i solleciti già
generati da GAIA conserva anche il riferimento al documento di origine.
Ogni copia punta al destinatario di Utenze e conserva la qualifica per ciascuna
posizione. Il vincolo sulla posizione tributaria impedisce di includere lo
stesso debito in due cumulativi. Tutte le copie condividono numero, codice
cliente e importo e hanno identificativi di spedizione distinti.

La registrazione del pagamento cumulativo richiede il permesso di gestione
pagamenti, il numero o il codice cliente, l’intero importo del bollettino,
la data e il riferimento effettivo dell’accredito. GAIA registra una quota
contabile per ciascuna posizione e ritira le copie dalle code. Il riferimento
identico consente una ripetizione idempotente. Se un saldo è cambiato dopo
l’emissione è necessaria una riconciliazione. L’eventuale spesa di notifica
rimane nel totale del cumulativo e nelle evidenze della registrazione.
Lo stato contabile GAIA resta saldato quando l’accredito integrale è
collegato alle posizioni, anche durante l’attesa dell’allineamento dei
residui inCASS.

L’endpoint dedicato è `POST /ruolo/tributi/solleciti/cumulativi/{numero_o_codice}/pagamento`.
La procedura ordinaria di importazione degli accrediti gestisce le posizioni
singole. L’import automatico del riferimento cumulativo richiede un raccordo
con il tracciato di rendicontazione in uso all’ente.

**Modifica avviso** su una copia di un cumulativo già pubblicato usa il
cumulativo stesso come avviso di partenza: la nuova copia mantiene numero,
importo e posizioni del cumulativo, entra fra i suoi destinatari con la
qualifica scelta e viene rifiutata se il destinatario ha già una copia dello
stesso cumulativo. Un avviso originale ritirato nel cumulativo non è più
modificabile: l'errore indica il numero del cumulativo da aprire. Nella pagina
Solleciti gli avvisi ritirati riportano **Modificato con nuovo intestatario**
con i destinatari attivi e il numero del cumulativo o dell'avviso che li
sostituisce.
