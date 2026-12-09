# Guida operativa

## Preparare un'annualità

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

1. In **Posizioni pluriennali**, riquadro **Importi già richiesti**, scarica il modello.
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

## Avvisi

| Formato | Risultato |
| --- | --- |
| Un avviso per anno | Documenti separati con dettaglio delle superfici |
| Avviso cumulativo | Un documento con il riepilogo degli anni |
| Comunicazione con allegati annuali | Un documento con riepilogo e dettaglio di ogni anno |

Nei testi dell'anno puoi scrivere `{nome}`, `{codice_fiscale}`, `{anni}` e
`{totale}`: GAIA li sostituisce con i dati di ogni destinatario. Altre parentesi
graffe vengono rifiutate al salvataggio. Ogni testo può avere 20.000 caratteri.

La bozza riporta la filigrana. Per il definitivo servono autorizzazione
dell'anno, testo dell'avviso, modalità di pagamento e riparto ancora valido.
Protocollo e PEC si gestiscono fuori da GAIA.

## Problemi frequenti

| Messaggio | Azione |
| --- | --- |
| «contiene già superfici o indici» | Annulla l'importazione precedente |
| «I dati dell'annualità sono cambiati» | Ricalcola il riparto |
| «riparto superato» | Annulla l'avviso e preparane uno nuovo |
| «Chromium non disponibile» | Verifica il browser nel container backend |

## Rilascio e ritorno indietro

1. Backup del database.
2. Migrazione `20261207_1000` (solo nuove tabelle).
3. `make bootstrap-sections` per i tre permessi.
4. Controllo di `/ruolo/scarichi` con un utente viewer e uno admin.

Per tornare indietro basta ripubblicare la versione precedente: le tabelle
restano inutilizzate. Il downgrade **elimina** dati e avvisi degli scarichi.
