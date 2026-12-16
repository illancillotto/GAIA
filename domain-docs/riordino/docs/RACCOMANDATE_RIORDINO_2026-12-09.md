# Raccomandate del Riordino fondiario

Data: 2026-12-09.

## Contesto

L'archivio Poste Online importato in Ruolo contiene anche le raccomandate
spedite dall'Ufficio Riordino, ad esempio le spedizioni del 26/07/2024 e del
05/08/2024. Non sono solleciti tributari: il matcher non trova un avviso e le
conta come anomalie della console `/ruolo/raccomandate`.

## Categoria in Ruolo

- `ruolo_tributi_registered_mails` ha le colonne `category`,
  `category_reason`, `category_updated_by` e `category_updated_at`.
  L'operatore può impostare solo `riordino_fondiario`. Dal 14/12/2026 l'import
  d'archivio usa anche `atti_2023` e `archivio_cartoline`, che nessuno può
  togliere o cambiare (vedi `../../ruolo/docs/RACCOMANDATE_ARCHIVIO_NAS.md`).
- Le 1.301 ricevute Riordino 2024 assenti in GAIA sono importate dal NAS
  (`source_system = nas_riordino_2024`) con la stessa categoria: compaiono qui
  e si collegano a mano alle anagrafiche, ma non si declassano.
- `POST /api/ruolo/tributi/raccomandate/category` classifica o declassa singole
  raccomandate o intere spedizioni. Richiede la sezione
  `ruolo.tributi.manage_status`. L'operazione è tutto-o-niente:
  - non si classifica una raccomandata associata ad avvisi o collegata a un
    sollecito del Registro;
  - non si declassa una raccomandata collegata a un'anagrafica nel Riordino.

  Le raccomandate in conflitto tornano nella risposta `409`.
- Una raccomandata classificata:
  - esce dalle anomalie;
  - viene contata a parte nel riepilogo (`riordino`, solo la categoria Riordino);
  - non è rivalutata dal matcher alle reimportazioni;
  - non può essere associata ad avvisi né collegata al Registro finché la
    categoria resta.
- Una raccomandata aggiunta da una reimportazione eredita la categoria se tutte
  le raccomandate già salvate della stessa spedizione la hanno (vedi
  `domain-docs/elaborazioni/docs/POSTE_REGISTERED_MAIL_RECOVERY.md`).
- La lista `GET /api/ruolo/tributi/raccomandate` accetta
  `category=tributi|riordino_fondiario|atti_2023|archivio_cartoline`. Con `anomalies_only=true` e senza
  categoria mostra solo le raccomandate tributarie non associate.

## Ricerca e collegamenti nel Riordino

- La pagina `/riordino/raccomandate` richiede la sezione
  `riordino.raccomandate`. Mostra le sole raccomandate classificate, con
  ricerca per nome, codice fiscale, indirizzo, comune, tracking e spedizione,
  filtro per data di invio e stato di collegamento.
- Il collegamento all'anagrafica è salvato in `riordino_registered_mail_links`
  e non modifica `subject_id` della raccomandata in Ruolo.
- I collegamenti richiedono la sezione `riordino.raccomandate.manage`. Sono di
  due tipi:
  - `tax_code`: automatico, solo quando il codice fiscale del destinatario
    corrisponde a un unico soggetto. Una persona per codice fiscale o una
    ditta per codice fiscale o partita IVA. `GET .../tax-code-links/preview`
    simula senza scrivere, `POST .../tax-code-links` applica.
  - `operator`: scelto dall'operatore, tra i candidati con lo stesso codice
    fiscale o con la ricerca in anagrafica (`GET .../subjects?q=`).
- Le corrispondenze ambigue, i codici fiscali assenti in anagrafica e le
  raccomandate senza codice fiscale restano da collegare a mano.

## Rilascio

La classificazione dei dati di produzione non fa parte del rilascio del codice.
Va eseguita dopo il deploy, sulle spedizioni confermate dall'Ufficio Riordino.
