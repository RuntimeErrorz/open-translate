/**
 * BilingualFlow — ChatGPT Codex OAuth Device-Code Auth & Streaming Responses Engine
 * Uses OpenAI Codex CLI device auth endpoints + chrome.alarms polling + SSE Responses API.
 * Zero external dependencies.
 */

import { parseRetryAfterMs, type HttpError } from "./http-utils.ts";

export interface ChatgptTokens {
  accessToken: string;
  refreshToken: string;
  idToken?: string;
  tokenType?: string;
  obtainedAt: number;
}

interface PendingLogin {
  deviceAuthId: string;
  userCode: string;
  intervalSeconds: number;
  startedAt: number;
  nextPollAt: number;
}

interface ChatgptAuthState {
  tokens?: ChatgptTokens;
  pending?: PendingLogin;
  error?: { message: string };
}

export interface ChatgptAccountInfo {
  accountId?: string;
  email?: string;
  planType?: string;
  expiresAt?: number;
}

export interface ChatgptOauthStatus {
  status: "pending" | "logged_in" | "logged_out" | "error";
  loggedIn: boolean;
  userCode?: string;
  verificationUri?: string;
  expiresAt?: number;
  account?: ChatgptAccountInfo;
  error?: string;
}

export interface CodexChatMessage {
  role: string;
  content: unknown;
}

export interface CallChatgptCodexOptions {
  systemPrompt?: string;
  messages?: CodexChatMessage[];
  model?: string;
  reasoningEffort?: string;
  signal?: AbortSignal | null;
  onPartial?: (accumulated: string, delta: string) => void;
}

export const CODEX_OAUTH_CLIENT_ID = "app_EMoamEEZ73f0CkXaXp7hrann";
export const CODEX_OAUTH_TOKEN_URL = "https://auth.openai.com/oauth/token";
export const CODEX_DEVICE_CODE_URL = "https://auth.openai.com/api/accounts/deviceauth/usercode";
export const CODEX_DEVICE_TOKEN_URL = "https://auth.openai.com/api/accounts/deviceauth/token";
export const CODEX_DEVICE_LOGIN_URL = "https://auth.openai.com/codex/device";
export const CODEX_DEVICE_REDIRECT_URL = "https://auth.openai.com/deviceauth/callback";
export const CODEX_BASE_URL = "https://chatgpt.com/backend-api/codex";
export const CODEX_RESPONSES_URL = `${CODEX_BASE_URL}/responses`;
export const CODEX_MODELS_URL = `${CODEX_BASE_URL}/models?client_version=1.0.0`;

export const CHATGPT_AUTH_STORAGE_KEY = "bilingualFlowChatgptOauth";
export const CHATGPT_MODELS_STORAGE_KEY = "bilingualFlowChatgptModels";
export const CHATGPT_AUTH_ALARM = "bf:chatgpt-oauth:poll";

const AUTH_CLAIM = "https://api.openai.com/auth";
const LOGIN_TIMEOUT_MS = 15 * 60 * 1000;
const REFRESH_SKEW_SECONDS = 120;
const MODEL_CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const MAX_CODEX_AUTH_IMPORT_CHARS = 64 * 1024;

export const EFFORT_LADDER = Object.freeze(["none", "low", "medium", "high", "xhigh", "max"]);
const LEGACY_EFFORTS = EFFORT_LADDER.slice(0, -1);

export const CHATGPT_FALLBACK_MODELS = Object.freeze([
  "gpt-5.4-mini",
  "gpt-5.4",
  "gpt-5.3-codex",
  "gpt-5.3-codex-spark",
  "gpt-5.5",
]);

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function nonEmpty(v: unknown): string | undefined {
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
}

function decodeBase64Url(value: string): string {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  const binary = atob(padded);
  return new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
}

/**
 * Decode JWT payload claims without signature verification.
 */
export function decodeJwtClaims(token: unknown): Record<string, unknown> | undefined {
  if (typeof token !== "string") return undefined;
  const parts = token.split(".");
  if (parts.length < 2 || !parts[1]) return undefined;
  try {
    const claims: unknown = JSON.parse(decodeBase64Url(parts[1]));
    return isRecord(claims) ? claims : undefined;
  } catch {
    return undefined;
  }
}

