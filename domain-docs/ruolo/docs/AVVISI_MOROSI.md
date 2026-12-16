# Avvisi morosi

Pagina `/ruolo/morosi`, permesso `ruolo.tributi.view`. Sola lettura: non crea
debiti, atti o invii e non ha tabelle proprie. Codice in
`backend/app/modules/ruolo/morosi/` e `frontend/src/components/ruolo/morosi/`.

## Fonti

| Dato | Fonte |
|---|---|
| Residuo, stato, scadenza, rateizzazione | inCASS (`ana_payment_notices`), all'ultima sincronizzazione |
| Atti, invii, PDF, cartoline, notifica, STEP | Registro avvisi (`ruolo_notice_*`) |
| Decesso | Utenze (`data_decesso` o `capacitas_deceduto`) |

Il CSV degli avvisi morosi del Consorzio e una fotografia del 2023: serve a
importare gli atti, non a calcolare quanto e dovuto oggi.

## Cosa Conta Come Moroso

- Avviso inCASS di un ruolo ordinario, con residuo maggiore di zero e scadenza
  passata. Senza scadenza in inCASS l'avviso resta nel conto.
- Fuori dal totale, ma visibili nella scheda del contribuente: ruoli speciali
  (2525, 2626, 7700, 7890, 99xx), avvisi non scaduti e crediti. I ruoli speciali
  seguono la regola di `capacitas_role_codes.py`: esclusi dalla morosita finche
  non c'e una rettifica esplicita.
- I crediti non riducono il residuo degli altri avvisi.
- Il residuo rateizzato e compreso nel totale e indicato a parte.
- Gli avvisi senza contribuente collegato o con importo illeggibile sono contati
  in `unassigned` e `unreadable` e segnalati in pagina.

La pagina parte dal 2018. Gli anni 2011-2017 sono quasi tutti cartelle (ultimo
invio `CAR` in inCASS) e si vedono cambiando il filtro.

La ricerca funziona come in Avvisi: parte da sola 350 ms dopo l'ultima modifica,
con almeno 3 caratteri nel testo e anni di 4 cifre; Reset torna ai filtri
iniziali. Il clic su un contribuente apre la scheda in una modal senza perdere
ricerca e pagina; "Apri pagina" porta alla pagina `/ruolo/morosi/{soggetto}`.

## Collegamento Con Gli Atti

Un atto riguarda un avviso solo se ne riporta il numero inCASS (prime 14 cifre:
la quindicesima e di controllo) o se un operatore ha collegato la posizione; in
questo caso vale il collegamento. Nome e codice fiscale non bastano. Gli atti
riconciliati in un altro documento non contano.

Situazione di ogni avviso, dalla piu avanzata: `affidato_step`, `notificato`
(notifica perfezionata dall'operatore), `notifica_da_verificare`, `senza_atto`.
`senza_atto` significa che nel registro non c'e un atto per quell'avviso, non che
non sia mai stato inviato nulla.

La scheda mostra anche gli altri atti con lo stesso codice fiscale, per esempio
quelli su avvisi gia pagati, e gli aventi causa indicati negli Atti 2023.

## API

- `GET /ruolo/morosi`: filtri `q`, `year_from`, `year_to`, `situation`,
  `min_amount`, `order` (`residuo`, `nome`, `anno`), `page`, `page_size`. Anni e
  situazione scelgono gli avvisi prima del raggruppamento: i totali sono sempre
  la somma delle righe.
- `GET /ruolo/morosi/{subject_id}`: avvisi aperti e atti; 404 senza avvisi aperti.

## Prova Sui Dati Reali

2026-12-11, database locale con residui inCASS al 2026-09-20, Atti 2023 importati
in transazione annullata. Ruoli 2018-2020: 867 contribuenti, 1972 avvisi, 546.512
euro; 1369 avvisi (241.214 euro) citati da un atto, 603 (305.298 euro) senza atto.
Dal 2018 in poi: 4664 contribuenti e 3.877.000 euro. Elenco 0,6 s, scheda 0,06 s.

## Da Fare

Pulsante per aprire una pratica precompilata, quando «Pratiche e rateizzazioni»
sara in `main`.
