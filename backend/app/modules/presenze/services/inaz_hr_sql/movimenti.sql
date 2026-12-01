SELECT TOP 100 g.kint AS id_riga, g.kpadre AS rapporto, g.data AS giorno, g.kcausali AS id_causale,
       c.codice AS causale, g.qta_eff AS quantita, g.um_riepgio AS unita,
       g.divisore_eff AS divisore, g.forzatura AS forzatura
FROM UserhrCBO.pr_rapp_riepgio g
LEFT JOIN UserhrCBO.pr_causali c ON c.kint = g.kcausali
WHERE g.kint > {ultimo}
  AND g.data >= '{inizio}' AND g.data < '{fine}'
ORDER BY g.kint
