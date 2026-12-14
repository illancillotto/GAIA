# Architettura

## Requisiti principali

- Ogni anno è un dato: nessuna tabella, pagina o costante per un anno specifico.
- Le annualità si creano in qualsiasi ordine e si copiano avanti e indietro.
- Un riparto approvato non cambia; una correzione produce una nuova versione.
- Uno stesso debito (anno e CF) sta in un solo avviso attivo.

## Riuso

| Esigenza | Componente GAIA |
| --- | --- |
| Soggetti | `ana_subjects`, collegati solo per CF/P.IVA esatto e univoco |
| Permessi | Modulo `ruolo` e sezioni `ruolo.scarichi.*` |
| PDF | Chromium e intestazione degli avvisi Ruolo |
| Errori e transazioni API | `_command` delle route Ruolo |
| MCP | Catalogo live in sola lettura |
| Registro avvisi | `ruolo_notice_*`, `source_system = gaia_scarichi`, al protocollo |
| PEC ed email | Modulo `communications`, sorgente `scarichi` |
| Raccomandate | Lotti Posta Online, `scarichi_notice_id` sulle prenotazioni |

Non riusati: `ruolo_avvisi` e gli avvisi cumulativi, perché richiedono una
posizione irrigua inCASS.

## Tabelle

| Tabella | Contenuto |
| --- | --- |
| `ruolo_scarichi_years` | Importo, fonte, atto, testi, autorizzazione avvisi, chiusura |
| `ruolo_scarichi_indexes` | Indici di tipologia e bacino per anno |
| `ruolo_scarichi_payers` | Contribuente, recapiti, sospensione, importo già richiesto |
| `ruolo_scarichi_imports` | File originale, hash, righe lette e anomalie |
| `ruolo_scarichi_areas` | Superfici con provenienza, riga di origine e verifica |
| `ruolo_scarichi_runs`, `_run_payers` | Riparto e dettaglio copiati per valore |
| `ruolo_scarichi_notices`, `_notice_positions` | PDF, hash, stato e annualità incluse |
| `ruolo_scarichi_attachments`, `_notice_attachments` | Planimetrie e dettagli aree, comuni a tutti gli anni, congelati negli avvisi definitivi |
| `ruolo_scarichi_holders` | Destinatario intestatario per codice fiscale (erede, coobbligato, nuovo intestatario); snapshot sull'avviso |
| `ruolo_scarichi_audit` | Chi, cosa, valori prima e dopo, motivo |

`lineage_id` identifica la stessa superficie negli anni copiati. Le copie nascono
non verificate e senza importi, atti, sospensioni o richieste precedenti.

## Stati

- Annualità: aperta o chiusa, e separatamente avvisi autorizzati o no.
- Riparto: `calculated`, `approved`, `superseded`.
- Avviso: `draft`, `final`, `cancelled`. Una rettifica è un annullamento seguito da un nuovo avviso.
- Trasmissione: solo il riferimento di protocollo registrato a mano.

## Decisioni

**ADR-1, collocazione in Ruolo.** Il riparto produce importi e avvisi, quindi sta
in Ruolo. La parte territoriale potrà vivere in Catasto quando ci saranno
geometrie: un secondo menu oggi mostrerebbe gli stessi dati. Da confermare con gli uffici.

**ADR-2, configurazione copiata per anno.** Ogni anno possiede le proprie righe,
invece di intervalli di validità. Costa più righe ma un anno si legge e si
corregge senza effetti sugli altri.

**ADR-3, riparto per valore.** Il riparto salva indici, superfici e recapiti usati:
resta leggibile anche se i dati dell'anno cambiano.

**ADR-4, testi dell'ufficio.** Il modello contiene solo intestazione e tabelle.
Testo e modalità di pagamento si inseriscono per anno e sono obbligatori per il definitivo.

**ADR-6, intestazione per codice fiscale con snapshot sull'avviso.** L'erede, il
coobbligato o il nuovo intestatario si sceglie una volta per contribuente
(`holders.py`, comandi in `holder_commands.py`); ogni ridisegnatura copia il
destinatario e la sua lettera sulle colonne `recipient_*` dell'avviso, che PEC,
Poste, Registro e controlli leggono senza tornare alla tabella. Le stesse colonne
serviranno alle copie dei definitivi. La lettera riusa `qualified_recipient` dei ruoli.

**ADR-7, copia per destinatario come nuova riga dell'avviso.** «Modifica destinatario»
su un definitivo crea una riga `ruolo_scarichi_notices` con `copy_of_id` verso
l'originale (`recipient_copies.py`, route `scarichi_copy_routes.py`): stesso numero
(unicità parziale sui soli originali), posizioni e allegati copiati, colonne
`recipient_*` del destinatario. Il resto del modulo vede una copia come un avviso
definitivo: PEC (`scarichi_source.delivery_key` distingue la chiave), Poste
(`poste_dispatch_scarichi` usa il nome di spedizione dell'erede), Registro (documento
proprio), ZIP e PDF (nome con il CF del destinatario). L'originale viene ritirato
con gli helper condivisi `cancel_postal`/`cancel_digital` di
`notice_recipient_retirement.py` e marcato `replaced_at`. Il trigger
`gaia_comm_cross_channel` non cambia: la chiave della copia è diversa da quella
dell'originale.

**ADR-5, una richiesta per contribuente.** La generazione massiva è guidata dalla
pagina: un errore resta isolato e ripetere l'operazione riprende da dove era arrivata.
