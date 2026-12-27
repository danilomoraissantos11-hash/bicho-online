import crypto from "node:crypto";
import QRCode from "qrcode";
import { resolveSecret } from "@/lib/settings";
import { onlyDigits } from "@/lib/cpf";

/**
 * SyncPay — API pública v1 (https://api.syncpayments.com.br/api/partner/v1)
 *
 * Autenticação em 2 passos:
 *   1) POST /auth-token com client_id + client_secret → access_token (vale 1 hora)
 *   2) Authorization: Bearer <access_token> nas demais chamadas
 *
 * Pix: POST /cash-in → { pix_code (copia e cola), identifier }
 * Status: GET /transaction/{identifier} → pending | completed | failed | refunded | med
 * Webhook: chega com Authorization: Bearer <token do webhook> (não tem HMAC)
 */

const BASE_URL = "https://api.syncpayments.com.br/api/partner/v1";
const TOKEN_SAFETY_MS = 5 * 60 * 1000; // renova 5 min antes de expirar

export type SyncPayCharge = {
  id: string;
  status: string;
  brCode: string;
  brCodeBase64: string;
  expiresAt: string | null;
};

export type SyncPayStatus = {
  id: string;
  status: string;
};

export type SyncPayDiagnosis = {
  configured: boolean;
  missing: string[];
  authOk: boolean;
  balance: number | null;
  message: string;
};

let tokenCache: { token: string; expiresAt: number } | null = null;

async function credentials(): Promise<{ clientId: string; clientSecret: string }> {
  const clientId = (await resolveSecret("SYNCPAY_CLIENT_ID")) ?? "";
  const clientSecret = (await resolveSecret("SYNCPAY_CLIENT_SECRET")) ?? "";
  return { clientId, clientSecret };
}

export async function isSyncPayConfigured(): Promise<boolean> {
  const { clientId, clientSecret } = await credentials();
  return Boolean(clientId && clientSecret);
}

/** Gera (ou reaproveita) o access token. Vale 1 hora. */
async function accessToken(force = false): Promise<string | null> {
  if (!force && tokenCache && Date.now() < tokenCache.expiresAt - TOKEN_SAFETY_MS) {
    return tokenCache.token;
  }

  const { clientId, clientSecret } = await credentials();
  if (!clientId || !clientSecret) return null;

  try {
    const response = await fetch(`${BASE_URL}/auth-token`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ client_id: clientId, client_secret: clientSecret }),
      cache: "no-store",
      signal: AbortSignal.timeout(12000),
    });
    const json = (await response.json()) as {
      access_token?: string;
      expires_in?: number;
      error?: string;
      error_description?: string;
    };
    if (!response.ok || !json.access_token) {
      console.error(
        "SyncPay auth falhou:",
        response.status,
        json.error_description ?? json.error ?? "",
      );
      tokenCache = null;
      return null;
    }
    const ttl = (json.expires_in ?? 3600) * 1000;
    tokenCache = { token: json.access_token, expiresAt: Date.now() + ttl };
    return json.access_token;
  } catch (error) {
    console.error("SyncPay auth request falhou:", error);
    return null;
  }
}

type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number; error: string };

async function call<T>(
  path: string,
  init: { method: "GET" | "POST"; body?: unknown },
  retry = true,
): Promise<ApiResult<T>> {
  const token = await accessToken();
  if (!token) {
    return { ok: false, status: 401, error: "SyncPay sem credenciais (client_id / client_secret)." };
  }

  try {
    const response = await fetch(`${BASE_URL}${path}`, {
      method: init.method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
        ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });

    // Token expirado/revogado → renova uma vez e repete.
    if (response.status === 401 && retry) {
      tokenCache = null;
      return call<T>(path, init, false);
    }

    const text = await response.text();
    let json: (T & { message?: string; error?: string; errors?: Record<string, string[]> }) | null =
      null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }

    if (!response.ok || !json) {
      const message =
        json?.message ??
        json?.error ??
        (json?.errors ? Object.values(json.errors).flat().join(" ") : "") ??
        "";
      console.error("SyncPay erro", path, response.status, message);
      return { ok: false, status: response.status, error: message || `HTTP ${response.status}` };
    }

    return { ok: true, data: json };
  } catch (error) {
    console.error("SyncPay request falhou", path, error);
    return { ok: false, status: 0, error: "Falha de rede ao falar com a SyncPay." };
  }
}

