import type { Metadata } from "next";
import { unstable_cache } from "next/cache";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { obligationCertain, readIpaContacts } from "@/lib/accesso-civico/contacts";
import { getProcedure } from "@/lib/accesso-civico/procedures";
import { isEmailAddress, mailtoHref } from "@/lib/accesso-civico/request";
import { decodeEntityProcurementRouteCode } from "@/lib/data/anac-entity-procurement-page";
import { displayEntityName } from "@/lib/entity-display-name";
import { longDate } from "@/lib/format";
import { getIpaEntityByCode, IPA_ENTI_DATASET_URL, IPA_LICENSE } from "@/lib/ipa";
import { getSiopeMunicipalityDetailByIpaCode } from "@/lib/siope-municipality-detail";
import { getSiopeNonMunicipalEntityByIpaCode } from "@/lib/siope-nonmunicipal";
import { IPA_CODE } from "@/lib/snapshot-routing";
import { RequestForm, type Recipient } from "./request-form";
import styles from "./accesso-civico.module.css";

export const maxDuration = 15;

const LAW_URL = "https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legislativo:2013-03-14;33~art5";
const SCOPE_URL = "https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legislativo:2013-03-14;33~art2bis";
const robots = { index: false, follow: false } as const;

const cachedIpaEntity = unstable_cache(
  (code: string) => getIpaEntityByCode(code, AbortSignal.timeout(4_000)),
  ["accesso-civico-ipa"],
  { revalidate: 86_400 },
);

type RouteParams = { params: Promise<{ codice: string }> };

const loadEntity = cache(async (value: string) => {
  const code = decodeEntityProcurementRouteCode(value);
  if (!code || !IPA_CODE.test(code)) notFound();
  const municipality = getSiopeMunicipalityDetailByIpaCode(code);
  const snapshotName = municipality?.name ?? getSiopeNonMunicipalEntityByIpaCode(code)?.entityName ?? null;
  const contacts = await readIpaContacts(code, cachedIpaEntity);
  const procedure = getProcedure(code);
  if (contacts.status === "not-found" && !snapshotName && !procedure) notFound();
  const entity = contacts.status === "ok" ? contacts.entity : null;
  const name = entity?.denominazione ?? snapshotName;
  return { code, entity, procedure, unavailable: contacts.status === "unavailable", snapshot: snapshotName !== null, name: name ? displayEntityName(name) : "" };
});

export async function generateMetadata({ params }: RouteParams): Promise<Metadata> {
  const { codice } = await params;
  const { code, name } = await loadEntity(codice);
  return { title: `Accesso civico · ${name || code}`, description: `Contatti e richiesta di accesso civico generalizzato per ${name || code}.`, robots };
}

