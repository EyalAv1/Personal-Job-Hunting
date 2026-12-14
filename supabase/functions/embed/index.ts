// Turns texts into 384-number embeddings with the gte-small model built into Supabase Edge Functions
// (no outside API or key). Called only by the job search server with a Supabase secret key in the
// `apikey` header. Deploy with verify_jwt = false: secret keys aren't JWTs, so this checks the key itself.
// Body: { "texts": ["...", ...] } (at most 16). Reply: { "embeddings": [[...384 numbers], ...] }
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const model = new Supabase.ai.Session("gte-small");
const MAX_TEXTS = 16;
// gte-small reads at most 512 tokens; longer input is cut anyway.
const MAX_CHARS = 3000;

function allowedKeys(): string[] {
  const keys: string[] = [];
  try {
    keys.push(...(Object.values(JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}")) as string[]));
  } catch {
    // ignore a malformed value
  }
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) keys.push(legacy);
  return keys.filter(Boolean);
}

Deno.serve(async (req) => {
  const key = req.headers.get("apikey") ?? req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (req.method !== "POST" || !key || !allowedKeys().includes(key)) {
    return new Response("unauthorized", { status: 401 });
  }
  const body = await req.json().catch(() => null);
  const texts = body?.texts;
  if (!Array.isArray(texts) || texts.length === 0 || texts.length > MAX_TEXTS || texts.some((t) => typeof t !== "string")) {
    return new Response(`send {"texts": [1-${MAX_TEXTS} strings]}`, { status: 400 });
  }
  const embeddings: number[][] = [];
  for (const t of texts as string[]) {
    embeddings.push((await model.run(t.slice(0, MAX_CHARS) || " ", { mean_pool: true, normalize: true })) as number[]);
  }
  return Response.json({ embeddings });
});
