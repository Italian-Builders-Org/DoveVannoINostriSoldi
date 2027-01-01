import styles from "./accesso-civico.module.css";

const LAW_URL = "https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legislativo:2013-03-14;33~art5";

export function Timeline() {
  return (
    <section className={styles.timeline} aria-labelledby="tempi">
      <div className={styles.timelineHead}>
        <h2 id="tempi">Tempi e rimedi</h2>
        <span className="tag tag-neutral">Gratis</span>
        <a className="link-external" href={LAW_URL} target="_blank" rel="noreferrer">Art. 5 d.lgs. 33/2013</a>
      </div>
      <ol className={styles.track}>
        <li>
          <strong>Invio</strong>
          <span>Giorno 0</span>
        </li>
        <li>
          <strong>Risposta</strong>
          <span>30 giorni</span>
          <small>fino a +10 con controinteressati</small>
        </li>
        <li>
          <strong>Se negata o assente</strong>
          <dl>
            <div><dt>Riesame · RPCT</dt><dd>20 giorni</dd></div>
            <div><dt>Difensore civico · enti locali</dt><dd>30 giorni</dd></div>
            <div><dt>Ricorso al TAR</dt><dd>entro 30 giorni</dd></div>
          </dl>
        </li>
      </ol>
    </section>
  );
}
