"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { bangkokDateTime, HospitalAdminShell, ListSkeleton } from "@/components/layouts/hospital-admin-shell";
import {
  addHospitalRole, getHospitalUser, listHospitalUsers, removeHospitalRole, updateHospitalUser,
  type HospitalRole, type HospitalUser, type HospitalUserDetail, type UserStatus, type UserUpdate,
} from "@/features/staff/api/hospital-users";
import { ApiClientError } from "@/lib/api-client";

const ROLES: Record<HospitalRole, string> = {
  hospital_admin: "Hospital admin", hospital_staff: "Hospital staff", doctor: "Doctor",
};
const inputClass = "rounded-lg border border-[#d9d3ce] bg-white px-3 py-2 text-sm";
const buttonClass = "rounded-lg border border-[#d9d3ce] bg-white px-3 py-2 text-sm disabled:opacity-50";

export default function HospitalUsersPage() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [role, setRole] = useState<HospitalRole | "">("");
  const [status, setStatus] = useState<UserStatus | "">("");
  const [items, setItems] = useState<HospitalUser[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<string[]>([]);
  const [success, setSuccess] = useState<string | null>(null);
  const [detail, setDetail] = useState<HospitalUserDetail | null>(null);
  const [form, setForm] = useState<UserUpdate>({});
  const [newRole, setNewRole] = useState<HospitalRole>("doctor");
  const requestId = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), 300);
    return () => clearTimeout(timer);
  }, [query]);

  const errorMessage = useCallback((error: unknown) => {
    if (error instanceof ApiClientError) {
      if (error.status === 401 || error.status === 403) {
        setItems([]); setCursor(null); setDetail(null);
      }
      if (error.status === 401) { router.replace("/hospital-admin"); return "Your session has expired. Redirecting to login."; }
      if (error.status === 403) return "You do not have permission to manage hospital users.";
      if (error.code === "LAST_HOSPITAL_ADMIN") return "A hospital must keep at least one hospital admin";
      if (error.code === "CANNOT_REMOVE_OWN_ADMIN") return "You cannot remove your own hospital admin role";
      return error.message;
    }
    return "An unexpected error occurred. Please try again.";
  }, [router]);

  const load = useCallback(async (next?: string) => {
    const id = ++requestId.current;
    setLoading(true); setListError(null);
    try {
      const result = await listHospitalUsers({ search, role: role || undefined, status: status || undefined, cursor: next });
      if (id !== requestId.current) return;
      setItems((previous) => next ? [...previous, ...result.items] : result.items);
      setCursor(result.nextCursor);
    } catch (error) {
      if (id === requestId.current) setListError(errorMessage(error));
    } finally { if (id === requestId.current) setLoading(false); }
  }, [search, role, status, errorMessage]);

  useEffect(() => { void load(); return () => { requestId.current++; }; }, [load]);

  async function openUser(id: string) {
    setBusy(true); setActionError(null); setFieldErrors([]); setSuccess(null);
    try {
      const user = await getHospitalUser(id);
      setDetail(user);
      setForm({ firstName: user.firstName, lastName: user.lastName, title: user.title, gender: user.gender, phoneNumber: user.phoneNumber, emailAtThisHospital: user.emailAtThisHospital });
    } catch (error) { setActionError(errorMessage(error)); }
    finally { setBusy(false); }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!detail) return;
    setBusy(true); setActionError(null); setFieldErrors([]); setSuccess(null);
    try {
      const updated = await updateHospitalUser(detail.id, form);
      setDetail(updated); setSuccess("User updated successfully."); await load();
    } catch (error) {
      if (error instanceof ApiClientError && error.kind === "validation") {
        setFieldErrors(error.validationMessages.length ? error.validationMessages : [error.message]);
      }
      setActionError(errorMessage(error));
    } finally { setBusy(false); }
  }

  async function changeRole(selected: HospitalRole, action: "add" | "remove") {
    if (!detail) return;
    const last = action === "remove" && detail.roles.length === 1;
    if (last && !window.confirm("Removing the last role ends this membership. They will lose access to this hospital's patients. Continue?")) return;
    if (!last && action === "remove" && !window.confirm(`Remove ${ROLES[selected]} from this user?`)) return;
    setBusy(true); setActionError(null); setSuccess(null);
    try {
      if (action === "add") await addHospitalRole(detail.id, selected);
      else await removeHospitalRole(detail.id, selected, last);
      setSuccess(action === "add" ? "Role added successfully." : "Role removed successfully.");
      if (last) setDetail(null);
      await load();
      if (!last) setDetail(await getHospitalUser(detail.id));
    } catch (error) { setActionError(errorMessage(error)); }
    finally { setBusy(false); }
  }

  function errorsFor(name: keyof UserUpdate) {
    const aliases: Partial<Record<keyof UserUpdate, string[]>> = {
      phoneNumber: ["phone number"],
      emailAtThisHospital: ["email"],
      identityDocumentType: ["identity document type"],
      identityDocumentNumber: ["thai national id", "passport number"],
      medicalLicenseNumber: ["medical license number"],
    };
    const normalize = (value: string) => value.toLowerCase().replace(/[^a-z]/g, "");
    const names = [name, ...(aliases[name] ?? [])].map(normalize);
    return fieldErrors.filter((message) => names.some((value) => normalize(message).includes(value)));
  }

  function field(name: keyof UserUpdate, label: string, type = "text") {
    const errors = errorsFor(name);
    return <label className="grid gap-1 text-sm">{label}
      <input className={inputClass} type={type} value={form[name] ?? ""} onChange={(event) => setForm({ ...form, [name]: event.target.value })} aria-invalid={errors.length > 0} />
      {errors.map((error) => <span className="text-red-700" key={error}>{error}</span>)}
    </label>;
  }

  return <HospitalAdminShell activeHref="/hospital-admin/users">
    <header className="flex items-start justify-between gap-4"><div><h1 className="text-2xl font-semibold">Users</h1><p className="mt-1 text-sm text-[#716a65]">Manage members of the current hospital.</p></div>
      <button className="rounded-lg bg-[#c75100] px-4 py-2 text-sm text-white" onClick={() => router.push("/hospital-admin/invitations?invite=1")} type="button">Invite user</button>
    </header>
    <section aria-label="Filter users" className="mt-5 flex flex-wrap gap-3">
      <label className="text-sm">Search users <input className={inputClass} type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Name, email, ID or license" /></label>
      <label className="text-sm">Role <select className={inputClass} value={role} onChange={(event) => setRole(event.target.value as HospitalRole | "")}><option value="">All roles</option>{Object.entries(ROLES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label className="text-sm">Status <select className={inputClass} value={status} onChange={(event) => setStatus(event.target.value as UserStatus | "")}><option value="">All statuses</option><option value="active">Active</option><option value="disabled">Disabled</option></select></label>
    </section>
    {success && !detail && <p role="status" className="mt-4 text-green-700">{success}</p>}
    {actionError && !detail && <p role="alert" className="mt-4 text-red-700">{actionError}</p>}
    {listError && <div role="alert" className="mt-4 text-red-700">{listError} <button className="underline" onClick={() => void load()} type="button">Retry</button></div>}
    {loading && <ListSkeleton />}
    {!loading && !listError && items.length === 0 && <p className="mt-5 text-sm">No users match your filters.</p>}
    {items.length > 0 && <div className="mt-5 overflow-x-auto rounded-xl border bg-white"><table className="w-full text-left text-sm">
      <thead><tr>{["Name", "Email at this hospital", "Roles here", "Status", "Last login", "Actions"].map((heading) => <th className="px-3 py-3" key={heading}>{heading}</th>)}</tr></thead>
      <tbody>{items.map((user) => <tr key={user.id} className="border-t"><td className="px-3 py-3">{[user.title, user.firstName, user.lastName].filter(Boolean).join(" ")}</td><td className="px-3 py-3">{user.email}</td><td className="px-3 py-3">{user.roles.map((item) => ROLES[item]).join(", ")}</td><td className="px-3 py-3">{user.status}</td><td className="px-3 py-3">{user.lastLoginAt ? bangkokDateTime.format(new Date(user.lastLoginAt)) : "—"}</td><td className="px-3 py-3"><button className={buttonClass} disabled={busy || loading} onClick={() => void openUser(user.id)} type="button">Manage</button></td></tr>)}</tbody>
    </table></div>}
    {cursor && <button className={`${buttonClass} mt-4`} disabled={loading || busy} onClick={() => void load(cursor)} type="button">Load more</button>}
    {detail && <section role="dialog" aria-modal="true" aria-labelledby="user-title" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="max-h-full w-full max-w-2xl overflow-y-auto rounded-xl bg-white p-6">
        <h2 id="user-title" className="text-xl font-semibold">Manage {detail.firstName} {detail.lastName}</h2>
        <p className="mt-2 text-sm">Other hospital memberships: {detail.otherHospitalMembershipCount}</p>
        <form onSubmit={(event) => void save(event)} className="mt-4 grid gap-3 sm:grid-cols-2">
          {field("firstName", "First name")}{field("lastName", "Last name")}{field("title", "Title")}{field("phoneNumber", "Phone number")}{field("emailAtThisHospital", "Email at this hospital", "email")}
          <label className="grid gap-1 text-sm">Gender<select className={inputClass} value={form.gender ?? ""} onChange={(event) => setForm({ ...form, gender: event.target.value || null })}><option value="">Not specified</option><option value="male">Male</option><option value="female">Female</option><option value="other">Other</option></select>{errorsFor("gender").map((message) => <span className="text-red-700" key={message}>{message}</span>)}</label>
          <label className="grid gap-1 text-sm">Identity document type<select className={inputClass} value={form.identityDocumentType === undefined ? detail.identityDocumentType ?? "" : form.identityDocumentType ?? ""} onChange={(event) => setForm({ ...form, identityDocumentType: event.target.value || null })}><option value="">Not specified</option><option value="thai_national_id">Thai national ID</option><option value="passport">Passport</option></select>{errorsFor("identityDocumentType").map((message) => <span className="text-red-700" key={message}>{message}</span>)}</label>
          {field("identityDocumentNumber", "New identity document number")}{field("medicalLicenseNumber", "New medical license number")}
          <div className="sm:col-span-2"><button className={buttonClass} disabled={busy} type="submit">Save changes</button></div>
        </form>
        <div className="mt-5"><h3 className="font-semibold">Roles</h3><div className="mt-2 flex flex-wrap gap-2">{detail.roles.map((item) => <button key={item} className={buttonClass} disabled={busy} onClick={() => void changeRole(item, "remove")} type="button">Remove {ROLES[item]}</button>)}</div>
          <div className="mt-3 flex gap-2"><label>Role to add <select className={inputClass} value={newRole} onChange={(event) => setNewRole(event.target.value as HospitalRole)}>{Object.entries(ROLES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><button className={buttonClass} disabled={busy || detail.roles.includes(newRole)} onClick={() => void changeRole(newRole, "add")} type="button">Add role</button></div>
        </div>
        {actionError && <p role="alert" className="mt-3 text-red-700">{actionError}</p>}
        {success && <p role="status" className="mt-3 text-green-700">{success}</p>}
        <button className={`${buttonClass} mt-5`} disabled={busy} onClick={() => { setDetail(null); setActionError(null); }} type="button">Close</button>
      </div>
    </section>}
  </HospitalAdminShell>;
}
