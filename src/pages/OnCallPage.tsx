import { useCallback, useEffect, useState } from 'react';
import type { CSSProperties, FormEvent } from 'react';
import { describeError, isConflict } from '../api/problem';
import {
  createOnCallShift,
  deleteOnCallShift,
  getCurrentOnCall,
  listOnCallShifts,
} from '../api/onCall';
import { listServices } from '../api/services';
import { listUsers } from '../api/users';
import type { OnCallShiftDto, OnCallUserDto, ServiceSummaryDto, UserSummaryDto } from '../api/types';

/**
 * Everything on this page is in the viewer's own timezone. "Am I on call tonight?" is a
 * local question, and the roster already rendered local times through toLocaleString — the
 * inputs previously claimed UTC, so a shift typed as 09:00 came back reading 12:00.
 */
const browserTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

/** IANA ids contain a region, which excludes bare values like "UTC" that the API rejects. */
const ianaTimeZone = browserTimeZone.includes('/') ? browserTimeZone : undefined;

/** A datetime-local input wants local wall-clock, which toISOString will not give. */
function toInputValue(date: Date): string {
  const localMs = date.getTime() - date.getTimezoneOffset() * 60_000;
  return new Date(localMs).toISOString().slice(0, 16);
}

/** The input has no offset, so the browser reads it as local — exactly what is wanted. */
function toUtcIsoString(localInputValue: string): string {
  return new Date(localInputValue).toISOString();
}

function defaultShiftStart(): string {
  const start = new Date();
  start.setMinutes(0, 0, 0);
  return toInputValue(start);
}

function addHours(localInputValue: string, hours: number): string {
  const date = new Date(localInputValue);
  date.setHours(date.getHours() + hours);
  return toInputValue(date);
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '?';
}

const clock = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

/** The timeline spans three days, opening slightly before now so the marker is not flush left. */
const LEAD_MS = 2 * 3600_000;
const SPAN_MS = 72 * 3600_000;

