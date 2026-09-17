import { useCallback, useEffect, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  acknowledgeIncident,
  getIncidentDetail,
  investigateIncident,
  resolveIncident,
} from '../api/incidents';
import { describeError } from '../api/problem';
import {
  EscalationTargetSourceLabel,
  IncidentEventTypeLabel,
  IncidentSeverity,
  IncidentSeverityLabel,
  IncidentStatus,
  IncidentStatusLabel,
} from '../api/types';
import type { IncidentDetailDto, IncidentEscalationDto } from '../api/types';
import { useAuth } from '../context/AuthContext';

/** Escalation lands while you are looking at the page, so the page keeps up on its own. */
const REFRESH_INTERVAL_MS = 10_000;

const severityBadge: Record<IncidentSeverity, string> = {
  [IncidentSeverity.P1_Critical]: 'badge-sev badge-sev-p1',
  [IncidentSeverity.P2_High]: 'badge-sev badge-sev-p2',
  [IncidentSeverity.P3_Medium]: 'badge-sev badge-sev-p3',
  [IncidentSeverity.P4_Low]: 'badge-sev badge-sev-p4',
};

const statusPill: Record<IncidentStatus, string> = {
  [IncidentStatus.Triggered]: 'pill pill-danger',
  [IncidentStatus.Acknowledged]: 'pill pill-warn',
  [IncidentStatus.Investigating]: 'pill pill-info',
  [IncidentStatus.Resolved]: 'pill pill-ok',
};

/**
 * The hero is tinted by how much trouble the incident is in, so the top of the page answers
 * "how bad is this" before any text is read. Resolved wins over severity — a closed P1 is
 * calm, and colouring it red would cry wolf.
 */
function heroTint(incident: IncidentDetailDto): string {
  if (incident.status === IncidentStatus.Resolved) return 'rgba(52, 211, 153, 0.10)';
  if (incident.escalationExhaustedAt) return 'rgba(255, 77, 94, 0.16)';
  if (incident.severity === IncidentSeverity.P1_Critical) return 'rgba(255, 77, 94, 0.12)';
  if (incident.severity === IncidentSeverity.P2_High) return 'rgba(255, 159, 69, 0.10)';
  return 'rgba(134, 59, 255, 0.10)';
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '?';
}

