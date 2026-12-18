# Indagine Riordino — 2026-12-18

L'indagine è il primo blocco del riordino fondiario. Raccoglie gli intestatari di un
distretto irriguo, prepara la lettera di convocazione e produce la dichiarazione che
ogni utente firma in ufficio. Dopo l'indagine l'iter prosegue con registri e atti,
pubblicazione in Comune (90 giorni), Regione ed eventuale Commissione, decreto,
trascrizioni, volture e accorpamenti: queste fasi non sono incluse qui.

## Uso

1. **Riordino → Indagini → Nuova indagine**: titolo, distretto, comuni e fogli citati
   nella lettera. GAIA carica tutte le persone del distretto e seleziona per la lettera
   quelle con particelle nei fogli indicati. Deceduti e indirizzi incompleti restano in
   elenco, ma non sono selezionati.
2. **Persone**: ricerca, filtri, correzioni, Excel. «Aggiungi persona» legge il testo
   incollato da PuntoFisco e propone i campi; nulla è salvato prima della conferma. Le
   correzioni restano nell'indagine e non modificano Utenze. Una persona nuova viene
   creata in Utenze solo se il codice fiscale non esiste.
3. **Lettera**: protocollo, testi, calendario e firmatario, con anteprima.
4. **Spedizione con Poste**: scelta dell'account, controllo degli indirizzi, bozze.
   **INVIA si preme sempre a mano su Poste.** Poi «Aggiorna da Poste».
5. **Dichiarazioni**: compilazione allo sportello, stampa, firma su carta, caricamento
   della scansione.

## Lettera Online

I lotti usano la coda di `ruolo/poste_dispatch_*` con `postal_options.product =
"lettera_online"` (pannello `posta4` di «Crea spedizione»). I lotti senza prodotto
restano Raccomandata A/R. La lettera non ha numero di raccomandata né ricevuta: è
riconosciuta in archivio dal nome `GAIA RIORDINO <riferimento>`, non entra fra le
raccomandate né nel Registro avvisi. I lotti Riordino non compaiono nelle pagine Ruolo.

Verificato sul portale il 2026-12-18 senza creare spedizioni: apertura del pannello,
stradario e contatore destinatari. CONTINUA, «Verifica e invia» e archivio vanno
collaudati con un primo lotto di una sola lettera.

Backend, worker Poste e migrazione `20261218_1200` si rilasciano insieme: un worker
precedente tratterebbe le lettere come raccomandate.

Una lettera che non è più fra le bozze e non è in archivio diventa «Non trovata su Poste»:
GAIA non la ricarica da sola. L'operatore controlla sul sito e, solo se non è partita,
la annulla e la prepara di nuovo.

Nome, indirizzo e decesso di una persona con la lettera in preparazione non si cambiano:
il PDF è già fissato, va prima annullata la lettera. I codici fiscali del catasto restano
in `catasto_codes` anche dopo una correzione, e il codice fiscale e la partita IVA della
stessa società sono una persona sola: nessuno riceve due lettere.

## Permessi

`riordino.indagini` (consultazione) e `riordino.indagini.manage` (modifiche e lettere),
con modulo Riordino attivo. La seconda va concessa per persona agli operatori.

## Dichiarazione: riferimenti aggiornati

| Modulo 2024 | Ora |
|---|---|
| art. 46 D.P.R. 445/2000 | artt. 46 e 47 (il possesso è un fatto) |
| sanzioni senza articolo | art. 76, decadenza art. 75 |
| artt. 4 e 8 L. 15/1968 | art. 38, comma 3, D.P.R. 445/2000 |
| art. 10 L. 675/1996, art. 13 D.Lgs. 196/2003 | art. 13 Reg. (UE) 2016/679 |

Da confermare in ufficio: base giuridica del trattamento e informativa completa, senso
della delega ex art. 1708 c.c., riferimento del piano (P.A.C. 23/503 e 23/8099 nel
modulo, Prog. 355/AG nella lettera). I testi sono modificabili nell'indagine.

## Codice

Backend `riordino/{models,schemas,routes,services}/survey*.py`; API
`/api/riordino/surveys`; frontend `app/riordino/indagini`, `components/riordino/surveys`.
Le persone e le particelle sono copiate nell'indagine: aggiornamenti successivi del
catasto non cambiano chi è stato convocato. «Cerca nuovi proprietari» aggiunge soltanto.

## Da dove vengono le persone (correzione del 18/12/2026)

La persona di ogni particella è quella dell'utenza irrigua, la stessa a cui va il Ruolo.
I comproprietari si aggiungono solo dal certificato Capacitas della stessa utenza, e solo se
il certificato nomina anche quella persona e non ripete gli intestatari del certificato
raccolto subito prima.

Motivo: da settembre 2026 il portale ha risposto quasi sempre con gli intestatari della
richiesta precedente. Nel distretto 28 gli «intestatari annuali» (`cat_utenza_intestatari`)
coincidono con il Ruolo su 504 particelle su 7.749; la persona dell'utenza su 9.053 su 9.059.
L'elenco «Intestatari» del Catasto usa ancora quei dati: non va usato per convocare.

Conseguenze: mancano i comproprietari che nessun certificato affidabile riporta, e le
particelle senza utenza restano senza persona. Si aggiungono a mano allo sportello.
