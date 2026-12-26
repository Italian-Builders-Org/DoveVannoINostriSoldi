"use client";

import { memo, useCallback, useEffect, useId, useMemo, useRef, useState, type FocusEvent, type KeyboardEvent, type PointerEvent } from "react";
import type { RepublicMap, RepublicMapPerson } from "@/lib/politici-repubblica";
import { changeDates, clampTimelineDate, compositionAt, groupCountsAt, groupNameAt, type TimelineGroup } from "@/lib/politici-group-timeline";
import { atDate, longDate, type GraphSelection } from "./atlas-model";
import { TimelineControl, useGroupTimeline } from "./atlas-timeline";
import timelineStyles from "./atlas-timeline.module.css";
import { adjacentSeat, buildChamberScene, CHAMBER, curve, sectorBand, type ChamberId, type ChamberScene } from "./graph-geometry";
import type { NewsData, Resource } from "./atlas-data";
import { PartySymbol } from "./atlas-symbol";
import { SeatPreview, useSeatPreview } from "./atlas-seat-preview";
import { Icon, Portrait } from "./atlas-primitives";
import styles from "./politici.module.css";
import extra from "./atlas-enhancements.module.css";

const OUTER_ARCHITECTURE_PATH = sectorBand(366, 375, Math.PI, 0);
const ROSTRUM_PATH = sectorBand(75, 95, Math.PI - 0.08, 0.08);
const GUIDE_ARCS = [128, 349, 361].map((radius) => ({
  radius,
  d: `M ${CHAMBER.cx - radius} ${CHAMBER.cy} A ${radius} ${radius} 0 0 1 ${CHAMBER.cx + radius} ${CHAMBER.cy}`,
}));

const HemicycleArchitecture = memo(function HemicycleArchitecture() {
  return <g aria-hidden="true" className={styles.architecture}>
    <path d={OUTER_ARCHITECTURE_PATH} className={styles.outerArchitecture} />
    {GUIDE_ARCS.map((arc) => <path key={arc.radius} d={arc.d} />)}
    <path d="M24 407h752M62 420h676" />
    <path d={ROSTRUM_PATH} className={styles.rostrum} />
    <rect x="372" y="365" width="56" height="25" rx="5" className={styles.rostrum} />
    <path d="M377 372h46M377 378h46" />
    <path d="M382 441h12" className={styles.tricoloreGreen} />
    <path d="M394 441h12" className={styles.tricoloreWhite} />
    <path d="M406 441h12" className={styles.tricoloreRed} />
  </g>;
});

const HemicycleWedges = memo(function HemicycleWedges({
  wedges,
  activeGroup,
}: {
  wedges: ChamberScene["wedges"];
  activeGroup: string | null;
}) {
  return <g aria-hidden="true">
    {wedges.map((wedge) => <path
      key={wedge.groupId}
      d={wedge.path}
      className={styles.groupArc}
      data-family={wedge.family}
      data-dim={activeGroup && activeGroup !== wedge.groupId ? "true" : undefined} />)}
  </g>;
});

type SeatHandlers = {
  registerSeat: (seatId: string, element: SVGGElement | null) => void;
  onSeatClick: (personId: string) => void;
  onSeatFocus: (seatId: string, personId: string, element: SVGGElement) => void;
  onSeatBlur: () => void;
  onSeatEnter: (personId: string, element: SVGGElement, pointerType: string) => void;
  onSeatLeave: (seatId: string) => void;
  onSeatKeyDown: (seatId: string, personId: string, event: KeyboardEvent<SVGGElement>) => void;
};

type HemicycleSeatProps = {
  seatId: string;
  personId: string;
  transform: string;
  tabIndex: number;
  ariaLabel: string;
  selected: boolean;
  connected: boolean;
  previewed: boolean;
  previewId: string;
  family: string | null;
  absent: boolean;
  judicial: boolean;
  dim: boolean;
  handlers: SeatHandlers;
};

