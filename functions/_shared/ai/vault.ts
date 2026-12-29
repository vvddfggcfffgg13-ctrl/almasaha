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
  type AiErrorCode,
  type AiProviderId,
  type AiRuntimeEnv,
  type AiVaultState,
  type EnvFallbackStatus,
  type PublicAiKeyMetadata,
  type PublicAiStatusResponse,
  type ResolvedActiveCredential,
  type StoredAiKeyRecord,
} from './types.ts';

const KV_VAULT_KEY = 'almasaha:ai_vault:v1';

// In-memory encrypted vault fallback for local Node.js runtime when Cloudflare KV is not bound.
let memoryVaultJson: string | null = null;

function createEmptyVault(): AiVaultState {
  return {
    version: 1,
    activeKeyId: null,
    keys: [],
    askAlmasahaEnabled: true,
    showAiBadge: true,
    updatedAt: new Date().toISOString(),
  };
}

function getEncryptionSecret(env: AiRuntimeEnv): string | null {
  const s = (env.AI_KEY_ENCRYPTION_SECRET ?? '').trim();
  return s.length >= 16 ? s : null;
}

async function readVault(env: AiRuntimeEnv): Promise<AiVaultState> {
  let raw: string | null = null;
  if (env.AI_CONFIG_KV) {
    raw = await env.AI_CONFIG_KV.get(KV_VAULT_KEY);
  } else {
    raw = memoryVaultJson;
  }
  if (!raw) return createEmptyVault();
  try {
    const parsed = JSON.parse(raw) as Partial<AiVaultState>;
    if (!parsed || !Array.isArray(parsed.keys)) return createEmptyVault();
    return {
      version: 1,
      activeKeyId: typeof parsed.activeKeyId === 'string' ? parsed.activeKeyId : null,
      keys: parsed.keys,
      askAlmasahaEnabled:
        typeof parsed.askAlmasahaEnabled === 'boolean' ? parsed.askAlmasahaEnabled : true,
      showAiBadge: typeof parsed.showAiBadge === 'boolean' ? parsed.showAiBadge : true,
      updatedAt: parsed.updatedAt || new Date().toISOString(),
    };
  } catch {
    return createEmptyVault();
  }
}

async function writeVault(env: AiRuntimeEnv, vault: AiVaultState): Promise<void> {
  vault.updatedAt = new Date().toISOString();
  const serialized = JSON.stringify(vault);
  if (env.AI_CONFIG_KV) {
    await env.AI_CONFIG_KV.put(KV_VAULT_KEY, serialized);
  } else {
    memoryVaultJson = serialized;
  }
}

function toPublicKey(record: StoredAiKeyRecord, activeKeyId: string | null): PublicAiKeyMetadata {
  return {
    id: record.id,
    label: record.label,
    provider: record.provider,
    model: record.model,
    maskedKey: record.maskedKey,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    lastTestedAt: record.lastTestedAt,
    lastStatus: record.lastStatus,
    lastErrorCode: record.lastErrorCode ?? null,
    lastError: record.lastError,
    isActive: record.id === activeKeyId,
  };
}

function getEnvFallbacks(env: AiRuntimeEnv): EnvFallbackStatus[] {
  return [
    {
      provider: 'gemini',
      model: getDefaultModel('gemini'),
      envVar: 'GEMINI_API_KEY',
      configured: Boolean((env.GEMINI_API_KEY ?? '').trim()),
    },
    {
      provider: 'openrouter',
      model: getDefaultModel('openrouter'),
      envVar: 'OPENROUTER_API_KEY',
      configured: Boolean((env.OPENROUTER_API_KEY ?? '').trim()),
    },
  ];
}

