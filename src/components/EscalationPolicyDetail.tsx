import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { addAssignment, addTier, getEscalationPolicy } from '../api/escalationPolicies';
import { describeError } from '../api/problem';
import { listUsers } from '../api/users';
import { EscalationRole, EscalationRoleLabel } from '../api/types';
import type {
  EscalationAssignmentDto,
  EscalationPolicyDetailDto,
  UserSummaryDto,
} from '../api/types';
import { IconOnCall, IconStaff } from './icons';

const escalationRoles = Object.values(EscalationRole);

/** A tier targets one of three things, and each reads differently to a person. */
function describeAssignment(assignment: EscalationAssignmentDto) {
  if (assignment.useOnCallSchedule) return 'Whoever is on call';
  if (assignment.escalationRole != null)
    return `Everyone paged as ${EscalationRoleLabel[assignment.escalationRole]}`;
  return assignment.userDisplayName ?? 'Unknown user';
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '?';
}

/** The three targeting modes get three marks, so a tier can be read without the words. */
function AssignmentMark({ assignment }: { assignment: EscalationAssignmentDto }) {
  if (assignment.useOnCallSchedule)
    return (
      <span className="assign-mark assign-mark-oncall">
        <IconOnCall />
      </span>
    );
  if (assignment.escalationRole != null)
    return (
      <span className="assign-mark assign-mark-role">
        <IconStaff />
      </span>
    );
  return (
    <span className="assign-mark assign-mark-user">
      {initialsOf(assignment.userDisplayName ?? '?')}
    </span>
  );
}

type Target = { kind: 'oncall' } | { kind: 'user'; id: string } | { kind: 'role'; role: EscalationRole };

