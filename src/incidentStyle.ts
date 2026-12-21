import { IncidentSeverity, IncidentStatus } from './api/types';

/*
 * How severity and status look, in one place so every screen agrees.
 *
 * Severity is a fixed code, so it gets the squared monospace badge and a matching stripe
 * down the row. Status is a state, and keeps the round pill. Keeping them visually distinct
 * is what lets a list be scanned by severity alone.
 */

export const severityBadge: Record<IncidentSeverity, string> = {
  [IncidentSeverity.P1_Critical]: 'badge-sev badge-sev-p1',
  [IncidentSeverity.P2_High]: 'badge-sev badge-sev-p2',
  [IncidentSeverity.P3_Medium]: 'badge-sev badge-sev-p3',
  [IncidentSeverity.P4_Low]: 'badge-sev badge-sev-p4',
};

export const severityBar: Record<IncidentSeverity, string> = {
  [IncidentSeverity.P1_Critical]: 'var(--sev-p1)',
  [IncidentSeverity.P2_High]: 'var(--sev-p2)',
  [IncidentSeverity.P3_Medium]: 'var(--sev-p3)',
  [IncidentSeverity.P4_Low]: 'var(--sev-p4)',
};

// Triggered pulses because it is the only state still paging somebody. Acknowledged is the
// accent rather than amber: it means a person owns it, which is good news, not a warning.
export const statusPill: Record<IncidentStatus, string> = {
  [IncidentStatus.Triggered]: 'pill pill-danger pill-pulse',
  [IncidentStatus.Acknowledged]: 'pill pill-accent',
  [IncidentStatus.Investigating]: 'pill pill-info',
  [IncidentStatus.Resolved]: 'pill pill-ok',
};
