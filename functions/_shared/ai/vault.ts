import {
  decryptApiKey,
  encryptApiKey,
  fingerprintApiKey,
  generateKeyId,
  maskApiKey,
} from './crypto.ts';
import {
  AI_PROVIDER_CATALOG,
  getDefaultModel,
  isAllowedModelForProvider,
  isValidProvider,
  type AiConfigResponse,
  type AiDiagnosticEntry,
  type AiErrorCode,
  type AiFailoverPolicy,
  type AiFlagsStorageBackend,
  type AiLastGenerationInfo,
  type AiProviderId,
  type AiProviderStateSummary,
  type AiRuntimeEnv,
  type AiStorageBackend,
  type AiVaultState,
  type BulkGeminiImportItemSummary,
  type BulkGeminiImportResponse,
  type EnvFallbackStatus,
  type PublicAiKeyMetadata,
  type PublicAiStatusResponse,
  type ResolvedActiveCredential,
  type StoredAiKeyRecord,
} from './types.ts';
import { sanitizeProviderErrorText } from './providers.ts';
import {
  CLOUDFLARE_DEFAULT_IMAGE_MODEL,
  getCloudflareAiConfig,
  readAiRoutingPrefs,
} from './cloudflare.ts';

const KV_VAULT_KEY = 'almasaha:ai_vault:v1';
const KV_PUBLIC_FLAGS_KEY = 'almasaha:ai_public_flags:v1';
const SITE_SETTINGS_FLAGS_KEY = 'ai_public_status';
const AUDIT_VAULT_ENTITY_TYPE = 'ai_vault_snapshot';
const AUDIT_VAULT_ACTION = 'ai_vault_sync';
const AUDIT_VAULT_ENTITY_ID = 'ai_vault_v1';
const SUPABASE_FETCH_TIMEOUT_MS = 10_000;

/** Optional verified caller context used strictly on the server for RLS-scoped Supabase persistence. */
export interface VaultAuthContext {
  accessToken: string;
  userId: string;
}

interface PublicFlagsPayload {
  askAlmasahaEnabled: boolean;
  showAiBadge: boolean;
  updatedAt: string;
}

// In-memory encrypted vault fallback ONLY for local Node.js dev when neither KV nor Supabase exists.
let memoryVaultJson: string | null = null;
let memoryPublicFlags: PublicFlagsPayload | null = null;

const MAX_DIAGNOSTIC_LOGS = 30;
const DEFAULT_FAILOVER_POLICY: AiFailoverPolicy = {
  autoFailoverEnabled: true,
  preferPrimary: true,
};

function createEmptyVault(): AiVaultState {
  return {
    version: 1,
    activeKeyId: null,
    keys: [],
    askAlmasahaEnabled: true,
    showAiBadge: false,
    failoverPolicy: { ...DEFAULT_FAILOVER_POLICY },
    lastGenerationInfo: null,
    diagnosticLogs: [],
    updatedAt: new Date().toISOString(),
  };
}

function getEncryptionSecret(env: AiRuntimeEnv): string | null {
  const s = (env.AI_KEY_ENCRYPTION_SECRET ?? '').trim();
  return s.length >= 16 ? s : null;
}

function getSupabaseConfig(env: AiRuntimeEnv): {
  url: string;
  anonKey: string;
  serviceRoleKey: string;
} | null {
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '')
    .trim()
    .replace(/\/+$/, '');
  const anonKey = (env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || '').trim();
  const serviceRoleKey = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || !anonKey) return null;
  if (url.includes('YOUR_PROJECT_ID') || anonKey.includes('YOUR_SUPABASE_ANON_KEY')) {
    return null;
  }
  return { url, anonKey, serviceRoleKey };
}

function resolveVaultStorageBackend(
  env: AiRuntimeEnv,
  authCtx?: VaultAuthContext
): AiStorageBackend {
  if (env.AI_CONFIG_KV) return 'cloudflare_kv';
  const sb = getSupabaseConfig(env);
  if (sb && (sb.serviceRoleKey || authCtx?.accessToken)) {
    return 'supabase_vault';
  }
  return 'server_memory';
}

function resolveFlagsStorageBackend(env: AiRuntimeEnv): AiFlagsStorageBackend {
  if (getSupabaseConfig(env)) return 'site_settings';
  if (env.AI_CONFIG_KV) return 'cloudflare_kv';
  return 'server_memory';
}

function normalizeVaultState(parsed: unknown): AiVaultState {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('بنية خزنة إعدادات الذكاء الاصطناعي غير صالحة.');
  }
  const obj = parsed as Partial<AiVaultState>;
  if (!Array.isArray(obj.keys)) {
    throw new Error('قائمة المفاتيح في خزنة الإعدادات تالفة أو غير صالحة.');
  }
  const keys: StoredAiKeyRecord[] = obj.keys.map((raw, idx) => {
    const rec = raw as StoredAiKeyRecord;
    return {
      ...rec,
      enabled: typeof rec.enabled === 'boolean' ? rec.enabled : true,
      priority: typeof rec.priority === 'number' && Number.isFinite(rec.priority) ? rec.priority : idx,
      lastSuccessAt: typeof rec.lastSuccessAt === 'string' ? rec.lastSuccessAt : null,
      lastUsedAt: typeof rec.lastUsedAt === 'string' ? rec.lastUsedAt : null,
    };
  });
  const rawPolicy = obj.failoverPolicy;
  const failoverPolicy: AiFailoverPolicy = {
    autoFailoverEnabled:
      typeof rawPolicy?.autoFailoverEnabled === 'boolean'
        ? rawPolicy.autoFailoverEnabled
        : DEFAULT_FAILOVER_POLICY.autoFailoverEnabled,
    preferPrimary:
      typeof rawPolicy?.preferPrimary === 'boolean'
        ? rawPolicy.preferPrimary
        : DEFAULT_FAILOVER_POLICY.preferPrimary,
  };
  const diagnosticLogs: AiDiagnosticEntry[] = Array.isArray(obj.diagnosticLogs)
    ? obj.diagnosticLogs
        .filter((d): d is AiDiagnosticEntry => Boolean(d && typeof d === 'object' && typeof d.message === 'string'))
        .slice(0, MAX_DIAGNOSTIC_LOGS)
        .map((d) => ({
          ...d,
          message: sanitizeProviderErrorText(d.message),
        }))
    : [];
  const rawLastGen = obj.lastGenerationInfo;
  const lastGenerationInfo: AiLastGenerationInfo | null =
    rawLastGen &&
    typeof rawLastGen === 'object' &&
    typeof rawLastGen.at === 'string' &&
    typeof rawLastGen.provider === 'string'
      ? rawLastGen
      : null;
  return {
    version: 1,
    activeKeyId: typeof obj.activeKeyId === 'string' ? obj.activeKeyId : null,
    keys,
    askAlmasahaEnabled:
      typeof obj.askAlmasahaEnabled === 'boolean' ? obj.askAlmasahaEnabled : true,
    showAiBadge: typeof obj.showAiBadge === 'boolean' ? obj.showAiBadge : false,
    failoverPolicy,
    lastGenerationInfo,
    diagnosticLogs,
    updatedAt: typeof obj.updatedAt === 'string' && obj.updatedAt ? obj.updatedAt : new Date().toISOString(),
  };
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = SUPABASE_FETCH_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/* ============================================================================
 * PUBLIC FLAGS STORAGE (non-secret booleans ONLY)
 * Persisted in existing public.site_settings (key = 'ai_public_status')
 * and mirrored in Cloudflare KV when bound.
 * Never exposes keys or secrets.
 * ============================================================================ */
async function readPublicFlagsFromSiteSettings(
  env: AiRuntimeEnv
): Promise<{ found: boolean; flags: PublicFlagsPayload | null }> {
  const sb = getSupabaseConfig(env);
  if (!sb) return { found: false, flags: null };

  const res = await fetchWithTimeout(
    `${sb.url}/rest/v1/site_settings?key=eq.${encodeURIComponent(
      SITE_SETTINGS_FLAGS_KEY
    )}&select=key,value,updated_at&limit=1`,
    {
      method: 'GET',
      headers: {
        apikey: sb.serviceRoleKey || sb.anonKey,
        Authorization: `Bearer ${sb.serviceRoleKey || sb.anonKey}`,
        Accept: 'application/json',
      },
    }
  );

  if (!res.ok) {
    throw new Error('تعذّر قراءة حالة مساعد اسأل المساحة من قاعدة البيانات.');
  }

  const rows = (await res.json()) as Array<{
    key?: string;
    value?: Record<string, unknown> | null;
    updated_at?: string;
  }>;
  if (!Array.isArray(rows) || rows.length === 0) {
    return { found: false, flags: null };
  }
  const value = rows[0]?.value;
  if (!value || typeof value !== 'object') {
    throw new Error('بيانات حالة مساعد اسأل المساحة غير صالحة في قاعدة البيانات.');
  }

  return {
    found: true,
    flags: {
      askAlmasahaEnabled: value.askAlmasahaEnabled !== false,
      showAiBadge: value.showAiBadge === true,
      updatedAt:
        (typeof value.updatedAt === 'string' && value.updatedAt) ||
        rows[0]?.updated_at ||
        new Date().toISOString(),
    },
  };
}

