"use client";

import { useState, type FormEvent } from "react";

import { sendPratiche } from "@/lib/ruolo-pratiche-api";
import type { EsitoEuribor, ParametriVigenti, PuntoEuribor } from "@/types/ruolo-pratiche";

import { toFraction } from "./form";
import { leggiEuribor, leggiParametri } from "./legacy-files";
import { RegistryImport } from "./registry-import";
import { Card, ErrorNote, euro, giorno, percento, Table, useCommand, usePratiche, type Access } from "./shared";

const ULTIMI = 10;

export function SettingsPanel({ access }: { access: Access }) {
  const [revision, setRevision] = useState(0);
  const refresh = () => setRevision((value) => value + 1);
  return <div className="space-y-6">
    <ParametersCard access={access} revision={revision} onChange={refresh} />
    <EuriborCard access={access} revision={revision} onChange={refresh} />
    {access.canAdmin && <RegistryImport token={access.token} />}
  </div>;
}

type Props = { access: Access; revision: number; onChange: () => void };

function ParametersCard({ access, revision, onChange }: Props) {
  const { data, error } = usePratiche<ParametriVigenti>(access.token, "/parametri/vigenti", revision);
  return <Card title="Parametri in vigore">
    <ErrorNote error={error} />
    {data && <ParametersTable vigenti={data} />}
    {access.canAdmin && <ParametersImport token={access.token} onChange={onChange} />}
  </Card>;
}

function ParametersTable({ vigenti: { versione, tassi_regole_gaia: tassi } }: { vigenti: ParametriVigenti }) {
  const { config } = versione;
  return <>
    <p className="text-sm text-slate-700">
      Validi dal {giorno(versione.valido_dal)}. Spread {percento(config.spread_pre)}, {percento(config.spread_post)} dal ruolo {config.primo_ruolo_ridotto};
      rate: spread {percento(config.spread_rate)}, spese {euro(config.spese_rata)} a rata.
    </p>
    <Table label="Parametri dei ruoli" head={["Ruolo", "Interessi dal", "Maggiorazione", "Interessi", "Tasso regole GAIA"]}>
      {config.ruoli.map((ruolo) => <tr key={ruolo.ruolo}>
        <td>{ruolo.ruolo}</td><td>{giorno(ruolo.scadenza)}</td><td>{percento(ruolo.maggiorazione)}</td>
        <td>{ruolo.interessi ? "Sì" : "No"}</td><td>{percento(tassi[ruolo.ruolo] ?? null)}</td>
      </tr>)}
    </Table>
  </>;
}

function selected(form: HTMLFormElement, name: string): File {
  return new FormData(form).get(name) as File;
}

function ParametersImport({ token, onChange }: { token: string; onChange: () => void }) {
  const command = useCommand(onChange);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const validoDal = String(new FormData(form).get("valido_dal"));
    void command.run(async () => sendPratiche(token, "POST", "/parametri/import-legacy", { valido_dal: validoDal, config: await leggiParametri(selected(form, "file")) }));
  };
  return <form aria-label="Importa parametri" onSubmit={submit} className="grid items-end gap-3 md:grid-cols-3">
    <label className="text-sm text-slate-700">File parametri.json dell&apos;app<input type="file" name="file" accept=".json" required className="form-control" /></label>
    <label className="text-sm text-slate-700">Validi dal<input type="date" name="valido_dal" required className="form-control" /></label>
    <button type="submit" className="btn-secondary" disabled={command.busy}>Importa parametri</button>
    <div className="md:col-span-3"><ErrorNote error={command.error} /></div>
  </form>;
}

function EuriborCard({ access, revision, onChange }: Props) {
  const { data, error } = usePratiche<PuntoEuribor[]>(access.token, "/euribor-3m", revision);
  return <Card title="Euribor 3 mesi">
    <ErrorNote error={error} />
    {data?.length === 0 && <p className="text-sm text-slate-600">La serie è vuota.</p>}
    {data && data.length > 0 && <Table label="Ultimi valori Euribor" head={["Data", "Valore", "Fonte"]}>
      {data.slice(-ULTIMI).reverse().map((punto) => <tr key={punto.data}><td>{giorno(punto.data)}</td><td>{percento(punto.valore)}</td><td>{punto.fonte ?? "—"}</td></tr>)}
    </Table>}
    {access.canManage && <EuriborForm token={access.token} onChange={onChange} />}
    {access.canAdmin && <EuriborImport token={access.token} onChange={onChange} />}
  </Card>;
}

function EuriborForm({ token, onChange }: { token: string; onChange: () => void }) {
  const command = useCommand(onChange);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void command.run(async () => {
      const valore = toFraction(String(data.get("valore")));
      if (valore === null) throw new Error("Il valore non è una percentuale valida, per esempio 2,618");
      await sendPratiche(token, "PUT", `/euribor-3m/${data.get("data")}`, { valore, fonte: String(data.get("fonte")).trim() || null });
    });
  };
  return <form aria-label="Aggiungi valore Euribor" onSubmit={submit} className="grid items-end gap-3 md:grid-cols-4">
    <label className="text-sm text-slate-700">Data<input type="date" name="data" required className="form-control" /></label>
    <label className="text-sm text-slate-700">Valore (%)<input name="valore" required className="form-control" /></label>
    <label className="text-sm text-slate-700">Fonte<input name="fonte" className="form-control" /></label>
    <button type="submit" className="btn-secondary" disabled={command.busy}>Salva valore</button>
    <div className="md:col-span-4"><ErrorNote error={command.error} /></div>
  </form>;
}

function EuriborImport({ token, onChange }: { token: string; onChange: () => void }) {
  const command = useCommand(onChange);
  const [esito, setEsito] = useState<EsitoEuribor | null>(null);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const file = selected(event.currentTarget, "file");
    void command.run(async () => setEsito(await sendPratiche<EsitoEuribor>(token, "POST", "/euribor-3m/import-legacy", { serie: await leggiEuribor(file) })));
  };
  return <form aria-label="Importa serie Euribor" onSubmit={submit} className="grid items-end gap-3 md:grid-cols-3">
    <label className="text-sm text-slate-700">File euribor_3m.js dell&apos;app<input type="file" name="file" accept=".js" required className="form-control" /></label>
    <button type="submit" className="btn-secondary" disabled={command.busy}>Importa serie</button>
    <div className="md:col-span-3">
      <ErrorNote error={command.error} />
      {esito && <p role="status" className="text-sm text-slate-700">Valori inseriti {esito.inseriti}, aggiornati {esito.aggiornati}, invariati {esito.invariati}, scartati {esito.scartati}.</p>}
    </div>
  </form>;
}
