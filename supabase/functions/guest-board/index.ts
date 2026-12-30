// Supabase Edge Function: guest-board
// Validates a hashed magic-link token and returns ONLY client-safe board data
// (no internal tasks, conflicts, or other projects).
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.47.10';

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405 });
  }

  const token = req.headers.get('x-dotted-token')?.trim() ?? '';
  if (token.length < 24) {
    return new Response(JSON.stringify({ error: 'Missing or invalid review token' }), { status: 401 });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const admin = createClient(supabaseUrl, serviceKey);

  const tokenHash = await sha256Hex(token);
  const { data: link, error: linkErr } = await admin
    .from('share_links')
    .select('id, project_id, expires_at, revoked_at')
    .eq('token_hash', tokenHash)
    .maybeSingle();

  if (linkErr || !link) {
    return new Response(JSON.stringify({ error: 'Review link not found' }), { status: 404 });
  }
  if (link.revoked_at) {
    return new Response(JSON.stringify({ error: 'This review link has been revoked' }), { status: 403 });
  }
  if (new Date(link.expires_at).getTime() < Date.now()) {
    return new Response(JSON.stringify({ error: 'This review link has expired' }), { status: 410 });
  }

  // Update last_used_at asynchronously without blocking guest view
  void admin.from('share_links').update({ last_used_at: new Date().toISOString() }).eq('id', link.id);

  // Return strictly client-scoped fields (never tasks or conflicts)
  const { data: project } = await admin
    .from('projects')
    .select('id, title, client_name, revision_limit, ai_enabled, final_approver_name')
    .eq('id', link.project_id)
    .single();

  const { data: versions } = await admin
    .from('versions')
    .select('id, version_number, label, status, counts_as_revision, waived_as_designer_error, waiver_note, changelog, published_at, locked_at')
    .eq('project_id', link.project_id)
    .not('published_at', 'is', null)
    .order('version_number', { ascending: false });

  return new Response(JSON.stringify({ project, versions: versions ?? [] }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
});
