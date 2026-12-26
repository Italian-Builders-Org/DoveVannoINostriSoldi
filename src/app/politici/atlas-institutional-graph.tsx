"use client";

import { memo, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { RepublicMap, RepublicMapPerson } from "@/lib/politici-repubblica";
import {
  clampTimelineDate, currentRoleStarted, groupCountsAt, sharedTimelineRange, timelineChangeDates,
  type GovernmentTimeline,
} from "@/lib/politici-group-timeline";
import { atDate, longDate, type GraphSelection } from "./atlas-model";
import { Icon, Portrait } from "./atlas-primitives";
import { TimelineControl, useGroupTimeline } from "./atlas-timeline";
import timelineStyles from "./atlas-timeline.module.css";
import { curve } from "./graph-geometry";
import {
  buildOverviewGeometry,
  cardWedgeAnchor,
  overviewAnchor,
  overviewBridge,
  overviewSector,
  type ApexNode,
  type ChamberCard,
  type OverviewGeometry,
  type OverviewLayout,
} from "./overview-geometry";
import styles from "./politici.module.css";

/** A day of the XIX on the Grafo (#556): chamber bands from the dated adhesions, government roles by start date. */
type PastDay = {
  date: string;
  government: GovernmentTimeline;
  labels: Map<string, string>;
  totals: Record<"camera" | "senato", number>;
  laterStarts: Map<string, string>;
};

/** On a past day, the start of a current government role that had not begun yet; otherwise `null`. */
function laterRoleStart(past: PastDay | null, personId: string): string | null {
  if (!past) return null;
  return past.laterStarts.get(personId) ?? null;
}

const StaticGraphBackdrop = memo(function StaticGraphBackdrop({
  overview,
  hierarchyEdges,
}: {
  overview: OverviewGeometry;
  hierarchyEdges: readonly { id: string; d: string; kind: string; label: string }[];
}) {
  const { cx, cy, rings, executiveArc, legislativeArcs } = overview;
  const ringPaths = useMemo(() => {
    const ringGuide = (radius: number) =>
      `M ${cx + radius} ${cy} A ${radius} ${radius} 0 1 0 ${cx - radius} ${cy} A ${radius} ${radius} 0 1 0 ${cx + radius} ${cy}`;
    return [rings.authority, rings.executive, rings.cabinet, rings.junior, rings.chambers, rings.outer].map((radius) => ({
      radius,
      d: ringGuide(radius),
    }));
  }, [cx, cy, rings]);
  const sectorPaths = useMemo(() => ({
    executive: overviewSector(cx, cy, rings.executive - 28, rings.junior + 18, executiveArc.start, executiveArc.end),
    camera: overviewSector(cx, cy, rings.chambers - 72, rings.chambers - 18, legislativeArcs.camera.start, legislativeArcs.camera.end),
    senato: overviewSector(cx, cy, rings.chambers - 72, rings.chambers - 18, legislativeArcs.senato.start, legislativeArcs.senato.end),
  }), [cx, cy, rings, executiveArc, legislativeArcs]);

  return <>
    <g className={styles.graphRings} aria-hidden="true">
      {ringPaths.map((ring) => (
        <path key={ring.radius} className={styles.graphRingGuide} d={ring.d} />
      ))}
      <path className={styles.graphSectorExecutive} d={sectorPaths.executive} />
      <path className={styles.graphSectorLegislative} d={sectorPaths.camera} />
      <path className={styles.graphSectorLegislative} d={sectorPaths.senato} />
      <circle className={styles.graphHubGlow} cx={cx} cy={cy} r={rings.authority + 10} />
    </g>
    <g className={styles.graphHierarchy}>
      {hierarchyEdges.map((edge) => <path
        key={edge.id}
        className={styles.graphHierarchyLink}
        d={edge.d}
        markerEnd="url(#grafo-arrow)"
        data-kind={edge.kind}>
        <title>{edge.label}</title>
      </path>)}
    </g>
  </>;
});

export function InstitutionalGraph({
  map,
  selection,
  matchingIds,
  onSelect,
  asOf = null,
  onAsOf,
}: {
  map: RepublicMap;
  selection: GraphSelection;
  matchingIds: Set<string>;
  onSelect: (selection: GraphSelection) => void;
  /** Day of the XIX shown by the chamber bands and government roles (#556); `null` is today. */
  asOf?: string | null;
  onAsOf?: (asOf: string | null) => void;
}) {
  const id = useId();
  const viewportRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const previousZoom = useRef(1);
  const [layout, setLayout] = useState<OverviewLayout>("wide");
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const observer = new ResizeObserver(([entry]) => {
      const nextLayout = entry.contentRect.width < 900 ? "stacked" : "wide";
      setLayout((prev) => (prev === nextLayout ? prev : nextLayout));
    });
    observer.observe(viewport);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (viewport) {
      viewport.scrollLeft = (viewport.scrollWidth - viewport.clientWidth) / 2;
      viewport.scrollTop = zoom === 1 ? 0 : (viewport.scrollTop + viewport.clientHeight / 2) * (zoom / previousZoom.current) - viewport.clientHeight / 2;
    }
    previousZoom.current = zoom;
  }, [layout, zoom]);

  const resetView = useCallback(() => {
    setZoom(1);
    const viewport = viewportRef.current;
    if (viewport) {
      viewport.scrollLeft = (viewport.scrollWidth - viewport.clientWidth) / 2;
      viewport.scrollTop = 0;
    }
  }, []);

  // Time slider (#556): the series loads on first use; until it is ready the Grafo shows today.
  const [timelineOpen, setTimelineOpen] = useState(asOf !== null);
  const timeline = useGroupTimeline(timelineOpen);
  const series = timeline.resource.status === "ready" ? timeline.resource.data : null;
  const range = useMemo(() => series ? sharedTimelineRange(series) : null, [series]);
  const changeDatesList = useMemo(() => (series ? timelineChangeDates(series) : []), [series]);
  const historicalDate = range && asOf !== null ? clampTimelineDate(range, asOf) : null;
  const past = useMemo(() => {
    if (!series || !historicalDate) return null;
    const camera = groupCountsAt(series.camera, historicalDate);
    const senato = groupCountsAt(series.senato, historicalDate);
    const laterStarts = new Map<string, string>();
    for (const member of series.government.members) {
      if (currentRoleStarted(series.government, member.personId, historicalDate) === false) {
        laterStarts.set(member.personId, member.since);
      }
    }
    const day: PastDay = {
      date: historicalDate,
      government: series.government,
      labels: new Map([...camera, ...senato].map((item) => [item.groupId, item.label])),
      totals: {
        camera: camera.reduce((total, item) => total + item.count, 0),
        senato: senato.reduce((total, item) => total + item.count, 0),
      },
      laterStarts,
    };
    return { day, counts: { camera, senato } };
  }, [series, historicalDate]);
  const toggleTimeline = useCallback(() => {
    if (timelineOpen) onAsOf?.(null);
    setTimelineOpen((value) => !value);
  }, [timelineOpen, onAsOf]);

  const overview = useMemo(() => buildOverviewGeometry(map, layout, past?.counts), [map, layout, past]);
  const peopleById = useMemo(() => new Map(map.people.map((person) => [person.id, person])), [map.people]);
  const groupById = useMemo(() => new Map(map.groups.map((group) => [group.id, group])), [map.groups]);
  const institutionById = useMemo(
    () => new Map(map.institutions.map((institution) => [institution.id, institution])),
    [map.institutions],
  );

  const hierarchyEdges = useMemo(() => {
    const out: { id: string; d: string; kind: string; label: string }[] = [];
    for (const edge of map.edges) {
      if (edge.kind !== "gerarchia") continue;
      const from = overviewAnchor(edge.source, overview);
      const to = overviewAnchor(edge.target, overview);
      if (!from || !to) continue;
      const kind = edge.source === "presidenza-repubblica" && edge.target === "governo"
        ? "nominate"
        : edge.source === "governo" ? "confidence" : "promulgate";
      out.push({
        id: edge.id,
        d: curve(from, to, kind === "promulgate" ? 0.18 : 0.08),
        kind,
        label: edge.label,
      });
    }
    return out;
  }, [map.edges, overview]);

  const filtered = matchingIds.size < map.people.length;
  const litIds = filtered ? matchingIds : null;
  const selectedGroupId = selection.kind === "group" ? selection.id : null;
  const selectedPersonId = selection.kind === "person" ? selection.id : null;
  const highlightedGroupIds = useMemo(() => {
    if (!selectedGroupId) return new Set<string>();
    const group = groupById.get(selectedGroupId);
    if (!group) return new Set([selectedGroupId]);
    return new Set([selectedGroupId, ...group.relatedGroupIds]);
  }, [groupById, selectedGroupId]);

  const familyEdges = useMemo(() => {
    if (highlightedGroupIds.size === 0) return [];
    const out: { id: string; d: string; family: string | undefined; label: string }[] = [];
    for (const edge of map.edges) {
      if (edge.kind !== "famiglia-politica") continue;
      if (!highlightedGroupIds.has(edge.source) && !highlightedGroupIds.has(edge.target)) continue;
      const from = cardWedgeAnchor(edge.source, overview);
      const to = cardWedgeAnchor(edge.target, overview);
      if (!from || !to) continue;
      out.push({
        id: edge.id,
        d: overviewBridge(from, to, 40),
        family: groupById.get(edge.source)?.partyFamily ?? undefined,
        label: edge.label,
      });
    }
    return out;
  }, [map.edges, highlightedGroupIds, overview, groupById]);

  const { cx, cy, rings, executiveArc } = overview;
  const juniorLabel = useMemo(() => {
    const midExec = (executiveArc.start + executiveArc.end) / 2;
    return {
      x: Math.round((cx + (rings.junior + 78) * Math.cos(midExec)) * 100) / 100,
      y: Math.round((cy - (rings.junior + 78) * Math.sin(midExec)) * 100) / 100,
    };
  }, [cx, cy, rings.junior, executiveArc.start, executiveArc.end]);

  return <section className={styles.institutionalGraph} aria-label="Il Grafo Istituzionale">
    <div className={styles.chamberHeading}>
      <div>
        <p className={styles.eyebrow}>Relazioni ufficiali</p>
        <h2>Il Grafo Istituzionale</h2>
      </div>
      <span className={styles.countMark}>{map.coverage.people}</span>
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
      {series && range ? <TimelineControl series={range} changes={changeDatesList} asOf={historicalDate} onAsOf={onAsOf} />
        : timeline.resource.status === "error" ? <p className={timelineStyles.status} role="alert">
          La serie storica non è disponibile: il grafo mostra la composizione attuale.{" "}
          <button type="button" className={styles.textButton} onClick={timeline.retry}>Riprova</button>
        </p>
          : <p className={timelineStyles.status} role="status">Caricamento delle adesioni ai gruppi e degli incarichi…</p>}
    </div> : null}
    <p className={styles.sectionLead}>
      Presidenza, Governo, Camera e Senato nello stesso schema. Le linee sono rapporti istituzionali della base dati, non una misura di influenza.
    </p>
    <div className={styles.graphFrame}>
      <div className={styles.graphToolbar}>
        <span className={styles.graphNavigationHint} id="graph-navigation-hint">Ingrandisci e scorri per esplorare</span>
        <div className={styles.zoomControls} role="group" aria-label="Zoom del grafo">
          <button type="button" className={styles.iconButton} aria-label="Riduci il grafo" disabled={zoom === 1} onClick={() => setZoom((value) => Math.max(1, value - 0.25))}><Icon name="minus" size={16} /></button>
          <output className={styles.graphZoomValue} aria-live="polite" aria-label="Livello di zoom">{Math.round(zoom * 100)}%</output>
          <button type="button" className={styles.iconButton} aria-label="Ingrandisci il grafo" disabled={zoom === 3} onClick={() => setZoom((value) => Math.min(3, value + 0.25))}><Icon name="plus" size={16} /></button>
          <button type="button" className={styles.graphReset} onClick={resetView} aria-label="Ripristina e centra il grafo"><Icon name="reset" size={15} /><span>Centra</span></button>
        </div>
      </div>
      <div ref={viewportRef} className={styles.graphViewport} data-zoomed={zoom > 1 ? "true" : undefined} tabIndex={0} role="region" aria-label="Area esplorabile del grafo" aria-describedby="graph-navigation-hint">
    <div className={styles.graphBoard} style={{ width: `${zoom * 100}%` }} data-layout={layout} data-focused={litIds !== null ? "true" : "false"}>
      <svg
        className={styles.graphCanvas}
        viewBox={`0 0 ${overview.width} ${overview.height}`}
        role="img"
        aria-label={`Grafo istituzionale della ${map.legislature.label}: Presidenza, Governo, Camera e Senato`}>
        <defs>
          <marker id="grafo-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
            <path d="M 0 1.5 L 8 5 L 0 8.5 z" className={styles.graphArrowHead} />
          </marker>
        </defs>
        <StaticGraphBackdrop overview={overview} hierarchyEdges={hierarchyEdges} />
        {familyEdges.length > 0 ? <g className={styles.graphFamily}>
          {familyEdges.map((edge) => <path
            key={edge.id}
            className={styles.graphFamilyLink}
            d={edge.d}
            data-family={edge.family}>
            <title>{edge.label}</title>
          </path>)}
        </g> : null}
        {overview.cards.map((card) => <ChamberMini
          key={card.chamberId}
          card={card}
          groupById={groupById}
          pastLabels={past?.day.labels ?? null}
          highlightedGroupIds={highlightedGroupIds} />)}
      </svg>
      <div className={styles.graphOverlay}>
        <HubPlaque
          institution={institutionById.get("presidenza-repubblica")}
          selectedPersonId={selectedPersonId}
          node={overview.headOfState}
          people={peopleById}
          litIds={litIds}
          overviewWidth={overview.width}
          overviewHeight={overview.height}
          onSelect={onSelect} />
        <ExecutiveCluster
          institution={institutionById.get("governo")}
          node={overview.primeMinister}
          people={peopleById}
          litIds={litIds}
          selectedPersonId={selectedPersonId}
          overviewWidth={overview.width}
          overviewHeight={overview.height}
          past={past?.day ?? null}
          onSelect={onSelect} />
        <span
          className={styles.graphBandLabel}
          style={{
            left: `${(juniorLabel.x / overview.width) * 100}%`,
            top: `${(juniorLabel.y / overview.height) * 100}%`,
          }}>
          Viceministri e sottosegretari · {overview.juniorMembers.length}
        </span>
        {overview.juniorMembers.map((node) => <PersonDot
          key={node.personId}
          node={node}
          person={peopleById.get(node.personId)}
          lit={litIds === null || litIds.has(node.personId)}
          selected={selectedPersonId === node.personId}
          size={22}
          overviewWidth={overview.width}
          overviewHeight={overview.height}
          startsLater={laterRoleStart(past?.day ?? null, node.personId)}
          onSelect={onSelect} />)}
        {overview.ministers.map((node) => <PersonDot
          key={node.personId}
          node={node}
          person={peopleById.get(node.personId)}
          lit={litIds === null || litIds.has(node.personId)}
          selected={selectedPersonId === node.personId}
          size={30}
          overviewWidth={overview.width}
          overviewHeight={overview.height}
          startsLater={laterRoleStart(past?.day ?? null, node.personId)}
          onSelect={onSelect} />)}
        {overview.vicePresidents.map((node) => <PersonDot
          key={node.personId}
          node={node}
          person={peopleById.get(node.personId)}
          lit={litIds === null || litIds.has(node.personId)}
          selected={selectedPersonId === node.personId}
          size={40}
          overviewWidth={overview.width}
          overviewHeight={overview.height}
          startsLater={laterRoleStart(past?.day ?? null, node.personId)}
          onSelect={onSelect} />)}
        {overview.cards.map((card) => {
          const institution = institutionById.get(card.chamberId);
          return institution ? <ChamberPortal
            key={`enter-${card.chamberId}`}
            card={card}
            institution={institution}
            people={peopleById}
            overviewWidth={overview.width}
            overviewHeight={overview.height}
            past={past?.day ?? null}
            onSelect={onSelect} /> : null;
        })}
      </div>
    </div>
      </div>
    <ul className={styles.graphLegend} aria-label="Legenda dei collegamenti">
      <li><span data-kind="nominate" /> Nomina</li>
      <li><span data-kind="confidence" /> Fiducia</li>
      <li><span data-kind="promulgate" /> Promulgazione / scioglimento</li>
    </ul>
    </div>
    {past && series ? <p className={styles.note} role="note">
      Camera e Senato secondo i gruppi {atDate(past.day.date)}, dalle adesioni datate pubblicate dalle due Camere (rilevazione del {longDate(series.camera.lastDate)} e del {longDate(series.senato.lastDate)}); chi non è più in carica è contato nelle bande. Il Governo resta quello di oggi: la fonte elenca solo gli incarichi in corso, con la data d’inizio. I ritratti tratteggiati sono di chi {atDate(past.day.date)} non aveva ancora l’incarico attuale e poteva averne un altro; chi ha lasciato il Governo non compare. Filtri e ricerca usano i dati di oggi.
    </p> : null}
    <p className={styles.note}>Clicca Camera o Senato per aprire l’emiciclo. I ritratti aprono la scheda della persona.</p>
  </section>;
}