export function EscalationPolicyDetail({
  policyId,
  onChanged,
  onDelete,
  deleteLabel,
}: {
  policyId: string;
  onChanged: () => void;
  onDelete: () => void;
  deleteLabel: string;
}) {
  const [policy, setPolicy] = useState<EscalationPolicyDetailDto | null>(null);
  const [users, setUsers] = useState<UserSummaryDto[]>([]);
  const [error, setError] = useState<string | null>(null);

  const [addingTier, setAddingTier] = useState(false);
  const [level, setLevel] = useState(1);
  const [escalateAfterMinutes, setEscalateAfterMinutes] = useState(15);

  const [assigningTierId, setAssigningTierId] = useState<string | null>(null);
  const [target, setTarget] = useState<string>('oncall');

  useEffect(() => {
    listUsers()
      .then(setUsers)
      .catch(() => setUsers([]));
  }, []);

  const refresh = useCallback(() => {
    getEscalationPolicy(policyId)
      .then((loaded) => {
        setPolicy(loaded);
        setError(null);
        // The next tier is almost always one past the last, so offer that.
        setLevel(loaded.tiers.length + 1);
      })
      .catch((e) => setError(describeError(e, 'Failed to load the policy.')));
  }, [policyId]);

  useEffect(refresh, [refresh]);

  async function handleAddTier(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await addTier(policyId, level, escalateAfterMinutes);
      setAddingTier(false);
      refresh();
      onChanged();
    } catch (err) {
      setError(describeError(err, 'Failed to add the tier.'));
    }
  }

  async function handleAddAssignment(tierId: string) {
    setError(null);
    const parsed: Target =
      target === 'oncall'
        ? { kind: 'oncall' }
        : target.startsWith('role:')
          ? { kind: 'role', role: Number(target.slice(5)) as EscalationRole }
          : { kind: 'user', id: target };

    try {
      await addAssignment(policyId, tierId, {
        userId: parsed.kind === 'user' ? parsed.id : undefined,
        escalationRole: parsed.kind === 'role' ? parsed.role : undefined,
        useOnCallSchedule: parsed.kind === 'oncall',
      });
      setAssigningTierId(null);
      setTarget('oncall');
      refresh();
      onChanged();
    } catch (err) {
      setError(describeError(err, 'Failed to add the assignment.'));
    }
  }

  if (!policy) {
    return (
      <section className="panel">
        <p className="panel-empty">{error ?? 'Loading...'}</p>
      </section>
    );
  }

  const hollow = policy.tiers.filter((t) => t.assignments.length === 0).length;

  return (
    <section className="panel">
      <div className="panel-head">
        <h2 className="policy-title">{policy.name}</h2>
        <span className="muted policy-summary">
          {policy.tiers.length} {policy.tiers.length === 1 ? 'tier' : 'tiers'}
          {hollow > 0 && ` · ${hollow} reach nobody`}
        </span>
        <button className="panel-head-action" onClick={() => setAddingTier((open) => !open)}>
          {addingTier ? 'Cancel' : '+ Add tier'}
        </button>
        <button className="link-button policy-delete" onClick={onDelete}>
          {deleteLabel}
        </button>
      </div>

      {error && <p className="panel-error">{error}</p>}

      {addingTier && (
        <form className="roster-form" onSubmit={handleAddTier}>
          <label>
            Level
            <input
              type="number"
              min={1}
              value={level}
              onChange={(e) => setLevel(Number(e.target.value))}
              required
            />
          </label>
          <label>
            Escalates after (minutes)
            <input
              type="number"
              min={1}
              value={escalateAfterMinutes}
              onChange={(e) => setEscalateAfterMinutes(Number(e.target.value))}
              required
            />
          </label>
          <button type="submit">Add tier</button>
        </form>
      )}

      <div className="tier-body">
        {policy.tiers.length === 0 ? (
          <p className="muted">
            No tiers yet. A policy with no tiers never pages anybody, however it is attached.
          </p>
        ) : (
          policy.tiers.map((tier, i) => (
            <div key={tier.id} className="tier">
              <div className="tier-rail">
                <span
                  className={`tier-mark${tier.assignments.length === 0 ? ' is-hollow' : ''}`}
                >
                  {tier.level}
                </span>
                {i < policy.tiers.length - 1 && <span className="tier-line" />}
              </div>

              <div className="tier-card">
                <div className="tier-head">
                  <span className="tier-name">Tier {tier.level}</span>
                  <span className="tier-after">
                    escalates after {tier.escalateAfterMinutes} minutes
                  </span>
                </div>

                {tier.assignments.map((assignment) => (
                  <div key={assignment.id} className="assign-row">
                    <AssignmentMark assignment={assignment} />
                    <span className="assign-label">{describeAssignment(assignment)}</span>
                    {assignment.userEmail && (
                      <span className="assign-meta">{assignment.userEmail}</span>
                    )}
                  </div>
                ))}

                {/* The state this screen exists for: configured, looks healthy, pages no one. */}
                {tier.assignments.length === 0 && (
                  <div className="tier-hollow tier-hollow-row">
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 16 16"
                      fill="none"
                      stroke="var(--warn)"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                      aria-hidden="true"
                    >
                      <path d="M8 1.8 1.6 12.6h12.8L8 1.8Z" />
                      <path d="M8 6.2v3M8 11.2h.01" />
                    </svg>
                    Nobody assigned — this tier will reach no one.
                  </div>
                )}

                {assigningTierId === tier.id ? (
                  <div className="assign-form">
                    <select autoFocus value={target} onChange={(e) => setTarget(e.target.value)}>
                      <option value="oncall">Whoever is on call</option>
                      {escalationRoles.map((role) => (
                        <option key={`role:${role}`} value={`role:${role}`}>
                          Everyone paged as {EscalationRoleLabel[role]}
                        </option>
                      ))}
                      {users.map((user) => (
                        <option key={user.id} value={user.id}>
                          {user.displayName}
                        </option>
                      ))}
                    </select>
                    <button onClick={() => handleAddAssignment(tier.id)}>Save</button>
                    <button onClick={() => setAssigningTierId(null)}>Cancel</button>
                  </div>
                ) : (
                  <button
                    className="link-button assign-add"
                    onClick={() => {
                      setAssigningTierId(tier.id);
                      setTarget('oncall');
                    }}
                  >
                    + Add assignment
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