/** Normaliza a resposta do /cash-in (aceita envelope data/transaction). */
function pickCharge(payload: unknown): { identifier?: string; pixCode?: string } {
  const root = (payload ?? {}) as Record<string, unknown>;
  const blocks = [
    root,
    root.data,
    root.transaction,
    root.cash_in,
    root.cashin,
    (root.data as Record<string, unknown> | undefined)?.transaction,
  ].filter(Boolean) as Record<string, unknown>[];

  for (const block of blocks) {
    const identifier =
      (block.identifier as string) ??
      (block.reference_id as string) ??
      (block.transaction_id as string) ??
      (block.id as string);
    const pixCode = (block.pix_code as string) ?? (block.pixCode as string) ?? (block.qr_code as string);
    if (identifier || pixCode) return { identifier, pixCode };
  }
  return {};
}

/** Cria uma cobrança Pix e devolve o copia e cola + QR Code. */
export async function createPixCharge(input: {
  amountCents: number;
  description: string;
  externalId: string;
  client?: { name?: string; cpf?: string; email?: string; phone?: string };
  webhookUrl?: string;
}): Promise<{ charge?: SyncPayCharge; error?: string }> {
  const amount = Number((input.amountCents / 100).toFixed(2));
  if (amount < 1) return { error: "O valor mínimo da cobrança na SyncPay é R$ 1,00." };

  // Diagnóstico preciso antes de chamar a API: a SyncPay exige DUAS credenciais.
  const { clientId, clientSecret } = await credentials();
  const falta: string[] = [];
  if (!clientId) falta.push("SYNCPAY_CLIENT_ID");
  if (!clientSecret) falta.push("SYNCPAY_CLIENT_SECRET");
  if (falta.length > 0) {
    return {
      error: `SyncPay sem credenciais: falta ${falta.join(" e ")}. No painel: Developer → API. A SyncPay usa client_id + client_secret (uma chave só não autentica).`,
    };
  }

  const result = await call<Record<string, unknown>>("/cash-in", {
    method: "POST",
    body: {
      amount,
      description: input.description.slice(0, 120),
      ...(input.webhookUrl ? { webhook_url: input.webhookUrl } : {}),
      client: {
        name: input.client?.name || "Cliente Bicho Online",
        // A SyncPay exige CPF só com números (11 dígitos) e telefone numérico.
        cpf: onlyDigits(input.client?.cpf ?? "") || undefined,
        email: input.client?.email || undefined,
        phone: onlyDigits(input.client?.phone ?? "") || undefined,
      },
    },
  });

  if (!result.ok) {
    const isAuth = result.status === 401 || result.status === 403;
    return {
      error: isAuth
        ? "SyncPay recusou as credenciais. Confira client_id e client_secret no painel (Developer → API)."
        : result.status === 422
          ? `SyncPay recusou a cobrança: ${result.error || "verifique se a conta está aprovada"}.`
          : `Não foi possível criar a cobrança Pix: ${result.error}`,
    };
  }

  const { identifier, pixCode } = pickCharge(result.data);
  if (!identifier || !pixCode) {
    console.error("SyncPay cash-in sem identifier/pix_code:", JSON.stringify(result.data).slice(0, 300));
    return { error: "SyncPay não devolveu o Pix (identifier/pix_code ausentes)." };
  }

  const brCodeBase64 = await QRCode.toDataURL(pixCode, {
    width: 420,
    margin: 1,
    errorCorrectionLevel: "M",
    color: { dark: "#04150d", light: "#ffffff" },
  });

  return {
    charge: { id: identifier, status: "pending", brCode: pixCode, brCodeBase64, expiresAt: null },
  };
}

/** Consulta o status real da transação. */
export async function checkPixCharge(identifier: string): Promise<SyncPayStatus | null> {
  const result = await call<Record<string, unknown>>(
    `/transaction/${encodeURIComponent(identifier)}`,
    { method: "GET" },
  );
  if (!result.ok) return null;

  const root = result.data as Record<string, unknown>;
  const blocks = [root, root.data, root.transaction].filter(Boolean) as Record<string, unknown>[];
  for (const block of blocks) {
    const status = (block.status as string) ?? undefined;
    if (status) return { id: identifier, status };
  }
  return null;
}