const ChamberMini = memo(function ChamberMini({
  card,
  groupById,
  pastLabels,
  highlightedGroupIds,
}: {
  card: ChamberCard;
  groupById: Map<string, RepublicMap["groups"][number]>;
  /** Short names in force on a past day (#556); `null` is today. */
  pastLabels: Map<string, string> | null;
  highlightedGroupIds: Set<string>;
}) {
  return <g className={styles.graphChamberMini} data-chamber={card.chamberId}>
    <rect
      className={styles.graphChamberFrame}
      x={card.x}
      y={card.y}
      width={card.width}
      height={card.height}
      rx={10} />
    {card.wedges.map((wedge) => {
      const group = groupById.get(wedge.groupId);
      if (!group) return null;
      const active = highlightedGroupIds.size === 0 || highlightedGroupIds.has(wedge.groupId);
      return <path
        key={wedge.groupId}
        className={styles.graphChamberBand}
        d={wedge.bandPath}
        data-family={wedge.family}
        data-group-id={wedge.groupId}
        data-seats={wedge.seatCount}
        data-active={active ? "true" : "false"}>
        <title>{`${pastLabels?.get(wedge.groupId) ?? group.label} · ${wedge.seatCount}`}</title>
      </path>;
    })}
  </g>;
});

const ChamberPortal = memo(function ChamberPortal({
  card,
  institution,
  people,
  overviewWidth,
  overviewHeight,
  past,
  onSelect,
}: {
  card: ChamberCard;
  institution: RepublicMap["institutions"][number];
  people: Map<string, RepublicMapPerson>;
  overviewWidth: number;
  overviewHeight: number;
  past: PastDay | null;
  onSelect: (selection: GraphSelection) => void;
}) {
  const leader = institution.leaderPersonId ? people.get(institution.leaderPersonId) ?? null : null;
  const headerHeight = card.height - 8;
  const pastTotal = past ? past.totals[card.chamberId] : null;
  return <button
    type="button"
    className={styles.graphChamberEnter}
    aria-label={`${institution.label}: apri emiciclo`}
    style={{
      left: `${((card.x + card.width / 2) / overviewWidth) * 100}%`,
      top: `${((card.y + 4) / overviewHeight) * 100}%`,
      width: `${(card.width / overviewWidth) * 100}%`,
      height: `${(headerHeight / overviewHeight) * 100}%`,
    }}
    onClick={() => onSelect({ kind: "institution", id: card.chamberId })}>
    <span className={styles.graphChamberEnterTitle}>{institution.shortLabel}</span>
    <span className={styles.graphChamberEnterMeta}>
      {past && pastTotal !== null
        ? `${pastTotal} componenti ${atDate(past.date)}`
        : institution.vacantSeats
          ? `${institution.memberCount} in carica · ${institution.vacantSeats} vacanti`
          : `${institution.memberCount} in carica`}
    </span>
    {leader ? <span className={styles.graphChamberEnterLeader}>
      <Portrait person={leader} size={36} />
      <span>
        <strong>{leader.name}</strong>
        <small>Apri emiciclo <Icon name="arrow" size={12} /></small>
      </span>
    </span> : <span className={styles.graphChamberEnterCta}>Apri emiciclo <Icon name="arrow" size={12} /></span>}
  </button>;
});

