SELECT TOP 100 m.kint AS id_riga, m.kpadre AS rapporto, m.kconta AS contatore, m.scarcar AS tipo,
       m.causalemov AS causale, m.dataoperazione AS giorno, m.quantitaacca AS quantita, m.um_hgn AS unita
FROM UserhrCBO.ev_rapp_movimenti m
WHERE m.kint > {ultimo}
  AND m.dataoperazione < '{fine}'
ORDER BY m.kint
