import { deleteAccount } from "./deleteAccount.ts";

const headers = {
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Origin": "*",
  "Content-Type": "application/json",
};

Deno.serve(async (request: Request): Promise<Response> => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "POST")
    return new Response(JSON.stringify({ error: "Only POST is supported." }), {
      status: 405,
      headers,
    });
  const body = (await request.json().catch(() => null)) as { password?: unknown } | null;
  const { status, error } = await deleteAccount(
    request.headers.get("Authorization"),
    body?.password,
    {
      supabaseUrl: Deno.env.get("SUPABASE_URL"),
      anonKey: Deno.env.get("SUPABASE_ANON_KEY"),
      serviceRoleKey: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
    },
  );
  return new Response(JSON.stringify({ error }), { status, headers });
});
