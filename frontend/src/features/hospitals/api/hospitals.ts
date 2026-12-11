import { apiDelete, apiGet, apiPatch, apiPost } from "@/lib/api-client";

export type SystemHospital = {
  id: string;
  nameEn: string;
  address: string;
  phoneNumber: string;
  status: "active" | "deleted";
  counts: {
    hospitalAdmins: number;
    doctors: number;
    staff: number;
    patients: number;
  };
};

export type SystemHospitalList = {
  items: SystemHospital[];
  nextCursor: string | null;
};

export type CreateSystemHospitalInput = {
  nameEn: string;
  address: string;
  phone: string;
};

export function listSystemHospitals(limit = 100): Promise<SystemHospitalList> {
  return fetchAllSystemHospitals(limit);
}

async function fetchAllSystemHospitals(limit: number): Promise<SystemHospitalList> {
  const items: SystemHospital[] = [];
  let cursor: string | null = null;

  do {
    const params = new URLSearchParams({ limit: String(limit) });
    if (cursor) params.set("cursor", cursor);
    const page = await apiGet<SystemHospitalList>(
      `/system-admin/hospitals?${params.toString()}`,
    );
    items.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor);

  return { items, nextCursor: null };
}

export function createSystemHospital(
  input: CreateSystemHospitalInput,
): Promise<SystemHospital> {
  return apiPost<SystemHospital>("/system-admin/hospitals", input);
}

export function updateSystemHospital(
  id: string,
  input: CreateSystemHospitalInput,
): Promise<SystemHospital> {
  return apiPatch<SystemHospital>(`/system-admin/hospitals/${id}`, input);
}

export function deleteSystemHospital(
  id: string,
): Promise<{ id: string; status: "deleted" }> {
  return apiDelete<{ id: string; status: "deleted" }>(
    `/system-admin/hospitals/${id}`,
  );
}
