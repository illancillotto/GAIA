# Modello della lettera di accertamento

Fonte: le due lettere di accertamento 2020-2023 di novembre 2025 (Comune di
Arborea e Consorzio Industriale), lette per intero. Il testo è dell'ufficio:
GAIA lo stampa così come è salvato nell'annualità e non aggiunge clausole.

## Cosa compone GAIA

Dal 10/12/2026 l'avviso segue l'impostazione degli avvisi del ruolo (versione
`scarichi-3`): prima pagina di riepilogo, seconda pagina «Comunicazioni per il
Contribuente» con la firma, poi le pagine di dettaglio. Non c'è bollettino: il
pagamento è quello indicato nel testo dell'ufficio. I testi restano dell'ufficio.

Dal 14/12/2026 (versione `scarichi-4`) il telefono della nota per chiarimenti è
0783 3150214, indicato dall'ufficio al posto di 0783 3150212. Vale per gli avvisi
disegnati da quel momento (nuovi avvisi e bozze ridisegnate); gli avvisi
definitivi già emessi conservano il PDF congelato.

Dal 14/12/2026 (versione `scarichi-5`) un avviso intestato a un erede, coobbligato o
nuovo intestatario stampa nel riquadro «Destinatario avviso» il destinatario, la
riga della qualifica («in qualità di erede di …»), il suo indirizzo con CAP - città
e provincia, il suo CF e la sua PEC, poi «Intestatario: nome – CF» del contribuente.
Vedi [INVII.md](INVII.md#intestazione-della-bozza-eredi-coobbligati-nuovo-intestatario).
La copia per destinatario di un avviso definitivo («Modifica destinatario») usa lo
stesso riquadro, con la grafica attuale e il layout dell'originale: vedi
[INVII.md](INVII.md#copie-per-destinatario-degli-avvisi-definitivi).

Dal 16/12/2026 (versione `scarichi-6`) sotto la firma compare, come negli avvisi del
ruolo, «Sottoscrizione originale sostituita da firma a stampa / ex art. 3 D. Lgs. n. 39
del 12.02.1993 - Giusta Det. DG n. 01/2022». La dicitura è fissa nel modello e accompagna
ogni blocco `{firma}`: non va scritta nei testi dell'annualità. Vale per nuovi avvisi,
bozze ridisegnate e nuove copie per destinatario; i definitivi già emessi conservano il
PDF congelato.

Dalla versione `scarichi-8` la prima pagina porta in basso a destra il protocollo, «Prot. n. …»
(nella `scarichi-7` era nella fascia del titolo; dalla `scarichi-9` ha lo stesso carattere e colore
di «Documento GAIA»),
con il testo registrato (es. «15801 del 16/12/2026»). Il protocollo arriva dopo il
definitivo: registrarlo o correggerlo ridisegna il PDF con lo stesso numero, destinatario
e allegati. Il disegno usa i testi dell'annualità in vigore in quel momento. Un avviso già
in invio o inviato via PEC/email, o presente in un lotto Poste, conserva il PDF spedito e
si aggiorna solo il dato. Una PEC in bozza va rifatta («Riparti dal messaggio comune»).

Dalla versione `scarichi-10` gli indirizzi PEC più lunghi del riquadro vanno a capo: prima
venivano tagliati sul bordo. I definitivi già emessi conservano il PDF congelato.

Dal 15/12/2026 un avviso al contribuente con un **secondo indirizzo** nella scheda
stampa nel riquadro «Destinatario avviso» anche chi lo riceve a quell'indirizzo:
- se il nome del secondo indirizzo termina con «(liquidatore)», sotto il nome della
  società compare «in persona del liquidatore pro tempore NOME» e, dopo CF e PEC,
  «Recapito del liquidatore: indirizzo – PEC …» (decisione dell'ufficio per Sarbit);
- altrimenti una riga «e p.c.: NOME – indirizzo – PEC …» (es. Ministero della
  Giustizia – DAP per la Casa Circondariale).
La PEC è quella aggiuntiva del contribuente quando ce n'è una sola; con più PEC
aggiuntive la riga non ne indica nessuna. Le PEC aggiuntive senza secondo indirizzo
non stampano nulla. Un avviso intestato a un erede o nuovo intestatario va solo a lui
e non stampa la riga. Gli avvisi definitivi già emessi conservano il PDF congelato.

Dal 15/12/2026 l'ufficio può anche scrivere per un contribuente il **riquadro
destinatario** riga per riga (tabella `ruolo_scarichi_recipient_boxes`, migration
`20261215_1000`): se è attivo, il riquadro stampa solo quelle righe al posto di nome,
qualifica, indirizzo, CF, PEC e righe del secondo destinatario. La prima riga è in
grassetto, le righe vuote lasciano spazio; il testo deve contenere il codice fiscale.

| Pagina | Parte | Origine |
| --- | --- | --- |
| 1 | Intestazione con loghi e DPGRS | Intestazione comune degli avvisi GAIA |
| 1 | Fascia «Avviso di accertamento», numero (al definitivo), «Concessione scarichi» e anni | Come l'oggetto delle lettere |
| 1 | Riquadro «Ente creditore»: CF, sede, telefono, sito, PEC | Dati istituzionali delle lettere |
| 1 | Riquadro «Destinatario avviso»: nome, indirizzo, CAP - città, codice fiscale, PEC | Anagrafica dell'annualità |
| 1 | «Quanto pagare»: totale e anni | Riparto approvato |
| 1 | «Come pagare» | Primo paragrafo del campo «Modalità di pagamento» dell'ultimo anno |
| 1 | Tabella anno, superficie, importo, totale | Riparto approvato |
| 1 | Riquadro «Superfici censite»: superficie e numero di aree per tipologia e anno, con il rinvio agli allegati 1 e 2 | Righe del riparto approvato |
| 1 | QR del canale WhatsApp del Consorzio | Come negli avvisi del ruolo (senza Irrighiamo Insieme, che riguarda l'irrigazione) |
| 1 | Nota per chiarimenti (orari, telefono, sito) e informativa sul trattamento dei dati a piè di pagina | Testi della prima pagina degli avvisi del ruolo, indicati dall'ufficio |
| 2 | Testo dell'avviso | Campo «Testo dell'avviso» dell'annualità per la classe del contribuente (Comuni, altri enti, privati) |
| 2 | Tabella: superficie, importo per anno, totale | Riparto approvato |
| 2 | Modalità di pagamento, scadenza, ricorso, informativa, firma | Campo «Modalità di pagamento» |
| 3+ | Dettaglio delle superfici (avvisi separati) | Riparto approvato |

Nella seconda pagina ogni riga del testo è un paragrafo: le righe che iniziano con
«- » sono rientrate come elenco e un breve titolo iniziale chiuso da punto o due
punti («Modalità di pagamento.», «Natura del tributo.») è stampato in grassetto.

Come negli avvisi del ruolo, ogni avviso stampa un solo testo, anche quando
riguarda più anni: quello dell'anno più recente dell'avviso (lo stesso da cui
viene «Come pagare»). Per i privati con avviso 2021-2024 vale quindi il testo 2024,
che deve citare gli atti di tutti gli anni richiesti. Dal 10/12/2026 il testo è
organizzato come la pagina «Comunicazioni per il Contribuente» degli avvisi del
ruolo: paragrafi tematici con titolo in grassetto («Informazioni di carattere
generale.», «Regolamento degli scarichi.», «Informazioni sul tributo.»,
«Censimento degli scarichi.», «Autorizzazione degli scarichi.», «Determinazione
del tributo.»), senza saluto iniziale. Se il testo dovesse passare alla pagina
successiva, questa conserva i margini. La procedura guidata «Prepara nuovi avvisi»
salva lo stesso testo su tutti gli anni scelti, così ogni avviso stampa quel testo
qualunque sia il suo anno più recente.

Il primo paragrafo del campo «Modalità di pagamento» deve quindi contenere le
istruzioni di pagamento (oggi: bonifico, IBAN e causale).

Segnaposto: `{nome}`, `{codice_fiscale}`, `{anni}`, `{totale}`, `{numero_avviso}` del
contribuente; `{destinatario}` e `{qualifica}` del destinatario intestatario (senza
intestazione: il contribuente e vuoto).
Una riga con `{firma}` separa il blocco della firma, stampato a destra: la prima
riga è la carica, le altre il nome. Sotto, GAIA aggiunge da sé la dicitura della firma
a stampa.

## Testo dell'avviso

Il paragrafo «Informazioni sul tributo.» cita gli atti 2020-2023; gli atti
dell'annualità 2024 sono segnati «[Annualità 2024: atti da indicare a cura
dell'ufficio …]» finché l'ufficio non li inserisce. Il paragrafo sugli scarichi cambiano tra Comune e altri soggetti: per questo
l'annualità ha tre testi dell'avviso, uno per i Comuni, uno per gli altri enti
pubblici e uno per i privati (persone e imprese). Ogni avviso usa il testo della
classe del contribuente (Comune, ente o privato), decisa dall'operatore. Senza
classe la bozza mostra «[Contribuente da classificare …]» e il definitivo è
bloccato; senza il testo di quella classe il definitivo è bloccato e la bozza
mostra «[Testo da definire …]». GAIA non scrive testi: le varianti per enti e
privati sono dell'ufficio.

```text
Spett.le Amministrazione,
- richiamato l’art. 166, comma 3, del decreto legislativo n. 152 del 2006 ai sensi del quale chiunque, non associato ai consorzi di bonifica ed irrigazione, utilizza canali consortili o acque irrigue come recapito di scarichi, anche se depurati e compatibili con l'uso irriguo, provenienti da insediamenti di qualsiasi natura, deve contribuire alle spese sostenute dal consorzio tenendo conto della portata di acqua scaricata;
- richiamato l’art. 11 della Legge Regionale 23.05.2008 n. 6 ai sensi del quale tutti coloro che utilizzano canali consortili come recapito di scarichi, in regola con le norme vigenti in materia di depurazione e provenienti da insediamenti di qualunque natura, sono obbligati a contribuire alle spese consortili in proporzione al beneficio ottenuto;
- considerato che mediante Deliberazione n. 4 emessa dal Consiglio dei Delegati in data 26.03.2024, veniva approvato il testo definitivo del Regolamento attuativo ex art. 11 della Legge Regionale 23.05. 2008, n. 6;
- richiamato lo stesso Regolamento sopra citato (pubblicato nel sito istituzionale dell’Ente all’indirizzo www.bonificaoristanese.it) divenuto esecutivo ai sensi di legge il quale prevede che col tributo in argomento il consorzio recuperi da coloro che, non associati all’ente, utilizzano canali consortili come recapito di scarichi, l’importo pari al costo sostenuto per la manutenzione e gestione della rete di colo al netto di tutti i contributi (ordinari e straordinari) concessi dalla Regione per l’abbattimento di tali costi;
- [da aggiornare] dato atto che mediante Deliberazione n. 109 emessa dal Consiglio di Amministrazione in data 05.09.2025 disposto l’avvio delle procedure finalizzate alla riscossione dei contributi per gli scarichi per le annualità 2020, 2021, 2022, 2023;
- [da aggiornare] richiamata la determina n. 373 RG 750 emessa dal Direttore dell’Area Amministrativa in data 17.10.2025, mediante la quale venivano individuati, sulla base delle risultanze dei Rendiconti di Gestione 2020, 2021, 2022, 2023 e dei successivi utilizzi di contributi regionali straordinari, gli importi dei contributi da mettere a ruolo per gli scarichi;
- [da aggiornare] richiamata la Deliberazione n. 143 emessa dal Consiglio di Amministrazione in data 14.11.2025 mediante la quale veniva approvato il piano di riparto e autorizzato l’avvio della riscossione del tributo;
Tanto premesso, a seguito di avvenuto censimento, effettuato su base GIS, di tutti gli immobili che traggono beneficio dalla gestione della rete di dreno consortile, è emerso che il Comune in indirizzo raccoglie le acque meteoriche dal centro abitato (o da parte di esso) coi propri canali/condotte e scarica le acque nei canali consortili (Allegato 1: planimetria). È inoltre risultato che anche diverse strade o altre aree di competenza comunale scaricano le acque meteoriche nei canali consortili. Anche tali aree sono indicate nella planimetria allegata nonché precisate nella tabella indicante le aree censite, con relative superfici e indici (Allegato 2).
Con la presente comunicazione tali scarichi vengono formalmente autorizzati dal Consorzio di Bonifica dell’Oristanese, ai sensi dell’art. 11 comma 3 della LR 06/08 e dell’art. 5 comma 6 lettera f del Regolamento citato, in ragione della loro compatibilità con il regime idraulico delle opere di bonifica gestite dal Consorzio;
Si comunica inoltre che, essendo stato effettuato il riparto delle spese, calcolato in proporzione alla superficie di competenza e dell’indice di beneficio (a sua volta calcolato sulla base degli indici idraulici, della eventuale maggiorazione prevista per gli scarichi delle acque di processo, nonché dell'indice economico applicabile risultanti dal Regolamento sopra citato) con la presente si chiede il pagamento del tributo a carico di codesto Comune per gli anni {anni} quantificati in € {totale}.
Si indicano di seguito gli importi dovuti, per un totale di € {totale}:
```

Variante della lettera al Consorzio Industriale, per saluto e paragrafo sugli
scarichi:

```text
Spett.le Consorzio,
...
beneficio dalla gestione della rete di dreno consortile, è emerso che il Consorzio in indirizzo raccoglie le acque meteoriche dalle aree di propria competenza, o comunque gestite dallo stesso, e le scarica nei canali consortili (aree indicate nell’Allegato 1 “planimetria”, con le relative superfici censite Allegato 2).
```

Adattati rispetto alle lettere: «per gli anni 2020-2023 quantificati in €»
diventa `per gli anni {anni} quantificati in € {totale}`; la frase «per le
quattro annualità pregresse» è tolta perché il numero di anni varia.

## Modalità di pagamento

```text
Modalità di pagamento. Il pagamento potrà essere effettuato anche mediante bonifico bancario al Conto Corrente intestato a: Consorzio Di Bonifica dell’Oristanese Iban: IT15L0760117400001007214826 - Causale: cod. fisc.: {codice_fiscale} – “Quota scarichi anno {anni}”.
Scadenza del Pagamento. Il termine ultimo per effettuare il pagamento è di 60 giorni dalla data di ricezione, trascorsi i quali l’ente procederà a termini di legge;
Natura del tributo. Le somme richieste hanno natura tributaria e sono esigibili con le norme per l’esazione dei tributi (art. 21 del R.D. 215/1933 e art. 9 L.R. 06/2008), le stesse seguono il regime di riscossione delle imposte (art. 864 c.c., art. 103 D.P.R. 603/73). Il contributo è annuale.
Modalità di ricorso. Avverso il presente atto può presentarsi formale istanza di modifica o annullamento in autotutela direttamente al Consorzio di Bonifica dell’Oristanese (art. 112 R.D. 368/1904) mediante raccomandata A/R da inviarsi alla sede legale: Via Cagliari 170, 09170 Oristano, ovvero mediante PEC all’indirizzo protocollo.cbo@pec.it. entro 30 giorni dalla data di ricezione. Resta valida la facoltà per il destinatario di presentare ricorso alla Corte di giustizia tributaria di primo grado di Oristano entro 60 giorni dalla data di ricezione.
Informativa sul Trattamento dei Dati Personali: Ai sensi e per gli effetti degli articoli 13 e 14 del Regolamento 679/2016/UE General Data Protection Regulation, informiamo che il Consorzio di Bonifica dell’Oristanese, titolare del trattamento dei dati personali, li utilizza esclusivamente per le finalità istituzionali previste dalla legge, anche quando comunicate a terzi. Il trattamento avviene anche mediante l’utilizzo di strumenti elettronici, con logistiche strettamente correlate alle predette finalità nel rispetto del D.lgs n. 196/2003 ss.mm.ii.
Il Responsabile del Procedimento è il Direttore Generale del Consorzio, Dott. Maurizio Scanu.
{firma}
Il Direttore Generale
Dott. Maurizio Scanu
```

L'IBAN, la scadenza, i termini di ricorso e il nome del responsabile vanno
riconfermati dall'ufficio per ogni annualità. Le lettere riportano anche la sigla
«DG/MS/aagg/CLF», qui non inclusa.