export function decodeChatgptAccount(accessToken: unknown, idToken?: unknown): ChatgptAccountInfo {
  const accessClaims = decodeJwtClaims(accessToken) ?? {};
  const idClaims = decodeJwtClaims(idToken) ?? {};
  const authClaims = isRecord(accessClaims[AUTH_CLAIM]) ? accessClaims[AUTH_CLAIM] : {};
  const accountId =
    nonEmpty(authClaims.chatgpt_account_id) ?? nonEmpty(accessClaims.chatgpt_account_id);
  const planType =
    nonEmpty(authClaims.chatgpt_plan_type) ??
    nonEmpty(authClaims.plan_type) ??
    nonEmpty(accessClaims.chatgpt_plan_type);
  const email = nonEmpty(idClaims.email) ?? nonEmpty(accessClaims.email);
  const exp = accessClaims.exp;
  return {
    ...(accountId ? { accountId } : {}),
    ...(email ? { email } : {}),
    ...(planType ? { planType } : {}),
    ...(typeof exp === "number" ? { expiresAt: exp * 1000 } : {}),
  };
}

export function isAccessTokenExpiring(
  accessToken: unknown,
  now = Date.now(),
  skewSeconds = REFRESH_SKEW_SECONDS,
): boolean {
  const exp = decodeJwtClaims(accessToken)?.exp;
  return typeof exp === "number" && exp * 1000 <= now + Math.max(0, skewSeconds) * 1000;
}

export function clampEffort(level = "low", model = ""): string {
  const supported: readonly string[] = String(model || "").toLowerCase().includes("gpt-5.6")
    ? EFFORT_LADDER
    : LEGACY_EFFORTS;
  if (supported.includes(level)) return level;
  const reqIdx = EFFORT_LADDER.indexOf(level as (typeof EFFORT_LADDER)[number]);
  for (let i = reqIdx - 1; i >= 0; i -= 1) {
    if (supported.includes(EFFORT_LADDER[i])) return EFFORT_LADDER[i];
  }
  return supported[0] ?? "none";
}

function statusFromState(state: ChatgptAuthState = {}): ChatgptOauthStatus {
  const tokens = state.tokens;
  const account = tokens ? decodeChatgptAccount(tokens.accessToken, tokens.idToken) : undefined;
  if (state.pending) {
    return {
      status: "pending",
      loggedIn: Boolean(tokens),
      userCode: state.pending.userCode,
      verificationUri: CODEX_DEVICE_LOGIN_URL,
      expiresAt: state.pending.startedAt + LOGIN_TIMEOUT_MS,
      account,
      error: state.error?.message,
    };
  }
  if (tokens) {
    return {
      status: "logged_in",
      loggedIn: true,
      account,
      error: state.error?.message,
    };
  }
  return {
    status: state.error ? "error" : "logged_out",
    loggedIn: false,
    error: state.error?.message,
  };
}

async function readState(): Promise<ChatgptAuthState> {
  if (!globalThis.chrome?.storage?.local) return {};
  const data = await chrome.storage.local.get(CHATGPT_AUTH_STORAGE_KEY);
  const raw = data[CHATGPT_AUTH_STORAGE_KEY];
  return isRecord(raw) ? (raw as ChatgptAuthState) : {};
}

async function writeState(state: ChatgptAuthState): Promise<void> {
  if (!globalThis.chrome?.storage?.local) return;
  await chrome.storage.local.set({ [CHATGPT_AUTH_STORAGE_KEY]: state });
}

async function schedulePoll(pending: PendingLogin): Promise<void> {
  if (!globalThis.chrome?.alarms) return;
  const when = Math.max(Date.now() + 2500, pending.nextPollAt || Date.now() + 5000);
  await chrome.alarms.create(CHATGPT_AUTH_ALARM, { when });
}

async function clearPoll(): Promise<void> {
  if (!globalThis.chrome?.alarms) return;
  await chrome.alarms.clear(CHATGPT_AUTH_ALARM);
}

