import { apiClient } from './client';
import type { TenantDto } from './types';

/**
 * The caller's own tenant. The API scopes this to the token rather than listing every
 * tenant on the installation, so this is a one-element list in practice — it stays an
 * array because the endpoint's shape says a caller may one day belong to more than one.
 */
export function listTenants() {
  return apiClient.get<TenantDto[]>('/api/tenants/').then((r) => r.data);
}
