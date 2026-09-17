import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import {
  createEscalationPolicy,
  deleteEscalationPolicy,
  getEscalationPolicy,
  listEscalationPolicies,
} from '../api/escalationPolicies';
import { describeError } from '../api/problem';
import type { EscalationPolicyDetailDto } from '../api/types';
import { EscalationPolicyDetail } from '../components/EscalationPolicyDetail';

/** A policy plus the one thing worth knowing before opening it: how many tiers are hollow. */
interface PolicyCard {
  id: string;
  name: string;
  tierCount: number;
  emptyTiers: number;
}

function summarise(detail: EscalationPolicyDetailDto): PolicyCard {
  return {
    id: detail.id,
    name: detail.name,
    tierCount: detail.tiers.length,
    emptyTiers: detail.tiers.filter((t) => t.assignments.length === 0).length,
  };
}

export function EscalationPoliciesPage() {
  const [policies, setPolicies] = useState<PolicyCard[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(null);

  const refresh = useCallback(() => {
    setLoading(true);
    // The card needs a hollow-tier count, which only the detail carries — so one request per
    // policy. A tier that reaches nobody is the thing worth seeing before you open anything,
    // and there are rarely many policies.
    listEscalationPolicies()
      .then(async (summaries) => {
        const cards = await Promise.all(
          summaries.map(async (s) => {
            try {
              return summarise(await getEscalationPolicy(s.id));
            } catch {
              return { id: s.id, name: s.name, tierCount: s.tierCount, emptyTiers: 0 };
            }
          }),
        );
        setPolicies(cards);
        setSelectedId((current) => current ?? cards[0]?.id ?? null);
        setError(null);
      })
      .catch((e) => setError(describeError(e, 'Failed to load escalation policies.')))
      .finally(() => setLoading(false));
  }, []);

  useEffect(refresh, [refresh]);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const created = await createEscalationPolicy(name);
      setName('');
      setAdding(false);
      setSelectedId(created.id);
      refresh();
    } catch (err) {
      setError(describeError(err, 'Failed to create the policy.'));
    }
  }

  async function handleDelete(id: string) {
    setError(null);
    try {
      await deleteEscalationPolicy(id);
      if (selectedId === id) setSelectedId(null);
      setConfirmingDeleteId(null);
      refresh();
    } catch (err) {
      setError(describeError(err, 'Failed to delete the policy.'));
    }
  }

  const selected = policies.find((p) => p.id === selectedId) ?? null;

  return (
    <div className="page-stack page-stack-tight">
      <div className="page-head-text">
        <h1>Escalation policies</h1>
        <p className="page-sub page-sub-wide">
          A tier with nobody in it looks configured and pages no one. Those are flagged here.
        </p>
      </div>

      {error && <p className="error-text">{error}</p>}

      <div className="policy-layout">
        <div className="policy-list">
          {loading && policies.length === 0 ? (
            <p className="muted">Loading...</p>
          ) : (
            policies.map((policy) => (
              <button
                key={policy.id}
                className={`policy-card${policy.id === selectedId ? ' is-on' : ''}`}
                onClick={() => setSelectedId(policy.id)}
              >
                <span className="policy-card-name">{policy.name}</span>
                <span className="policy-card-pills">
                  <span className="source-pill">
                    {policy.tierCount} {policy.tierCount === 1 ? 'tier' : 'tiers'}
                  </span>
                  {policy.emptyTiers > 0 ? (
                    <span className="pill pill-warn pill-auth">
                      {policy.emptyTiers} reach nobody
                    </span>
                  ) : policy.tierCount > 0 ? (
                    <span className="pill pill-ok pill-auth">all tiers staffed</span>
                  ) : (
                    <span className="pill pill-warn pill-auth">no tiers yet</span>
                  )}
                </span>
              </button>
            ))
          )}

          {adding ? (
            <form className="policy-new-form" onSubmit={handleCreate}>
              <input
                autoFocus
                placeholder="Policy name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
              <button type="submit">Create</button>
              <button onClick={() => setAdding(false)}>Cancel</button>
            </form>
          ) : (
            <button className="policy-add" onClick={() => setAdding(true)}>
              + New policy
            </button>
          )}
        </div>

        {selected ? (
          <EscalationPolicyDetail
            policyId={selected.id}
            onChanged={refresh}
            onDelete={() =>
              confirmingDeleteId === selected.id
                ? handleDelete(selected.id)
                : setConfirmingDeleteId(selected.id)
            }
            deleteLabel={confirmingDeleteId === selected.id ? 'Confirm delete' : 'Delete policy'}
          />
        ) : (
          <section className="panel">
            <p className="panel-empty">
              {loading ? 'Loading...' : 'No policies yet. Create one to start routing alerts.'}
            </p>
          </section>
        )}
      </div>
    </div>
  );
}