async function writePublicFlagsToSiteSettings(
  env: AiRuntimeEnv,
  flags: PublicFlagsPayload,
  authCtx?: VaultAuthContext
): Promise<boolean> {
  const sb = getSupabaseConfig(env);
  if (!sb) return false;
  const bearer = sb.serviceRoleKey || authCtx?.accessToken || '';
  if (!bearer) return false;

  const payload = {
    key: SITE_SETTINGS_FLAGS_KEY,
    value: {
      askAlmasahaEnabled: flags.askAlmasahaEnabled,
      showAiBadge: flags.showAiBadge,
      updatedAt: flags.updatedAt,
    },
    ...(authCtx?.userId ? { updated_by: authCtx.userId } : {}),
  };

  const res = await fetchWithTimeout(
    `${sb.url}/rest/v1/site_settings?on_conflict=key`,
    {
      method: 'POST',
      headers: {
        apikey: sb.serviceRoleKey || sb.anonKey,
        Authorization: `Bearer ${bearer}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=representation',
      },
      body: JSON.stringify(payload),
    }
  );

  if (!res.ok) {
    throw new Error('تعذّر حفظ حالة مساعد اسأل المساحة في قاعدة البيانات.');
  }

  // Read-back verification to guarantee the persisted toggle matches what was requested.
  const verify = await readPublicFlagsFromSiteSettings(env);
  if (
    !verify.found ||
    !verify.flags ||
    verify.flags.askAlmasahaEnabled !== flags.askAlmasahaEnabled ||
    verify.flags.showAiBadge !== flags.showAiBadge
  ) {
    throw new Error('فشل التحقق من حفظ حالة مساعد اسأل المساحة بعد الكتابة.');
  }
  return true;
}

async function readPublicFlagsFromKv(env: AiRuntimeEnv): Promise<PublicFlagsPayload | null> {
  if (!env.AI_CONFIG_KV) return null;
  const raw = await env.AI_CONFIG_KV.get(KV_PUBLIC_FLAGS_KEY);
  if (!raw) return null;
  const parsed = JSON.parse(raw) as Partial<PublicFlagsPayload>;
  if (typeof parsed?.askAlmasahaEnabled !== 'boolean') return null;
  return {
    askAlmasahaEnabled: parsed.askAlmasahaEnabled,
    showAiBadge: typeof parsed.showAiBadge === 'boolean' ? parsed.showAiBadge : false,
    updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
  };
}

async function writePublicFlagsToKv(
  env: AiRuntimeEnv,
  flags: PublicFlagsPayload
): Promise<boolean> {
  if (!env.AI_CONFIG_KV) return false;
  const serialized = JSON.stringify(flags);
  await env.AI_CONFIG_KV.put(KV_PUBLIC_FLAGS_KEY, serialized);
  const check = await readPublicFlagsFromKv(env);
  if (
    !check ||
    check.askAlmasahaEnabled !== flags.askAlmasahaEnabled ||
    check.showAiBadge !== flags.showAiBadge
  ) {
    throw new Error('فشل التحقق من حفظ حالة المساعد في Cloudflare KV.');
  }
  return true;
}

/**
 * Authoritative read for public assistant flags.
 * Fails closed (`askAlmasahaEnabled: false`, `statusUnavailable: true`) if reading persistent storage fails.
 */
async function readAuthoritativePublicFlags(
  env: AiRuntimeEnv
): Promise<{ flags: PublicFlagsPayload; statusUnavailable: boolean; hasAnyDurableRecord: boolean }> {
  const sb = getSupabaseConfig(env);
  let dbFlags: PublicFlagsPayload | null = null;
  let dbError = false;
  let kvFlags: PublicFlagsPayload | null = null;
  let kvError = false;

  if (sb) {
    try {
      const res = await readPublicFlagsFromSiteSettings(env);
      if (res.found && res.flags) {
        dbFlags = res.flags;
      }
    } catch {
      dbError = true;
    }
  }

  if (env.AI_CONFIG_KV) {
    try {
      kvFlags = await readPublicFlagsFromKv(env);
      if (!kvFlags) {
        // Legacy fallback: read flags stored inside the KV vault JSON if standalone key doesn't exist yet
        const rawVault = await env.AI_CONFIG_KV.get(KV_VAULT_KEY);
        if (rawVault) {
          const parsed = JSON.parse(rawVault) as Partial<AiVaultState>;
          if (typeof parsed?.askAlmasahaEnabled === 'boolean') {
            kvFlags = {
              askAlmasahaEnabled: parsed.askAlmasahaEnabled,
              showAiBadge: typeof parsed.showAiBadge === 'boolean' ? parsed.showAiBadge : false,
              updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
            };
          }
        }
      }
    } catch {
      kvError = true;
    }
  }

  // If BOTH durable sources exist, prefer the most recently updated snapshot;
  // if timestamps tie, fail closed when either says disabled.
  if (dbFlags && kvFlags) {
    const dbTs = Date.parse(dbFlags.updatedAt) || 0;
    const kvTs = Date.parse(kvFlags.updatedAt) || 0;
    if (dbTs > kvTs) return { flags: dbFlags, statusUnavailable: false, hasAnyDurableRecord: true };
    if (kvTs > dbTs) return { flags: kvFlags, statusUnavailable: false, hasAnyDurableRecord: true };
    return {
      flags: {
        askAlmasahaEnabled: dbFlags.askAlmasahaEnabled && kvFlags.askAlmasahaEnabled,
        showAiBadge: dbFlags.showAiBadge && kvFlags.showAiBadge,
        updatedAt: dbFlags.updatedAt || kvFlags.updatedAt,
      },
      statusUnavailable: false,
      hasAnyDurableRecord: true,
    };
  }

  if (dbFlags) {
    if (kvError && dbFlags.askAlmasahaEnabled) {
      return {
        flags: { ...dbFlags, askAlmasahaEnabled: false },
        statusUnavailable: true,
        hasAnyDurableRecord: true,
      };
    }
    return { flags: dbFlags, statusUnavailable: false, hasAnyDurableRecord: true };
  }
  if (kvFlags) {
    if (dbError && kvFlags.askAlmasahaEnabled) {
      return {
        flags: { ...kvFlags, askAlmasahaEnabled: false },
        statusUnavailable: true,
        hasAnyDurableRecord: true,
      };
    }
    return { flags: kvFlags, statusUnavailable: false, hasAnyDurableRecord: true };
  }

  // If a durable backend is configured and reading it failed, FAIL CLOSED so disable state cannot be bypassed.
  if (dbError || kvError) {
    return {
      flags: {
        askAlmasahaEnabled: false,
        showAiBadge: false,
        updatedAt: new Date().toISOString(),
      },
      statusUnavailable: true,
      hasAnyDurableRecord: false,
    };
  }

  // Local dev memory fallback when no durable backend is configured
  if (memoryPublicFlags) {
    return { flags: memoryPublicFlags, statusUnavailable: false, hasAnyDurableRecord: false };
  }

  return {
    flags: {
      askAlmasahaEnabled: true,
      showAiBadge: false,
      updatedAt: new Date().toISOString(),
    },
    statusUnavailable: false,
    hasAnyDurableRecord: false,
  };
}

/* ============================================================================
 * ENCRYPTED VAULT STORAGE (keys, models, activeKeyId)
 * Tier 1: Cloudflare KV (AI_CONFIG_KV)
 * Tier 2: Existing private Supabase table public.audit_logs (admin-only RLS)
 *         storing ONLY AES-256-GCM encrypted key payloads (never raw keys).
 * Tier 3: Server memory fallback (local dev only when neither KV nor Supabase exists).
 * ============================================================================ */
async function readVaultFromSupabase(
  env: AiRuntimeEnv,
  authCtx?: VaultAuthContext
): Promise<{ found: boolean; vault: AiVaultState | null }> {
  const sb = getSupabaseConfig(env);
  if (!sb) return { found: false, vault: null };
  const bearer = sb.serviceRoleKey || authCtx?.accessToken || '';
  if (!bearer) return { found: false, vault: null };

  const res = await fetchWithTimeout(
    `${sb.url}/rest/v1/audit_logs?entity_type=eq.${encodeURIComponent(
      AUDIT_VAULT_ENTITY_TYPE
    )}&entity_id=eq.${encodeURIComponent(
      AUDIT_VAULT_ENTITY_ID
    )}&select=id,details,created_at&order=created_at.desc&limit=1`,
    {
      method: 'GET',
      headers: {
        apikey: sb.serviceRoleKey || sb.anonKey,
        Authorization: `Bearer ${bearer}`,
        Accept: 'application/json',
      },
    }
  );

  if (!res.ok) {
    throw new Error('تعذّر قراءة خزنة مفاتيح الذكاء الاصطناعي من قاعدة البيانات.');
  }

  const rows = (await res.json()) as Array<{
    id?: string;
    details?: { vault?: unknown } | null;
    created_at?: string;
  }>;
  if (!Array.isArray(rows) || rows.length === 0) {
    return { found: false, vault: null };
  }

  const rawVault = rows[0]?.details?.vault;
  if (!rawVault) {
    throw new Error('سجل خزنة مفاتيح الذكاء الاصطناعي في قاعدة البيانات غير مكتمل.');
  }

  return {
    found: true,
    vault: normalizeVaultState(rawVault),
  };
}

async function writeVaultToSupabase(
  env: AiRuntimeEnv,
  vault: AiVaultState,
  authCtx?: VaultAuthContext
): Promise<void> {
  const sb = getSupabaseConfig(env);
  if (!sb) {
    throw new Error('إعدادات Supabase غير متوفرة لحفظ المفاتيح.');
  }
  const bearer = sb.serviceRoleKey || authCtx?.accessToken || '';
  if (!bearer) {
    throw new Error('يتطلب حفظ المفاتيح جلسة المؤسس الأعلى أو مفتاح خدمة الخادم.');
  }

  const res = await fetchWithTimeout(`${sb.url}/rest/v1/audit_logs`, {
    method: 'POST',
    headers: {
      apikey: sb.serviceRoleKey || sb.anonKey,
      Authorization: `Bearer ${bearer}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
    },
    body: JSON.stringify({
      actor_id: authCtx?.userId ?? null,
      action: AUDIT_VAULT_ACTION,
      entity_type: AUDIT_VAULT_ENTITY_TYPE,
      entity_id: AUDIT_VAULT_ENTITY_ID,
      details: {
        schema: 1,
        vault,
      },
    }),
  });

  if (!res.ok) {
    throw new Error('تعذّر حفظ خزنة المفاتيح المشفّرة في قاعدة البيانات.');
  }

  // Read-back verification so success is never reported unless actually stored.
  const verify = await readVaultFromSupabase(env, authCtx);
  if (
    !verify.found ||
    !verify.vault ||
    verify.vault.updatedAt !== vault.updatedAt ||
    verify.vault.keys.length !== vault.keys.length
  ) {
    throw new Error('فشل التحقق من حفظ المفاتيح في قاعدة البيانات بعد الكتابة.');
  }
}