const HemicycleSeat = memo(function HemicycleSeat({
  seatId,
  personId,
  transform,
  tabIndex,
  ariaLabel,
  selected,
  connected,
  previewed,
  previewId,
  family,
  absent,
  judicial,
  dim,
  handlers,
}: HemicycleSeatProps) {
  const refCb = useCallback(
    (element: SVGGElement | null) => handlers.registerSeat(seatId, element),
    [handlers, seatId],
  );
  const handleClick = useCallback(
    () => handlers.onSeatClick(personId),
    [handlers, personId],
  );
  const handleFocus = useCallback(
    (event: FocusEvent<SVGGElement>) => handlers.onSeatFocus(seatId, personId, event.currentTarget),
    [handlers, seatId, personId],
  );
  const handleEnter = useCallback(
    (event: PointerEvent<SVGGElement>) => handlers.onSeatEnter(personId, event.currentTarget, event.pointerType),
    [handlers, personId],
  );
  const handleLeave = useCallback(
    () => handlers.onSeatLeave(seatId),
    [handlers, seatId],
  );
  const handleKeyDown = useCallback(
    (event: KeyboardEvent<SVGGElement>) => handlers.onSeatKeyDown(seatId, personId, event),
    [handlers, seatId, personId],
  );

  return <g
    ref={refCb}
    transform={transform}
    role="button"
    tabIndex={tabIndex}
    aria-label={ariaLabel}
    aria-pressed={selected}
    data-seat-person={personId}
    data-preview={previewed ? "true" : undefined}
    aria-describedby={previewed ? previewId : undefined}
    className={`${styles.seat} ${timelineStyles.recolour} ${absent ? timelineStyles.absentSeat : ""} ${previewed ? extra.previewed : ""}`}
    data-family={family ?? undefined}
    data-absent={absent ? "true" : undefined}
    data-selected={selected ? "true" : undefined}
    data-connected={connected ? "true" : undefined}
    data-giudiziario={judicial ? "true" : "false"}
    data-dim={dim ? "true" : undefined}
    onClick={handleClick}
    onFocus={handleFocus}
    onBlur={handlers.onSeatBlur}
    onPointerEnter={handleEnter}
    onPointerLeave={handleLeave}
    onKeyDown={handleKeyDown}>
    <circle r="8.2" className={styles.seatHitArea} />
    <rect x="-4.6" y="-5.6" width="9.2" height="11.2" rx="2.4" />
    {absent ? null : <path d="M-3.1-2.3h6.2" className={styles.seatBack} />}
  </g>;
});

type PrecomputedSeat = {
  seat: ChamberScene["seats"][number];
  transform: string;
};

type HemicycleSeatsLayerProps = {
  seats: readonly PrecomputedSeat[];
  peopleById: Map<string, RepublicMapPerson>;
  focusId: string | undefined;
  selectedPersonId: string | null;
  hasSelectedSeat: boolean;
  activeGroup: string | null;
  matchingIds: Set<string>;
  judicialIds: Set<string> | undefined;
  connectionById: Map<string, NewsData["connections"][number]>;
  previewPersonId: string | null;
  previewId: string;
  composition: ReturnType<typeof compositionAt> | null;
  historicalDate: string | null;
  timelineGroups: Map<string, TimelineGroup>;
  handlers: SeatHandlers;
};