export default async function AccessoCivicoPage({ params }: RouteParams) {
  const { codice } = await params;
  const { code, entity, procedure, unavailable, snapshot, name } = await loadEntity(codice);
  const mails = [...new Map((entity?.email ?? []).map((mail) => [mail.indirizzo.toLowerCase(), mail])).values()]
    .filter((mail) => isEmailAddress(mail.indirizzo))
    .map((mail) => ({ tipo: mail.tipo?.toLowerCase() === "pec" ? "PEC" as const : "Email" as const, valore: mail.indirizzo }));
  const verified = procedure?.recapiti ?? [];
  const known = new Set(verified.map((channel) => channel.valore.toLowerCase()));
  const recipients: Recipient[] = [
    ...verified,
    ...mails.filter((mail) => !known.has(mail.valore.toLowerCase())).map((mail) => ({ ...mail, ufficio: "IndicePA" })),
  ];
  const offices = new Set(verified.map((channel) => channel.ufficio));
  const preferred = verified.find((channel) => channel.ufficio === "URP") ?? (offices.size === 1 ? verified[0] : undefined);
  const uncertainScope = !snapshot && entity !== null && !obligationCertain(entity.tipologia);

  return (
    <main className="shell page">
      <div className="page-intro">
        <p><Link href={`/enti/${encodeURIComponent(code)}`} prefetch={false}>{name || code}</Link></p>
        <h1>Accesso civico</h1>
        {uncertainScope ? (
          <p><span className="tag tag-accent">Obbligo da verificare</span> <a className="link-external" href={SCOPE_URL} target="_blank" rel="noreferrer">Art. 2-bis</a></p>
        ) : null}
      </div>

      <div className={styles.columns}>
        <section className="panel" aria-labelledby="procedura">
          <h2 className="panel-title" id="procedura">Invio</h2>
          {procedure ? (
            <>
              <dl className={styles.list}>
                {procedure.destinatario ? <div><dt>A</dt><dd>{procedure.destinatario}</dd></div> : null}
                {procedure.recapiti.map((channel) => (
                  <div key={channel.valore}>
                    <dt>{channel.tipo} · {channel.ufficio}</dt>
                    <dd>
                      {channel.tipo === "Online"
                        ? <a className="link-external" href={channel.valore} target="_blank" rel="noreferrer">Apri modulo</a>
                        : <a href={mailtoHref(channel.valore) ?? undefined}>{channel.valore}</a>}
                    </dd>
                  </div>
                ))}
                {procedure.documento ? <div><dt>Documento d&apos;identità</dt><dd>{procedure.documento}</dd></div> : null}
              </dl>
              <p className={styles.source}>
                <span className="tag tag-neutral">Verificata {longDate(procedure.verificatoIl)}</span>
                <a className="link-external" href={procedure.fonte} target="_blank" rel="noreferrer">Fonte ufficiale</a>
              </p>
            </>
          ) : (
            <>
              <p><span className="tag tag-accent">Non verificata</span></p>
              <dl className={styles.list}>
                <div><dt>Sul sito</dt><dd>Amministrazione trasparente › Altri contenuti › Accesso civico</dd></div>
              </dl>
              {entity?.sitoIstituzionale ? <p className={styles.source}><a className="link-external" href={entity.sitoIstituzionale} target="_blank" rel="noreferrer">Sito istituzionale</a></p> : null}
            </>
          )}
        </section>

        <section className="panel" aria-labelledby="contatti">
          <h2 className="panel-title" id="contatti">Contatti IndicePA</h2>
          {entity ? (
            <dl className={styles.list}>
              {mails.some((mail) => mail.tipo === "PEC") ? null : <div><dt>PEC</dt><dd>Mancante</dd></div>}
              {mails.map((mail) => (
                <div key={mail.valore}><dt>{mail.tipo}</dt><dd><a href={mailtoHref(mail.valore) ?? undefined}>{mail.valore}</a></dd></div>
              ))}
              <div>
                <dt>Sito</dt>
                <dd>{entity.sitoIstituzionale ? <a className="link-external" href={entity.sitoIstituzionale} target="_blank" rel="noreferrer">{new URL(entity.sitoIstituzionale).hostname}</a> : "Mancante"}</dd>
              </div>
              <div><dt>Aggiornato</dt><dd>{entity.dataAggiornamento ? longDate(entity.dataAggiornamento) : "Mancante"}</dd></div>
            </dl>
          ) : (
            <p><span className="tag tag-neutral">{unavailable ? "Non disponibili" : "Ente assente"}</span></p>
          )}
          <p className={styles.source}>
            <a className="link-external" href={IPA_ENTI_DATASET_URL} target="_blank" rel="noreferrer">IndicePA · AgID</a>
            <span>{IPA_LICENSE}</span>
          </p>
        </section>
      </div>

      <RequestForm code={code} entityName={name} recipients={recipients} preferred={preferred?.valore ?? ""} />

      <section className="panel" aria-labelledby="tempi">
        <h2 className="panel-title" id="tempi">Tempi e rimedi</h2>
        <dl className={styles.times}>
          <div><dt>Risposta</dt><dd>30 giorni</dd></div>
          <div><dt>Con controinteressati</dt><dd>fino a +10 giorni</dd></div>
          <div><dt>Riesame · RPCT</dt><dd>20 giorni</dd></div>
          <div><dt>Difensore civico · enti locali</dt><dd>30 giorni</dd></div>
          <div><dt>Ricorso al TAR</dt><dd>entro 30 giorni</dd></div>
          <div><dt>Costo</dt><dd>Gratis</dd></div>
        </dl>
        <p className={styles.source}><a className="link-external" href={LAW_URL} target="_blank" rel="noreferrer">Art. 5 d.lgs. 33/2013</a></p>
      </section>
    </main>
  );
}