async function storeError(message: string, tokens?: ChatgptTokens): Promise<ChatgptOauthStatus> {
  await clearPoll();
  const next: ChatgptAuthState = { ...(tokens ? { tokens } : {}), error: { message } };
  await writeState(next);
  return statusFromState(next);
}

async function responseMessage(response: Response, fallback: string): Promise<string> {
  try {
    const val: unknown = await response.clone().json();
    if (isRecord(val)) {
      if (typeof val.error_description === "string") return val.error_description;
      if (typeof val.message === "string") return val.message;
      if (isRecord(val.error) && typeof val.error.message === "string") return val.error.message;
    }
  } catch {
    // ignore JSON error
  }
  return fallback;
}

export async function getChatgptOauthStatus(now = Date.now()): Promise<ChatgptOauthStatus> {
  const state = await readState();
  if (state.pending && now - state.pending.startedAt >= LOGIN_TIMEOUT_MS) {
    return storeError("ChatGPT device login expired after 15 minutes.", state.tokens);
  }
  return statusFromState(state);
}

export async function startChatgptOauth(fetchImpl: typeof fetch = fetch): Promise<ChatgptOauthStatus> {
  await clearPoll();
  let response: Response;
  try {
    response = await fetchImpl(CODEX_DEVICE_CODE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ client_id: CODEX_OAUTH_CLIENT_ID }),
    });
  } catch (err) {
    const latest = await readState();
    return storeError(err instanceof Error && err.message ? err.message : "Failed to request ChatGPT device code.", latest.tokens);
  }
  const latest = await readState();
  if (!response.ok) {
    return storeError(
      await responseMessage(response, `Device code request failed (HTTP ${response.status}).`),
      latest.tokens,
    );
  }
  const payload = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  const deviceAuthId = nonEmpty(payload?.device_auth_id);
  const userCode = nonEmpty(payload?.user_code);
  if (!deviceAuthId || !userCode) {
    return storeError("Invalid device code response from OpenAI Auth.", latest.tokens);
  }
  const interval = Math.max(3, Number(payload?.interval) || 5);
  const startedAt = Date.now();
  const pending: PendingLogin = {
    deviceAuthId,
    userCode,
    intervalSeconds: interval,
    startedAt,
    nextPollAt: startedAt + interval * 1000,
  };
  const nextState: ChatgptAuthState = { ...(latest.tokens ? { tokens: latest.tokens } : {}), pending };
  await writeState(nextState);
  await schedulePoll(pending);
  return statusFromState(nextState);
}

async function exchangeAuthorizationCode(
  authorizationCode: string,
  codeVerifier: string,
  previous: ChatgptAuthState,
  fetchImpl: typeof fetch = fetch,
): Promise<ChatgptOauthStatus> {
  const expectedDeviceId = previous?.pending?.deviceAuthId || null;
  let response: Response;
  try {
    response = await fetchImpl(CODEX_OAUTH_TOKEN_URL, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code: authorizationCode,
        redirect_uri: CODEX_DEVICE_REDIRECT_URL,
        client_id: CODEX_OAUTH_CLIENT_ID,
        code_verifier: codeVerifier,
      }).toString(),
    });
  } catch (err) {
    const latest = await readState();
    if (expectedDeviceId && latest.pending?.deviceAuthId !== expectedDeviceId) return statusFromState(latest);
    return storeError(err instanceof Error && err.message ? err.message : "Token exchange failed.", latest.tokens);
  }
  const latest = await readState();
  if (expectedDeviceId && latest.pending?.deviceAuthId !== expectedDeviceId) {
    return statusFromState(latest);
  }
  if (!response.ok) {
    return storeError(
      await responseMessage(response, `Token exchange failed (HTTP ${response.status}).`),
      latest.tokens,
    );
  }
  const payload = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  const accessToken = nonEmpty(payload?.access_token);
  const refreshToken = nonEmpty(payload?.refresh_token);
  if (!accessToken || !refreshToken) {
    return storeError("Token exchange missing access_token or refresh_token.", latest.tokens);
  }
  const tokens: ChatgptTokens = {
    accessToken,
    refreshToken,
    idToken: nonEmpty(payload?.id_token),
    tokenType: nonEmpty(payload?.token_type),
    obtainedAt: Date.now(),
  };
  await clearPoll();
  await writeState({ tokens });
  return statusFromState({ tokens });
}

