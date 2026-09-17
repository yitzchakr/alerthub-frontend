import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  acknowledgeIncident,
  createIncident,
  investigateIncident,
  listIncidents,
  resolveIncident,
} from '../api/incidents';
import { describeError } from '../api/problem';
import { listServices } from '../api/services';
import {
  IncidentSeverity,
  IncidentSeverityLabel,
  IncidentStatus,
  IncidentStatusLabel,
} from '../api/types';
import type { IncidentSummaryDto, ServiceSummaryDto } from '../api/types';
import { useAuth } from '../context/AuthContext';

/** Severity is a code: squared monospace badge, and a stripe down the row. */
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

/** Status is a state: round pill. */
const statusPill: Record<IncidentStatus, string> = {
  [IncidentStatus.Triggered]: 'pill pill-danger',
  [IncidentStatus.Acknowledged]: 'pill pill-warn',
  [IncidentStatus.Investigating]: 'pill pill-info',
  [IncidentStatus.Resolved]: 'pill pill-ok',
};

type Filter = 'open' | IncidentStatus | 'all';

const filters: { key: Filter; label: string }[] = [
  { key: 'open', label: 'Open' },
  { key: IncidentStatus.Triggered, label: 'Triggered' },
  { key: IncidentStatus.Acknowledged, label: 'Acknowledged' },
  { key: IncidentStatus.Investigating, label: 'Investigating' },
  { key: 'all', label: 'All' },
];

