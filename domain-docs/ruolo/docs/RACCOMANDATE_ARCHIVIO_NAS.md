# Raccomandate d'archivio nella pagina Raccomandate

Stato: 14 dicembre 2026.

La pagina `/ruolo/raccomandate` elenca in un'unica lista, cercabile, sia le raccomandate
Posta Online sincronizzate da Poste sia quelle note solo dall'archivio dell'ufficio.
Ogni raccomandata d'archivio indica l'origine, la procedura e, se c'è, l'atto.

## Origini

| `source_system` | Fonte | Categoria | Procedura |
|---|---|---|---|
| `registro_atti_2023` | Lettere degli atti 2023 nel registro avvisi (`atti_2023_invii`), a loro volta importate dalle distinte sul NAS | `atti_2023` | Atti 2023 · solleciti ruoli 2018-2019-2020 (ottobre 2023), con numero d'atto, codice fiscale, anni, stato della notifica e cartoline del registro |
| `nas_riordino_2024` | Ricevute di accettazione delle spedizioni del Riordino (NAS `RIORDINO FONDIARIO/.../SPEDIZIONI_ONLINE`) assenti in GAIA | `riordino_fondiario` | Riordino fondiario Marrubiu · pubblicazione finale luglio 2024 |
| `nas_cartoline` | Indice `SCANSIONI CARTOLINE/Cartoline.xlsx` per i numeri che GAIA non conosce | `archivio_cartoline` | Dalla serie del numero: 619590-619608 = solleciti ruoli 2022-2023 via Posta Online (nov 2024 - apr 2025); altre serie = procedura non identificata |

Le Riordino d'archivio usano la categoria già esistente, quindi compaiono anche nella
sezione Raccomandate del Riordino, dove si collegano a mano alle anagrafiche.

## Regole

- Nessun collegamento per nome: una raccomandata d'archivio non ha avviso, non entra
  nell'abbinamento automatico, nella coda anomalie, nel recupero spese
  (`not_recoverable`) né nel registro avvisi. Associazione e cambio di categoria
  rispondono 409.
- Un numero di raccomandata già presente in GAIA, da qualunque fonte, non viene
  aggiunto una seconda volta. Una cartolina di una lettera degli atti 2023 o di una
  raccomandata Posta Online resta quindi sulla riga esistente.
- La cartolina dice solo quando è stata scansionata: la data di invio resta vuota.
- La ricerca libera copre anche numero d'atto, codice fiscale, procedura e nome del
  file d'archivio (`raw_payload_json.archive`, solo per le righe d'archivio).
- Riepilogo: `GET /ruolo/tributi/raccomandate/summary` restituisce anche `atti_2023` e
  `archivio_cartoline`; `riordino` conta la sola categoria Riordino; le anomalie
  restano le raccomandate Posta Online non associate e non classificate.
- In pagina «Solo anomalie» è spento all'apertura; il filtro Categoria ha le voci
  Atti 2023 e Solo cartolina.

## Import

```
python -m app.scripts.import_registered_mail_archive --atti-2023 \
    --riordino riordino_da_importare.csv --cartoline cartoline_da_importare.csv [--apply]
```

Senza `--apply` è una prova a vuoto. Il comando è idempotente: chiave
`(source_system, source_shipment_id)`; per le lettere degli atti è l'id del tentativo
del registro, per le altre il numero di raccomandata. Le lettere degli atti si importano
per prime.

File di ingresso, preparati dai file del NAS (UTF-8, con intestazione):

- ricevute Riordino: `file,accepted,tracking,name,comp,address,city,cap`, una riga per
  destinatario letta dalle `RicevutaAccettazione*.pdf`, solo per le ricevute che non
  corrispondono alle 1.258 raccomandate Riordino già sincronizzate da Poste;
- cartoline: `scan_date,tracking,surname,name,address,file`, una riga per voce di
  `Cartoline.xlsx`. Le cartoline della serie Riordino (619577-619578) sono lasciate alle
  ricevute.

Nessuna migrazione: le righe usano `ruolo_tributi_registered_mails`.
