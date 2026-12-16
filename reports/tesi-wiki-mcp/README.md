# Tesi Wiki MCP: protocollo sperimentale storico

Recuperato il 2026-12-16 dal ramo `feature/wiki-mcp-mainline` (`e54cb51c`),
mai unito a `main`. I due documenti sono copie invariate di agosto 2026:

- `EXPERIMENT_PROTOCOL.md`: domanda di ricerca, ipotesi, configurazioni
  Static/Agentic, budget B1/B2/B3, gestione degli errori, piano statistico;
- `EXPERIMENT_METRICS.md`: formule e limiti delle metriche.

Descrivono l'esperimento della tesi, non il runtime in `main`. I percorsi citati
al loro interno appartengono al ramo storico. Il confronto finale da 360
condizioni non e mai stato eseguito e le 60 domande di riferimento non hanno
ricevuto l'approvazione umana finale.

Il runtime corrente, con runner, scoring e baseline statica riscritti, e in
`backend/app/modules/wiki/mcps/`; vedere `domain-docs/mcps/SYNTHETIC_RECOVERY_PLAN.md`.

Questi file stanno in `reports/` e non in `domain-docs/` perche l'indice della
chat Wiki include `domain-docs/**/*.md`: un protocollo storico non deve comparire
tra le risposte operative.

Domande di riferimento, schede di revisione, manifest congelati e rapporti di
freeze non sono pubblicati: restano nell'archivio locale indicato in
`domain-docs/mcps/CHECKOUT_INVENTORY_2026-10-01.md`.
