# Questioni aperte per gli uffici

## Bloccano gli avvisi

- [ ] Elenco degli avvisi 2020-2023 già emessi: destinatario, importo, notifica, pagamento, contestazione.
- [ ] Contributo regionale per 22 Comuni: atto, importi per Comune e anno, effetto sugli avvisi emessi.
- [ ] Atti che approvano somma e riparto di ogni anno.
- [ ] Esecutività del regolamento: nella copia letta visto di controllo e opposizioni sono in bianco.
- [ ] Annualità ancora esigibili: valutazione dell'ufficio legale.
- [ ] Testo dell'avviso, modalità di pagamento e scadenza.
- [ ] Formato: avvisi separati, cumulativo o comunicazione con allegati.

## Cambiano gli importi

- [ ] Somma da ripartire per ogni anno diverso dal 2024 e conferma che derivi dal rendiconto.
- [ ] Undici bacini con coefficienti diversi tra le tabelle 7 e 11 del regolamento: quale vale?
- [ ] Aree commerciali: quali superfici passano da 24 a 12?
- [ ] Frazioni di Oristano: classe 1 (15) o 12?
- [ ] Correzione di Santa Giusta (15 invece di 12) e del bacino b35 (1,563 invece di 1,25).
- [ ] Zona industriale non edificata: 3 o 1,5?
- [ ] Attività zootecniche: previste dal regolamento, assenti nel file 2024.
- [ ] Contributi ricevuti per il 2024 dopo il rendiconto: riducono la somma da ripartire?
- [ ] Arrotondamento per contribuente e gestione del residuo (0,03 € nel 2024).
- [ ] Superfici ANAS contate sia come strada sia come area agricola: è voluto?
- [ ] Righe ripetute 313-315 e 1282/1284: superfici distinte o duplicati?
- [ ] Consorzio industriale: 215.201, 236.834 o 236.944 mq?
- [ ] Bacino «Binari» alla riga 377: qual è il codice corretto?
- [ ] Superfici e indici 2024 validi anche per gli anni precedenti?

## Riguardano i destinatari

- [ ] Ministero o istituto penitenziario: chi è il soggetto obbligato?
- [ ] Recapiti PEC mancanti per 5 contribuenti.
- [ ] Un soggetto citato nel protocollo non compare nel riparto 2024: va incluso?
- [ ] Testo dell'avviso per gli altri enti pubblici e per i privati: esiste solo la
  variante per il Consorzio Industriale (saluto e paragrafo sugli scarichi).
- [ ] Società a partecipazione pubblica (gestori di acqua, strade, ferrovie): enti o
  privati? Cambia il testo dell'avviso e, negli anni a soli privati, chi paga.

## Riguardano i dati

- [ ] Significato della colonna «Lavorato».
- [ ] File di origine del riparto privati, a cui puntano i collegamenti interrotti.
- [ ] Shapefile delle aree, necessari per la vista GIS.
- [ ] Conferma della collocazione del menu in Ruolo.

## File aggiornato del 9 dicembre 2026

Workbook «FILE FINALE PER CALCOLI-r10_2» (SHA-256 `80068529…`), con i dettagli
aree rigenerati. Originale fuori dal repository, in
`runtime-data/scarichi-fonti/aggiornato_r1-20261209/`. Stessi fogli e colonne del
file 2024: GAIA lo legge senza modifiche. Il ricalcolo coincide con gli importi
Excel al centesimo.

Cosa cambia nel file. Le decisioni restano da confermare con un atto:

- bacini b07, b14, b33, b33A e b34: indice 1,5625 invece di 1,563;
- bacino b35 (Mogoro): 1,25 invece di 1,563;
- Santa Giusta: due righe «Centro Abitato» passano da 15 a 12;
- Consorzio industriale: 215.201 mq anche nei recapiti;
- l'istituto penitenziario diventa «Ministero Giustizia (verificare destinatario)»,
  con la PEC dell'istituto scritta come link `mailto:`. GAIA toglie il prefisso
  all'importazione e lo segnala come anomalia `pec_mailto`.

Il nuovo foglio «somma da ripartire» va chiarito:

- [ ] 2024 scritto 76.766,64: il riparto usa 767.666,64.
- [ ] Somme 2020-2023 (1.083.053,66, 1.348.479,23, 520.493,07, 992.998,55): quale
  atto le approva? Il 2022 non coincide con il rendiconto (1.610.199,72).
- [ ] Il nome «(verificare destinatario)» finirebbe nell'avviso: correggerlo
  nell'anagrafica dell'annualità prima di generare.

Restano aperti nel nuovo file: 23 righe di Oristano con indice 15, bacino
«Binari» a 1,563, superfici ANAS doppie, righe ripetute 313-315 e 1282/1284,
PEC assente per quattro contribuenti.