/**
 * Reads vault strictly: throws on I/O, network, or corruption errors
 * so a transient failure NEVER returns an empty vault and risks wiping saved keys.
 */
async function readVault(env: AiRuntimeEnv, authCtx?: VaultAuthContext): Promise<AiVaultState> {
  const backend = resolveVaultStorageBackend(env, authCtx);

  let vault: AiVaultState | null = null;
  if (backend === 'cloudflare_kv' && env.AI_CONFIG_KV) {
    const raw = await env.AI_CONFIG_KV.get(KV_VAULT_KEY);
    if (raw) {
      vault = normalizeVaultState(JSON.parse(raw));
    }
  } else if (backend === 'supabase_vault') {
    const res = await readVaultFromSupabase(env, authCtx);
    if (res.found && res.vault) {
      vault = res.vault;
    }
  } else if (memoryVaultJson) {
    vault = normalizeVaultState(JSON.parse(memoryVaultJson));
  }

  const base = vault ?? createEmptyVault();

  // Merge authoritative public flags so public status is never lost on vault fallback
  const flagsRes = await readAuthoritativePublicFlags(env);
  if (!flagsRes.statusUnavailable && flagsRes.hasAnyDurableRecord) {
    base.askAlmasahaEnabled = flagsRes.flags.askAlmasahaEnabled;
    base.showAiBadge = flagsRes.flags.showAiBadge;
  } else if (flagsRes.statusUnavailable) {
    base.askAlmasahaEnabled = false;
  } else if (memoryPublicFlags) {
    base.askAlmasahaEnabled = memoryPublicFlags.askAlmasahaEnabled;
    base.showAiBadge = memoryPublicFlags.showAiBadge;
  }

  return base;
}

async function writeVault(
  env: AiRuntimeEnv,
  vault: AiVaultState,
  authCtx?: VaultAuthContext
): Promise<void> {
  vault.updatedAt = new Date().toISOString();
  const serialized = JSON.stringify(vault);
  const backend = resolveVaultStorageBackend(env, authCtx);

  if (backend === 'cloudflare_kv' && env.AI_CONFIG_KV) {
    await env.AI_CONFIG_KV.put(KV_VAULT_KEY, serialized);
    const readbackRaw = await env.AI_CONFIG_KV.get(KV_VAULT_KEY);
    if (!readbackRaw) {
      throw new Error('فشل التحقق من حفظ خزنة المفاتيح في Cloudflare KV.');
    }
    const readback = normalizeVaultState(JSON.parse(readbackRaw));
    if (readback.updatedAt !== vault.updatedAt || readback.keys.length !== vault.keys.length) {
      throw new Error('عدم تطابق البيانات المحفوظة عند التحقق في Cloudflare KV.');
    }
    return;
  }

  if (backend === 'supabase_vault') {
    await writeVaultToSupabase(env, vault, authCtx);
    return;
  }

  memoryVaultJson = serialized;
}

function sortKeysByPriority(keys: StoredAiKeyRecord[]): StoredAiKeyRecord[] {
  return [...keys].sort((a, b) => {
    const pa = typeof a.priority === 'number' && Number.isFinite(a.priority) ? a.priority : 9999;
    const pb = typeof b.priority === 'number' && Number.isFinite(b.priority) ? b.priority : 9999;
    if (pa !== pb) return pa - pb;
    return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
  });
}

function toPublicKey(
  record: StoredAiKeyRecord,
  activeKeyId: string | null,
  fallbackIndex = 0
): PublicAiKeyMetadata {
  const isEnabled = record.enabled !== false;
  return {
    id: record.id,
    label: record.label,
    provider: record.provider,
    model: record.model,
    enabled: isEnabled,
    priority:
      typeof record.priority === 'number' && Number.isFinite(record.priority)
        ? record.priority
        : fallbackIndex,
    maskedKey: record.maskedKey,
    maskedAccountId: record.maskedAccountId ?? null,
    hasAccountId: Boolean(record.encryptedAccountId),
    quarantinedUntil: record.quarantinedUntil ?? null,
    cooldownUntil: record.cooldownUntil ?? null,
    importSource: record.importSource ?? 'single',
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    lastTestedAt: record.lastTestedAt,
    lastSuccessAt: record.lastSuccessAt ?? (record.lastStatus === 'ok' ? record.lastTestedAt : null),
    lastUsedAt: record.lastUsedAt ?? null,
    lastStatus: record.lastStatus,
    lastErrorCode: record.lastErrorCode ?? null,
    lastError: record.lastError,
    isActive: isEnabled && record.id === activeKeyId,
  };
}

function getEnvFallbacks(env: AiRuntimeEnv): EnvFallbackStatus[] {
  const cf = getCloudflareAiConfig(env);
  return [
    {
      provider: 'gemini',
      model: getDefaultModel('gemini'),
      envVar: 'GEMINI_API_KEY',
      configured: Boolean((env.GEMINI_API_KEY ?? '').trim()),
    },
    {
      provider: 'cloudflare',
      model: getDefaultModel('cloudflare'),
      envVar: 'CLOUDFLARE_ACCOUNT_ID + CLOUDFLARE_API_TOKEN',
      configured: cf.configured,
    },
  ];
}

function buildProviderStates(
  visibleKeys: StoredAiKeyRecord[],
  activeRecord: StoredAiKeyRecord | null,
  envFallbacks: EnvFallbackStatus[]
): AiProviderStateSummary[] {
  return AI_PROVIDER_CATALOG.map((catalog) => {
    const providerKeys = visibleKeys.filter((k) => k.provider === catalog.id);
    const enabledKeys = providerKeys.filter((k) => k.enabled !== false);
    const hasActive = Boolean(activeRecord && activeRecord.provider === catalog.id);
    const envConfigured = envFallbacks.some((f) => f.provider === catalog.id && f.configured);
    return {
      provider: catalog.id,
      label: catalog.label,
      keysCount: providerKeys.length,
      enabledCount: enabledKeys.length,
      hasActiveKey: hasActive,
      activeModel: hasActive
        ? activeRecord!.model
        : enabledKeys[0]?.model ?? (envConfigured ? getDefaultModel(catalog.id) : null),
      envConfigured,
    };
  });
}

