import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const migration0005 = readFileSync(
  new URL("../supabase/migrations/0005_friends_system.sql", import.meta.url),
  "utf8",
);

describe("Phase 1 Friends SQL migration security invariants (0005_friends_system.sql)", () => {
  it("enforces canonical ordered pair and unique constraint to prevent duplicate friendships", () => {
    assert.match(migration0005, /constraint friendships_ordered_pair check \(user_low_id < user_high_id\)/i);
    assert.match(migration0005, /constraint friendships_unique_pair unique \(user_low_id, user_high_id\)/i);
  });

  it("preserves friendship history via soft-removal statuses instead of DELETE", () => {
    assert.match(
      migration0005,
      /status in \('pending', 'accepted', 'rejected', 'cancelled', 'removed'\)/i,
    );
    assert.match(migration0005, /removed_by uuid references public\.profiles/i);
    assert.match(migration0005, /removed_at timestamptz/i);
    // Must not hard-delete rows from public.friendships inside RPCs
    assert.doesNotMatch(migration0005, /delete from public\.friendships/i);
  });

  it("enables RLS and restricts direct client mutations on public.friendships", () => {
    assert.match(migration0005, /alter table public\.friendships enable row level security/i);
    assert.match(
      migration0005,
      /revoke insert, update, delete on table public\.friendships from public, anon, authenticated/i,
    );
    assert.match(
      migration0005,
      /using \(auth\.uid\(\) = user_low_id or auth\.uid\(\) = user_high_id\)/i,
    );
  });

  it("guards username search against dumping, wildcards, self-lookup, and deleted accounts", () => {
    assert.match(migration0005, /if char_length\(v_clean\) < 2 then/i);
    assert.match(migration0005, /where p\.id <> v_caller/i);
    assert.match(migration0005, /and p\.deleted_at is null/i);
    assert.match(migration0005, /escape '\\'/i);
    assert.match(migration0005, /limit 20/i);
  });

  it("prevents self-requests, self-accepts, and concurrent duplicate races with FOR UPDATE", () => {
    assert.match(migration0005, /p_target_user_id = v_caller/i);
    assert.match(migration0005, /if v_row\.requested_by = v_caller then/i);
    assert.match(migration0005, /for update/i);
    assert.match(migration0005, /if v_row\.requested_by <> v_caller then/i);
  });

  it("fixes search_path and revokes anon/public execution on all RPCs", () => {
    const rpcNames = [
      "are_friends\\(uuid, uuid\\)",
      "search_users_by_username\\(text\\)",
      "get_my_friendships\\(\\)",
      "send_friend_request\\(uuid\\)",
      "respond_friend_request\\(uuid, text\\)",
      "cancel_friend_request\\(uuid\\)",
      "remove_friend\\(uuid\\)",
    ];
    for (const sig of rpcNames) {
      assert.match(
        migration0005,
        new RegExp(`revoke all on function public\\.${sig} from public, anon`, "i"),
      );
      assert.match(
        migration0005,
        new RegExp(`grant execute on function public\\.${sig} to authenticated`, "i"),
      );
    }
    assert.match(migration0005, /set search_path = public, pg_temp/i);
  });

  it("extends notifications.type for friend_request and friend_accepted events", () => {
    assert.match(migration0005, /'friend_request'/i);
    assert.match(migration0005, /'friend_accepted'/i);
  });
});