const HemicycleSeatsLayer = memo(function HemicycleSeatsLayer({
  seats,
  peopleById,
  focusId,
  selectedPersonId,
  hasSelectedSeat,
  activeGroup,
  matchingIds,
  judicialIds,
  connectionById,
  previewPersonId,
  previewId,
  composition,
  historicalDate,
  timelineGroups,
  handlers,
}: HemicycleSeatsLayerProps) {
  const historicalDateLabel = useMemo(
    () => (historicalDate ? atDate(historicalDate) : null),
    [historicalDate],
  );
  const groupShortLabels = useMemo(() => {
    if (!composition || !historicalDate) return null;
    const labels = new Map<string, string | null>();
    for (const [gid, group] of timelineGroups) {
      labels.set(gid, groupNameAt(group, historicalDate)?.shortLabel ?? null);
    }
    return labels;
  }, [composition, historicalDate, timelineGroups]);

  return <>
    {seats.map(({ seat, transform }) => {
      const person = seat.personId ? peopleById.get(seat.personId) : null;
      if (!person) {
        return <g key={seat.id} transform={transform} className={styles.vacantSeat} aria-hidden="true">
          <rect x="-4.6" y="-5.6" width="9.2" height="11.2" rx="2.4" />
        </g>;
      }
      const selected = selectedPersonId === seat.personId;
      const connected = connectionById.has(person.id);
      const groupId = composition ? (composition.byPerson.get(person.id) ?? null) : seat.groupId;
      const family = composition ? (groupId ? timelineGroups.get(groupId)?.family ?? null : null) : seat.family;
      const absent = Boolean(composition && groupId === null);
      const dim = Boolean(
        (!matchingIds.has(person.id) || (activeGroup && activeGroup !== groupId))
        && !(hasSelectedSeat && (selected || connected)),
      );
      const groupLabelAt = groupShortLabels && groupId ? groupShortLabels.get(groupId) ?? null : null;
      const ariaLabel = composition && historicalDateLabel
        ? `${person.name}, ${absent ? "non ancora in carica" : groupLabelAt ?? "gruppo non indicato"} ${historicalDateLabel}`
        : `${person.name}, ${person.roleLabel}`;

      return <HemicycleSeat
        key={seat.id}
        seatId={seat.id}
        personId={person.id}
        transform={transform}
        tabIndex={focusId === seat.id ? 0 : -1}
        ariaLabel={ariaLabel}
        selected={selected}
        connected={connected}
        previewed={previewPersonId === person.id}
        previewId={previewId}
        family={family}
        absent={absent}
        judicial={Boolean(judicialIds?.has(person.id))}
        dim={dim}
        handlers={handlers} />;
    })}
  </>;
});