const HubPlaque = memo(function HubPlaque({
  selectedPersonId,
  institution,
  node,
  people,
  litIds,
  overviewWidth,
  overviewHeight,
  onSelect,
}: {
  selectedPersonId: string | null;
  institution: RepublicMap["institutions"][number] | undefined;
  node: ApexNode | null;
  people: Map<string, RepublicMapPerson>;
  litIds: Set<string> | null;
  overviewWidth: number;
  overviewHeight: number;
  onSelect: (selection: GraphSelection) => void;
}) {
  if (!institution || !node) return null;
  const leader = institution.leaderPersonId ? people.get(institution.leaderPersonId) ?? null : null;
  if (!leader) return null;
  return <div
    className={styles.graphHub}
    style={{
      left: `${(node.x / overviewWidth) * 100}%`,
      top: `${(node.y / overviewHeight) * 100}%`,
    }}>
    <button
      type="button"
      className={styles.graphHubPortrait}
      aria-pressed={selectedPersonId === leader.id}
      data-lit={litIds === null || litIds.has(leader.id) ? "true" : "false"}
      aria-label={`${leader.name}, ${institution.leaderRoleLabel ?? institution.role}`}
      onClick={() => onSelect({ kind: "person", id: leader.id })}>
      <Portrait person={leader} size={72} eager />
    </button>
    <button
      type="button"
      className={styles.graphHubLabel}
      onClick={() => onSelect({ kind: "institution", id: institution.id })}>
      <span>{institution.role}</span>
      <strong>{leader.name}</strong>
    </button>
  </div>;
});