function requireDurableEncryptionSecret(env: AiRuntimeEnv, backend: AiStorageBackend): string | null {
  const secret = getEncryptionSecret(env);
  if ((backend === 'cloudflare_kv' || backend === 'supabase_vault') && !secret) {
    throw new Error(
      'لحفظ المفاتيح بشكل دائم وآمن ومشفّر، يرجى إضافة المتغير AI_KEY_ENCRYPTION_SECRET (16 حرفاً على الأقل) في إعدادات بيئة الخادم (Cloudflare Pages / .env) أولاً.'
    );
  }
  return secret;
}

export async function getPublicAiConfig(
  env: AiRuntimeEnv,
  authCtx?: VaultAuthContext
): Promise<AiConfigResponse> {
  const vault = await readVault(env, authCtx);
  const envFallbacks = getEnvFallbacks(env);
  const storageBackend = resolveVaultStorageBackend(env, authCtx);
  const flagsStorageBackend = resolveFlagsStorageBackend(env);
  const hasSecret = Boolean(getEncryptionSecret(env));
  const sb = getSupabaseConfig(env);
  const persistent = storageBackend !== 'server_memory' && hasSecret;
  const flagsPersistent = flagsStorageBackend !== 'server_memory';
  const anonAskVaultReady =
    Boolean(env.AI_CONFIG_KV) ||
    Boolean(storageBackend === 'supabase_vault' && sb?.serviceRoleKey) ||
    envFallbacks.some((f) => f.configured);

  const warnings: string[] = [];

  if (storageBackend === 'cloudflare_kv' && !hasSecret) {
    warnings.push(
      'يُوصى بإضافة السر AI_KEY_ENCRYPTION_SECRET (16 حرفاً على الأقل) في إعدادات Cloudflare Pages لتشفير المفاتيح المخزنة في KV بصورة دائمة وثابتة.'
    );
  }
  if (storageBackend === 'supabase_vault' && !hasSecret) {
    warnings.push(
      'يتطلب الحفظ الدائم المشفّر في خزنة Supabase إضافة السر AI_KEY_ENCRYPTION_SECRET (16 حرفاً على الأقل) في متغيرات بيئة الخادم. لن تُحفظ مفاتيح جديدة قبل ضبطه.'
    );
  }
  if (storageBackend === 'supabase_vault' && !sb?.serviceRoleKey && !envFallbacks.some((f) => f.configured)) {
    warnings.push(
      'تُحفظ المفاتيح بشكل دائم ومشفّر في Supabase لحساب المؤسس والمحرر الذكي. لتمكين مساعد «اسأل المساحة» للزوار من استخدام المفتاح المحفوظ، اربط Cloudflare KV باسم AI_CONFIG_KV أو أضف SUPABASE_SERVICE_ROLE_KEY في أسرار الخادم.'
    );
  }
  if (storageBackend === 'server_memory') {
    warnings.push(
      'تُحفظ المفاتيح حالياً في ذاكرة الخادم المؤقتة المشفّرة (ستفقد بعد إعادة التشغيل). لحفظ دائم، اربط Supabase أو Cloudflare KV باسم AI_CONFIG_KV مع السر AI_KEY_ENCRYPTION_SECRET.'
    );
  }

  const cfCfg = getCloudflareAiConfig(env);
  const routing = await readAiRoutingPrefs(env).catch(() => null);

  const hasGeminiVaultKey = vault.keys.some((k) => k.provider === 'gemini');
  const hasGeminiEnvKey = envFallbacks.some((f) => f.provider === 'gemini' && f.configured);
  const hasCloudflareVaultKey = vault.keys.some(
    (k) => k.provider === 'cloudflare' && k.enabled !== false && Boolean(k.encryptedAccountId)
  );
  if (!hasGeminiVaultKey && !hasGeminiEnvKey && !cfCfg.configured && !hasCloudflareVaultKey) {
    warnings.push(
      'مفتاح Google Gemini وبيانات Cloudflare Workers AI غير مضبوطة حالياً. أضف مفتاح Gemini أو إعداد Cloudflare Workers AI من داخل لوحة الإدارة.'
    );
  } else if (!hasGeminiVaultKey && !hasGeminiEnvKey) {
    warnings.push(
      'مفتاح Google Gemini غير مضبوط حالياً. يعمل Cloudflare Workers AI حالياً؛ أضف مفتاح Gemini للتبديل التلقائي والنسخ الاحتياطي.'
    );
  }
  if (!cfCfg.configured && !hasCloudflareVaultKey && cfCfg.warningAr) {
    warnings.push(cfCfg.warningAr);
  }

  const visibleKeys = sortKeysByPriority(vault.keys.filter((k) => isValidProvider(k.provider)));
  const activeRecord =
    visibleKeys.find((k) => k.id === vault.activeKeyId && k.enabled !== false) ?? null;

  let activeSource: 'vault' | 'env' | 'none' = 'none';
  let activeProvider: AiProviderId | null = null;
  let activeModel: string | null = null;

  if (activeRecord) {
    activeSource = 'vault';
    activeProvider = activeRecord.provider;
    activeModel = activeRecord.model;
    try {
      await decryptApiKey(activeRecord.encryptedKey, getEncryptionSecret(env));
    } catch {
      warnings.push(
        `تعذّر فك تشفير المفتاح النشط «${activeRecord.label}» (قد يكون تم تغيير السر AI_KEY_ENCRYPTION_SECRET). أعد إدخال المفتاح من زر التعديل دون حذفه أو تحقق من قيمة السر.`
      );
    }
  } else {
    const firstEnv = envFallbacks.find((f) => f.configured);
    if (firstEnv) {
      activeSource = 'env';
      activeProvider = firstEnv.provider;
      activeModel = firstEnv.model;
    }
  }

  const providerStates = buildProviderStates(visibleKeys, activeRecord, envFallbacks);
  const failoverPolicy: AiFailoverPolicy = vault.failoverPolicy ?? { ...DEFAULT_FAILOVER_POLICY };

  return {
    storageBackend,
    persistent,
    flagsStorageBackend,
    flagsPersistent,
    anonAskVaultReady,
    encryptionReady: storageBackend === 'server_memory' || hasSecret,
    encryptionSecretConfigured: hasSecret,
    activeKeyId: activeRecord ? activeRecord.id : null,
    activeSource,
    activeProvider,
    activeModel,
    askAlmasahaEnabled: vault.askAlmasahaEnabled,
    showAiBadge: vault.showAiBadge,
    failoverPolicy,
    lastGenerationInfo: vault.lastGenerationInfo ?? null,
    diagnosticLogs: (vault.diagnosticLogs ?? []).slice(0, MAX_DIAGNOSTIC_LOGS),
    keys: visibleKeys.map((k, idx) => toPublicKey(k, activeRecord?.id ?? null, idx)),
    providerStates,
    envFallbacks,
    providers: AI_PROVIDER_CATALOG,
    warnings,
    cloudflareStatus: {
      configured: cfCfg.configured,
      missingVars: cfCfg.missingVars,
      defaultTextModel: routing?.cloudflareTextModel || getDefaultModel('cloudflare'),
      defaultImageModel: CLOUDFLARE_DEFAULT_IMAGE_MODEL,
      warningAr: cfCfg.warningAr,
    },
    routing: routing ?? undefined,
  };
}

export async function getPublicAiStatus(env: AiRuntimeEnv): Promise<PublicAiStatusResponse> {
  const res = await readAuthoritativePublicFlags(env);
  if (res.statusUnavailable) {
    return {
      askAlmasahaEnabled: false,
      showAiBadge: res.flags.showAiBadge,
      statusUnavailable: true,
    };
  }
  return {
    askAlmasahaEnabled: res.flags.askAlmasahaEnabled,
    showAiBadge: res.flags.showAiBadge,
  };
}