export function Hemicycle({ map, chamberId, selection, matchingIds, judicialIds, onSelect, news, asOf = null, onAsOf }: {
  map: RepublicMap;
  chamberId: ChamberId;
  selection: GraphSelection;
  matchingIds: Set<string>;
  judicialIds?: Set<string>;
  onSelect: (selection: GraphSelection) => void;
  news?: Resource<NewsData>;
  /** Day of the XIX whose group composition colours the seats (#556); `null` is today. */
  asOf?: string | null;
  onAsOf?: (asOf: string | null) => void;
}) {
  const id = useId();
  const preview = useSeatPreview();
  const scene = useMemo(() => buildChamberScene(map, chamberId), [map, chamberId]);
  const precomputedSeats = useMemo<readonly PrecomputedSeat[]>(
    () => scene.seats.map((seat) => ({
      seat,
      transform: `translate(${seat.x.toFixed(3)} ${seat.y.toFixed(3)}) rotate(${(90 - seat.angle * 180 / Math.PI).toFixed(3)})`,
    })),
    [scene],
  );
  const seatIdSet = useMemo(() => new Set(scene.seats.map((seat) => seat.id)), [scene]);
  const firstPersonSeatId = useMemo(
    () => scene.seats.find((seat) => seat.personId)?.id,
    [scene],
  );
  const peopleById = useMemo(() => new Map(map.people.map((person) => [person.id, person])), [map.people]);
  const groupsById = useMemo(() => new Map(map.groups.map((group) => [group.id, group])), [map.groups]);
  const seatByPerson = useMemo(() => {
    const seats = new Map<string, (typeof scene.seats)[number]>();
    for (const seat of scene.seats) {
      if (seat.personId) seats.set(seat.personId, seat);
    }
    return seats;
  }, [scene]);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const seatsRef = useRef(new Map<string, SVGGElement>());
  const viewport = useRef<HTMLDivElement>(null);
  const focusId = focusedId && seatIdSet.has(focusedId) ? focusedId : firstPersonSeatId;
  const hoverPerson = hoverId ? peopleById.get(hoverId) : null;
  const previewPerson = preview.preview ? peopleById.get(preview.preview.personId) : null;
  const chosenPerson = selection.kind === "person" ? peopleById.get(selection.id) : null;
  const visiblePerson = hoverPerson ?? (chosenPerson?.chamberId === chamberId ? chosenPerson : null);
  const activeGroup = selection.kind === "group" ? selection.id : null;
  const selectedPersonId = selection.kind === "person" ? selection.id : null;
  const highlightedCount = useMemo(
    () => scene.seats.reduce((count, seat) => count + (seat.personId && matchingIds.has(seat.personId) ? 1 : 0), 0),
    [scene, matchingIds],
  );
  const connections = useMemo(() => news?.status === "ready" ? news.data.connections : [], [news]);
  const connectionById = useMemo(
    () => new Map(connections.map((connection) => [connection.person.id, connection])),
    [connections],
  );
  const selectedSeat = chosenPerson?.chamberId === chamberId ? seatByPerson.get(chosenPerson.id) ?? null : null;
  // Time slider (#556): the series loads on first use; until it is ready the seats keep today's colours.
  const [timelineOpen, setTimelineOpen] = useState(asOf !== null);
  const timeline = useGroupTimeline(timelineOpen);
  const series = timeline.resource.status === "ready" ? timeline.resource.data[chamberId] : null;
  const seriesChangeDates = useMemo(() => (series ? changeDates(series) : []), [series]);
  const historicalDate = series && asOf !== null ? clampTimelineDate(series, asOf) : null;
  const composition = useMemo(
    () => series && historicalDate ? compositionAt(series, historicalDate) : null,
    [series, historicalDate],
  );
  const timelineGroups = useMemo(() => new Map((series?.groups ?? []).map((group) => [group.id, group])), [series]);
  const historicalLegend = useMemo(
    () => (series && historicalDate ? groupCountsAt(series, historicalDate) : null),
    [series, historicalDate],
  );
  const historicalTotal = useMemo(
    () => historicalLegend?.reduce((total, item) => total + item.count, 0) ?? 0,
    [historicalLegend],
  );
  const toggleTimeline = useCallback(() => {
    if (timelineOpen) onAsOf?.(null);
    setTimelineOpen((value) => !value);
  }, [timelineOpen, onAsOf]);

  // Keep seat event callbacks stable across hover/preview updates so memoized seats never re-render needlessly.
  const onSelectRef = useRef(onSelect);
  const sceneSeatsRef = useRef(scene.seats);
  useEffect(() => {
    onSelectRef.current = onSelect;
    sceneSeatsRef.current = scene.seats;
  }, [onSelect, scene.seats]);

  const { show: showPreview, leave: leavePreview, dismiss: dismissPreview } = preview;
  const seatHandlers = useMemo<SeatHandlers>(() => ({
    registerSeat(seatId, element) {
      if (element) seatsRef.current.set(seatId, element);
      else seatsRef.current.delete(seatId);
    },
    onSeatClick(personId) {
      dismissPreview();
      onSelectRef.current({ kind: "person", id: personId });
    },
    onSeatFocus(seatId, personId, element) {
      if (element.matches(":focus-visible")) showPreview(personId, element, true);
      setFocusedId(seatId);
      setHoverId(personId);
    },
    onSeatBlur() {
      setHoverId(null);
      dismissPreview();
    },
    onSeatEnter(personId, element, pointerType) {
      if (pointerType !== "touch") {
        setHoverId(personId);
        showPreview(personId, element, false);
      }
    },
    onSeatLeave(seatId) {
      leavePreview();
      if (document.activeElement !== seatsRef.current.get(seatId)) setHoverId(null);
    },
    onSeatKeyDown(seatId, personId, event) {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        dismissPreview();
        onSelectRef.current({ kind: "person", id: personId });
        return;
      }
      const nextId = adjacentSeat(sceneSeatsRef.current, seatId, event.key);
      if (nextId) {
        event.preventDefault();
        setFocusedId(nextId);
        seatsRef.current.get(nextId)?.focus();
      }
    },
  }), [dismissPreview, leavePreview, showPreview]);

  const previewId = `${id}-preview`;
  const previewPersonId = preview.preview?.personId ?? null;

  return <section className={styles.chamber} aria-label={`Emiciclo ${chamberId === "camera" ? "della Camera" : "del Senato"}`} data-chamber={chamberId}>
    <div className={`${styles.chamberHeading} ${extra.heading}`}>
      {/* The chamber is already the page title in the side column: here the
          heading says what the drawing shows. */}
      <div>
        <h2>La composizione dell’Aula</h2>
      </div>
      <span className={styles.tag}>{composition && historicalDate ? `${historicalTotal} componenti ${atDate(historicalDate)}` : `${scene.members} componenti`}</span>
      {onAsOf ? <button
        type="button"
        className={`btn btn-secondary ${timelineStyles.toggle}`}
        aria-expanded={timelineOpen}
        aria-controls={`${id}-timeline`}
        onClick={toggleTimeline}>
        Nel tempo
      </button> : null}
    </div>
    {timelineOpen && onAsOf ? <div id={`${id}-timeline`}>
      {series ? <TimelineControl series={series} changes={seriesChangeDates} asOf={historicalDate} onAsOf={onAsOf} />
        : timeline.resource.status === "error" ? <p className={timelineStyles.status} role="alert">
          La serie storica dei gruppi non è disponibile: l’emiciclo mostra la composizione attuale.{" "}
          <button type="button" className={styles.textButton} onClick={timeline.retry}>Riprova</button>
        </p>
          : <p className={timelineStyles.status} role="status">Caricamento delle adesioni ai gruppi…</p>}
    </div> : null}
    <div
      ref={viewport}
      className={styles.diagramViewport}
      data-zoomed={zoom > 1 ? "true" : undefined}
      tabIndex={zoom > 1 ? 0 : -1}
      aria-label={zoom > 1 ? "Mappa ingrandita: scorri per esplorare" : undefined}>
      <svg
        className={styles.hemicycle}
        style={{ width: `${zoom * 100}%` }}
        viewBox={`0 0 ${CHAMBER.width} ${CHAMBER.height}`}
        role="group"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-desc`}>
        <title id={`${id}-title`}>{`${chamberId === "camera" ? "Camera dei deputati" : "Senato della Repubblica"}: ${scene.members} persone${scene.vacancies !== null ? `, ${scene.vacancies} posti vacanti` : ""}`}</title>
        <desc id={`${id}-desc`}>Un seggio per persona. Gruppi ordinati alfabeticamente, non la disposizione reale in Aula. Usa Tab per entrare, frecce per spostarti, Invio o Spazio per aprire la scheda. L’elenco offre gli stessi dati.</desc>
        <HemicycleArchitecture />
        {composition ? null : <HemicycleWedges wedges={scene.wedges} activeGroup={activeGroup} />}
        <HemicycleSeatsLayer
          seats={precomputedSeats}
          peopleById={peopleById}
          focusId={focusId}
          selectedPersonId={selectedPersonId}
          hasSelectedSeat={Boolean(selectedSeat)}
          activeGroup={activeGroup}
          matchingIds={matchingIds}
          judicialIds={judicialIds}
          connectionById={connectionById}
          previewPersonId={previewPersonId}
          previewId={previewId}
          composition={composition}
          historicalDate={historicalDate}
          timelineGroups={timelineGroups}
          handlers={seatHandlers} />
        {selectedSeat && connections.length ? <g className={styles.newsLayer} aria-hidden="true">
          {connections.map((connection) => {
            const to = seatByPerson.get(connection.person.id);
            if (!to) return null;
            return <path
              key={connection.person.id}
              className={styles.newsLink}
              d={curve({ x: selectedSeat.x, y: selectedSeat.y }, { x: to.x, y: to.y })}
              style={{ strokeWidth: Math.min(3.5, 1.1 + connection.articleCount * 0.45) }}>
              <title>{`${connection.person.name}: ${connection.articleCount} notizie in comune`}</title>
            </path>;
          })}
        </g> : null}
      </svg>
    </div>
    {previewPerson ? <SeatPreview id={previewId} state={preview} person={previewPerson} groupLabel={(previewPerson.groupId ? groupsById.get(previewPerson.groupId)?.label : null) ?? null} /> : null}
    <div className={styles.diagramFooter}>
      <div className={styles.seatPreview}>
        {visiblePerson ? <>
          <Portrait person={visiblePerson} size={32} />
          <span>
            <strong>
              {visiblePerson.name}
            </strong>
            <small>
              {visiblePerson.roleLabel}
            </small>
          </span>
        </> : <>
          <span className={styles.previewDot} aria-hidden="true" />
          <span>
            <strong>Ogni seggio è una persona</strong>
            <small>Selezionalo per esplorare la scheda</small>
          </span>
        </>}
      </div>
      <div className={styles.zoomControls} role="group" aria-label="Ingrandimento della mappa">
        <button
          type="button"
          className={styles.iconButton}
          aria-label="Riduci mappa"
          disabled={zoom <= 1}
          onClick={() => setZoom((value) => Math.max(1, value - 0.5))}>
          <Icon name="minus" size={17} />
        </button>
        <button
          type="button"
          className={styles.zoomReset}
          aria-label="Ripristina ingrandimento"
          disabled={zoom === 1}
          onClick={() => {
            setZoom(1);
            viewport.current?.scrollTo({ left: 0, top: 0 });
          }}>{Math.round(zoom * 100)}%</button>
        <button
          type="button"
          className={styles.iconButton}
          aria-label="Ingrandisci mappa"
          disabled={zoom >= 3}
          onClick={() => setZoom((value) => Math.min(3, value + 0.5))}>
          <Icon name="plus" size={17} />
        </button>
      </div>
    </div>
    {selectedSeat && connections.length > 0 ? <p className={styles.connectionLegend} role="note">
      <span aria-hidden="true" />
      Co-citazioni nelle notizie · {connections.length} {connections.length === 1 ? "persona" : "persone"} sulla mappa
    </p> : null}
    <ul className={styles.markerLegend} aria-label="Segni sull’emiciclo">
      <li><span className={styles.judicialSample} aria-hidden="true" /> Ha procedimenti giudiziari documentati: apri la scheda per stato e fonti. Il segno indica dove guardare, non una colpevolezza</li>
    </ul>
    <div className={styles.legendHeading}>
      <h3>{composition && historicalDate ? `Gruppi parlamentari ${atDate(historicalDate)}` : "Gruppi parlamentari"}</h3>
      <span>{highlightedCount}/{scene.members} corrispondono ai filtri</span>
    </div>
    <ul className={`${styles.groupLegend} ${extra.legend}`} aria-label="Seleziona un gruppo parlamentare">
      {(historicalLegend ?? scene.wedges).map((wedge) => <li key={wedge.groupId}>
        <button
          type="button"
          aria-pressed={activeGroup === wedge.groupId}
          data-group-id={wedge.groupId}
          onClick={() => onSelect(activeGroup === wedge.groupId ? { kind: "institution", id: chamberId } : { kind: "group", id: wedge.groupId })}>
          <PartySymbol family={wedge.family} label={wedge.label} />
          <span>
            {wedge.label}
          </span>
          <strong>
            {wedge.count}
          </strong>
        </button>
      </li>)}
    </ul>
    {composition && historicalDate && series ? <p className={styles.diagramNote} role="note">
      Colori secondo il gruppo di ciascuno {atDate(historicalDate)}, dalle adesioni datate pubblicate {chamberId === "camera" ? "dalla Camera" : "dal Senato"} (rilevazione del {longDate(series.lastDate)}); la disposizione dei seggi resta quella di oggi.
      {" "}{composition.formerInOffice > 0 ? `${composition.formerInOffice} ${composition.formerInOffice === 1 ? "componente di allora non è più in carica: è contato" : "componenti di allora non sono più in carica: sono contati"} nella legenda, senza seggio sulla mappa.` : "Tutti i componenti di quel giorno sono ancora in carica."}
      {" "}I seggi con il solo contorno sono di chi non era ancora in carica. Filtri e ricerca usano i dati di oggi. La fonte non pubblica il motivo di un passaggio.
    </p> : null}
    <p className={styles.diagramNote}>Rappresentazione stilizzata, non la disposizione reale in Aula. Gruppi in ordine alfabetico. Simboli delle famiglie politiche: fonti e attribuzioni nelle schede dei gruppi. {scene.vacancies !== null ? `Seggi vuoti: ${scene.vacancies}, indicati dal contorno.` : "Dato sui seggi vacanti non disponibile."}</p>
  </section>;
}
