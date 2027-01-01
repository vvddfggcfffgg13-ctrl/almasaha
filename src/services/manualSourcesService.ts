/**
 * Client service for ALMASAHA's Manual Sources Management System.
 */

import { supabase } from '../lib/supabase';
import type { ManualSourceInput, ManualSourceRecord } from '../lib/manualSources';

async function getAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (supabase) {
    const { data } = await supabase.auth.getSession();
    const token = data?.session?.access_token;
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export async function fetchManualSources(): Promise<{
  ok: boolean;
  sources: ManualSourceRecord[];
  backend?: string;
  error?: string;
}> {
  const res = await fetch('/api/sources/manual', {
    method: 'GET',
    headers: await getAuthHeaders(),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    sources?: ManualSourceRecord[];
    backend?: string;
    error?: string;
  };
  if (!res.ok || !data.ok) {
    return { ok: false, sources: [], error: data.error || `HTTP ${res.status}` };
  }
  return {
    ok: true,
    sources: Array.isArray(data.sources) ? data.sources : [],
    backend: data.backend,
  };
}

export async function createManualSource(input: ManualSourceInput): Promise<{
  ok: boolean;
  source?: ManualSourceRecord;
  sources?: ManualSourceRecord[];
  error?: string;
}> {
  const res = await fetch('/api/sources/manual', {
    method: 'POST',
    headers: await getAuthHeaders(),
    body: JSON.stringify(input),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    source?: ManualSourceRecord;
    sources?: ManualSourceRecord[];
    error?: string;
  };
  if (!res.ok || !data.ok) {
    return { ok: false, error: data.error || `HTTP ${res.status}` };
  }
  return { ok: true, source: data.source, sources: data.sources };
}

export async function updateManualSource(
  id: string,
  patch: Partial<ManualSourceInput>
): Promise<{
  ok: boolean;
  source?: ManualSourceRecord;
  sources?: ManualSourceRecord[];
  error?: string;
}> {
  const res = await fetch('/api/sources/manual', {
    method: 'PATCH',
    headers: await getAuthHeaders(),
    body: JSON.stringify({ id, ...patch }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    source?: ManualSourceRecord;
    sources?: ManualSourceRecord[];
    error?: string;
  };
  if (!res.ok || !data.ok) {
    return { ok: false, error: data.error || `HTTP ${res.status}` };
  }
  return { ok: true, source: data.source, sources: data.sources };
}

export async function deleteManualSource(id: string): Promise<{
  ok: boolean;
  sources?: ManualSourceRecord[];
  error?: string;
}> {
  const res = await fetch(`/api/sources/manual?id=${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: await getAuthHeaders(),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    sources?: ManualSourceRecord[];
    error?: string;
  };
  if (!res.ok || !data.ok) {
    return { ok: false, error: data.error || `HTTP ${res.status}` };
  }
  return { ok: true, sources: data.sources };
}

export async function probeManualSource(params: { id?: string; url?: string }): Promise<{
  ok: boolean;
  probe?: {
    ok: boolean;
    url: string;
    httpStatus: number | null;
    status: ManualSourceRecord['status'];
    kind: 'valid' | 'invalid_url' | 'blocked' | 'unreachable';
    note: string;
    checkedAt: string;
  };
  source?: ManualSourceRecord;
  sources?: ManualSourceRecord[];
  error?: string;
}> {
  const res = await fetch('/api/sources/manual/probe', {
    method: 'POST',
    headers: await getAuthHeaders(),
    body: JSON.stringify(params),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    probe?: {
      ok: boolean;
      url: string;
      httpStatus: number | null;
      status: ManualSourceRecord['status'];
      kind: 'valid' | 'invalid_url' | 'blocked' | 'unreachable';
      note: string;
      checkedAt: string;
    };
    source?: ManualSourceRecord;
    sources?: ManualSourceRecord[];
    error?: string;
  };
  if (!res.ok || !data.ok) {
    return { ok: false, error: data.error || `HTTP ${res.status}` };
  }
  return { ok: true, probe: data.probe, source: data.source, sources: data.sources };
}