export async function updatePublicAiFlags(
  env: AiRuntimeEnv,
  flags: { askAlmasahaEnabled?: boolean; showAiBadge?: boolean },
  authCtx?: VaultAuthContext
): Promise<AiConfigResponse> {
  const currentFlags = await readAuthoritativePublicFlags(env);
  const nextFlags: PublicFlagsPayload = {
    askAlmasahaEnabled:
      typeof flags.askAlmasahaEnabled === 'boolean'
        ? flags.askAlmasahaEnabled
        : currentFlags.statusUnavailable
        ? false
        : currentFlags.flags.askAlmasahaEnabled,
    showAiBadge:
      typeof flags.showAiBadge === 'boolean'
        ? flags.showAiBadge
        : currentFlags.flags.showAiBadge,
    updatedAt: new Date().toISOString(),
  };

  let persistedAnywhere = false;
  if (getSupabaseConfig(env)) {
    const wrote = await writePublicFlagsToSiteSettings(env, nextFlags, authCtx);
    if (wrote) persistedAnywhere = true;
  }
  if (env.AI_CONFIG_KV) {
    const wrote = await writePublicFlagsToKv(env, nextFlags);
    if (wrote) persistedAnywhere = true;
  }
  if (!persistedAnywhere) {
    memoryPublicFlags = nextFlags;
  } else {
    memoryPublicFlags = null;
  }

  // Also keep the vault copy in sync if durable vault exists (and never fail/wipe keys on error)
  try {
    const backend = resolveVaultStorageBackend(env, authCtx);
    if (backend === 'cloudflare_kv' && env.AI_CONFIG_KV) {
      const raw = await env.AI_CONFIG_KV.get(KV_VAULT_KEY);
      if (raw) {
        const parsed = normalizeVaultState(JSON.parse(raw));
        parsed.askAlmasahaEnabled = nextFlags.askAlmasahaEnabled;
        parsed.showAiBadge = nextFlags.showAiBadge;
        await writeVault(env, parsed, authCtx);
      }
    } else if (backend === 'server_memory' && memoryVaultJson) {
      const parsed = normalizeVaultState(JSON.parse(memoryVaultJson));
      parsed.askAlmasahaEnabled = nextFlags.askAlmasahaEnabled;
      parsed.showAiBadge = nextFlags.showAiBadge;
      await writeVault(env, parsed, authCtx);
    }
  } catch {
    // Public flags are already verified & persisted in site_settings/KV_PUBLIC_FLAGS_KEY.
  }

  return getPublicAiConfig(env, authCtx);
}

/**
 * Returns the ordered failover chain of all enabled decrypted credentials:
 *   1. Primary active key (when preferPrimary !== false)
 *   2. Remaining enabled non-quarantined vault keys sorted by priority ascending
 *   3. Configured server env fallbacks ONLY when the founder has NOT configured vault entries for that provider
 */
export type AiRoutingTaskKey = 'article' | 'news' | 'poem' | 'edit_text' | 'proofread' | 'ask' | 'search' | 'text';

export async function resolveCredentialChain(
  env: AiRuntimeEnv,
  authCtx?: VaultAuthContext,
  opts?: { taskKey?: AiRoutingTaskKey }
): Promise<{ chain: ResolvedActiveCredential[]; policy: AiFailoverPolicy; decryptionFailures: Array<{ keyId: string; label: string; provider: AiProviderId; model: string }> }> {
  let vault: AiVaultState | null = null;
  try {
    vault = await readVault(env, authCtx);
  } catch {
    vault = null;
  }

  const secret = getEncryptionSecret(env);
  const policy: AiFailoverPolicy = vault?.failoverPolicy ?? { ...DEFAULT_FAILOVER_POLICY };
  const chain: ResolvedActiveCredential[] = [];
  const seenFingerprints = new Set<string>();
  const decryptionFailures: Array<{ keyId: string; label: string; provider: AiProviderId; model: string }> = [];
  const nowMs = Date.now();
  const hasVaultGeminiRecords = Boolean(vault?.keys.some((k) => k.provider === 'gemini'));
  const hasVaultCloudflareRecords = Boolean(vault?.keys.some((k) => k.provider === 'cloudflare'));

  if (vault && vault.keys.length > 0) {
    const enabledKeys = sortKeysByPriority(
      vault.keys.filter((k) => {
        if (!isValidProvider(k.provider) || k.enabled === false) return false;
        if (k.quarantinedUntil) {
          const qMs = Date.parse(k.quarantinedUntil);
          if (Number.isFinite(qMs) && qMs > nowMs) return false;
        }
        return true;
      })
    );

    let ordered = enabledKeys;
    if (policy.preferPrimary !== false && vault.activeKeyId) {
      const primaryIdx = enabledKeys.findIndex((k) => k.id === vault!.activeKeyId);
      if (primaryIdx > 0) {
        const [primary] = enabledKeys.splice(primaryIdx, 1);
        ordered = [primary, ...enabledKeys];
      }
    }

    for (const record of ordered) {
      try {
        const plainKey = (await decryptApiKey(record.encryptedKey, secret)).trim();
        if (!plainKey) continue;
        let cloudflareAccountId: string | undefined;
        if (record.provider === 'cloudflare') {
          if (record.encryptedAccountId) {
            cloudflareAccountId = (await decryptApiKey(record.encryptedAccountId, secret)).trim();
          } else if (env.CLOUDFLARE_ACCOUNT_ID) {
            cloudflareAccountId = env.CLOUDFLARE_ACCOUNT_ID.trim();
          }
          if (!cloudflareAccountId) continue;
        }
        const fp = record.keyFingerprint || (await fingerprintApiKey(plainKey));
        const dedupKey = `${record.provider}:${fp}:${cloudflareAccountId ?? ''}`;
        if (seenFingerprints.has(dedupKey)) continue;
        seenFingerprints.add(dedupKey);
        chain.push({
          source: 'vault',
          keyId: record.id,
          label: record.label,
          provider: record.provider,
          model: record.model,
          apiKey: plainKey,
          ...(cloudflareAccountId ? { cloudflareAccountId } : {}),
        });
      } catch {
        decryptionFailures.push({
          keyId: record.id,
          label: record.label,
          provider: record.provider,
          model: record.model,
        });
      }
    }
  }

  const cfCfg = getCloudflareAiConfig(env);
  const routing = await readAiRoutingPrefs(env).catch(() => null);
  const cfTextModel = routing?.cloudflareTextModel || getDefaultModel('cloudflare');

  // Respect vault settings: do NOT silently bypass explicit disabled vault entries with env secrets.
  const envMap: Array<{
    provider: AiProviderId;
    key: string;
    label: string;
    model?: string;
    cloudflareAccountId?: string;
  }> = [
    ...(!hasVaultGeminiRecords && (env.GEMINI_API_KEY ?? '').trim()
      ? [
          {
            provider: 'gemini' as AiProviderId,
            key: (env.GEMINI_API_KEY ?? '').trim(),
            label: 'مفتاح الخادم الأساسي (Gemini)',
          },
        ]
      : []),
    ...(!hasVaultCloudflareRecords && cfCfg.configured
      ? [
          {
            provider: 'cloudflare' as AiProviderId,
            key: cfCfg.apiToken,
            label: 'Cloudflare Workers AI (متغيرات الخادم)',
            model: cfTextModel,
            cloudflareAccountId: cfCfg.accountId,
          },
        ]
      : []),
  ];

  for (const item of envMap) {
    if (!item.key) continue;
    const fp = await fingerprintApiKey(item.key);
    const dedupKey = `${item.provider}:${fp}:${item.cloudflareAccountId ?? ''}`;
    if (seenFingerprints.has(dedupKey)) continue;
    seenFingerprints.add(dedupKey);
    chain.push({
      source: 'env',
      keyId: null,
      label: item.label,
      provider: item.provider,
      model: item.model || getDefaultModel(item.provider),
      apiKey: item.key,
      ...(item.cloudflareAccountId ? { cloudflareAccountId: item.cloudflareAccountId } : {}),
    });
  }

  // Respect task-level route first, then unified global text/default provider
  const taskRoute = opts?.taskKey ? routing?.taskRoutes?.[opts.taskKey] : undefined;
  const preferredText: AiProviderId | null =
    taskRoute?.provider && taskRoute.provider !== 'auto'
      ? taskRoute.provider
      : routing?.textProvider === 'cloudflare'
      ? 'cloudflare'
      : routing?.textProvider === 'gemini'
      ? 'gemini'
      : routing?.defaultProvider === 'cloudflare'
      ? 'cloudflare'
      : null;

  const taskModelOverride =
    taskRoute?.model && preferredText && isAllowedModelForProvider(preferredText, taskRoute.model)
      ? taskRoute.model.trim()
      : null;

  let finalChain = chain;
  if (preferredText) {
    const preferredItems = chain
      .filter((c) => c.provider === preferredText)
      .map((c) => (taskModelOverride ? { ...c, model: taskModelOverride } : c));
    const restItems = chain.filter((c) => c.provider !== preferredText);
    if (preferredItems.length > 0) {
      finalChain =
        routing?.autoFallback === false ? preferredItems : [...preferredItems, ...restItems];
    }
  } else if (routing?.autoFallback === false && chain.length > 1) {
    finalChain = [chain[0]];
  }

  return { chain: finalChain, policy, decryptionFailures };
}

export async function resolveActiveCredential(
  env: AiRuntimeEnv,
  authCtx?: VaultAuthContext
): Promise<ResolvedActiveCredential | null> {
  const { chain } = await resolveCredentialChain(env, authCtx);
  return chain[0] ?? null;
}