let pollInFlight: Promise<ChatgptOauthStatus> | null = null;

export async function pollChatgptOauth(fetchImpl: typeof fetch = fetch): Promise<ChatgptOauthStatus> {
  if (fetchImpl === fetch && pollInFlight) return pollInFlight;
  const run = async (): Promise<ChatgptOauthStatus> => {
    const state = await readState();
    const pending = state.pending;
    if (!pending) return statusFromState(state);
    if (Date.now() - pending.startedAt >= LOGIN_TIMEOUT_MS) {
      return storeError("ChatGPT device login timed out.", state.tokens);
    }

    let response: Response;
    try {
      response = await fetchImpl(CODEX_DEVICE_TOKEN_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          device_auth_id: pending.deviceAuthId,
          user_code: pending.userCode,
        }),
      });
    } catch {
      // Transient network error during polling: reschedule instead of terminating the 15-minute login session
      const latest = await readState();
      if (latest.pending?.deviceAuthId !== pending.deviceAuthId) return statusFromState(latest);
      const nextPending: PendingLogin = {
        ...latest.pending,
        nextPollAt: Date.now() + (pending.intervalSeconds || 5) * 1000,
      };
      const next: ChatgptAuthState = { ...latest, pending: nextPending };
      await writeState(next);
      await schedulePoll(nextPending);
      return statusFromState(next);
    }

    const latest = await readState();
    if (latest.pending?.deviceAuthId !== pending.deviceAuthId) {
      return statusFromState(latest);
    }

    if (response.status === 403 || response.status === 404 || response.status === 429) {
      const retryAfterMs = parseRetryAfterMs(response.headers?.get?.("Retry-After"));
      const waitMs = retryAfterMs > 0 ? retryAfterMs : (pending.intervalSeconds || 5) * 1000;
      const nextPending: PendingLogin = { ...latest.pending, nextPollAt: Date.now() + waitMs };
      const next: ChatgptAuthState = { ...latest, pending: nextPending, error: undefined };
      await writeState(next);
      await schedulePoll(nextPending);
      return statusFromState(next);
    }
    if (!response.ok) {
      return storeError(
        await responseMessage(response, `OAuth polling failed (HTTP ${response.status}).`),
        latest.tokens,
      );
    }

    const payload = (await response.json().catch(() => null)) as Record<string, unknown> | null;
    const authCode = nonEmpty(payload?.authorization_code);
    const codeVerifier = nonEmpty(payload?.code_verifier);
    if (!authCode || !codeVerifier) {
      return storeError("Polling response missing authorization_code or code_verifier.", latest.tokens);
    }
    return exchangeAuthorizationCode(authCode, codeVerifier, latest, fetchImpl);
  };
  if (fetchImpl !== fetch) return run();
  const pending = run().finally(() => {
    if (pollInFlight === pending) pollInFlight = null;
  });
  pollInFlight = pending;
  return pending;
}

export async function cancelChatgptOauth(): Promise<ChatgptOauthStatus> {
  const state = await readState();
  await clearPoll();
  const next: ChatgptAuthState = state.tokens ? { tokens: state.tokens } : {};
  await writeState(next);
  return statusFromState(next);
}

export async function logoutChatgptOauth(): Promise<ChatgptOauthStatus> {
  await clearPoll();
  await writeState({});
  await chrome.storage?.local?.remove?.(CHATGPT_MODELS_STORAGE_KEY).catch?.(() => {});
  return statusFromState({});
}

