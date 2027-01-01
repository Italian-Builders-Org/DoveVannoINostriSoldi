import type { Metadata } from "next";
import { unstable_cache } from "next/cache";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { Timeline } from "@/components/accesso-civico/timeline";
import { Icon } from "@/components/icons";
import { obligationCertain, readIpaContacts } from "@/lib/accesso-civico/contacts";
import { getProcedure } from "@/lib/accesso-civico/procedures";
import { isEmailAddress } from "@/lib/accesso-civico/request";
import { decodeEntityProcurementRouteCode } from "@/lib/data/anac-entity-procurement-page";
import { displayEntityName } from "@/lib/entity-display-name";
import { longDate } from "@/lib/format";
import { getIpaEntityByCode, IPA_ENTI_DATASET_URL, IPA_LICENSE } from "@/lib/ipa";
import { getSiopeMunicipalityDetailByIpaCode } from "@/lib/siope-municipality-detail";
import { getSiopeNonMunicipalEntityByIpaCode } from "@/lib/siope-nonmunicipal";
import { IPA_CODE } from "@/lib/snapshot-routing";
import { Composer, type Recipient } from "./composer";
import styles from "@/components/accesso-civico/accesso-civico.module.css";

export const maxDuration = 15;

const SCOPE_URL = "https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legislativo:2013-03-14;33~art2bis";
const VISIBLE_WHEN_UNVERIFIED = 3;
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
  const listed: Recipient[] = mails.filter((mail) => !known.has(mail.valore.toLowerCase())).map((mail) => ({ ...mail, ufficio: "IndicePA" }));
  const recipients = verified.length ? [...verified] : listed.slice(0, VISIBLE_WHEN_UNVERIFIED);
  const others = verified.length ? listed : listed.slice(VISIBLE_WHEN_UNVERIFIED);
  const offices = new Set(verified.map((channel) => channel.ufficio));
  const preferred = verified.find((channel) => channel.ufficio === "URP") ?? (offices.size === 1 ? verified[0] : undefined);
  const uncertainScope = !snapshot && entity !== null && !obligationCertain(entity.tipologia);
  const website = entity?.sitoIstituzionale
    ? <a className="link-external" href={entity.sitoIstituzionale} target="_blank" rel="noreferrer">Sito istituzionale</a>
    : null;

  const channelNote = (
    <div className={styles.note}>
      {procedure ? (
        <>
          <span className={styles.verified}><Icon name="check" size={16} />Verificata {longDate(procedure.verificatoIl)}</span>
          <a className="link-external" href={procedure.fonte} target="_blank" rel="noreferrer">Fonte ufficiale</a>
          {procedure.destinatario ? <span className={styles.wide}>A: {procedure.destinatario}</span> : null}
        </>
      ) : (
        <>
          <span className="tag tag-accent">Non verificata</span>
          {website}
          <span className={styles.wide}>Amministrazione trasparente › Altri contenuti › Accesso civico</span>
        </>
      )}
    </div>
  );

  return (
    <main className="shell page">
      <div className={styles.head}>
        <h1>Accesso civico</h1>
        <div className={styles.entity}>
          <Link className={styles.entityName} href={`/enti/${encodeURIComponent(code)}`} prefetch={false}>
            <Icon name="building" size={18} />{name || code}
          </Link>
          <Link className="btn btn-secondary" href="/accesso-civico" prefetch={false}><Icon name="search" size={16} />Cambia ente</Link>
          {uncertainScope ? (
            <>
              <span className="tag tag-accent">Obbligo da verificare</span>
              <a className="link-external" href={SCOPE_URL} target="_blank" rel="noreferrer">Art. 2-bis</a>
            </>
          ) : null}
        </div>
      </div>

      <Composer
        code={code}
        entityName={name}
        recipients={recipients}
        others={others}
        preferred={preferred?.valore ?? ""}
        documento={procedure?.documento ?? null}
        channelNote={channelNote}
      />

      <p className={styles.source}>
        <a className="link-external" href={IPA_ENTI_DATASET_URL} target="_blank" rel="noreferrer">IndicePA · AgID</a>
        <span>{IPA_LICENSE}</span>
        {entity?.dataAggiornamento ? <span>Aggiornato {longDate(entity.dataAggiornamento)}</span> : null}
        {!entity ? <span className="tag tag-neutral">{unavailable ? "IndicePA non disponibile" : "Ente assente in IndicePA"}</span> : null}
        {entity && !mails.some((mail) => mail.tipo === "PEC") ? <span className="tag tag-accent">PEC mancante</span> : null}
        {procedure ? website : null}
      </p>

      <Timeline />
    </main>
  );
}