const ExecutiveCluster = memo(function ExecutiveCluster({
  institution,
  node,
  people,
  litIds,
  selectedPersonId,
  overviewWidth,
  overviewHeight,
  past,
  onSelect,
}: {
  institution: RepublicMap["institutions"][number] | undefined;
  node: ApexNode | null;
  people: Map<string, RepublicMapPerson>;
  litIds: Set<string> | null;
  selectedPersonId: string | null;
  overviewWidth: number;
  overviewHeight: number;
  past: PastDay | null;
  onSelect: (selection: GraphSelection) => void;
}) {
  if (!institution || !node) return null;
  const leader = institution.leaderPersonId ? people.get(institution.leaderPersonId) ?? null : null;
  if (!leader) return null;
  const startsLater = laterRoleStart(past, leader.id);
  const selected = selectedPersonId === leader.id;
  return <div
    className={styles.graphExecutive}
    style={{
      left: `${(node.x / overviewWidth) * 100}%`,
      top: `${(node.y / overviewHeight) * 100}%`,
    }}>
    <span className={styles.graphBandLabel} data-inline="true">Esecutivo</span>
    <button
      type="button"
      className={`${styles.graphExecutivePortrait} ${startsLater ? timelineStyles.notStarted : ""}`}
      data-lit={litIds === null || litIds.has(leader.id) ? "true" : "false"}
      data-selected={selected ? "true" : "false"}
      data-graph-person={leader.id}
      data-role-later={startsLater ? "true" : undefined}
      aria-pressed={selected}
      aria-label={startsLater ? `${leader.name}, ${leader.roleLabel} dal ${longDate(startsLater)}` : `${leader.name}, ${leader.roleLabel}`}
      onClick={() => onSelect({ kind: "person", id: leader.id })}>
      <Portrait person={leader} size={56} eager />
    </button>
    <button
      type="button"
      className={styles.graphExecutiveLabel}
      onClick={() => onSelect({ kind: "institution", id: institution.id })}>
      <strong>{institution.label}</strong>
      <span>{leader.name} · {institution.memberCount} componenti</span>
    </button>
  </div>;
});