export async function importCodexCliAuth(rawJson: unknown, now = Date.now()): Promise<ChatgptOauthStatus> {
  const rawStr = String(rawJson || "");
  if (rawStr.length > MAX_CODEX_AUTH_IMPORT_CHARS) {
    throw new Error("Codex auth.json payload exceeds maximum allowed size (64KB).");
  }
  let payload: unknown;
  try {
    payload = JSON.parse(rawStr.replace(/^\uFEFF/, ""));
  } catch (err) {
    throw new Error(`Codex auth.json invalid JSON: ${err instanceof Error ? err.message : String(err)}`);
  }
  const payloadObj = isRecord(payload) ? payload : undefined;
  const rawTokens = isRecord(payloadObj?.tokens) ? payloadObj.tokens : payloadObj;
  const accessToken = nonEmpty(rawTokens?.access_token);
  const refreshToken = nonEmpty(rawTokens?.refresh_token);
  if (!accessToken || !refreshToken) {
    throw new Error("Codex CLI auth.json is missing access_token or refresh_token.");
  }
  const claims = decodeJwtClaims(accessToken);
  if (!claims || typeof claims.exp !== "number" || !Number.isFinite(claims.exp)) {
    throw new Error("Codex CLI access_token must be a valid JWT with a numeric exp claim.");
  }
  if (isAccessTokenExpiring(accessToken, now, 0)) {
    throw new Error("Codex CLI access_token is already expired.");
  }
  const tokens: ChatgptTokens = {
    accessToken,
    refreshToken,
    idToken: nonEmpty(rawTokens?.id_token),
    tokenType: "Bearer",
    obtainedAt: now,
  };
  await clearPoll();
  await writeState({ tokens });
  return statusFromState({ tokens });
}

let refreshInFlight: Promise<ChatgptTokens> | null = null;

export async function refreshChatgptOauthTokens(
  fetchImpl: typeof fetch = fetch,
  staleAccessToken: string | null = null,
): Promise<ChatgptTokens> {
  if (refreshInFlight && fetchImpl === fetch) return refreshInFlight;
  const run = async (): Promise<ChatgptTokens> => {
    const state = await readState();
    const tokens = state.tokens;
    if (!tokens?.refreshToken) throw new Error("Not logged in to ChatGPT.");
    // Avoid redundant refresh if another concurrent request already rotated the access token
    if (staleAccessToken && tokens.accessToken && tokens.accessToken !== staleAccessToken && !isAccessTokenExpiring(tokens.accessToken)) {
      return tokens;
    }

    const response = await fetchImpl(CODEX_OAUTH_TOKEN_URL, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: tokens.refreshToken,
        client_id: CODEX_OAUTH_CLIENT_ID,
      }).toString(),
    });
    if (!response.ok) {
      throw new Error(await responseMessage(response, `ChatGPT token refresh failed (HTTP ${response.status}).`));
    }
    const payload = (await response.json().catch(() => null)) as Record<string, unknown> | null;
    const accessToken = nonEmpty(payload?.access_token);
    if (!accessToken) throw new Error("Token refresh response missing access_token.");
    const refreshed: ChatgptTokens = {
      accessToken,
      refreshToken: nonEmpty(payload?.refresh_token) || tokens.refreshToken,
      idToken: nonEmpty(payload?.id_token) || tokens.idToken,
      tokenType: nonEmpty(payload?.token_type) || tokens.tokenType,
      obtainedAt: Date.now(),
    };
    const latest = await readState();
    // Do not resurrect login if user logged out or switched accounts while refresh was in flight
    if (!latest.tokens?.refreshToken || latest.tokens.refreshToken !== tokens.refreshToken) {
      throw new Error("Logged out or switched account during token refresh.");
    }
    await writeState({ ...latest, tokens: refreshed });
    return refreshed;
  };
  if (fetchImpl !== fetch) return run();
  refreshInFlight = run().finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}

export async function getValidChatgptOauthTokens(fetchImpl: typeof fetch = fetch): Promise<ChatgptTokens> {
  const state = await readState();
  const tokens = state.tokens;
  if (!tokens) throw new Error("请先在设置中登录 ChatGPT OAuth 或导入 Codex auth.json。");
  return isAccessTokenExpiring(tokens.accessToken)
    ? refreshChatgptOauthTokens(fetchImpl)
    : tokens;
}

export function buildChatgptHeaders(tokens: ChatgptTokens): Record<string, string> {
  const accountId = decodeChatgptAccount(tokens.accessToken, tokens.idToken).accountId;
  const ver = globalThis.chrome?.runtime?.getManifest?.()?.version || "1.0.0";
  return {
    Authorization: `Bearer ${tokens.accessToken}`,
    ...(accountId ? { "ChatGPT-Account-ID": accountId } : {}),
    originator: "open-translate",
    "User-Agent": `open-translate/${ver}`,
    Accept: "text/event-stream",
    "Content-Type": "application/json",
  };
}