export async function getPublicAiConfig(env: AiRuntimeEnv): Promise<AiConfigResponse> {
  const vault = await readVault(env);
  const envFallbacks = getEnvFallbacks(env);
  const storageBackend: 'cloudflare_kv' | 'server_memory' = env.AI_CONFIG_KV
    ? 'cloudflare_kv'
    : 'server_memory';
  const hasSecret = Boolean(getEncryptionSecret(env));
  const warnings: string[] = [];

  if (storageBackend === 'cloudflare_kv' && !hasSecret) {
    warnings.push(
      'يُوصى بإضافة السر AI_KEY_ENCRYPTION_SECRET (16 حرفاً على الأقل) في إعدادات Cloudflare Pages لتشفير المفاتيح المخزنة في KV بصورة دائمة وثابتة.'
    );
  }
  if (storageBackend === 'server_memory') {
    warnings.push(
      'تُحفظ المفاتيح حالياً في ذاكرة الخادم المؤقتة المشفّرة (بدون التخزين في المتصفح). عند النشر على Cloudflare Pages اربط مساحة KV باسم AI_CONFIG_KV لحفظ المفاتيح بشكل دائم.'
    );
  }

  const hasGeminiVaultKey = vault.keys.some((k) => k.provider === 'gemini');
  const hasGeminiEnvKey = envFallbacks.some((f) => f.provider === 'gemini' && f.configured);
  if (!hasGeminiVaultKey && !hasGeminiEnvKey) {
    warnings.push(
      'مفتاح Google Gemini (GEMINI_API_KEY) غير مضبوط حالياً. أضف المفتاح من النموذج أدناه أو اضبط المتغير GEMINI_API_KEY يدوياً في Cloudflare Pages لتفعيل Gemini.'
    );
  }

  const visibleKeys = vault.keys.filter((k) => isValidProvider(k.provider));

  let activeSource: 'vault' | 'env' | 'none' = 'none';
  let activeProvider: AiProviderId | null = null;
  let activeModel: string | null = null;
  const activeRecord = visibleKeys.find((k) => k.id === vault.activeKeyId) ?? null;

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

  return {
    storageBackend,
    encryptionReady: storageBackend === 'server_memory' || hasSecret,
    encryptionSecretConfigured: hasSecret,
    activeKeyId: activeRecord ? activeRecord.id : null,
    activeSource,
    activeProvider,
    activeModel,
    askAlmasahaEnabled: vault.askAlmasahaEnabled,
    showAiBadge: vault.showAiBadge,
    keys: visibleKeys.map((k) => toPublicKey(k, activeRecord?.id ?? null)),
    envFallbacks,
    providers: AI_PROVIDER_CATALOG,
    warnings,
  };
}

export async function getPublicAiStatus(env: AiRuntimeEnv): Promise<PublicAiStatusResponse> {
  const vault = await readVault(env);
  return {
    askAlmasahaEnabled: vault.askAlmasahaEnabled,
    showAiBadge: vault.showAiBadge,
  };
}

export async function updatePublicAiFlags(
  env: AiRuntimeEnv,
  flags: { askAlmasahaEnabled?: boolean; showAiBadge?: boolean }
): Promise<AiConfigResponse> {
  const vault = await readVault(env);
  if (typeof flags.askAlmasahaEnabled === 'boolean') {
    vault.askAlmasahaEnabled = flags.askAlmasahaEnabled;
  }
  if (typeof flags.showAiBadge === 'boolean') {
    vault.showAiBadge = flags.showAiBadge;
  }
  await writeVault(env, vault);
  return getPublicAiConfig(env);
}

export async function resolveActiveCredential(
  env: AiRuntimeEnv
): Promise<ResolvedActiveCredential | null> {
  const vault = await readVault(env);
  const secret = getEncryptionSecret(env);

  if (vault.activeKeyId) {
    const record = vault.keys.find(
      (k) => k.id === vault.activeKeyId && isValidProvider(k.provider)
    );
    if (record) {
      try {
        const plainKey = await decryptApiKey(record.encryptedKey, secret);
        if (plainKey.trim()) {
          return {
            source: 'vault',
            keyId: record.id,
            label: record.label,
            provider: record.provider,
            model: record.model,
            apiKey: plainKey.trim(),
          };
        }
      } catch {
        // Fall through to env fallback if decryption fails (e.g. rotated secret)
      }
    }
  }

  const envMap: Array<{ provider: AiProviderId; key: string; label: string }> = [
    { provider: 'gemini', key: (env.GEMINI_API_KEY ?? '').trim(), label: 'مفتاح الخادم الافتراضي (Gemini)' },
    { provider: 'openrouter', key: (env.OPENROUTER_API_KEY ?? '').trim(), label: 'مفتاح الخادم الافتراضي (OpenRouter)' },
  ];

  for (const item of envMap) {
    if (item.key) {
      return {
        source: 'env',
        keyId: null,
        label: item.label,
        provider: item.provider,
        model: getDefaultModel(item.provider),
        apiKey: item.key,
      };
    }
  }

  return null;
}

