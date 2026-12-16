-- The workspaces read policy queries workspace_members, whose policies queried workspaces again.
-- Postgres rejects that cycle with "infinite recursion detected in policy". This ownership check
-- runs as its definer, outside RLS, which breaks the cycle without widening access.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create or replace function private.is_workspace_owner(target_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.workspaces workspace
    where workspace.id = target_workspace_id and workspace.owner_id = (select auth.uid())
  );
$$;
revoke all on function private.is_workspace_owner(uuid) from public;
grant execute on function private.is_workspace_owner(uuid) to authenticated;

drop policy if exists workspace_members_member_read on public.workspace_members;
create policy workspace_members_member_read on public.workspace_members for select to authenticated
  using (user_id = (select auth.uid()) or private.is_workspace_owner(workspace_id));
drop policy if exists workspace_members_owner_insert on public.workspace_members;
create policy workspace_members_owner_insert on public.workspace_members for insert to authenticated
  with check (private.is_workspace_owner(workspace_id));
drop policy if exists workspace_members_owner_update on public.workspace_members;
create policy workspace_members_owner_update on public.workspace_members for update to authenticated
  using (private.is_workspace_owner(workspace_id))
  with check (private.is_workspace_owner(workspace_id));
drop policy if exists workspace_members_owner_delete on public.workspace_members;
create policy workspace_members_owner_delete on public.workspace_members for delete to authenticated
  using (private.is_workspace_owner(workspace_id));
