import { apiGet } from "@/lib/api-client";

export interface CurrentConsentStatement {
  version: string;
  effectiveAt: string | null;
  translations: Record<string, string>;
}

export async function getCurrentConsentStatement(): Promise<CurrentConsentStatement> {
  return apiGet<CurrentConsentStatement>("/consent/current");
}
