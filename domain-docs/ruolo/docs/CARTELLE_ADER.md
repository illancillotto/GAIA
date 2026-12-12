# Cartelle AdER

Import in GAIA delle partite di ruolo affidate ad Agenzia delle Entrate-Riscossione
(AdER), per sapere cosa resta da riscuotere per contribuente, tributo e anno. Primo
passo della tappa 3 di `PRATICHE_TRIBUTI_APP_ESTERNA_ANALISI.md`. Il documento non
riporta dati personali.

## Da dove vengono i file

Sono estrazioni CSV della consultazione ruoli dell'area riservata enti di AdER. Nella
copia dell'app dell'ufficio (`APP_TRIBUTI/Avvisi/AdER`) ci sono due estrazioni, del 29
ottobre e del 5 dicembre 2026.

| File | Righe (5/12) | Contenuto |
|---|---|---|
| `ruoli_ruoli_partite_articoli_*.txt` | 436.383 | un tributo di una partita per riga |
| `ruoli_ruoli_partite_cartelle_*.txt` | 329.571 | una partita per riga, senza ID partita |
| `ruoli_ruoli_pagamenti_*.txt` | 624.721 | movimenti di riscossione e sgravio per partita |
| `ruoli_ruoli_partite_procedure esecutive_*.txt` | 65.117 | intimazioni, fermi, pignoramenti, ipoteche |
| `ruoli_inesigibilita_comunicazioni_*.txt` | 12.878 | comunicazioni di inesigibilità |

Formato comune: separatore `;`, una riga di intestazione, un `;` in fondo a ogni riga,
UTF-8, importi con la virgola decimale e il punto delle migliaia, date gg/mm/aaaa. Codice
ente sempre 14215. Ogni estrazione è una **fotografia completa**: le due estrazioni hanno
le stesse chiavi, cambiano solo gli importi e le agevolazioni di alcune centinaia di righe.
Quella del 5/12 aggiunge la colonna `PROVV. AGEV DA COOBBL`.

I ruoli vanno dal 2000 al 2019 (anni tributo 1999-2017), con 3,64 M€ di residuo.

Questi file non sono il flusso descritto nel *Documento Tecnico Operativo – Stato della
riscossione*. Quel documento descrive il flusso mensile RRSR00NO, a larghezza fissa,
in vigore dal 1/11/2026 e scaricabile dall'area enti, servizio «Stato della riscossione».
Se l'ufficio lo riceverà servirà un import distinto, incrementale per eventi.

## Aggancio all'avviso consortile

`ID. PARTITA ENTE` è il codice partita che il Consorzio ha mandato con la minuta. Nella
forma da 33 cifre (la più frequente), le **ultime 14 cifre sono il CNC dell'avviso GAIA**
(`ruolo_avvisi.codice_cnc` senza il prefisso `01.` e senza punti), con lo stesso anno
tributo. Provato sul DB di produzione il 12/12/2026: per gli anni 2011-2017, gli unici in
comune con GAIA, si aggancia il 95% delle partite, e l'anno coincide sempre tranne un
caso. Le partite fino al 2010 non hanno un avviso in GAIA. Le altre forme (19 cifre,
19 cifre con il codice comune, testo libero) per ora non si agganciano.

## Cosa si importa (prima parte)

Articoli e cartelle, con il comando:

```
python -m app.modules.ruolo.ader.cli --utente <id> FILE_CARTELLE FILE_ARTICOLI
```

Il tipo si riconosce dall'intestazione. Ogni file è una transazione; il comando stampa
righe lette, scartate, nuove, sparite rispetto all'import precedente e agganciate a un
avviso. Rilanciare lo stesso file non crea doppioni.

| Tabella | Chiave | Cosa tiene |
|---|---|---|
| `ruolo_ader_import` | — | file, sha256, conteggi, utente |
| `ruolo_ader_articoli` | anno ruolo, numero ruolo, ID partita ente, progressivo tributo | cartella, CF, tributo e anno, importi (carico, discarico, sgravato, riscosso, rimborso, mora, rendicontato, residuo, diminuzione da norma), sospensione, agevolazione, `avviso_id` |
| `ruolo_ader_cartelle` | anno ruolo, numero ruolo, cartella | CF, data notifica, data e numero minuta, ambito |

Del contribuente si salva solo il **codice fiscale**: nome e indirizzo restano
nell'anagrafica GAIA (decisione del 12/12/2026). Gli importi della cartella si ricavano
dagli articoli, perché le righe del file cartelle non portano l'ID partita. Una riga
sparita da un'estrazione resta in tabella con l'import precedente, così si vede.

Prova sui file reali in un DB temporaneo: 243.318 cartelle e 436.383 articoli, nessuna
riga scartata, residuo 3.638.131,00 € come nel file; il secondo import non aggiunge righe.
Circa 2 minuti per gli articoli e 40 secondi per le cartelle.

## Agevolazioni

| Codice | Significato (da confermare) |
|---|---|
| `AN 2018` | annullamento automatico DL 119/2018 (carichi 2000-2010 fino a 1.000 €) |
| `AN 2021` | stralcio DL 41/2021 (fino a 5.000 €) |
| `DA 2016`, `DA 2017`, `DA 2018` | definizione agevolata («rottamazione», bis e ter) |
| `DA 2023` | rottamazione-quater |
| `RD 2025` | riammissione alla quater |
| `DA>2014` | non chiaro |

Stato della definizione: `D` definita (residuo sempre 0), `A` adesione in corso.

## Prossimi passi

1. Pagamenti, procedure esecutive e inesigibilità.
2. Pagina in Ruolo: residuo AdER per contribuente e tributo, cartelle, notifiche,
   agevolazioni e procedure; caricamento dei file dalla pagina.
3. Riga AdE-R della pratica tributi compilata dalle cartelle scelte.

## Punti aperti

- Significato di `TIPO MOVIMENTO` S e P nei pagamenti, del codice `DA>2014`, di tipo
  ruolo e tipo modello nelle procedure.
- In circa 15.000 articoli il residuo non è carico − sgravi − discarichi − riscosso −
  rendicontato + rimborsi.
- Chi scarica le estrazioni e ogni quanto (punto A2 dell'analisi).