export async function resolveCredentialById(
  env: AiRuntimeEnv,
  keyId: string
): Promise<ResolvedActiveCredential | null> {
  const vault = await readVault(env);
  const record = vault.keys.find((k) => k.id === keyId && isValidProvider(k.provider));
  if (!record) return null;
  const plainKey = await decryptApiKey(record.encryptedKey, getEncryptionSecret(env));
  return {
    source: 'vault',
    keyId: record.id,
    label: record.label,
    provider: record.provider,
    model: record.model,
    apiKey: plainKey.trim(),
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

export async function addKeyToVault(
  env: AiRuntimeEnv,
  input: {
    label: string;
    provider: unknown;
    model?: string;
    apiKey: string;
    setActive?: boolean;
  }
): Promise<AiConfigResponse> {
  if (!isValidProvider(input.provider)) {
    throw new Error('مزود الذكاء الاصطناعي غير صالح.');
  }
  const cleanKey = (input.apiKey ?? '').trim();
  if (cleanKey.length < 10 || cleanKey.length > 512) {
    throw new Error('مفتاح API غير صالح أو قصير جداً.');
  }
  const cleanLabel = (input.label ?? '').trim().slice(0, 80) || `مفتاح ${input.provider}`;
  const model = (input.model ?? '').trim() || getDefaultModel(input.provider);
  if (!isAllowedModelForProvider(input.provider, model)) {
    throw new Error('اسم النموذج المختار غير صالح أو غير مدعوم.');
  }
  if (env.AI_CONFIG_KV && !getEncryptionSecret(env)) {
    throw new Error(
      'لحفظ المفاتيح بأمان في Cloudflare KV يرجى إضافة السر AI_KEY_ENCRYPTION_SECRET (16 حرفاً على الأقل) في إعدادات بيئة Cloudflare أولاً.'
    );
  }

  const vault = await readVault(env);
  if (vault.keys.length >= 20) {
    throw new Error('تم الوصول إلى الحد الأقصى للمفاتيح المحفوظة (20 مفتاحاً). احذف مفتاحاً غير مستخدم أولاً.');
  }

  const secret = getEncryptionSecret(env);
  const keyFingerprint = await fingerprintApiKey(cleanKey);
  const duplicate = await findDuplicateKeyRecord(vault.keys, keyFingerprint, cleanKey, secret);
  if (duplicate) {
    throw new Error(
      `هذا المفتاح محفوظ مسبقاً باسم «${duplicate.label}». يمكنك تفعيله أو تعديله مباشرة من القائمة أدناه.`
    );
  }

  const encryptedKey = await encryptApiKey(cleanKey, secret);
  const now = new Date().toISOString();
  const newRecord: StoredAiKeyRecord = {
    id: generateKeyId(),
    label: cleanLabel,
    provider: input.provider,
    model,
    maskedKey: maskApiKey(cleanKey),
    encryptedKey,
    keyFingerprint,
    createdAt: now,
    updatedAt: now,
    lastTestedAt: null,
    lastStatus: 'untested',
    lastError: null,
  };

  vault.keys.push(newRecord);
  if (input.setActive || !vault.activeKeyId) {
    vault.activeKeyId = newRecord.id;
  }

  await writeVault(env, vault);
  return getPublicAiConfig(env);
}

export async function updateKeyInVault(
  env: AiRuntimeEnv,
  input: {
    id: string;
    label?: string;
    provider?: unknown;
    model?: string;
    apiKey?: string;
  }
): Promise<AiConfigResponse> {
  const vault = await readVault(env);
  const idx = vault.keys.findIndex((k) => k.id === input.id);
  if (idx === -1) {
    throw new Error('المفتاح غير موجود.');
  }

  const current = vault.keys[idx];
  const nextProvider =
    input.provider !== undefined ? input.provider : current.provider;
  if (!isValidProvider(nextProvider)) {
    throw new Error('مزود الذكاء الاصطناعي غير صالح.');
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

  let nextEncrypted = current.encryptedKey;
  let nextMasked = current.maskedKey;
  let nextFingerprint = current.keyFingerprint;
  let statusReset = false;

  if (typeof input.apiKey === 'string' && input.apiKey.trim().length > 0) {
    const cleanKey = input.apiKey.trim();
    if (cleanKey.length < 10 || cleanKey.length > 512) {
      throw new Error('مفتاح API البديل غير صالح.');
    }
    if (env.AI_CONFIG_KV && !getEncryptionSecret(env)) {
      throw new Error(
        'لحفظ المفاتيح بأمان في Cloudflare KV يرجى إضافة السر AI_KEY_ENCRYPTION_SECRET أولاً.'
      );
    }
    const secret = getEncryptionSecret(env);
    const candidateFp = await fingerprintApiKey(cleanKey);
    const otherKeys = vault.keys.filter((k) => k.id !== current.id);
    const duplicate = await findDuplicateKeyRecord(otherKeys, candidateFp, cleanKey, secret);
    if (duplicate) {
      throw new Error(
        `المفتاح البديل محفوظ مسبقاً باسم «${duplicate.label}».`
      );
    }
    nextEncrypted = await encryptApiKey(cleanKey, secret);
    nextMasked = maskApiKey(cleanKey);
    nextFingerprint = candidateFp;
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
    encryptedKey: nextEncrypted,
    maskedKey: nextMasked,
    keyFingerprint: nextFingerprint,
    updatedAt: new Date().toISOString(),
    lastStatus: statusReset || nextModel !== current.model ? 'untested' : current.lastStatus,
    lastError: statusReset || nextModel !== current.model ? null : current.lastError,
  };

  await writeVault(env, vault);
  return getPublicAiConfig(env);
}

export async function setActiveKeyInVault(
  env: AiRuntimeEnv,
  keyId: string | null
): Promise<AiConfigResponse> {
  const vault = await readVault(env);
  if (keyId === null || keyId === '') {
    vault.activeKeyId = null;
  } else {
    const exists = vault.keys.some((k) => k.id === keyId);
    if (!exists) {
      throw new Error('المفتاح المطلوب تفعيله غير موجود.');
    }
    vault.activeKeyId = keyId;
  }
  await writeVault(env, vault);
  return getPublicAiConfig(env);
}

export async function deleteKeyFromVault(
  env: AiRuntimeEnv,
  keyId: string
): Promise<AiConfigResponse> {
  const vault = await readVault(env);
  const nextKeys = vault.keys.filter((k) => k.id !== keyId);
  if (nextKeys.length === vault.keys.length) {
    throw new Error('المفتاح غير موجود.');
  }
  vault.keys = nextKeys;
  if (vault.activeKeyId === keyId) {
    vault.activeKeyId = nextKeys[0]?.id ?? null;
  }
  await writeVault(env, vault);
  return getPublicAiConfig(env);
}

export async function recordKeyTestResult(
  env: AiRuntimeEnv,
  keyId: string,
  status: 'ok' | 'error' | 'quota_exceeded',
  errorMessage: string | null,
  errorCode: AiErrorCode | null = null
): Promise<void> {
  const vault = await readVault(env);
  const idx = vault.keys.findIndex((k) => k.id === keyId);
  if (idx === -1) return;
  vault.keys[idx] = {
    ...vault.keys[idx],
    lastTestedAt: new Date().toISOString(),
    lastStatus: status,
    lastErrorCode: status === 'ok' ? null : errorCode,
    lastError: errorMessage ? errorMessage.slice(0, 400) : null,
    updatedAt: new Date().toISOString(),
  };
  await writeVault(env, vault);
}
