import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { listIncidents } from '../api/incidents';
import { getCurrentOnCall } from '../api/onCall';
import { describeError } from '../api/problem';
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

// Severity is a fixed code, so it gets the squared monospace badge and a matching stripe
// down the row. Status is a state, and keeps the round pill. Keeping them visually
// distinct is what lets the list be scanned by severity alone.
const severityBadge: Record<IncidentSeverity, string> = {
  [IncidentSeverity.P1_Critical]: 'badge-sev badge-sev-p1',
  [IncidentSeverity.P2_High]: 'badge-sev badge-sev-p2',
  [IncidentSeverity.P3_Medium]: 'badge-sev badge-sev-p3',
  [IncidentSeverity.P4_Low]: 'badge-sev badge-sev-p4',
};

const severityBar: Record<IncidentSeverity, string> = {
  [IncidentSeverity.P1_Critical]: 'var(--danger)',
  [IncidentSeverity.P2_High]: 'var(--warn)',
  [IncidentSeverity.P3_Medium]: 'var(--info)',
  [IncidentSeverity.P4_Low]: 'var(--faint)',
};

const statusPill: Record<IncidentStatus, string> = {
  [IncidentStatus.Triggered]: 'pill pill-danger',
  [IncidentStatus.Acknowledged]: 'pill pill-warn',
  [IncidentStatus.Investigating]: 'pill pill-info',
  [IncidentStatus.Resolved]: 'pill pill-ok',
};

/** How long something has been going on, in the coarsest unit that still means anything. */
function ageOf(iso: string): string {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours}h` : `${Math.round(hours / 24)}d`;
}

export function OverviewPage() {
  const [services, setServices] = useState<ServiceSummaryDto[]>([]);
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
        setServices(loaded);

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

      <div className="stat-grid">
        <div className="stat">
          <span className="stat-label">Open incidents</span>
          <span className={`stat-value${open.length ? ' stat-value-danger' : ''}`}>
            {open.length}
          </span>
          <span className="stat-foot">
            across {services.length} {services.length === 1 ? 'service' : 'services'}
          </span>
        </div>

        <div className="stat">
          <span className="stat-label">Unacknowledged</span>
          <span className={`stat-value${unacknowledged.length ? ' stat-value-warn' : ''}`}>
            {unacknowledged.length}
          </span>
          <span className="stat-foot">
            {unacknowledged.length ? 'still escalating' : 'every incident has an owner'}
          </span>
        </div>

        <div className="stat">
          <span className="stat-label">Critical open</span>
          <span className={`stat-value${critical.length ? ' stat-value-danger' : ''}`}>
            {critical.length}
          </span>
          <span className="stat-foot">P1 only</span>
        </div>

        <div className="stat">
          <span className="stat-label">On-call coverage</span>
          <span className={`stat-value${gaps.length ? ' stat-value-warn' : ' stat-value-ok'}`}>
            {covered.length}
            <span className="stat-unit">of {coverage.length}</span>
          </span>
          <span className="stat-foot">
            {gaps.length ? `${gaps.length} unstaffed right now` : 'every service is covered'}
          </span>
        </div>
      </div>

      <div className="overview-grid">
        <div className="overview-col">
          <section className="panel">
            <div className="panel-head">
              <h2>Active incidents</h2>
              <span className="muted">{open.length} open</span>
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
        </div>

        <div className="overview-col">
          <section className="panel">
            <div className="panel-head">
              <h2>On call now</h2>
              <span className="muted">{zone}</span>
            </div>
            {coverage.length === 0 ? (
              <p className="panel-empty">{loading ? 'Loading...' : 'No services yet.'}</p>
            ) : (
              coverage.map(({ service, onCall }) => (
                <div key={service.id} className="panel-row">
                  <div className="panel-row-main">
                    <span className="panel-row-title">{service.name}</span>
                    <span className="panel-row-meta">
                      {onCall ? onCall.email : 'nobody scheduled'}
                    </span>
                  </div>
                  <div className="panel-row-aside">
                    {onCall ? (
                      <span className="pill pill-quiet">{onCall.displayName}</span>
                    ) : (
                      <span className="pill pill-warn">gap</span>
                    )}
                  </div>
                </div>
              ))
            )}
          </section>

          {/* An unstaffed service is not an error state — it is the thing worth knowing
              before an incident finds it for you. */}
          {gaps.length > 0 && (
            <section className="panel panel-attention">
              <div className="panel-head">
                <h2>Unstaffed right now</h2>
              </div>
              {gaps.map(({ service }) => (
                <div key={service.id} className="panel-row">
                  <div className="panel-row-main">
                    <span className="panel-row-title">{service.name}</span>
                    <span className="panel-row-meta">
                      An incident here escalates to whoever a tier names directly, and to
                      nobody at all if it only names the rota.
                    </span>
                  </div>
                  <div className="panel-row-aside">
                    <Link to="/on-call">Fix</Link>
                  </div>
                </div>
              ))}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
