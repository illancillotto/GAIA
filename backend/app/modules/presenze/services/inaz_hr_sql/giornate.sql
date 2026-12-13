SELECT TOP 100 g.kint AS id_riga, g.kpadre AS rapporto, g.data AS giorno, g.statogiornata AS stato,
       g.korari_prg AS orario_programmato, g.korari_eff AS orario_effettivo
FROM UserhrCBO.pr_rapp_giornortp g
WHERE g.kint > {ultimo}
  AND g.data >= '{inizio}' AND g.data < '{fine}'
ORDER BY g.kint