function ageOf(iso: string): string {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours}h ago` : `${Math.round(hours / 24)}d ago`;
}

export function IncidentsPage() {
  const { serviceId } = useParams<{ serviceId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [services, setServices] = useState<ServiceSummaryDto[]>([]);
  const [openCounts, setOpenCounts] = useState<Record<string, number>>({});
  const [incidents, setIncidents] = useState<IncidentSummaryDto[]>([]);
  const [filter, setFilter] = useState<Filter>('open');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');
  const [severity, setSeverity] = useState<IncidentSeverity>(IncidentSeverity.P3_Medium);

  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [resolution, setResolution] = useState('');

  // The tab strip carries a live open count per service, so it costs one request each.
  useEffect(() => {
    listServices()
      .then(async (loaded) => {
        setServices(loaded);
        const counts = await Promise.all(
          loaded.map(async (s) => {
            const page = await listIncidents(s.id, 1, 100);
            return [s.id, page.items.filter((i) => i.status !== IncidentStatus.Resolved).length] as const;
          }),
        );
        setOpenCounts(Object.fromEntries(counts));
      })
      .catch(() => setServices([]));
  }, []);

  const refresh = useCallback(() => {
    if (!serviceId) return;
    setLoading(true);
    listIncidents(serviceId, 1, 100)
      .then((page) => {
        setIncidents(page.items);
        setError(null);
      })
      .catch((e) => setError(describeError(e, 'Failed to load incidents.')))
      .finally(() => setLoading(false));
  }, [serviceId]);

  useEffect(refresh, [refresh]);

  const service = services.find((s) => s.id === serviceId) ?? null;

  const visible = incidents.filter((i) => {
    if (filter === 'all') return true;
    if (filter === 'open') return i.status !== IncidentStatus.Resolved;
    return i.status === filter;
  });

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (!serviceId) return;
    setError(null);
    try {
      await createIncident(serviceId, title, Number(severity) as IncidentSeverity);
      setTitle('');
      setAdding(false);
      refresh();
    } catch (err) {
      setError(describeError(err, 'Failed to report the incident.'));
    }
  }

  async function act(run: Promise<unknown>, failure: string) {
    setError(null);
    try {
      await run;
      refresh();
    } catch (err) {
      setError(describeError(err, failure));
    }
  }

  return (
    <div className="page-stack page-stack-tight">
      <div className="page-head">
        <div className="page-head-text">
          <h1>Incidents</h1>
          <p className="page-sub">
            {service ? service.name : 'Loading service...'} · {visible.length} shown
          </p>
        </div>
        <div className="filter-row">
          {filters.map((f) => (
            <button
              key={String(f.key)}
              className={`filter-pill${filter === f.key ? ' is-on' : ''}`}
              onClick={() => setFilter(f.key)}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Switching service is a tab rather than a trip back to the list — the question
          "what else is on fire" is asked constantly while working an incident. */}
      {services.length > 1 && (
        <div className="tab-row">
          {services.map((s) => {
            const open = openCounts[s.id];
            return (
              <button
                key={s.id}
                className={`tab${s.id === serviceId ? ' is-on' : ''}`}
                onClick={() => navigate(`/services/${s.id}/incidents`)}
              >
                <span
                  className="dot"
                  style={{ background: open ? 'var(--warn)' : 'var(--ok)' }}
                  aria-hidden="true"
                />
                {s.name}
                <span className="tab-count">{open ?? '—'}</span>
              </button>
            );
          })}
        </div>
      )}

      {error && <p className="error-text">{error}</p>}

      <div className="inline-form">
        <button onClick={() => setAdding((open) => !open)}>
          {adding ? 'Cancel' : '+ Report incident'}
        </button>
      </div>

      {adding && (
        <form className="staff-form" onSubmit={handleCreate}>
          <label>
            Title
            <input value={title} onChange={(e) => setTitle(e.target.value)} required autoFocus />
          </label>
          <label>
            Severity
            <select
              value={severity}
              onChange={(e) => setSeverity(Number(e.target.value) as IncidentSeverity)}
            >
              {Object.entries(IncidentSeverityLabel).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <button type="submit">Report incident</button>
        </form>
      )}

      <section className="panel">
        {loading && incidents.length === 0 ? (
          <p className="panel-empty">Loading...</p>
        ) : visible.length === 0 ? (
          <div className="panel-allclear">
            <span className="panel-allclear-head">No incidents match this filter</span>
            <span className="panel-row-meta">Try “All” to see resolved incidents too.</span>
          </div>
        ) : (
          visible.map((incident) => {
            const canAck = incident.status === IncidentStatus.Triggered;
            const canInvestigate = incident.status === IncidentStatus.Acknowledged;
            const canResolve =
              incident.status === IncidentStatus.Acknowledged ||
              incident.status === IncidentStatus.Investigating;

            return (
              <div key={incident.id} className="incident-row">
                <div className="incident-main">
                  <span
                    className="sev-bar sev-bar-sm"
                    style={{ background: severityBar[incident.severity] }}
                    aria-hidden="true"
                  />
                  <span className="incident-text">
                    <button
                      className="incident-title"
                      onClick={() => navigate(`/incidents/${incident.id}`)}
                    >
                      {incident.title}
                    </button>
                    <span className="incident-raised">raised {ageOf(incident.createdAt)}</span>
                  </span>
                </div>

                <span className={severityBadge[incident.severity]}>
                  {IncidentSeverityLabel[incident.severity].split(' ')[0]}
                </span>
                <span className={statusPill[incident.status]}>
                  {IncidentStatusLabel[incident.status]}
                </span>

                <div className="incident-actions">
                  {resolvingId === incident.id ? (
                    <>
                      <input
                        autoFocus
                        className="resolve-input"
                        placeholder="Resolution notes"
                        value={resolution}
                        onChange={(e) => setResolution(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') setResolvingId(null);
                        }}
                      />
                      <button
                        className="btn-resolve"
                        disabled={!resolution.trim()}
                        onClick={() => {
                          act(resolveIncident(incident.id, resolution.trim()), 'Failed to resolve.');
                          setResolvingId(null);
                          setResolution('');
                        }}
                      >
                        Save
                      </button>
                      <button onClick={() => setResolvingId(null)}>Cancel</button>
                    </>
                  ) : (
                    <>
                      {canAck && user && (
                        <button
                          onClick={() =>
                            act(acknowledgeIncident(incident.id, user.userId), 'Failed to acknowledge.')
                          }
                        >
                          Acknowledge
                        </button>
                      )}
                      {canInvestigate && (
                        <button
                          className="btn-investigate"
                          onClick={() =>
                            act(investigateIncident(incident.id), 'Failed to update the incident.')
                          }
                        >
                          Investigate
                        </button>
                      )}
                      {canResolve && (
                        <button
                          className="btn-resolve"
                          onClick={() => {
                            setResolvingId(incident.id);
                            setResolution('');
                          }}
                        >
                          Resolve
                        </button>
                      )}
                      {incident.status === IncidentStatus.Resolved && (
                        <span className="incident-done">resolved</span>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })
        )}
      </section>
    </div>
  );
}