export async function resolveCredentialById(
  env: AiRuntimeEnv,
  keyId: string,
  authCtx?: VaultAuthContext
): Promise<ResolvedActiveCredential | null> {
  const vault = await readVault(env, authCtx);
  const record = vault.keys.find((k) => k.id === keyId && isValidProvider(k.provider));
  if (!record) return null;
  const plainKey = await decryptApiKey(record.encryptedKey, getEncryptionSecret(env));
  let cloudflareAccountId: string | undefined;
  if (record.provider === 'cloudflare') {
    if (record.encryptedAccountId) {
      cloudflareAccountId = (await decryptApiKey(record.encryptedAccountId, getEncryptionSecret(env))).trim();
    } else if (env.CLOUDFLARE_ACCOUNT_ID) {
      cloudflareAccountId = env.CLOUDFLARE_ACCOUNT_ID.trim();
    }
  }
  return {
    source: 'vault',
    keyId: record.id,
    label: record.label,
    provider: record.provider,
    model: record.model,
    apiKey: plainKey.trim(),
    ...(cloudflareAccountId ? { cloudflareAccountId } : {}),
  };
}

async function findDuplicateKeyRecord(
  keys: StoredAiKeyRecord[],
  candidateFingerprint: string,
  plainKey: string,
  secret: string | null
): Promise<StoredAiKeyRecord | null> {
  for (const record of keys) {
    if (record.keyFingerprint) {
      if (record.keyFingerprint === candidateFingerprint) {
        return record;
      }
      continue;
    }
    try {
      const existingPlain = await decryptApiKey(record.encryptedKey, secret);
      if (existingPlain.trim() === plainKey) {
        return record;
      }
    } catch {
      // Ignore records encrypted with a different/rotated secret
    }
  }
  return null;
}

function maskAccountId(raw: string): string {
  const clean = raw.trim();
  if (clean.length <= 8) return '****';
  return `${clean.slice(0, 4)}…${clean.slice(-4)}`;
}

export function isValidGeminiKeyFormat(raw: string): boolean {
  const clean = raw.trim();
  if (clean.length < 20 || clean.length > 256) return false;
  if (/\s/.test(clean)) return false;
  // Standard Google AI Studio / Cloud API keys start with AIza, or accept well-formed opaque tokens without spaces
  if (/^AIza[0-9A-Za-z_-]{20,}$/.test(clean)) return true;
  return /^[A-Za-z0-9._-]{28,256}$/.test(clean);
}

