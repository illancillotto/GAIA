# Sicurezza
## Dati e autorizzazione delle copie per destinatario

Solo un operatore abilitato a Ruolo e Utenze con
`ruolo.tributi.manage_status` può creare la copia. GAIA risolve l’identità
dalla scheda Utenze e confronta l’impronta dell’anteprima con il PDF che
pubblica. Il recapito elettronico del destinatario viene verificato
nell’approvazione e dal worker. Le credenziali personali ICATASTO
dell’intestatario sono escluse dal PDF e dal corpo della copia. Il Registro
mantiene la posizione tributaria originaria e conserva gli invii precedenti.
[Contratto API](API_CONTRACT.md#copie-di-avviso-per-destinatario).


## Autorizzazione degli invii di prova

Ogni chiamata protetta delle istanze di collaudo verifica il bearer sulle API GAIA e l’accesso alla casella del canale. L’identità GAIA determina l’operatore locale cui attribuire l’azione. Il comando di invio verifica il database dedicato, il numero e il lotto del facsimile, il mittente e la versione della bozza. L’autorizzazione registra operatore e digest con `trial_dispatch`. L’approvazione individuale del compositore ordinario si applica agli invii degli avvisi effettivi. [Gestione dei servizi di prova](../../deploy/communications/trial/README.md).

## Integrazione archivio — rilasciata sul CED il 17 novembre 2026

Il recupero per email/PEC è autorizzato dal ciclo del 17 novembre: nessuna ricerca per nome, email o identificatori fra namespace. Si riusa la validazione del CF e la regola dell’utenza unica. Snapshot presenti ma corrotti/ambigui e accessi archivio non decifrabili restano esclusi. La query non scrive; il payload cifrato del documento e il PDF non sono aggiornati. Il PIN viene decifrato durante la composizione e compare nel corpo privato già previsto, mai nei nuovi metadati di provenienza, eventi o report. Le modifiche successive dell’archivio non sostituiscono il corpo già salvato e revisionato. [Accessi ICATASTO dall’archivio — 17 novembre](ARCHIVE_PORTAL_ACCESS_2026-11-17.md).

## Condizioni dei blocchi — 17 novembre 2026

ICATASTO è un valore enumerato, non un'espressione eseguibile. Usa i dati già
validati dal resolver: snapshot PDF prioritario; se assente, accesso univoco dell’archivio per CF valido del destinatario. Se manca
un accesso, il blocco è omesso anche dal testo semplice e gli eventuali logo
e link condizionali non sono incorporati. I segnaposto di anteprima non
soddisfano la condizione. Struttura e URL restano validati anche nei blocchi
nascosti; il MIME rifiuta condizioni non risolte. Permessi, approvazioni e
riservatezza delle credenziali restano quelli esistenti.

## Template grafici — 12 novembre 2026

Solo blocchi strutturati, nessun editor HTML libero, script, CSS arbitrario,
immagine esterna o upload di logo. Il logo CBO viene da un asset versionato;
il worker lo incorpora CID, senza richieste a siti terzi. Testi e URL sono
escapati nell’HTML e React rende i testi come contenuto. URL limitati a HTTPS
assoluto senza credenziali/controlli; i segnaposto sono ammessi solo nel testo.
L’apertura di un link nell’anteprima è un’azione esplicita e usa noopener/noreferrer.

Il corpo risolto può contenere il PIN: restano gli stessi permessi e requisiti
di riservatezza dell’archivio. Nessun PIN nei log, negli eventi o nei documenti
committati. Cambi grafici invalidano revisione/approvazione come ogni modifica
al corpo. Limiti MIME finali comprendono HTML, logo e codifica. Prove: [Template grafici e verifica finale](RICH_TEMPLATES_2026-11-12.md).


I modelli dell'ufficio possono includere il PIN del portale contribuenti,
come richiesto dall'operatore. Deriva dallo snapshot cifrato univoco del PDF oppure dall’archivio canonico se quello snapshot manca;
errori di decifratura o ambiguità non espongono valori negli errori/eventi.
Il corpo risolto è conservato in chiaro nell'archivio privato come PDF/MIME:
è un artefatto sensibile, non un secret provider né un campo cifrato separato.
Catalogo e proposte non contengono PIN personali. Accesso tramite i permessi
Communications esistenti; nessun endpoint pubblico di decifratura.

RBAC GAIA separa lettura, gestione Tributi e amministrazione provider. Account
filtrati per canale/modulo/utenti; worker ricontrolla approvatore attivo e
autorizzato. Routing: esplicito, default Ruolo, default canale; niente failover.

Secret reference senza traversal; password/token solo da file readonly esterno,
senza symlink e bounded. Nessun segreto provider nel DB, nessuna cifratura con
chiave nel DB. Secret store e rinnovo OAuth2 gestiti dall'operatore autorizzato.
API admin restituisce il riferimento, mai contenuto dei secret.

SMTP/IMAP TLS implicito o STARTTLS obbligatorio con verifica certificati.
Errori normalizzati; testo delle eccezioni non persistito. Eventi senza
credenziali/corpo completo. Destinatario singolo validato, niente header injection,
CC/CCN o HTML libero; template senza espressioni/include/attributi eseguibili.

Preview/originali autenticati, no-store/nosniff, nessun URL pubblico. Byte,
pagine e pixel bounded. Approvazione con hash, versione e conferma esplicita; lock, idempotenza
e fencing contro concorrenza/replay. La ricevuta client di rendering non
certifica il comportamento umano: dichiarazione individuale distinta.

CMS con CA esplicita e pin SHA256 del certificato firmatario approvato.
Senza trust nessuna consegna certificata. XML senza DTD, correlazione tecnica
non basata sull'oggetto. DSN ordinarie potenzialmente falsificabili, senza
effetti giuridici. Conservare originali non verificati.

Backup DB include snapshot, MIME, EML, eventi e Registro; trust/secret separati.
L'ente definisce conservazione/accessi/export e distruzione; nessuna scadenza
legale o cancellazione automatica. Il DB privato non è presentato come sistema
di conservazione a norma già accreditato.

Overlay worker: UID10001, root filesystem readonly, cap_drop ALL,
no-new-privileges, limiti CPU/memoria/PID, secret solo al worker, nessuna porta.
SQL allowlist senza DDL/DELETE/UPDATE tributi; validare dipendenze sul rilascio.
La lettura di `application_users` è limitata a `id`, `role`, `is_active` e
`module_ruolo`. Il controllo dell'approvatore nel worker usa `load_only` con
`raiseload=True`: password, username e recapiti non vengono caricati e non
sono concessi al ruolo DB del worker. I super amministratori mantengono la
precedente semantica di accesso ai moduli anche senza flag individuale.
Firewall di egress ai soli endpoint approvati da applicare nel CED; nessun
Docker socket o credenziale CED al worker.

Verifica finale: npm audit produzione senza vulnerabilità note alla data della
prova, senza equivalenza con un audit formale. Il connector NAS condiviso
mantiene la policy host-key preesistente e legge la sorgente in memoria prima
del controllo32MiB Communications: verificare identità SSH, dimensioni e budget
risorse nel collaudo CED. Nessuna modifica a questo servizio condiviso durante
la chiusura. Matrice dei controlli locali in FINAL_REVIEW.md.

Nel successivo rilascio del 4 novembre i file di configurazione e backup
restano protetti sul CED; non stampare `docker inspect`, Compose risolti o
override completi, perché possono contenere segreti. Un output preparatorio
ha esposto credenziali dei vecchi override: incidente segnalato e rotazione
coordinata ancora da completare, come registrato in OPEN_DECISIONS e nel
[report operativo](DEPLOYMENT_REPORT_2026-11-04.md). Nessun valore è incluso
nei documenti o nei commit.

## Registro recapiti tipizzati (checkout 04/11/2026)

La classificazione richiede amministratore attivo, modulo Ruolo e vista Tributi;
non è disponibile a chi può solo comporre. API versionata, lock dell'anagrafica,
FK/check e audit before/after nella stessa transazione. Le fonti sono riferimenti
a verifiche amministrative, non una certificazione automatica di titolarità.
Nessuna verifica SMTP o invio è stata effettuata. Report 2021 con dati personali
conservato fuori dal repository. I dati legacy misti richiedono backfill esplicito:
la migrazione non trasforma email in PEC. CONTACT_CLASSIFICATION_2026-11-04.md.
