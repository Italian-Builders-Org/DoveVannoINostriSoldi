import {
  MEF_IRPEF_SWISS_BORDER_AGREEMENT_LABEL,
  MEF_IRPEF_SWISS_BORDER_AGREEMENT_URL,
  MEF_IRPEF_SWISS_BORDER_ANCHOR,
  MEF_IRPEF_SWISS_BORDER_FLAG_LABEL,
  MEF_IRPEF_SWISS_BORDER_FLAG_TITLE,
  MEF_IRPEF_SWISS_BORDER_LIST_LABEL,
  MEF_IRPEF_SWISS_BORDER_LIST_URL,
  MEF_IRPEF_SWISS_BORDER_MUNICIPALITY_BODY,
  MEF_IRPEF_SWISS_BORDER_NOTE_BODY,
  MEF_IRPEF_SWISS_BORDER_NOTE_TITLE,
} from "@/lib/mef-irpef-swiss-border-note";

type Variant = "notice" | "inline";

function Sources() {
  return (
    <>
      Fonti:{" "}
      <a className="link-external" href={MEF_IRPEF_SWISS_BORDER_LIST_URL} target="_blank" rel="noopener noreferrer">
        {MEF_IRPEF_SWISS_BORDER_LIST_LABEL}
      </a>
      ;{" "}
      <a className="link-external" href={MEF_IRPEF_SWISS_BORDER_AGREEMENT_URL} target="_blank" rel="noopener noreferrer">
        {MEF_IRPEF_SWISS_BORDER_AGREEMENT_LABEL}
      </a>
      .
    </>
  );
}

/**
 * "notice": the page-level explanation, with the anchor that row flags point to.
 * "inline": for one municipality of the list; render it only when `swissBorderZone` is true.
 */
export function MefIrpefSwissBorderNote({
  variant,
  className,
}: {
  variant: Variant;
  className?: string;
}) {
  if (variant === "notice") {
    return (
      <div className="notice" id={MEF_IRPEF_SWISS_BORDER_ANCHOR}>
        <strong>{MEF_IRPEF_SWISS_BORDER_NOTE_TITLE}</strong>
        <p>
          {MEF_IRPEF_SWISS_BORDER_NOTE_BODY} I Comuni dell&apos;elenco ufficiale sono segnalati con «
          {MEF_IRPEF_SWISS_BORDER_FLAG_LABEL}». <Sources />
        </p>
      </div>
    );
  }

  return (
    <p className={className} data-swiss-border-note="">
      <strong>{MEF_IRPEF_SWISS_BORDER_NOTE_TITLE}.</strong> {MEF_IRPEF_SWISS_BORDER_MUNICIPALITY_BODY} <Sources />
    </p>
  );
}

/** Row tag: a link to the page notice, so the reason is one tap away. */
export function MefIrpefSwissBorderFlag({ className, href = `#${MEF_IRPEF_SWISS_BORDER_ANCHOR}` }: { className?: string; href?: string }) {
  return (
    <a className={className} href={href} title={MEF_IRPEF_SWISS_BORDER_FLAG_TITLE} data-swiss-border-flag="">
      {MEF_IRPEF_SWISS_BORDER_FLAG_LABEL}
      <span className="sr-only">: {MEF_IRPEF_SWISS_BORDER_FLAG_TITLE}</span>
    </a>
  );
}
