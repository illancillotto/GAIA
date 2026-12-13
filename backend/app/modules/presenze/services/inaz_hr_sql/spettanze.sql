SELECT TOP 100 s.kint AS id_riga, s.kpadre AS rapporto, s.anno AS anno, s.mese AS mese,
       s.kistituti AS istituto, s.spettbase AS spettanza_base, s.spettagg AS spettanza_aggiuntiva,
       s.spettalt AS spettanza_altra, s.decurtaz AS decurtazione, s.fruito AS fruito
FROM UserhrCBO.ev_rapp_spettanzeist s
WHERE s.kint > {ultimo}
  AND ((s.anno < {anno} AND s.mese = 12) OR (s.anno = {anno} AND s.mese = {mese}))
ORDER BY s.kint
