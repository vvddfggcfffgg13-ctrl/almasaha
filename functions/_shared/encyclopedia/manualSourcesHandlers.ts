/**
 * HTTP handlers for ALMASAHA's Manual Sources Management System.
 * All endpoints enforce top-admin (founder) authentication server-side.
 */

import { verifyFounderRequest } from '../ai/auth.ts';
import type { AiRuntimeEnv } from '../ai/types.ts';
import type { ManualSourceInput, ManualSourceRecord } from '../../../src/lib/manualSources.ts';
import {
  probeManualSourceUrl,
  readManualSources,
  sanitizeManualSourceInput,
  writeManualSources,
} from './manualSourcesStore.ts';

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

async function readJson<T>(request: Request): Promise<T | null> {
  try {
    return (await request.json()) as T;
  } catch {
    return null;
  }
}

function makeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `ms-${crypto.randomUUID()}`;
  }
  return `ms-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export async function handleManualSourcesRequest(
  request: Request,
  env: AiRuntimeEnv
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  const vaultAuth = { userId: auth.session.userId, accessToken: auth.session.token };

  if (request.method === 'GET') {
    const { sources, backend } = await readManualSources(env, vaultAuth);
    return json({ ok: true, sources, backend });
  }

  if (request.method === 'POST') {
    const body = await readJson<ManualSourceInput>(request);
    if (!body) return json({ ok: false, error: 'بيانات المصدر غير صالحة.' }, 400);
    const validated = sanitizeManualSourceInput(body);
    if (!validated.ok) return json({ ok: false, error: validated.error }, 400);

    const { sources } = await readManualSources(env, vaultAuth);
    const now = new Date().toISOString();
    const record: ManualSourceRecord = {
      id: makeId(),
      ...validated.data,
      httpStatus: null,
      lastCheckedAt: null,
      checkNote: '',
      createdAt: now,
      updatedAt: now,
    };
    const next = [record, ...sources];
    const saved = await writeManualSources(env, vaultAuth, next);
    if (!saved.ok) {
      return json({ ok: false, error: saved.error || 'تعذّر حفظ المصدر اليدوي.' }, 502);
    }
    return json({ ok: true, source: record, sources: next, backend: saved.backend }, 201);
  }

  if (request.method === 'PUT' || request.method === 'PATCH') {
    const body = await readJson<Partial<ManualSourceInput> & { id?: string }>(request);
    const id = String(body?.id || '').trim();
    if (!id) return json({ ok: false, error: 'معرّف المصدر (id) مطلوب للتحديث.' }, 400);

    const { sources } = await readManualSources(env, vaultAuth);
    const idx = sources.findIndex((s) => s.id === id);
    if (idx < 0) return json({ ok: false, error: 'المصدر غير موجود.' }, 404);

    const existing = sources[idx];
    const mergedInput: Partial<ManualSourceInput> = {
      name: body?.name ?? existing.name,
      siteUrl: body?.siteUrl ?? existing.siteUrl,
      pageUrl: body?.pageUrl ?? existing.pageUrl,
      itemTitle: body?.itemTitle ?? existing.itemTitle,
      author: body?.author ?? existing.author,
      sourceType: body?.sourceType ?? existing.sourceType,
      notes: body?.notes ?? existing.notes,
      accessedAt: body?.accessedAt ?? existing.accessedAt,
      status: body?.status ?? existing.status,
      isPrimary: body?.isPrimary ?? existing.isPrimary,
      links: body?.links ?? existing.links,
    };
    const validated = sanitizeManualSourceInput(mergedInput);
    if (!validated.ok) return json({ ok: false, error: validated.error }, 400);

    const updated: ManualSourceRecord = {
      ...existing,
      ...validated.data,
      updatedAt: new Date().toISOString(),
    };
    const next = sources.map((s, i) => (i === idx ? updated : s));
    const saved = await writeManualSources(env, vaultAuth, next);
    if (!saved.ok) {
      return json({ ok: false, error: saved.error || 'تعذّر تحديث المصدر اليدوي.' }, 502);
    }
    return json({ ok: true, source: updated, sources: next, backend: saved.backend });
  }

  if (request.method === 'DELETE') {
    const url = new URL(request.url);
    let id = (url.searchParams.get('id') || '').trim();
    if (!id) {
      const body = await readJson<{ id?: string }>(request);
      id = String(body?.id || '').trim();
    }
    if (!id) return json({ ok: false, error: 'معرّف المصدر (id) مطلوب للحذف.' }, 400);

    const { sources } = await readManualSources(env, vaultAuth);
    const next = sources.filter((s) => s.id !== id);
    if (next.length === sources.length) {
      return json({ ok: false, error: 'المصدر غير موجود.' }, 404);
    }
    const saved = await writeManualSources(env, vaultAuth, next);
    if (!saved.ok) {
      return json({ ok: false, error: saved.error || 'تعذّر حذف المصدر.' }, 502);
    }
    return json({ ok: true, deletedId: id, sources: next, backend: saved.backend });
  }

  return json({ ok: false, error: 'Method not allowed' }, 405);
}

export async function handleManualSourceProbeRequest(
  request: Request,
  env: AiRuntimeEnv
): Promise<Response> {
  if (request.method !== 'POST') {
    return json({ ok: false, error: 'Method not allowed' }, 405);
  }
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  const vaultAuth = { userId: auth.session.userId, accessToken: auth.session.token };

  const body = await readJson<{ id?: string; url?: string }>(request);
  const url = String(body?.url || '').trim();
  const id = String(body?.id || '').trim();

  if (!url && !id) {
    return json({ ok: false, error: 'الرابط (url) أو معرّف المصدر (id) مطلوب للفحص.' }, 400);
  }

  let targetUrl = url;
  let existingList: ManualSourceRecord[] = [];
  let idx = -1;
  if (id) {
    const read = await readManualSources(env, vaultAuth);
    existingList = read.sources;
    idx = existingList.findIndex((s) => s.id === id);
    if (idx >= 0 && !targetUrl) targetUrl = existingList[idx].pageUrl || existingList[idx].siteUrl;
  }

  const probe = await probeManualSourceUrl(targetUrl);

  if (idx >= 0) {
    const updated: ManualSourceRecord = {
      ...existingList[idx],
      httpStatus: probe.httpStatus,
      status: probe.kind === 'invalid_url' ? existingList[idx].status : probe.status,
      lastCheckedAt: probe.checkedAt,
      checkNote: probe.note,
      updatedAt: probe.checkedAt,
    };
    const next = existingList.map((s, i) => (i === idx ? updated : s));
    await writeManualSources(env, vaultAuth, next);
    return json({ ok: true, probe, source: updated, sources: next });
  }

  return json({ ok: true, probe });
}