const PersonDot = memo(function PersonDot({
  node,
  person,
  lit,
  selected,
  size,
  overviewWidth,
  overviewHeight,
  startsLater,
  onSelect,
}: {
  node: ApexNode;
  person: RepublicMapPerson | undefined;
  lit: boolean;
  selected: boolean;
  size: number;
  overviewWidth: number;
  overviewHeight: number;
  startsLater: string | null;
  onSelect: (selection: GraphSelection) => void;
}) {
  if (!person) return null;
  const label = startsLater ? `${person.name}, ${person.roleLabel} dal ${longDate(startsLater)}` : `${person.name}, ${person.roleLabel}`;
  return <button
    type="button"
    className={`${styles.graphPortraitNode} ${startsLater ? timelineStyles.notStarted : ""}`}
    style={{
      left: `${(node.x / overviewWidth) * 100}%`,
      top: `${(node.y / overviewHeight) * 100}%`,
      width: `min(${size}px, ${(size / 9).toFixed(3)}cqw)`,
      height: `min(${size}px, ${(size / 9).toFixed(3)}cqw)`,
    }}
    data-lit={lit ? "true" : "false"}
    data-selected={selected ? "true" : "false"}
    data-graph-person={person.id}
    data-role-later={startsLater ? "true" : undefined}
    aria-pressed={selected}
    aria-label={label}
    title={label}
    onClick={() => onSelect({ kind: "person", id: person.id })}>
    <Portrait person={person} size={size} />
  </button>;
});
