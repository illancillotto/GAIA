type WikiRequestsPageHeadingCopy = {
  eyebrow: string;
  title: string;
  description: string;
};

const detailCopy: WikiRequestsPageHeadingCopy = {
  eyebrow: "Vista caso",
  title: "Dettaglio operativo della richiesta selezionata",
  description:
    "Questa vista privilegia il caso corrente: contesto, artifact, timeline, deduplica e collegamento al delivery restano leggibili senza perdere del tutto il backlog vicino.",
};

const supportCopy: WikiRequestsPageHeadingCopy = {
  eyebrow: "Console supporto",
  title: "Inbox supporto orientata al triage",
  description:
    "Leggi velocemente il carico, individua i casi urgenti, apri il dettaglio e aggiorna stato, assegnazione e delivery senza cambiare contesto.",
};

const backlogCopy: WikiRequestsPageHeadingCopy = {
  eyebrow: "Backlog richieste",
  title: "Panoramica richieste generate dal Wiki",
  description: "Vista di governo su richieste, duplicati, artifact e collegamenti verso il delivery.",
};

export function WikiRequestsPageHeading({ detailMode, supportOnly }: { detailMode: boolean; supportOnly: boolean }) {
  const copy = detailMode ? detailCopy : supportOnly ? supportCopy : backlogCopy;
  return (
    <div className="max-w-3xl">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#7a897f]">{copy.eyebrow}</p>
      <h1 className="mt-1 text-3xl font-semibold tracking-tight text-[#1d2f24]">{copy.title}</h1>
      <p className="mt-2 text-sm leading-6 text-[#5a6b62]">{copy.description}</p>
    </div>
  );
}
