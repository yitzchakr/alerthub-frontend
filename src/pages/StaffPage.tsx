import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { FieldHint } from '../components/FieldHint';
import { describeError } from '../api/problem';
import { createUser, deactivateUser, listUsers, reactivateUser } from '../api/users';
import {
  EscalationRole,
  EscalationRoleLabel,
  PermissionRole,
  PermissionRoleLabel,
} from '../api/types';
import type { UserSummaryDto } from '../api/types';
import { useAuth } from '../context/AuthContext';

const permissionRoles = Object.values(PermissionRole);
const escalationRoles = Object.values(EscalationRole);

/** Mirrors the API validator, so the rule is visible before the request rather than after. */
const passwordRule = 'At least 8 characters, with an uppercase letter, a lowercase one and a digit.';

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '?';
}

function formatDeparture(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function StaffPage() {
  const { user } = useAuth();

  const [staff, setStaff] = useState<UserSummaryDto[]>([]);
  const [showDeparted, setShowDeparted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [permissionRole, setPermissionRole] = useState<PermissionRole>(PermissionRole.Member);
  const [escalationRole, setEscalationRole] = useState<EscalationRole | null>(
    EscalationRole.Responder,
  );
  const [creating, setCreating] = useState(false);

  const refresh = useCallback(() => {
    setLoading(true);
    // Always fetch everyone: the toggle is a view over one list, so flipping it does not
    // cost a round trip and cannot show a half-stale table.
    listUsers({ includeDeactivated: true })
      .then((loaded) => {
        setStaff(loaded);
        setError(null);
      })
      .catch((e) => setError(describeError(e, 'Failed to load staff.')))
      .finally(() => setLoading(false));
  }, []);

  useEffect(refresh, [refresh]);

  const active = staff.filter((s) => s.deactivatedAt === null);
  const visible = showDeparted ? staff : active;
  const departedCount = staff.length - active.length;
  const nothingLoaded = error !== null && staff.length === 0;

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setCreating(true);
    try {
      await createUser({ displayName, email, password, permissionRole, escalationRole });
      setDisplayName('');
      setEmail('');
      setPassword('');
      refresh();
    } catch (err) {
      setError(describeError(err, 'Failed to create the account.'));
    } finally {
      setCreating(false);
    }
  }

  async function handleActivation(target: UserSummaryDto) {
    setError(null);
    setBusyUserId(target.id);
    const departing = target.deactivatedAt === null;
    try {
      await (departing ? deactivateUser(target.id) : reactivateUser(target.id));
      refresh();
    } catch (err) {
      setError(
        describeError(
          err,
          departing
            ? `Failed to deactivate ${target.displayName}.`
            : `Failed to reactivate ${target.displayName}.`,
        ),
      );
    } finally {
      setBusyUserId(null);
    }
  }

  return (
    <div className="page-stack page-stack-tight">
      <div className="page-head-text">
        <h1>Staff</h1>
        <p className="page-sub page-sub-wide">
          Two separate things: what somebody may do in AlertHub, and who a policy pages when a
          tier targets a role. Changing one does not change the other.
        </p>
      </div>

      {error && <p className="error-text">{error}</p>}

      {!loading && !nothingLoaded && <CoverageStrip active={active} />}

      <section className="panel">
        <div className="panel-head">
          <h2>People</h2>
          {departedCount > 0 && (
            <button
              className="link-button panel-head-action"
              onClick={() => setShowDeparted((shown) => !shown)}
            >
              {showDeparted ? 'Hide departed' : `Show ${departedCount} departed`}
            </button>
          )}
        </div>

        <div className="staff-grid staff-grid-head">
          <span>Person</span>
          <span>Authorization</span>
          <span>Paged as</span>
          <span />
        </div>

        {loading && staff.length === 0 ? (
          <p className="panel-empty">Loading...</p>
        ) : nothingLoaded ? (
          // Nothing loaded, so say nothing about coverage. Rendering "Manager: 0" would
          // assert that a tier reaches nobody, which is a different and much more alarming
          // claim than being unable to read the list.
          <p className="panel-empty">The staff list could not be loaded, so it is not shown.</p>
        ) : visible.length === 0 ? (
          <p className="panel-empty">Nobody here yet.</p>
        ) : (
          visible.map((person) => {
            const departed = person.deactivatedAt !== null;
            const isSelf = person.id === user?.userId;

            return (
              <div
                key={person.id}
                className={`staff-grid staff-row${departed ? ' is-departed' : ''}`}
              >
                <div className="staff-person">
                  <span className="avatar avatar-row">{initialsOf(person.displayName)}</span>
                  <span className="staff-person-text">
                    <span className="staff-name">
                      {person.displayName}
                      {isSelf && <span className="muted"> (you)</span>}
                    </span>
                    <span className="staff-email">{person.email}</span>
                  </span>
                </div>

                <span
                  className={
                    person.permissionRole === PermissionRole.Admin
                      ? 'pill pill-auth pill-accent'
                      : 'pill pill-auth pill-quiet'
                  }
                >
                  {PermissionRoleLabel[person.permissionRole]}
                </span>

                {departed ? (
                  <span
                    className="pill pill-role pill-warn"
                    title={`Left ${formatDeparture(person.deactivatedAt!)}`}
                  >
                    departed
                  </span>
                ) : person.escalationRole === null ? (
                  <span className="staff-note" title="Still paged by name, or on the rota.">
                    not by role
                  </span>
                ) : (
                  <span className="pill pill-role pill-quiet">
                    {EscalationRoleLabel[person.escalationRole]}
                  </span>
                )}

                <span className="staff-action">
                  {isSelf ? (
                    // The API answers this with a 409 — it is how a tenant loses its last
                    // Admin — so there is no point offering the button.
                    <span className="muted" title="Another Admin has to do this.">
                      —
                    </span>
                  ) : (
                    <button
                      className="link-button"
                      disabled={busyUserId === person.id}
                      onClick={() => handleActivation(person)}
                    >
                      {departed ? 'Reactivate' : 'Deactivate'}
                    </button>
                  )}
                </span>
              </div>
            );
          })
        )}

        <form className="staff-form" onSubmit={handleCreate}>
          <label>
            Full name
            <input
              placeholder="Jordan Ellis"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              required
            />
          </label>
          <label>
            Email
            <input
              type="email"
              placeholder="jordan@acme.io"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </label>
          {/* The design's form has no password field; the API requires one, and an account
              created without a way in is not an account. It joins the same auto-fit row. */}
          <label>
            <span className="field-label">
              Password
              <FieldHint label="Password">{passwordRule}</FieldHint>
            </span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </label>
          <label>
            Authorization
            <select
              value={permissionRole}
              onChange={(e) => setPermissionRole(Number(e.target.value) as PermissionRole)}
              title="What this person may do. Admin is the only value the API checks; Member is everyone else."
            >
              {permissionRoles.map((role) => (
                <option key={role} value={role}>
                  {PermissionRoleLabel[role]}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="field-label">
              Paged as
              <FieldHint label="Paged as">
                Not paged by role still reaches them by name, or on the rota.
              </FieldHint>
            </span>
            <select
              value={escalationRole ?? ''}
              onChange={(e) =>
                setEscalationRole(
                  e.target.value === '' ? null : (Number(e.target.value) as EscalationRole),
                )
              }
              title="Which sweep pages this person when a tier targets a role. Grants nothing."
            >
              {escalationRoles.map((role) => (
                <option key={role} value={role}>
                  {EscalationRoleLabel[role]}
                </option>
              ))}
              {/* Worded as the narrow thing it is. "None" would read as "never paged", which
                  is not true and would be a dangerous thing to believe about a colleague. */}
              <option value="">Not paged by role</option>
            </select>
          </label>
          <button type="submit" disabled={creating}>
            {creating ? 'Adding...' : 'Add person'}
          </button>
        </form>
      </section>
    </div>
  );
}

/**
 * How many people each role sweep would actually reach.
 *
 * A tier targeting a role with nobody in it is configured, looks fine on the policy screen,
 * and pages no one — the failure this product exists to prevent. Counting them here is the
 * cheapest place to notice.
 */
function CoverageStrip({ active }: { active: UserSummaryDto[] }) {
  const unswept = active.filter((s) => s.escalationRole === null).length;

  return (
    <div className="coverage">
      <span className="coverage-label">A tier paging a role would reach:</span>
      {escalationRoles.map((role) => {
        const count = active.filter((s) => s.escalationRole === role).length;
        return (
          <span
            key={role}
            className={count === 0 ? 'pill pill-warn' : 'pill pill-ok'}
            title={
              count === 0
                ? `A tier paging ${EscalationRoleLabel[role]} would reach nobody.`
                : `${count} active ${count === 1 ? 'person' : 'people'} paged as ${EscalationRoleLabel[role]}.`
            }
          >
            {EscalationRoleLabel[role]}: {count}
          </span>
        );
      })}
      {unswept > 0 && <span className="coverage-label">· {unswept} in no sweep</span>}
    </div>
  );
}
