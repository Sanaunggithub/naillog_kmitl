import { apiGet, apiPost } from "@/lib/api-client";

export type SystemAdminUser = {
  id: string;
  firstName: string;
  lastName: string;
  title: string | null;
  status: "active" | "disabled";
  emails: Array<{ email: string; active: boolean }>;
  systemAdmin: boolean;
  hospitals: Array<{
    id: string;
    name: string;
    status: string;
    membershipStatus: string;
    roles: string[];
  }>;
};

type SystemUserListResponse = {
  items: SystemAdminUser[];
  nextCursor: string | null;
};

export async function listSystemUsers(
  search?: string,
  limit = 100,
): Promise<SystemAdminUser[]> {
  const users: SystemAdminUser[] = [];
  let cursor: string | null = null;

  do {
    const params = new URLSearchParams({ limit: String(limit) });
    const term = search?.trim();
    if (term) params.set("search", term);
    if (cursor) params.set("cursor", cursor);

    const page = await apiGet<SystemUserListResponse>(
      `/system-admin/users?${params.toString()}`,
    );
    users.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor);

  return users;
}

export function assignSystemAdmin(
  userId: string,
  email: string,
): Promise<{ userId: string; systemAdmin: boolean }> {
  return apiPost<{ userId: string; systemAdmin: boolean }>(
    `/system-admin/users/${userId}/system-admin`,
    { email },
  );
}

export function assignHospitalAdmin(
  userId: string,
  hospitalId: string,
  email?: string,
): Promise<{ userId: string; hospitalId: string; role: string }> {
  return apiPost<{ userId: string; hospitalId: string; role: string }>(
    `/system-admin/users/${userId}/hospitals/${hospitalId}/hospital-admin`,
    email ? { email } : {},
  );
}