function at(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * The states an incident passes through, and how far this one has got.
 *
 * Read from the timestamps rather than from the status alone: an incident can be resolved
 * without ever having been investigated, and the trail should still show what happened
 * rather than back-filling steps that never occurred.
 */
function stepsFor(incident: IncidentDetailDto) {
  return [
    { label: 'Triggered', done: true },
    { label: 'Acknowledged', done: incident.acknowledgedAt !== null },
    {
      label: 'Investigating',
      done:
        incident.status === IncidentStatus.Investigating ||
        incident.events.some((e) => IncidentEventTypeLabel[e.eventType] === 'Investigating'),
    },
    { label: 'Resolved', done: incident.resolvedAt !== null },
  ];
}

export function IncidentDetailPage() {
  const { incidentId } = useParams<{ incidentId: string }>();
  const { user } = useAuth();
  const [incident, setIncident] = useState<IncidentDetailDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);
  const [resolution, setResolution] = useState('');

  const refresh = useCallback(() => {
    if (!incidentId) return;
    getIncidentDetail(incidentId)
      .then((detail) => {
        setIncident(detail);
        setError(null);
      })
      .catch((e) => setError(describeError(e, 'Failed to load this incident.')))
      .finally(() => setLoading(false));
  }, [incidentId]);

  // Escalation only moves while the incident is still Triggered, so polling is keyed on a
  // plain boolean. Depending on the incident object instead would tear down and rebuild the
  // timer on every fetch, since each response is a new object.
  const stillEscalating = incident?.status === IncidentStatus.Triggered;

  useEffect(refresh, [refresh]);

  useEffect(() => {
    if (!stillEscalating) return;

    const timer = setInterval(refresh, REFRESH_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [refresh, stillEscalating]);

  async function act(run: Promise<unknown>, failure: string) {
    setError(null);
    try {
      await run;
      refresh();
    } catch (err) {
      setError(describeError(err, failure));
    }
  }

  if (loading) return <p className="muted">Loading...</p>;

  if (error && !incident) {
    return (
      <div className="page-stack page-stack-tight">
        <p className="error-text">{error}</p>
        <Link to="/services">&larr; Services</Link>
      </div>
    );
  }

  if (!incident) return <p className="muted">Incident not found.</p>;

  const canAck = incident.status === IncidentStatus.Triggered;
  const canInvestigate = incident.status === IncidentStatus.Acknowledged;
  const canResolve =
    incident.status === IncidentStatus.Acknowledged ||
    incident.status === IncidentStatus.Investigating;

  const facts: { label: string; value: ReactNode; tone?: string }[] = [
    { label: 'Service', value: incident.serviceName },
    { label: 'Severity', value: IncidentSeverityLabel[incident.severity] },
    { label: 'Raised', value: at(incident.createdAt) },
    {
      label: 'Policy',
      value: incident.escalationPolicyName ?? 'none',
      tone: incident.escalationPolicyName ? undefined : 'var(--warn)',
    },
    {
      label: 'Acknowledged by',
      value: incident.acknowledgedByDisplayName ?? 'nobody yet',
      tone: incident.acknowledgedByDisplayName ? undefined : 'var(--muted)',
    },
    {
      label: 'Resolved',
      value: incident.resolvedAt ? at(incident.resolvedAt) : 'not yet',
      tone: incident.resolvedAt ? undefined : 'var(--muted)',
    },
  ];

  return (
    <div className="page-stack page-stack-tight">
      <Link className="back-link" to={`/services/${incident.serviceId}/incidents`}>
        &larr; {incident.serviceName} incidents
      </Link>

      <div
        className="incident-hero"
        style={{ '--hero-tint': heroTint(incident) } as CSSProperties}
      >
        <div className="incident-hero-top">
          <div className="incident-hero-text">
            <div className="incident-hero-tags">
              <span className={severityBadge[incident.severity]}>
                {IncidentSeverityLabel[incident.severity].split(' ')[0]}
              </span>
              <span className={statusPill[incident.status]}>
                {IncidentStatusLabel[incident.status]}
              </span>
              {/* A short handle taken from the id, so the incident is quotable in chat
                  without pasting a GUID. */}
              <span className="incident-ref">#{incident.id.slice(0, 8)}</span>
            </div>
            <h1 className="incident-hero-title">{incident.title}</h1>
          </div>

          <div className="incident-hero-actions">
            {resolving ? (
              <>
                <input
                  autoFocus
                  className="resolve-input"
                  placeholder="Resolution notes"
                  value={resolution}
                  onChange={(e) => setResolution(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setResolving(false);
                  }}
                />
                <button
                  className="btn-resolve btn-hero"
                  disabled={!resolution.trim()}
                  onClick={() => {
                    act(resolveIncident(incident.id, resolution.trim()), 'Failed to resolve.');
                    setResolving(false);
                    setResolution('');
                  }}
                >
                  Save
                </button>
                <button className="btn-hero" onClick={() => setResolving(false)}>
                  Cancel
                </button>
              </>
            ) : (
              <>
                {canAck && user && (
                  <button
                    className="btn-primary btn-hero"
                    onClick={() =>
                      act(acknowledgeIncident(incident.id, user.userId), 'Failed to acknowledge.')
                    }
                  >
                    Acknowledge
                  </button>
                )}
                {canInvestigate && (
                  <button
                    className="btn-investigate btn-hero"
                    onClick={() =>
                      act(investigateIncident(incident.id), 'Failed to update the incident.')
                    }
                  >
                    Start investigating
                  </button>
                )}
                {canResolve && (
                  <button className="btn-resolve btn-hero" onClick={() => setResolving(true)}>
                    Resolve
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        <div className="step-row">
          {stepsFor(incident).map((step, i, all) => (
            <div key={step.label} className="step">
              <span className={`step-mark${step.done ? ' is-done' : ''}`}>
                {step.done ? '✓' : ''}
              </span>
              <span className={`step-label${step.done ? ' is-done' : ''}`}>{step.label}</span>
              {i < all.length - 1 && <span className="step-line" />}
            </div>
          ))}
        </div>
      </div>

      {error && <p className="error-text">{error}</p>}

      {incident.escalationExhaustedAt && (
        <p className="banner-danger">
          Escalation ran out of tiers at {at(incident.escalationExhaustedAt)} and nobody
          acknowledged. No further tier will fire, so this one needs chasing by hand.
        </p>
      )}

      <div className="fact-grid">
        {facts.map((fact) => (
          <div key={fact.label} className="fact">
            <span className="fact-label">{fact.label}</span>
            <span className="fact-value" style={fact.tone ? { color: fact.tone } : undefined}>
              {fact.value}
            </span>
          </div>
        ))}
      </div>

      <div className="overview-grid">
        <section className="panel">
          <div className="panel-head">
            <h2>Escalation chain</h2>
            {stillEscalating && (
              <span className="live-note">
                <span className="dot dot-live" aria-hidden="true" />
                live · every 10s
              </span>
            )}
          </div>
          <div className="tier-body">
            {incident.escalations.length === 0 ? (
              <p className="muted">
                No tier has fired yet.
                {incident.escalationPolicyName
                  ? ' The first is still inside its delay.'
                  : ' This service has no escalation policy, so none ever will.'}
              </p>
            ) : (
              incident.escalations.map((escalation, i) => (
                <Tier
                  key={escalation.level}
                  escalation={escalation}
                  last={i === incident.escalations.length - 1}
                />
              ))
            )}
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <h2>Timeline</h2>
          </div>
          <div className="timeline">
            {incident.events.map((event, index) => (
              <div key={index} className="timeline-event">
                <span className="timeline-dot" aria-hidden="true" />
                <div className="timeline-text">
                  <div className="timeline-head">
                    <span className="timeline-type">{IncidentEventTypeLabel[event.eventType]}</span>
                    <span className="timeline-at">{at(event.occurredAt)}</span>
                  </div>
                  <span className="timeline-detail">{event.description}</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

function Tier({ escalation, last }: { escalation: IncidentEscalationDto; last: boolean }) {
  const reachedNobody = escalation.targets.length === 0;

  return (
    <div className="tier">
      <div className="tier-rail">
        <span className={`tier-mark${reachedNobody ? ' is-hollow' : ''}`}>{escalation.level}</span>
        {!last && <span className="tier-line" />}
      </div>

      <div className="tier-col">
        <div className="tier-head">
          <span className="tier-name">Tier {escalation.level}</span>
          {escalation.notifiedAt ? (
            <span className="pill pill-quiet">sent {at(escalation.notifiedAt)}</span>
          ) : (
            <span className="pill pill-warn">claimed, not sent · {escalation.attempts} tries</span>
          )}
          <span className="tier-after">escalates after {escalation.escalateAfterMinutes}m</span>
        </div>

        {/* An empty target list is the whole point of the escalation module: the tier fired
            and reached nobody. It gets a callout rather than an absence. */}
        {reachedNobody && (
          <div className="tier-hollow">
            This tier fired and reached nobody — it resolves to people, or to an on-call
            schedule that covered no one at that moment.
          </div>
        )}

        {escalation.targets.map((target) => (
          <div key={target.userId} className="tier-target">
            <span className="avatar avatar-tier">{initialsOf(target.displayName)}</span>
            <span className="tier-target-name">{target.displayName}</span>
            <span className="tier-target-email">{target.email}</span>
            <span className="source-pill">{EscalationTargetSourceLabel[target.source]}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
