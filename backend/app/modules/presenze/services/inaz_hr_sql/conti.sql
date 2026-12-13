SELECT TOP 100 c.kint AS id_contatore, c.codice AS codice, c.descr AS descrizione
FROM UserhrCBO.ev_conta c
WHERE c.kint > {ultimo}
ORDER BY c.kint
