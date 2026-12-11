"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { ApiClientError } from "@/lib/api-client";
import {
  getMe,
  type AuthMeResponse,
  type AuthMeUser,
  type AuthRole,
} from "@/features/auth/api/get-me";

type IdentitySnapshot =
  | { status: "loading" }
  | { status: "ready"; identity: AuthMeResponse }
  | { status: "error" }
  | { status: "unauthorized" };

const initialSnapshot: IdentitySnapshot = { status: "loading" };
let identitySnapshot: IdentitySnapshot = initialSnapshot;
let identityRequest: Promise<void> | null = null;
let identityGeneration = 0;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot() {
  return identitySnapshot;
}

function publish(snapshot: IdentitySnapshot) {
  identitySnapshot = snapshot;
  listeners.forEach((listener) => listener());
}

export function clearClinicalIdentity() {
  identityGeneration += 1;
  identityRequest = null;
  publish(initialSnapshot);
}

function loadIdentity(force = false): Promise<void> {
  if (identityRequest) return identityRequest;
  if (
    !force &&
    (identitySnapshot.status === "ready" ||
      identitySnapshot.status === "error" ||
      identitySnapshot.status === "unauthorized")
  ) {
    return Promise.resolve();
  }

  publish({ status: "loading" });
  const generation = identityGeneration;
  identityRequest = getMe()
    .then((identity) => {
      if (generation === identityGeneration) publish({ status: "ready", identity });
    })
    .catch((error: unknown) => {
      if (generation === identityGeneration) {
        publish({
          status:
            error instanceof ApiClientError && error.status === 401
              ? "unauthorized"
              : "error",
        });
      }
    })
    .finally(() => {
      if (generation === identityGeneration) identityRequest = null;
    });

  return identityRequest;
}

export function refreshClinicalIdentity(): Promise<void> {
  return loadIdentity(true);
}

export function getClinicalDisplayName(
  user: Pick<AuthMeUser, "firstName" | "lastName" | "title">,
): string {
  const name = [user.firstName.trim(), user.lastName.trim()]
    .filter(Boolean)
    .join(" ");
  const title = user.title?.trim();
  return [title, name].filter(Boolean).join(" ");
}

export function getClinicalInitials(
  user: Pick<AuthMeUser, "firstName" | "lastName">,
): string {
  const firstNameInitial = Array.from(user.firstName.trim())[0] ?? "";
  const lastNameInitial = Array.from(user.lastName.trim())[0] ?? "";
  return `${firstNameInitial}${lastNameInitial}`.toLocaleUpperCase() || "?";
}

export function getClinicalRoleLabel(role: AuthRole): string {
  switch (role) {
    case "doctor":
      return "Doctor";
    case "hospital_staff":
      return "Hospital staff";
    case "hospital_admin":
      return "Hospital admin";
    case "system_admin":
      return "System admin";
  }
}

export default function useClinicalIdentity() {
  const router = useRouter();
  const snapshot = useSyncExternalStore(
    subscribe,
    getSnapshot,
    () => initialSnapshot,
  );

  useEffect(() => {
    void loadIdentity();
  }, []);

  useEffect(() => {
    if (snapshot.status === "unauthorized") {
      router.replace("/login");
    }
  }, [router, snapshot.status]);

  const retry = useCallback(() => refreshClinicalIdentity(), []);

  return { snapshot, retry };
}