export async function getChatgptModels(force = false): Promise<string[]> {
  const now = Date.now();
  if (globalThis.chrome?.storage?.local) {
    const stored = await chrome.storage.local.get(CHATGPT_MODELS_STORAGE_KEY);
    const cached = stored[CHATGPT_MODELS_STORAGE_KEY] as { models?: string[]; fetchedAt?: number } | undefined;
    if (!force && cached?.models?.length && now - (cached.fetchedAt || 0) < MODEL_CACHE_MAX_AGE_MS) {
      return cached.models;
    }
  }
  try {
    const fetchModels = async (tok: ChatgptTokens) => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(new Error("Models fetch timeout")), 15000);
      try {
        return await fetch(CODEX_MODELS_URL, {
          headers: { ...buildChatgptHeaders(tok), Accept: "application/json" },
          signal: ctrl.signal,
        });
      } finally {
        clearTimeout(timer);
      }
    };
    let tokens = await getValidChatgptOauthTokens();
    let res = await fetchModels(tokens);
    if (res.status === 401) {
      tokens = await refreshChatgptOauthTokens(fetch, tokens.accessToken);
      res = await fetchModels(tokens);
    }
    if (res.ok) {
      const json = (await res.json()) as { models?: Array<{ slug?: string; visibility?: string; priority?: number }> } | null;
      const models = (json?.models || [])
        .filter((m): m is { slug: string; visibility?: string; priority?: number } =>
          typeof m?.slug === "string" && !/^(hide|hidden)$/i.test(String(m?.visibility || "")))
        .sort((a, b) => (a.priority ?? 9999) - (b.priority ?? 9999))
        .map((m) => m.slug.trim())
        .filter((v, i, arr) => v && arr.indexOf(v) === i);
      if (models.length) {
        if (globalThis.chrome?.storage?.local) {
          await chrome.storage.local.set({ [CHATGPT_MODELS_STORAGE_KEY]: { models, fetchedAt: now } });
        }
        return models;
      }
    }
  } catch {
    // fallback below
  }
  return [...CHATGPT_FALLBACK_MODELS];
}

/**
 * Parse one Codex SSE data payload into incremental delta text or throw on error event.
 */
export function parseCodexSseEvent(
  data: string,
  eventType?: string,
  { hasDelta = false }: { hasDelta?: boolean } = {},
): string {
  let event: Record<string, unknown>;
  try {
    event = JSON.parse(data) as Record<string, unknown>;
  } catch (err) {
    throw new Error(`ChatGPT SSE JSON parse error: ${err instanceof Error ? err.message : String(err)}`);
  }
  const type = typeof event?.type === "string" ? event.type : eventType;
  if (type === "response.output_text.delta") {
    return typeof event.delta === "string" ? event.delta : "";
  }
  if (type === "response.output_text.done") {
    if (!hasDelta && typeof event.text === "string" && event.text) {
      return event.text;
    }
    return "";
  }
  if (type === "error" || type === "response.failed") {
    const errObj = isRecord(event?.error) ? event.error : undefined;
    const respObj = isRecord(event?.response) ? event.response : undefined;
    const respErrObj = isRecord(respObj?.error) ? respObj.error : undefined;
    const msg =
      (typeof event?.message === "string" ? event.message : "") ||
      (typeof errObj?.message === "string" ? errObj.message : "") ||
      (typeof respErrObj?.message === "string" ? respErrObj.message : "") ||
      "ChatGPT Codex stream error.";
    throw new Error(msg);
  }
  return "";
}

