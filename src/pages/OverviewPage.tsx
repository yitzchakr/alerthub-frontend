import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { listIncidents } from '../api/incidents';
import { getCurrentOnCall } from '../api/onCall';
import { describeError } from '../api/problem';
import { IconWarning } from '../components/icons';
import { severityBadge, severityBar, statusPill } from '../incidentStyle';
import { untilOf } from '../format';
import { listServices } from '../api/services';
import {
  IncidentSeverity,
  IncidentSeverityLabel,
  IncidentStatus,
  IncidentStatusLabel,
} from '../api/types';
import type { IncidentSummaryDto, OnCallUserDto, ServiceSummaryDto } from '../api/types';

interface OpenIncident extends IncidentSummaryDto {
  serviceId: string;
  serviceName: string;
}

interface Coverage {
  service: ServiceSummaryDto;
  onCall: OnCallUserDto | null;
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : name.slice(0, 2);
  return letters.toUpperCase();
}

/** How long something has been going on, in the coarsest unit that still means anything. */
function ageOf(iso: string): string {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours}h` : `${Math.round(hours / 24)}d`;
}

export function OverviewPage() {
  const [open, setOpen] = useState<OpenIncident[]>([]);
  const [coverage, setCoverage] = useState<Coverage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(() => {
    setLoading(true);

    // Incidents and on-call are both per-service, so an installation-wide picture costs one
    // request per service. Fine at this size; it would want a dedicated endpoint before it
    // was pointed at hundreds.
    listServices()
      .then(async (loaded) => {

        const perService = await Promise.all(
          loaded.map(async (service) => {
            const [page, current] = await Promise.all([
              listIncidents(service.id, 1, 100),
              getCurrentOnCall(service.id),
            ]);
            return {
              incidents: page.items
                .filter((i) => i.status !== IncidentStatus.Resolved)
                .map((i) => ({ ...i, serviceId: service.id, serviceName: service.name })),
              coverage: { service, onCall: current.onCall },
            };
          }),
        );

        setOpen(
          perService
            .flatMap((s) => s.incidents)
            .sort((a, b) => a.severity - b.severity || +new Date(a.createdAt) - +new Date(b.createdAt)),
        );
        setCoverage(perService.map((s) => s.coverage));
        setError(null);
      })
      .catch((e) => setError(describeError(e, 'Failed to load the overview.')))
      .finally(() => setLoading(false));
  }, []);

  useEffect(refresh, [refresh]);

  const unacknowledged = open.filter((i) => i.status === IncidentStatus.Triggered);
  const critical = open.filter((i) => i.severity === IncidentSeverity.P1_Critical);
  const covered = coverage.filter((c) => c.onCall !== null);
  const gaps = coverage.filter((c) => c.onCall === null);
  const affected = new Set(open.map((i) => i.serviceId)).size;
  // `open` is sorted by severity then age, so the first critical one is the oldest.
  const oldestCritical = critical[0];

  const today = new Date().toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  return (
    <div className="page-stack">
      <div className="page-head">
        <div className="page-head-text">
          <h1>Operations overview</h1>
          <p className="page-sub">
            {today} · {zone}
          </p>
        </div>
        <button onClick={refresh} disabled={loading}>
          {loading ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>

      {error && <p className="error-text">{error}</p>}

      {/* Green at zero is deliberate: an empty count here is the result you want, so it
          should read as one rather than as missing data. */}
      <div className="stat-grid">
        <div className="stat">
          <span className="stat-label">Open incidents</span>
          <span className="stat-figure">
            <span className={`stat-value ${open.length ? 'stat-value-danger' : 'stat-value-ok'}`}>
              {open.length}
            </span>
            <span className="stat-unit">active</span>
          </span>
          <span className="stat-foot">
            {open.length
              ? `across ${affected} ${affected === 1 ? 'service' : 'services'}`
              : 'all clear'}
          </span>
        </div>

        <div className="stat">
          <span className="stat-label">Unacknowledged</span>
          <span className="stat-figure">
            <span
              className={`stat-value ${unacknowledged.length ? 'stat-value-critical' : 'stat-value-ok'}`}
            >
              {unacknowledged.length}
            </span>
            <span className="stat-unit">paging now</span>
          </span>
          <span className="stat-foot">
            {unacknowledged.length ? 'escalation still climbing' : 'everything is owned'}
          </span>
        </div>

        <div className="stat">
          <span className="stat-label">Critical open</span>
          <span className="stat-figure">
            <span className={`stat-value ${critical.length ? 'stat-value-critical' : 'stat-value-ok'}`}>
              {critical.length}
            </span>
            <span className="stat-unit">P1</span>
          </span>
          <span className="stat-foot">
            {oldestCritical ? `oldest raised ${ageOf(oldestCritical.createdAt)} ago` : 'none open'}
          </span>
        </div>

        <div className="stat">
          <span className="stat-label">Coverage</span>
          <span className="stat-figure">
            <span className={`stat-value ${gaps.length ? 'stat-value-warn' : 'stat-value-ok'}`}>
              {covered.length}/{coverage.length}
            </span>
            <span className="stat-unit">services</span>
          </span>
          <span className="stat-foot">
            {gaps.length === 0
              ? 'every service is covered'
              : gaps.length === 1
                ? `${gaps[0].service.name} has no shift now`
                : `${gaps.length} services have no shift now`}
          </span>
        </div>
      </div>

      <div className="overview-grid">
        <section className="panel">
          <div className="panel-head">
            <h2>Active incidents</h2>
            <span className="panel-count">{open.length} open</span>
          </div>
          {loading && open.length === 0 ? (
            <p className="panel-empty">Loading...</p>
          ) : open.length === 0 ? (
            <div className="panel-allclear">
              <span className="panel-allclear-head">Nothing is paging</span>
              <span className="panel-row-meta">Every incident on these services is resolved.</span>
            </div>
          ) : (
            open.slice(0, 6).map((incident) => (
              <div key={incident.id} className="panel-row">
                <span
                  className="sev-bar"
                  style={{ background: severityBar[incident.severity] }}
                  aria-hidden="true"
                />
                <div className="panel-row-main">
                  <Link to={`/incidents/${incident.id}`} className="panel-row-title">
                    {incident.title}
                  </Link>
                  <span className="panel-row-meta">
                    <span>{incident.serviceName}</span>
                    <span className="rule">·</span>
                    <span className="mono">{ageOf(incident.createdAt)}</span>
                  </span>
                </div>
                <div className="panel-row-aside">
                  <span className={severityBadge[incident.severity]}>
                    {IncidentSeverityLabel[incident.severity].split(' ')[0]}
                  </span>
                  <span className={statusPill[incident.status]}>
                    {IncidentStatusLabel[incident.status]}
                  </span>
                </div>
              </div>
            ))
          )}
        </section>

        <div className="overview-col">
          <section className="panel">
            <div className="panel-head">
              <h2>On call right now</h2>
            </div>
            {coverage.length === 0 ? (
              <p className="panel-empty">{loading ? 'Loading...' : 'No services yet.'}</p>
            ) : (
              coverage.map(({ service, onCall }) => (
                <div key={service.id} className="panel-row panel-row-person">
                  <span className={`avatar avatar-row${onCall ? '' : ' avatar-empty'}`}>
                    {onCall ? initialsOf(onCall.displayName) : '!'}
                  </span>
                  <div className="panel-row-main">
                    <span className={`panel-row-name${onCall ? '' : ' is-gap'}`}>
                      {onCall ? onCall.displayName : 'Nobody on call'}
                    </span>
                    <span className="panel-row-meta panel-row-meta-clip">
                      {service.name} · {onCall ? untilOf(onCall.shiftEndUtc) : 'unstaffed'}
                    </span>
                  </div>
                </div>
              ))
            )}
            <Link to="/on-call" className="panel-foot">
              Manage roster
            </Link>
          </section>

          {/* An unstaffed service is not an error state — it is the thing worth knowing
              before an incident finds it for you. */}
          {gaps.length > 0 && (
            <section className="panel-attention">
              <div className="panel-attention-head">
                <IconWarning />
                <h2>Coverage gaps</h2>
              </div>
              {gaps.map(({ service }) => (
                <div key={service.id} className="panel-attention-item">
                  <span className="panel-attention-title">
                    {service.name} — no shift covering now
                  </span>
                  <span className="panel-attention-detail">
                    A tier that names a person directly still pages them; a tier that only
                    names the rota reaches nobody until a shift covers this moment.
                  </span>
                </div>
              ))}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
