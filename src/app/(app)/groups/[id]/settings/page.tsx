import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { z } from "zod";
import {
  AddFriendToGroupCard,
  type AddableFriendOption,
} from "@/components/groups/add-friend-to-group-card";
import { DeleteGroupCard } from "@/components/groups/group-lifecycle-actions";
import {
  AdminInviteCodeCard,
  GroupEditForm,
  MemberAdminList,
} from "@/components/groups/group-settings-client";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAuthenticatedMember } from "@/lib/auth/session";
import type { FriendListItem } from "@/lib/friends/actions";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata = {
  title: "Group Settings",
};

export default async function GroupSettingsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const member = await requireAuthenticatedMember(
    `/login?next=/groups/${id}/settings`,
  );
  const supabase = await createSupabaseServerClient();

  const { data: group } = await supabase
    .from("groups")
    .select("id, name, category, description")
    .eq("id", id)
    .maybeSingle();

  if (!group) notFound();

  const { data: rawMembers } = await supabase
    .from("group_members")
    .select("user_id, role")
    .eq("group_id", id);

  const memberList = rawMembers ?? [];
  const myRole = memberList.find((m) => m.user_id === member.id)?.role;
  if (myRole !== "admin") {
    redirect(`/groups/${id}`);
  }

  const userIds = memberList.map((m) => m.user_id);
  const memberIdSet = new Set(userIds);
  const [{ data: profiles }, { data: friendshipRows }] = await Promise.all([
    userIds.length > 0
      ? supabase
          .from("profiles")
          .select("id, display_name, username")
          .in("id", userIds)
      : Promise.resolve({ data: [] }),
    supabase.rpc("get_my_friendships"),
  ]);

  const addableFriends: AddableFriendOption[] = (
    (friendshipRows ?? []) as FriendListItem[]
  )
    .filter((f) => f.status === "accepted" && !memberIdSet.has(f.friend_user_id))
    .map((f) => ({
      id: f.friend_user_id,
      displayName: f.display_name,
      username: f.username,
    }));

  const profileMap = new Map((profiles ?? []).map((p) => [p.id, p]));
  const members = memberList.map((m) => ({
    userId: m.user_id,
    displayName: profileMap.get(m.user_id)?.display_name ?? "Member",
    username: profileMap.get(m.user_id)?.username ?? "member",
    role: m.role === "admin" ? ("admin" as const) : ("member" as const),
  }));

  return (
    <div className="space-y-5 sm:space-y-6 max-w-3xl">
      <Link
        href={`/groups/${id}`}
        className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-text-secondary hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to {group.name}
      </Link>

      <PageHeader
        title="Group settings"
        description="Manage group metadata, admin-only invitation code, and membership."
      />

      <AdminInviteCodeCard groupId={group.id} />

      <AddFriendToGroupCard groupId={group.id} friends={addableFriends} />

      <Card padding="md" className="space-y-4">
        <CardHeader className="mb-0">
          <div>
            <CardTitle>Group details</CardTitle>
            <CardDescription>Update name, category, or description</CardDescription>
          </div>
        </CardHeader>
        <GroupEditForm
          groupId={group.id}
          name={group.name}
          category={group.category}
          description={group.description}
        />
      </Card>

      <Card id="manage-members" padding="md" className="space-y-4 scroll-mt-20">
        <CardHeader className="mb-0">
          <div>
            <CardTitle>Manage members</CardTitle>
            <CardDescription>
              A group can never lose its final administrator.
            </CardDescription>
          </div>
        </CardHeader>
        <MemberAdminList
          groupId={group.id}
          currentUserId={member.id}
          members={members}
        />
      </Card>

      <DeleteGroupCard groupId={group.id} groupName={group.name} />
    </div>
  );
}