export function parseBulkGeminiKeys(rawText: string): string[] {
  return String(rawText || '')
    .split(/[\r\n,;]+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

export async function addKeyToVault(
  env: AiRuntimeEnv,
  input: {
    label: string;
    provider: unknown;
    model?: string;
    apiKey: string;
    cloudflareAccountId?: string;
    setActive?: boolean;
    enabled?: boolean;
    importSource?: 'single' | 'bulk';
  },
  authCtx?: VaultAuthContext
): Promise<AiConfigResponse> {
  if (!isValidProvider(input.provider)) {
    throw new Error('مزود الذكاء الاصطناعي غير صالح. المزودان المعتمدان هما Google Gemini وCloudflare Workers AI فقط.');
  }
  const cleanKey = (input.apiKey ?? '').trim();
  if (cleanKey.length < 10 || cleanKey.length > 512) {
    throw new Error('مفتاح API غير صالح أو قصير جداً.');
  }
  const cleanAccountId = (input.cloudflareAccountId ?? '').trim();
  if (input.provider === 'cloudflare' && cleanAccountId && !/^[a-f0-9]{16,64}$/i.test(cleanAccountId)) {
    throw new Error('معرّف حساب Cloudflare Account ID غير صالح (يجب أن يكون سلسلة سداسية عشوائية من 16 إلى 64 محرفاً).');
  }
  const cleanLabel = (input.label ?? '').trim().slice(0, 80) || (input.provider === 'gemini' ? 'Gemini Key' : 'Cloudflare AI Account');
  const model = (input.model ?? '').trim() || getDefaultModel(input.provider);
  if (!isAllowedModelForProvider(input.provider, model)) {
    throw new Error('اسم النموذج المختار غير صالح أو غير مدعوم.');
  }

  const backend = resolveVaultStorageBackend(env, authCtx);
  const secret = requireDurableEncryptionSecret(env, backend);

  const vault = await readVault(env, authCtx);
  if (vault.keys.length >= 40) {
    throw new Error(
      'تم الوصول إلى الحد الأقصى للمفاتيح المحفوظة (40 مفتاحاً). احذف مفتاحاً غير مستخدم أولاً.'
    );
  }

  const keyFingerprint = await fingerprintApiKey(cleanKey);
  const duplicate = await findDuplicateKeyRecord(vault.keys, keyFingerprint, cleanKey, secret);
  if (duplicate) {
    throw new Error(
      `هذا المفتاح محفوظ مسبقاً باسم «${duplicate.label}». يمكنك تفعيله أو تعديله مباشرة من القائمة أدناه.`
    );
  }

  const encryptedKey = await encryptApiKey(cleanKey, secret);
  const encryptedAccountId =
    input.provider === 'cloudflare' && cleanAccountId
      ? await encryptApiKey(cleanAccountId, secret)
      : undefined;
  const now = new Date().toISOString();
  const isEnabled = input.enabled !== false;
  const maxPriority = vault.keys.reduce(
    (max, k) => (typeof k.priority === 'number' && k.priority > max ? k.priority : max),
    -1
  );
  const newRecord: StoredAiKeyRecord = {
    id: generateKeyId(),
    label: cleanLabel,
    provider: input.provider,
    model,
    enabled: isEnabled,
    priority: maxPriority + 1,
    maskedKey: maskApiKey(cleanKey),
    encryptedKey,
    ...(encryptedAccountId ? { encryptedAccountId, maskedAccountId: maskAccountId(cleanAccountId) } : {}),
    keyFingerprint,
    importSource: input.importSource ?? 'single',
    createdAt: now,
    updatedAt: now,
    lastTestedAt: null,
    lastSuccessAt: null,
    lastUsedAt: null,
    lastStatus: 'untested',
    lastError: null,
    quarantinedUntil: null,
    cooldownUntil: null,
  };

  vault.keys.push(newRecord);
  if (isEnabled && (input.setActive || !vault.activeKeyId)) {
    vault.activeKeyId = newRecord.id;
  }

  await writeVault(env, vault, authCtx);
  return getPublicAiConfig(env, authCtx);
}

/**
 * Bulk import for Google Gemini keys ONLY.
 * Parses newline/comma-separated keys, trims whitespace, deduplicates against vault + batch,
 * validates format, optionally runs orderly sequential tests (never flooding concurrent requests),
 * auto-labels as "Gemini Key 1", "Gemini Key 2", ..., and saves each valid key independently.
 */
export async function bulkImportGeminiKeysToVault(
  env: AiRuntimeEnv,
  input: {
    rawKeys: string;
    model?: string;
    testKeys?: boolean;
    labelPrefix?: string;
  },
  opts: {
    authCtx?: VaultAuthContext;
    testFn?: (apiKey: string, model: string) => Promise<{ ok: boolean; error?: string | null; status?: 'ok' | 'error' | 'quota_exceeded'; errorCode?: AiErrorCode | null }>;
  } = {}
): Promise<BulkGeminiImportResponse> {
  const tokens = parseBulkGeminiKeys(input.rawKeys);
  const model = (input.model ?? '').trim() || getDefaultModel('gemini');
  if (!isAllowedModelForProvider('gemini', model)) {
    throw new Error('اسم نموذج Google Gemini غير صالح أو غير مدعوم.');
  }

  const backend = resolveVaultStorageBackend(env, opts.authCtx);
  const secret = requireDurableEncryptionSecret(env, backend);
  const vault = await readVault(env, opts.authCtx);

  const labelPrefix = (input.labelPrefix ?? '').trim().slice(0, 40) || 'Gemini Key';
  const existingLabels = new Set(vault.keys.map((k) => k.label.toLowerCase()));
  let nextNum = 1;
  const pickNextLabel = (): string => {
    while (existingLabels.has(`${labelPrefix} ${nextNum}`.toLowerCase())) {
      nextNum += 1;
    }
    const label = `${labelPrefix} ${nextNum}`;
    existingLabels.add(label.toLowerCase());
    nextNum += 1;
    return label;
  };

  const batchFingerprints = new Set<string>();
  const items: BulkGeminiImportItemSummary[] = [];
  let addedCount = 0;
  let duplicateCount = 0;
  let invalidFormatCount = 0;
  let testFailedCount = 0;
  let limitReachedCount = 0;
  let maxPriority = vault.keys.reduce(
    (max, k) => (typeof k.priority === 'number' && k.priority > max ? k.priority : max),
    -1
  );

  for (let i = 0; i < tokens.length; i++) {
    const rawKey = tokens[i];
    const masked = maskApiKey(rawKey);

    if (!isValidGeminiKeyFormat(rawKey)) {
      invalidFormatCount += 1;
      items.push({
        index: i + 1,
        label: `مدخل #${i + 1}`,
        maskedKey: masked,
        status: 'invalid_format',
        tested: false,
        error: 'تنسيق المفتاح غير صالح أو قصير جداً.',
      });
      continue;
    }

    const fp = await fingerprintApiKey(rawKey);
    if (batchFingerprints.has(fp)) {
      duplicateCount += 1;
      items.push({
        index: i + 1,
        label: `مكرر #${i + 1}`,
        maskedKey: masked,
        status: 'duplicate',
        tested: false,
        error: 'مفتاح مكرر داخل قائمة الاستيراد نفسها.',
      });
      continue;
    }
    const dupInVault = await findDuplicateKeyRecord(vault.keys, fp, rawKey, secret);
    if (dupInVault) {
      batchFingerprints.add(fp);
      duplicateCount += 1;
      items.push({
        index: i + 1,
        label: dupInVault.label,
        maskedKey: masked,
        status: 'duplicate',
        tested: false,
        error: `محفوظ مسبقاً باسم «${dupInVault.label}».`,
      });
      continue;
    }

    if (vault.keys.length >= 40) {
      limitReachedCount += 1;
      items.push({
        index: i + 1,
        label: `مدخل #${i + 1}`,
        maskedKey: masked,
        status: 'limit_reached',
        tested: false,
        error: 'تم بلوغ الحد الأقصى للمفاتيح المحفوظة (40 مفتاحاً).',
      });
      continue;
    }

    batchFingerprints.add(fp);
    let tested = false;
    let testOk: boolean | undefined;
    let lastStatus: StoredAiKeyRecord['lastStatus'] = 'untested';
    let lastError: string | null = null;
    let lastErrorCode: AiErrorCode | null = null;
    let quarantinedUntil: string | null = null;
    let cooldownUntil: string | null = null;

    if (input.testKeys && opts.testFn) {
      tested = true;
      try {
        const t = await opts.testFn(rawKey, model);
        testOk = t.ok;
        if (t.ok) {
          lastStatus = 'ok';
        } else {
          testFailedCount += 1;
          lastStatus = t.status === 'quota_exceeded' ? 'quota_exceeded' : 'error';
          lastErrorCode = t.errorCode ?? 'invalid_key';
          lastError = t.error ? sanitizeProviderErrorText(t.error, rawKey).slice(0, 260) : 'فشل اختبار المفتاح.';
          if (lastErrorCode === 'invalid_key') {
            quarantinedUntil = new Date(Date.now() + 60 * 60_000).toISOString();
          } else if (lastErrorCode === 'quota_exceeded' || lastErrorCode === 'rate_limited') {
            cooldownUntil = new Date(Date.now() + 15 * 60_000).toISOString();
          }
        }
      } catch (err) {
        testOk = false;
        testFailedCount += 1;
        lastStatus = 'error';
        lastError = sanitizeProviderErrorText(err instanceof Error ? err.message : String(err), rawKey).slice(0, 260);
      }
      // Orderly pacing between sequential key tests to respect provider rate limits
      if (i + 1 < tokens.length) {
        await new Promise((r) => setTimeout(r, 350));
      }
    }

    // If testing ran and failed, still record result clearly — do NOT save broken invalid keys as active;
    // keep failed-test keys disabled & quarantined only when NOT rejected, or save valid ones cleanly.
    const shouldSave = !(tested && testOk === false && lastErrorCode === 'invalid_key');
    const label = pickNextLabel();

    if (!shouldSave) {
      items.push({
        index: i + 1,
        label,
        maskedKey: masked,
        status: 'test_failed',
        tested: true,
        testOk: false,
        error: lastError,
      });
      continue;
    }

    const encryptedKey = await encryptApiKey(rawKey, secret);
    const now = new Date().toISOString();
    maxPriority += 1;
    const isEnabled = !(tested && testOk === false);
    const rec: StoredAiKeyRecord = {
      id: generateKeyId(),
      label,
      provider: 'gemini',
      model,
      enabled: isEnabled,
      priority: maxPriority,
      maskedKey: masked,
      encryptedKey,
      keyFingerprint: fp,
      importSource: 'bulk',
      createdAt: now,
      updatedAt: now,
      lastTestedAt: tested ? now : null,
      lastSuccessAt: tested && testOk ? now : null,
      lastUsedAt: null,
      lastStatus,
      lastErrorCode,
      lastError,
      quarantinedUntil,
      cooldownUntil,
    };
    vault.keys.push(rec);
    if (isEnabled && !vault.activeKeyId) {
      vault.activeKeyId = rec.id;
    }
    addedCount += 1;
    items.push({
      index: i + 1,
      label,
      maskedKey: masked,
      status: tested && testOk === false ? 'test_failed' : 'added',
      tested,
      testOk,
      error: lastError,
    });
  }

  if (addedCount > 0) {
    await writeVault(env, vault, opts.authCtx);
  }
  const config = await getPublicAiConfig(env, opts.authCtx);
  return {
    ok: true,
    summary: {
      totalDetected: tokens.length,
      addedCount,
      duplicateCount,
      invalidFormatCount,
      testFailedCount,
      limitReachedCount,
    },
    items,
    config,
  };
}

export async function updateKeyInVault(
  env: AiRuntimeEnv,
  input: {
    id: string;
    label?: string;
    provider?: unknown;
    model?: string;
    apiKey?: string;
    cloudflareAccountId?: string;
    enabled?: boolean;
  },
  authCtx?: VaultAuthContext
): Promise<AiConfigResponse> {
  const vault = await readVault(env, authCtx);
  const idx = vault.keys.findIndex((k) => k.id === input.id);
  if (idx === -1) {
    throw new Error('المفتاح غير موجود.');
  }

  const current = vault.keys[idx];
  const nextProvider =
    input.provider !== undefined ? input.provider : current.provider;
  if (!isValidProvider(nextProvider)) {
    throw new Error('مزود الذكاء الاصطناعي غير صالح. المزودان المعتمدان هما Google Gemini وCloudflare Workers AI فقط.');
  }

  const nextModel =
    input.model !== undefined && input.model.trim()
      ? input.model.trim()
      : nextProvider !== current.provider
      ? getDefaultModel(nextProvider)
      : current.model;

  if (!isAllowedModelForProvider(nextProvider, nextModel)) {
    throw new Error('اسم النموذج المختار غير صالح أو غير مدعوم.');
  }

  const nextEnabled =
    typeof input.enabled === 'boolean' ? input.enabled : current.enabled !== false;

  let nextEncrypted = current.encryptedKey;
  let nextMasked = current.maskedKey;
  let nextFingerprint = current.keyFingerprint;
  let nextEncryptedAccountId = current.encryptedAccountId;
  let nextMaskedAccountId = current.maskedAccountId;
  let statusReset = false;

  if (typeof input.apiKey === 'string' && input.apiKey.trim().length > 0) {
    const cleanKey = input.apiKey.trim();
    if (cleanKey.length < 10 || cleanKey.length > 512) {
      throw new Error('مفتاح API البديل غير صالح.');
    }
    const backend = resolveVaultStorageBackend(env, authCtx);
    const secret = requireDurableEncryptionSecret(env, backend);
    const candidateFp = await fingerprintApiKey(cleanKey);
    const otherKeys = vault.keys.filter((k) => k.id !== current.id);
    const duplicate = await findDuplicateKeyRecord(otherKeys, candidateFp, cleanKey, secret);
    if (duplicate) {
      throw new Error(`المفتاح البديل محفوظ مسبقاً باسم «${duplicate.label}».`);
    }
    nextEncrypted = await encryptApiKey(cleanKey, secret);
    nextMasked = maskApiKey(cleanKey);
    nextFingerprint = candidateFp;
    statusReset = true;
  }

  if (nextProvider === 'cloudflare' && typeof input.cloudflareAccountId === 'string' && input.cloudflareAccountId.trim().length > 0) {
    const cleanAccountId = input.cloudflareAccountId.trim();
    if (!/^[a-f0-9]{16,64}$/i.test(cleanAccountId)) {
      throw new Error('معرّف حساب Cloudflare Account ID غير صالح.');
    }
    const backend = resolveVaultStorageBackend(env, authCtx);
    const secret = requireDurableEncryptionSecret(env, backend);
    nextEncryptedAccountId = await encryptApiKey(cleanAccountId, secret);
    nextMaskedAccountId = maskAccountId(cleanAccountId);
    statusReset = true;
  }

  vault.keys[idx] = {
    ...current,
    label:
      typeof input.label === 'string' && input.label.trim()
        ? input.label.trim().slice(0, 80)
        : current.label,
    provider: nextProvider,
    model: nextModel,
    enabled: nextEnabled,
    encryptedKey: nextEncrypted,
    maskedKey: nextMasked,
    encryptedAccountId: nextEncryptedAccountId,
    maskedAccountId: nextMaskedAccountId,
    keyFingerprint: nextFingerprint,
    updatedAt: new Date().toISOString(),
    lastStatus: statusReset || nextModel !== current.model ? 'untested' : current.lastStatus,
    lastError: statusReset || nextModel !== current.model ? null : current.lastError,
    quarantinedUntil: statusReset || nextEnabled ? null : current.quarantinedUntil,
    cooldownUntil: statusReset ? null : current.cooldownUntil,
  };

  if (!nextEnabled && vault.activeKeyId === current.id) {
    const nextEnabledKey = vault.keys.find((k) => k.id !== current.id && k.enabled !== false);
    vault.activeKeyId = nextEnabledKey?.id ?? null;
  } else if (nextEnabled && !vault.activeKeyId) {
    vault.activeKeyId = current.id;
  }

  await writeVault(env, vault, authCtx);
  return getPublicAiConfig(env, authCtx);
}

export async function setActiveKeyInVault(
  env: AiRuntimeEnv,
  keyId: string | null,
  authCtx?: VaultAuthContext
): Promise<AiConfigResponse> {
  const vault = await readVault(env, authCtx);
  if (keyId === null || keyId === '') {
    vault.activeKeyId = null;
  } else {
    const idx = vault.keys.findIndex((k) => k.id === keyId);
    if (idx === -1) {
      throw new Error('المفتاح المطلوب تفعيله غير موجود.');
    }
    // Activating a key also ensures its independent enabled state is true
    vault.keys[idx] = {
      ...vault.keys[idx],
      enabled: true,
      updatedAt: new Date().toISOString(),
    };
    vault.activeKeyId = keyId;
  }
  await writeVault(env, vault, authCtx);
  return getPublicAiConfig(env, authCtx);
}

export async function deleteKeyFromVault(
  env: AiRuntimeEnv,
  keyId: string,
  authCtx?: VaultAuthContext
): Promise<AiConfigResponse> {
  const vault = await readVault(env, authCtx);
  const nextKeys = vault.keys.filter((k) => k.id !== keyId);
  if (nextKeys.length === vault.keys.length) {
    throw new Error('المفتاح غير موجود.');
  }
  vault.keys = nextKeys;
  if (vault.activeKeyId === keyId) {
    vault.activeKeyId = nextKeys.find((k) => k.enabled !== false)?.id ?? null;
  }
  await writeVault(env, vault, authCtx);
  return getPublicAiConfig(env, authCtx);
}

export async function updateFailoverPolicy(
  env: AiRuntimeEnv,
  patch: Partial<AiFailoverPolicy>,
  authCtx?: VaultAuthContext
): Promise<AiConfigResponse> {
  const vault = await readVault(env, authCtx);
  const current = vault.failoverPolicy ?? { ...DEFAULT_FAILOVER_POLICY };
  vault.failoverPolicy = {
    autoFailoverEnabled:
      typeof patch.autoFailoverEnabled === 'boolean'
        ? patch.autoFailoverEnabled
        : current.autoFailoverEnabled,
    preferPrimary:
      typeof patch.preferPrimary === 'boolean' ? patch.preferPrimary : current.preferPrimary,
  };
  await writeVault(env, vault, authCtx);
  return getPublicAiConfig(env, authCtx);
}

export async function reorderVaultKeys(
  env: AiRuntimeEnv,
  orderedIds: string[],
  authCtx?: VaultAuthContext
): Promise<AiConfigResponse> {
  const vault = await readVault(env, authCtx);
  const rankMap = new Map<string, number>();
  orderedIds.forEach((id, idx) => {
    if (typeof id === 'string' && id.trim() && !rankMap.has(id)) {
      rankMap.set(id, idx);
    }
  });
  let nextFallback = rankMap.size;
  const sorted = sortKeysByPriority(vault.keys).map((k) => {
    const rank = rankMap.has(k.id) ? rankMap.get(k.id)! : nextFallback++;
    return { ...k, priority: rank, updatedAt: new Date().toISOString() };
  });
  vault.keys = sortKeysByPriority(sorted).map((k, idx) => ({ ...k, priority: idx }));
  await writeVault(env, vault, authCtx);
  return getPublicAiConfig(env, authCtx);
}

export async function recordKeyTestResult(
  env: AiRuntimeEnv,
  keyId: string,
  status: 'ok' | 'error' | 'quota_exceeded',
  errorMessage: string | null,
  errorCode: AiErrorCode | null = null,
  authCtx?: VaultAuthContext
): Promise<void> {
  const vault = await readVault(env, authCtx);
  const idx = vault.keys.findIndex((k) => k.id === keyId);
  if (idx === -1) return;
  const now = new Date().toISOString();
  vault.keys[idx] = {
    ...vault.keys[idx],
    lastTestedAt: now,
    lastSuccessAt: status === 'ok' ? now : vault.keys[idx].lastSuccessAt ?? null,
    lastStatus: status,
    lastErrorCode: status === 'ok' ? null : errorCode,
    lastError: errorMessage ? sanitizeProviderErrorText(errorMessage).slice(0, 400) : null,
    quarantinedUntil:
      status === 'error' && errorCode === 'invalid_key'
        ? new Date(Date.now() + 60 * 60_000).toISOString()
        : status === 'ok'
        ? null
        : vault.keys[idx].quarantinedUntil ?? null,
    cooldownUntil:
      status === 'quota_exceeded'
        ? new Date(Date.now() + 15 * 60_000).toISOString()
        : status === 'ok'
        ? null
        : vault.keys[idx].cooldownUntil ?? null,
    updatedAt: now,
  };
  await writeVault(env, vault, authCtx);
}

export async function recordKeyRuntimeOutcome(
  env: AiRuntimeEnv,
  keyId: string,
  outcome:
    | { ok: true }
    | { ok: false; status: 'error' | 'quota_exceeded'; errorCode: AiErrorCode; errorMessage: string },
  authCtx?: VaultAuthContext
): Promise<void> {
  const vault = await readVault(env, authCtx);
  const idx = vault.keys.findIndex((k) => k.id === keyId);
  if (idx === -1) return;
  const now = new Date().toISOString();
  if (outcome.ok) {
    vault.keys[idx] = {
      ...vault.keys[idx],
      lastUsedAt: now,
      lastSuccessAt: now,
      lastStatus: 'ok',
      lastErrorCode: null,
      lastError: null,
      quarantinedUntil: null,
      cooldownUntil: null,
      updatedAt: now,
    };
  } else {
    vault.keys[idx] = {
      ...vault.keys[idx],
      lastUsedAt: now,
      lastStatus: outcome.status,
      lastErrorCode: outcome.errorCode,
      lastError: sanitizeProviderErrorText(outcome.errorMessage).slice(0, 400),
      quarantinedUntil:
        outcome.errorCode === 'invalid_key'
          ? new Date(Date.now() + 60 * 60_000).toISOString()
          : vault.keys[idx].quarantinedUntil ?? null,
      cooldownUntil:
        outcome.status === 'quota_exceeded' || outcome.errorCode === 'rate_limited'
          ? new Date(Date.now() + 15 * 60_000).toISOString()
          : vault.keys[idx].cooldownUntil ?? null,
      updatedAt: now,
    };
  }
  await writeVault(env, vault, authCtx);
}

export async function recordDiagnosticEvents(
  env: AiRuntimeEnv,
  entries: Array<Omit<AiDiagnosticEntry, 'id' | 'at'>>,
  lastGenerationInfo?: AiLastGenerationInfo | null,
  authCtx?: VaultAuthContext
): Promise<void> {
  if (entries.length === 0 && !lastGenerationInfo) return;
  // Never persist diagnostic writes when no durable vault or auth context is available
  const backend = resolveVaultStorageBackend(env, authCtx);
  if (backend === 'supabase_vault' && !getSupabaseConfig(env)?.serviceRoleKey && !authCtx?.accessToken) {
    return;
  }
  try {
    const vault = await readVault(env, authCtx);
    const now = new Date().toISOString();
    const formatted: AiDiagnosticEntry[] = entries.map((entry, idx) => ({
      id: `diag-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      at: now,
      surface: entry.surface,
      taskType: entry.taskType,
      provider: entry.provider,
      keyLabel: String(entry.keyLabel || entry.provider).slice(0, 80),
      model: String(entry.model || '').slice(0, 120),
      errorCode: entry.errorCode ?? null,
      errorCategory: entry.errorCategory,
      httpStatus: entry.httpStatus ?? null,
      message: sanitizeProviderErrorText(entry.message || '').slice(0, 260),
      attemptedFailover: Boolean(entry.attemptedFailover),
      failoverSucceeded: entry.failoverSucceeded,
      allFailed: entry.allFailed,
    }));
    vault.diagnosticLogs = [...formatted, ...(vault.diagnosticLogs ?? [])].slice(0, MAX_DIAGNOSTIC_LOGS);
    if (lastGenerationInfo) {
      vault.lastGenerationInfo = lastGenerationInfo;
    }
    await writeVault(env, vault, authCtx);
  } catch {
    // Diagnostic logging must never break user generation or leak errors
  }
}