export function OnCallPage() {
  const [services, setServices] = useState<ServiceSummaryDto[]>([]);
  const [users, setUsers] = useState<UserSummaryDto[]>([]);
  const [serviceId, setServiceId] = useState('');
  const [shifts, setShifts] = useState<OnCallShiftDto[]>([]);
  const [onCallNow, setOnCallNow] = useState<OnCallUserDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [userId, setUserId] = useState('');
  const [startLocal, setStartLocal] = useState(defaultShiftStart);
  const [endLocal, setEndLocal] = useState(() => addHours(defaultShiftStart(), 24));

  useEffect(() => {
    listServices()
      .then((loaded) => {
        setServices(loaded);
        if (loaded.length > 0) setServiceId((current) => current || loaded[0].id);
      })
      .catch((e) => setError(describeError(e, 'Failed to load services.')));

    listUsers()
      .then((loaded) => {
        setUsers(loaded);
        if (loaded.length > 0) setUserId((current) => current || loaded[0].id);
      })
      .catch((e) => setError(describeError(e, 'Failed to load users.')));
  }, []);

  const refresh = useCallback(() => {
    if (!serviceId) return;
    setLoading(true);

    Promise.all([listOnCallShifts({ serviceId, pageSize: 100 }), getCurrentOnCall(serviceId)])
      .then(([page, current]) => {
        setShifts(page.items);
        setOnCallNow(current.onCall);
        setError(null);
      })
      .catch((e) => setError(describeError(e, 'Failed to load the roster.')))
      .finally(() => setLoading(false));
  }, [serviceId]);

  useEffect(refresh, [refresh]);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);

    try {
      await createOnCallShift({
        serviceId,
        userId,
        startUtc: toUtcIsoString(startLocal),
        endUtc: toUtcIsoString(endLocal),
        timeZoneId: ianaTimeZone,
      });
      refresh();
    } catch (err) {
      // Overlap is the one rejection worth naming, because it is a rule rather than a fault:
      // exactly one person is accountable at a time, so shifts may touch but not overlap.
      setError(
        isConflict(err)
          ? describeError(err, 'That window overlaps an existing shift.')
          : describeError(err, 'Failed to create the shift.'),
      );
    }
  }

  async function handleDelete(shiftId: string) {
    setError(null);
    try {
      await deleteOnCallShift(shiftId);
      refresh();
    } catch (err) {
      setError(describeError(err, 'Failed to delete the shift.'));
    }
  }

  const windowStart = Date.now() - LEAD_MS;
  const pct = (ms: number) => ((ms - windowStart) / SPAN_MS) * 100;

  // Only the portion inside the window is drawn, so a week-long shift becomes a bar that
  // runs off both ends rather than one that overflows the track.
  const bars = shifts
    .map((shift) => {
      const from = new Date(shift.startUtc).getTime();
      const to = new Date(shift.endUtc).getTime();
      return { shift, left: Math.max(0, pct(from)), right: Math.min(100, pct(to)), from, to };
    })
    .filter((bar) => bar.right > 0 && bar.left < 100)
    .map((bar) => ({ ...bar, width: bar.right - bar.left }));

  const ticks = [0, 1, 2, 3].map((day) => new Date(windowStart + LEAD_MS + day * 24 * 3600_000));

  return (
    <div className="page-stack page-stack-tight">
      <div className="page-head">
        <div className="page-head-text">
          <h1>On-call</h1>
          <p className="page-sub">
            Exactly one person is accountable at a time. Shifts may touch, never overlap.
          </p>
        </div>
        <div className="filter-row">
          {services.map((s) => (
            <button
              key={s.id}
              className={`tab${s.id === serviceId ? ' is-on' : ''}`}
              onClick={() => setServiceId(s.id)}
            >
              {s.name}
            </button>
          ))}
        </div>
      </div>

      {error && <p className="error-text">{error}</p>}

      {/* Who is accountable right now, answered before anything else on the page. An
          unstaffed hour is a real answer, and it is the one that needs colour. */}
      <div className={`oncall-now${onCallNow ? '' : ' is-gap'}`}>
        <span className={`avatar avatar-now${onCallNow ? '' : ' avatar-empty'}`}>
          {onCallNow ? initialsOf(onCallNow.displayName) : '—'}
        </span>
        <div className="oncall-now-text">
          <span className="oncall-now-title">
            {onCallNow ? `${onCallNow.displayName} is on call` : 'Nobody is on call'}
          </span>
          <span className="oncall-now-detail">
            {onCallNow
              ? `${onCallNow.email} · until ${clock(onCallNow.shiftEndUtc)}`
              : 'An incident on this service reaches only the people a tier names directly.'}
          </span>
        </div>
      </div>

      <section className="panel panel-pad">
        <div className="panel-head panel-head-flush">
          <h2>Next 72 hours</h2>
          <span className="muted">{browserTimeZone}</span>
        </div>

        <div className="gantt">
          <div className="gantt-ticks">
            {ticks.map((tick, i) => (
              <span key={i}>
                {tick.toLocaleString(undefined, {
                  weekday: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            ))}
          </div>

          <div className="gantt-track">
            {bars.map((bar) => {
              const current = onCallNow?.shiftId === bar.shift.id;
              return (
                <div
                  key={bar.shift.id}
                  className={`gantt-bar${current ? ' is-now' : ''}`}
                  style={{ left: `${bar.left}%`, width: `${bar.width}%` } as CSSProperties}
                  title={`${bar.shift.userDisplayName} · ${clock(bar.shift.startUtc)} → ${clock(bar.shift.endUtc)}`}
                >
                  {bar.shift.userDisplayName}
                </div>
              );
            })}
            <span className="gantt-now" style={{ left: `${pct(Date.now())}%` }} />
          </div>

          <div className="gantt-legend">
            <span className="gantt-legend-mark" />
            now
            {bars.length === 0 && !loading && (
              <span className="gantt-empty">· nothing scheduled in this window</span>
            )}
          </div>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Roster</h2>
          <span className="muted">Times shown in {browserTimeZone}</span>
        </div>

        <div className="roster-grid roster-head">
          <span>Who</span>
          <span>From</span>
          <span>To</span>
          <span>Zone</span>
          <span />
        </div>

        {loading && shifts.length === 0 ? (
          <p className="panel-empty">Loading...</p>
        ) : shifts.length === 0 ? (
          <p className="panel-empty">No shifts scheduled for this service.</p>
        ) : (
          shifts.map((shift) => (
            <div key={shift.id} className="roster-grid roster-row">
              <div className="roster-who">
                <span className="avatar avatar-roster">{initialsOf(shift.userDisplayName)}</span>
                <span className="roster-who-text">
                  <span className="roster-name">{shift.userDisplayName}</span>
                  <span className="roster-email">{shift.userEmail}</span>
                </span>
              </div>
              <span className="roster-time">{clock(shift.startUtc)}</span>
              <span className="roster-time">{clock(shift.endUtc)}</span>
              <span className="roster-zone">{shift.timeZoneId ?? browserTimeZone}</span>
              <button className="link-button roster-remove" onClick={() => handleDelete(shift.id)}>
                Remove
              </button>
            </div>
          ))
        )}

        <form className="roster-form" onSubmit={handleCreate}>
          <label>
            Person
            <select value={userId} onChange={(e) => setUserId(e.target.value)} required>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.displayName}
                </option>
              ))}
            </select>
          </label>
          <label>
            From
            <input
              type="datetime-local"
              value={startLocal}
              onChange={(e) => setStartLocal(e.target.value)}
              required
            />
          </label>
          <label>
            To
            <input
              type="datetime-local"
              value={endLocal}
              onChange={(e) => setEndLocal(e.target.value)}
              required
            />
          </label>
          <button type="submit" disabled={!serviceId || !userId}>
            Add shift
          </button>
          <span className="roster-note">
            The end is exclusive — a shift ending 08:00 hands over cleanly to one starting 08:00.
          </span>
        </form>
      </section>
    </div>
  );
}
