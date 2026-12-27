const buckets = new Map<string, { count: number; resetAt: number }>();

/** Limitador simples em memória (por processo) para travar abuso de cadastro/login. */
export function rateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const entry = buckets.get(key);

  if (!entry || entry.resetAt < now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }

  if (entry.count >= limit) return false;
  entry.count += 1;
  return true;
}

/** Consulta se a chave já estourou o limite, sem incrementar o contador. */
export function isBlocked(key: string, limit: number): boolean {
  const entry = buckets.get(key);
  if (!entry || entry.resetAt < Date.now()) return false;
  return entry.count >= limit;
}

/** Zera o contador (ex.: depois de um login correto). */
export function clearLimit(key: string): void {
  buckets.delete(key);
}

export function clientIp(request: Request): string {
  const headers = request.headers;
  return (
    headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    headers.get("x-real-ip") ??
    "desconhecido"
  );
}

export function tooManyRequests() {
  return Response.json(
    { ok: false, error: "Muitas tentativas. Aguarde um minuto e tente novamente." },
    { status: 429 },
  );
}