export function isPaidStatus(status: string): boolean {
  const normalized = (status ?? "").toLowerCase();
  return normalized === "completed" || normalized === "paid" || normalized === "approved";
}

/** Saldo da conta na SyncPay (usado no diagnóstico do painel). */
export async function fetchBalance(): Promise<number | null> {
  const result = await call<Record<string, unknown>>("/balance", { method: "GET" });
  if (!result.ok) return null;
  const root = result.data as Record<string, unknown>;
  const candidates = [
    root.balance,
    root.available,
    (root.data as Record<string, unknown> | undefined)?.balance,
    (root.data as Record<string, unknown> | undefined)?.available,
  ];
  for (const value of candidates) {
    if (typeof value === "number") return value;
    if (typeof value === "string" && value.trim() !== "" && !Number.isNaN(Number(value))) {
      return Number(value);
    }
  }
  return null;
}

/**
 * Valida a entrega do webhook da SyncPay.
 * A SyncPay envia o segredo em `Authorization: Bearer <token>` (não há HMAC).
 * Também aceitamos `?webhookSecret=` na URL, para facilitar o cadastro.
 */
export async function verifyWebhook(input: {
  authorization: string | null;
  receivedSecret: string | null;
}): Promise<{ ok: boolean; reason?: string }> {
  const expected = await resolveSecret("SYNCPAY_WEBHOOK_TOKEN");
  const providedFromHeader = (input.authorization ?? "").replace(/^Bearer\s+/i, "").trim();
  const provided = providedFromHeader || (input.receivedSecret ?? "").trim();

  if (!expected) {
    // Fail-closed: sem segredo configurado, nenhum webhook pode creditar saldo.
    return { ok: false, reason: "segredo do webhook não configurado" };
  }
  if (!provided) return { ok: false, reason: "segredo ausente" };

  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, reason: "segredo inválido" };
  }
  return { ok: true };
}

/** Lê identifier + status do payload de webhook (tolerante a variações). */
export function parseWebhook(payload: unknown): { identifier?: string; status?: string } {
  const root = (payload ?? {}) as Record<string, unknown>;
  const candidates = [
    root,
    root.data,
    root.transaction,
    root.cash_in,
    root.cashin,
    (root.data as Record<string, unknown> | undefined)?.transaction,
    (root.data as Record<string, unknown> | undefined)?.cash_in,
  ].filter(Boolean) as Record<string, unknown>[];

  let identifier: string | undefined;
  let status: string | undefined;
  for (const block of candidates) {
    identifier ??=
      (block.identifier as string) ??
      (block.reference_id as string) ??
      (block.transaction_id as string) ??
      (block.id as string);
    status ??= block.status as string;
  }
  return { identifier, status };
}

/** Diagnóstico para o painel: mostra exatamente o que falta. */
export async function diagnoseSyncPay(): Promise<SyncPayDiagnosis> {
  const { clientId, clientSecret } = await credentials();
  const missing: string[] = [];
  if (!clientId) missing.push("SYNCPAY_CLIENT_ID");
  if (!clientSecret) missing.push("SYNCPAY_CLIENT_SECRET");

  if (missing.length > 0) {
    return {
      configured: false,
      missing,
      authOk: false,
      balance: null,
      message: `Falta ${missing.join(" e ")}. No painel da SyncPay: Developer → API → Fazer login e gerar as credenciais. A SyncPay usa DUAS credenciais (client_id e client_secret) — uma chave só não autentica.`,
    };
  }

  const token = await accessToken(true);
  if (!token) {
    return {
      configured: true,
      missing: [],
      authOk: false,
      balance: null,
      message:
        "Credenciais recusadas (401 invalid_client). Confira client_id e client_secret. Atenção: se você copiou só uma chave (ex.: um UUID solto), falta o par completo. Também é preciso liberar o IP do servidor e ter a conta aprovada para transacionar.",
    };
  }

  const balance = await fetchBalance();
  return {
    configured: true,
    missing: [],
    authOk: true,
    balance,
    message:
      balance === null
        ? "Autenticação OK na SyncPay, mas não foi possível ler o saldo (verifique se a permissão de leitura está liberada)."
        : "SyncPay conectada e autenticada.",
  };
}

export const SYNCPAY_WEBHOOK_PATH = "/api/pix/webhook";
