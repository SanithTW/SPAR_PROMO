/**
 * Shared test fixtures. The seed data starts with no promotional lists, so suites that need
 * promos in a given state (draft / submitted / rejected / approved) create them through the API
 * instead of relying on hard-coded seed ids.
 */
export const BASE_URL = 'http://localhost:5001/api';

export type Dept = 'fresh' | 'food';

export async function loginUser(email: string, password = 'Password123!'): Promise<string> {
  const res = await fetch(`${BASE_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`Login failed for ${email}: ${data.message}`);
  return data.data.token;
}

const auth = (token: string) => ({ Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' });

async function post(path: string, token: string, body?: unknown) {
  const res = await fetch(`${BASE_URL}${path}`, {
    method: 'POST',
    headers: auth(token),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`POST ${path} failed (${res.status}): ${JSON.stringify(data)}`);
  return data.data;
}

/** First products visible to this staff member (scoped to their department). */
export async function getStaffProducts(token: string): Promise<any[]> {
  const res = await fetch(`${BASE_URL}/products`, { headers: auth(token) });
  const data = await res.json();
  if (!res.ok || !data.data?.length) throw new Error(`No products available for staff user: ${JSON.stringify(data)}`);
  return data.data;
}

export interface FixtureOptions {
  title?: string;
  promoType?: string;
  startDate?: string;
  endDate?: string;
}

/** Creates a DRAFT promo with one valid line and returns its id. */
export async function createDraft(staffToken: string, opts: FixtureOptions = {}): Promise<string> {
  const products = await getStaffProducts(staffToken);
  const created = await post('/promo-lists', staffToken, {
    title: opts.title ?? 'Test fixture promo',
    promoType: opts.promoType ?? 'WEEKLY_LEAFLET',
    startDate: opts.startDate ?? '2026-11-01',
    endDate: opts.endDate ?? '2026-11-07',
    lines: [{ productId: products[0].id, promoPrice: 19.99, dealCost: 12.5, estimatedVolume: 1200 }],
  });
  return created.id;
}

export async function createSubmitted(staffToken: string, opts: FixtureOptions = {}): Promise<string> {
  const id = await createDraft(staffToken, opts);
  await post(`/promo-lists/${id}/submit`, staffToken);
  return id;
}

export async function createRejected(staffToken: string, headToken: string, opts: FixtureOptions = {}): Promise<string> {
  const id = await createSubmitted(staffToken, opts);
  await post(`/head-review/${id}/reject`, headToken, { comments: 'Fixture: please revise the promo price.' });
  return id;
}

export async function createApproved(staffToken: string, headToken: string, opts: FixtureOptions = {}): Promise<string> {
  const id = await createSubmitted(staffToken, opts);
  await post(`/head-review/${id}/approve`, headToken, { comments: 'Fixture: approved.' });
  return id;
}
