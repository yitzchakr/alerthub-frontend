import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { listIncidents } from '../api/incidents';
import { getCurrentOnCall } from '../api/onCall';
import { describeError } from '../api/problem';
import { createService, listServices } from '../api/services';
import { IncidentSeverity, IncidentStatus } from '../api/types';
import { untilOf } from '../format';
import type { OnCallUserDto, ServiceSummaryDto } from '../api/types';

/** What a card needs beyond the service row itself, gathered per service. */
interface ServiceCard {
  service: ServiceSummaryDto;
  open: number;
  worst: IncidentSeverity | null;
  onCall: OnCallUserDto | null;
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '?';
}

/**
 * The dot is the card's whole status at a glance, so it reports the worst thing true of the
 * service: a P1 open, then anything open, then an unstaffed hour, then healthy.
 *
 * An unstaffed service with no incidents is deliberately not green. That is the state this
 * product exists to catch before an alert does.
 */
function statusOf(card: ServiceCard): { color: string; label: string } {
  if (card.worst === IncidentSeverity.P1_Critical)
    return { color: 'var(--danger)', label: 'Critical incident open' };
  if (card.open > 0) return { color: 'var(--warn)', label: 'Incidents open' };
  if (!card.onCall) return { color: 'var(--warn)', label: 'Nobody on call' };
  return { color: 'var(--ok)', label: 'Healthy' };
}

export function ServicesPage() {
  const navigate = useNavigate();
  const [cards, setCards] = useState<ServiceCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');

  const refresh = useCallback(() => {
    setLoading(true);
    // Open counts and coverage are both per-service, so a card grid costs one round trip
    // per service. Same trade as the overview, and the same note applies at scale.
    listServices()
      .then(async (services) => {
        const loaded = await Promise.all(
          services.map(async (service) => {
            const [page, current] = await Promise.all([
              listIncidents(service.id, 1, 100),
              getCurrentOnCall(service.id),
            ]);
            const open = page.items.filter((i) => i.status !== IncidentStatus.Resolved);
            return {
              service,
              open: open.length,
              // Severity ordinals ascend from P1, so the worst open one is the minimum.
              worst: open.length ? (Math.min(...open.map((i) => i.severity)) as IncidentSeverity) : null,
              onCall: current.onCall,
            } satisfies ServiceCard;
          }),
        );
        setCards(loaded);
        setError(null);
      })
      .catch((e) => setError(describeError(e, 'Failed to load services.')))
      .finally(() => setLoading(false));
  }, []);

  useEffect(refresh, [refresh]);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await createService(name, description || undefined);
      setName('');
      setDescription('');
      setAdding(false);
      refresh();
    } catch (err) {
      setError(describeError(err, 'Failed to create the service.'));
    }
  }

  return (
    <div className="page-stack page-stack-tight">
      <div className="page-head">
        <div className="page-head-text">
          <h1>Services</h1>
          <p className="page-sub">Each service routes its alerts through one escalation policy.</p>
        </div>
        <button className="btn-raised" onClick={() => setAdding((open) => !open)}>
          {adding ? 'Cancel' : '+ New service'}
        </button>
      </div>

      {error && <p className="error-text">{error}</p>}

      {adding && (
        <form className="staff-form" onSubmit={handleCreate}>
          <label>
            Name
            <input value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
          </label>
          <label>
            Description
            <input value={description} onChange={(e) => setDescription(e.target.value)} />
          </label>
          <button type="submit">Add service</button>
        </form>
      )}

      {loading && cards.length === 0 ? (
        <p className="page-empty">Loading...</p>
      ) : cards.length === 0 ? (
        <p className="page-empty">No services yet.</p>
      ) : (
        <div className="service-grid">
          {cards.map((card) => {
            const status = statusOf(card);
            return (
              <article key={card.service.id} className="service-card">
                <div className="service-card-head">
                  <div className="service-card-title">
                    <button
                      className="service-name"
                      onClick={() => navigate(`/services/${card.service.id}/incidents`)}
                    >
                      {card.service.name}
                    </button>
                    {card.service.description && (
                      <span className="service-desc">{card.service.description}</span>
                    )}
                  </div>
                  <span
                    className="service-dot"
                    style={{ background: status.color }}
                    title={status.label}
                    aria-label={status.label}
                  />
                </div>

                <div className="service-card-pills">
                  <span
                    className={
                      card.open === 0
                        ? 'pill pill-sm pill-ok'
                        : card.worst === IncidentSeverity.P1_Critical
                          ? 'pill pill-sm pill-danger'
                          : 'pill pill-sm pill-warn'
                    }
                  >
                    {card.open === 0 ? 'no open incidents' : `${card.open} open`}
                  </span>
                  {/* The design also carries the policy name here. ServiceSummaryDto has no
                      policy reference yet, so the pill stays off rather than inventing one. */}
                </div>

                <div className="service-card-foot">
                  {card.onCall ? (
                    <>
                      <span className="avatar avatar-sm">{initialsOf(card.onCall.displayName)}</span>
                      <span className="service-oncall">
                        {card.onCall.displayName} on call {untilOf(card.onCall.shiftEndUtc)}
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="avatar avatar-sm avatar-empty">!</span>
                      <span className="service-oncall service-oncall-gap">Nobody on call</span>
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