async function readCodexSseStream(
  response: Response,
  onPartial?: (accumulated: string, delta: string) => void,
): Promise<string> {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let accumulated = "";
  let currentEvent: string | undefined = undefined;
  let receivedDelta = false;

  const processLine = (rawLine: string): void => {
    const line = rawLine.trim();
    if (!line) {
      currentEvent = undefined;
      return;
    }
    if (line.startsWith("event:")) {
      currentEvent = line.slice(6).trim();
      return;
    }
    if (!line.startsWith("data:")) return;
    const data = line.slice(5).trim();
    if (!data || data === "[DONE]") return;
    const delta = parseCodexSseEvent(data, currentEvent, { hasDelta: receivedDelta });
    if (delta) {
      receivedDelta = true;
      accumulated += delta;
      if (onPartial) onPartial(accumulated, delta);
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";
      for (const rawLine of lines) processLine(rawLine);
    }
    buffer += decoder.decode();
    if (buffer.trim()) {
      for (const rawLine of buffer.split(/\r?\n/)) processLine(rawLine);
    }
  } finally {
    reader.cancel().catch(() => {});
  }
  return accumulated.trim();
}

export async function callChatgptCodex({
  systemPrompt,
  messages,
  model,
  reasoningEffort = "low",
  signal,
  onPartial,
}: CallChatgptCodexOptions): Promise<string> {
  const tokens = await getValidChatgptOauthTokens();
  const chosenModel = model || "gpt-5.4-mini";
  const body = {
    model: chosenModel,
    reasoning: { effort: clampEffort(reasoningEffort, chosenModel) },
    instructions: systemPrompt || "You are a helpful bilingual translation assistant.",
    input: (messages || []).map((m) => ({
      role: m.role === "assistant" ? "assistant" : "user",
      content: [
        {
          type: m.role === "assistant" ? "output_text" : "input_text",
          text: String(m.content ?? ""),
        },
      ],
    })),
    store: false,
    stream: true,
  };

  const fetchWithTimeout = async (tok: ChatgptTokens) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(new Error("ChatGPT Codex request timeout")), 90000);
    const onAbort = () => ctrl.abort(signal?.reason);
    if (signal?.aborted) ctrl.abort(signal.reason);
    else signal?.addEventListener("abort", onAbort, { once: true });
    try {
      const r = await fetch(CODEX_RESPONSES_URL, {
        method: "POST",
        headers: buildChatgptHeaders(tok),
        body: JSON.stringify(body),
        signal: ctrl.signal,
      });
      return { res: r, cleanup: () => { clearTimeout(timer); signal?.removeEventListener("abort", onAbort); } };
    } catch (err) {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      throw err;
    }
  };

  let handle = await fetchWithTimeout(tokens);
  if (handle.res.status === 401) {
    handle.cleanup();
    const refreshed = await refreshChatgptOauthTokens(fetch, tokens.accessToken);
    handle = await fetchWithTimeout(refreshed);
  }
  try {
    if (!handle.res.ok) {
      const errText = await handle.res.text().catch(() => "");
      const err: HttpError = new Error(`ChatGPT Codex error ${handle.res.status}: ${errText.slice(0, 300)}`);
      err.status = handle.res.status;
      const raMs = parseRetryAfterMs(handle.res.headers?.get?.("retry-after"));
      if (raMs > 0) err.retryAfterMs = raMs;
      throw err;
    }
    return await readCodexSseStream(handle.res, onPartial);
  } finally {
    handle.cleanup();
  }
}

export function registerChatgptOauthPolling(): () => void {
  if (!globalThis.chrome?.alarms?.onAlarm) return () => {};
  const onAlarm = (alarm: chrome.alarms.Alarm) => {
    if (alarm?.name === CHATGPT_AUTH_ALARM) {
      pollChatgptOauth().catch(() => {});
    }
  };
  chrome.alarms.onAlarm.addListener(onAlarm);
  // Restore pending OAuth polling alarm if SW restarted after browser restart or alarm eviction
  readState()
    .then(async (state) => {
      if (!state.pending) return;
      if (Date.now() - state.pending.startedAt >= LOGIN_TIMEOUT_MS) {
        await storeError("ChatGPT device login expired after 15 minutes.", state.tokens);
        return;
      }
      const existing = await chrome.alarms.get?.(CHATGPT_AUTH_ALARM).catch(() => null);
      if (!existing) {
        await schedulePoll(state.pending);
      }
    })
    .catch(() => {});
  return () => chrome.alarms.onAlarm.removeListener(onAlarm);
}
