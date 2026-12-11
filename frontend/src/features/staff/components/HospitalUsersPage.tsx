"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { bangkokDateTime, HospitalAdminShell } from "@/components/layouts/hospital-admin-shell";
import { Badge, EmptyState, LoadMore, Notice, PageHeader, SearchField, TableSkeleton, ui } from "@/components/admin-ui";
import {
  addHospitalRole, getHospitalUser, listHospitalUsers, removeHospitalRole, updateHospitalUser,
  type HospitalRole, type HospitalUser, type HospitalUserDetail, type UserStatus, type UserUpdate,
} from "@/features/staff/api/hospital-users";
import { ApiClientError } from "@/lib/api-client";

const ROLES: Record<HospitalRole, string> = {
  hospital_admin: "Hospital admin", hospital_staff: "Hospital staff", doctor: "Doctor",
};
const modalLabelClass = "mb-[6px] block text-[11px] font-semibold text-[#625b56]";
const modalInputClass = "h-[39px] w-full rounded-[9px] border border-[#e4dfdb] bg-white px-[12px] text-[12px] text-[#211b17] outline-none transition placeholder:text-[#aaa39d] focus:border-[#c95708] focus:ring-2 focus:ring-[#c95708]/15 aria-[invalid=true]:border-[#d14b3f] aria-[invalid=true]:ring-2 aria-[invalid=true]:ring-[#d14b3f]/15 disabled:bg-[#f7f4f1]";
const modalSecondaryButtonClass = "h-[39px] rounded-[10px] border border-[#e4dfdb] bg-white px-[16px] text-[11px] font-semibold text-[#211b17] transition hover:bg-[#f7f4f1] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708] disabled:cursor-not-allowed disabled:opacity-60";
const modalPrimaryButtonClass = "h-[39px] rounded-[10px] bg-[#c75100] px-[16px] text-[11px] font-semibold text-white transition hover:bg-[#ae4700] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708] disabled:cursor-not-allowed disabled:opacity-60";
const sectionTitleClass = "text-[10px] font-semibold uppercase tracking-[0.12em] text-[#827a74]";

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
  const [saving, setSaving] = useState(false);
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

  const closeDetail = useCallback(() => {
    setDetail(null); setActionError(null); setFieldErrors([]);
  }, []);

  useEffect(() => {
    if (!detail) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape" && !busy) closeDetail(); };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [busy, closeDetail, detail]);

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
    setBusy(true); setSaving(true); setActionError(null); setFieldErrors([]); setSuccess(null);
    try {
      const updated = await updateHospitalUser(detail.id, form);
      setDetail(updated); setSuccess("User updated successfully."); await load();
    } catch (error) {
      if (error instanceof ApiClientError && error.kind === "validation") {
        setFieldErrors(error.validationMessages.length ? error.validationMessages : [error.message]);
      }
      setActionError(errorMessage(error));
    } finally { setBusy(false); setSaving(false); }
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

  function fieldErrorList(name: keyof UserUpdate) {
    return errorsFor(name).map((error) => <span className="mt-[5px] block text-[10px] text-[#c4342b]" key={error}>{error}</span>);
  }

  function field(name: keyof UserUpdate, label: string, options: { type?: string; hint?: string; placeholder?: string; autoComplete?: string } = {}) {
    const errors = errorsFor(name);
    const id = `manage-user-${name}`;
    return <div>
      <label className={modalLabelClass} htmlFor={id}>{label}</label>
      <input aria-describedby={options.hint ? `${id}-hint` : undefined} aria-invalid={errors.length > 0} autoComplete={options.autoComplete ?? "off"}
        className={modalInputClass} id={id} onChange={(event) => setForm({ ...form, [name]: event.target.value })}
        placeholder={options.placeholder} type={options.type ?? "text"} value={form[name] ?? ""} />
      {options.hint && <span className="mt-[5px] block text-[10px] text-[#827a74]" id={`${id}-hint`}>{options.hint}</span>}
      {fieldErrorList(name)}
    </div>;
  }

  function selectField(name: "gender" | "identityDocumentType", label: string, value: string, choices: [string, string][]) {
    const id = `manage-user-${name}`;
    return <div>
      <label className={modalLabelClass} htmlFor={id}>{label}</label>
      <select aria-invalid={errorsFor(name).length > 0} className={`${modalInputClass} cursor-pointer`} id={id}
        onChange={(event) => setForm({ ...form, [name]: event.target.value || null })} value={value}>
        <option value="">Not specified</option>
        {choices.map(([optionValue, optionLabel]) => <option key={optionValue} value={optionValue}>{optionLabel}</option>)}
      </select>
      {fieldErrorList(name)}
    </div>;
  }

  return <HospitalAdminShell>
    <PageHeader title="Users" subtitle="Manage members of the current hospital."
      actions={<button className={ui.primaryButton} onClick={() => router.push("/hospital-admin/invitations?invite=1")} type="button">Invite user</button>} />
    <section aria-label="Filter users" className="mt-[16px] flex flex-wrap items-center gap-[10px]">
      <SearchField label="Search users" onChange={setQuery} placeholder="Name, email, ID or license" value={query} />
      <label className={ui.filterLabel}>Role <select className={ui.filterSelect} value={role} onChange={(event) => setRole(event.target.value as HospitalRole | "")}><option value="">All roles</option>{Object.entries(ROLES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label className={ui.filterLabel}>Status <select className={ui.filterSelect} value={status} onChange={(event) => setStatus(event.target.value as UserStatus | "")}><option value="">All statuses</option><option value="active">Active</option><option value="disabled">Disabled</option></select></label>
    </section>
    {success && !detail && <Notice role="status" tone="success">{success}</Notice>}
    {actionError && !detail && <Notice role="alert" tone="error">{actionError}</Notice>}
    {listError && <Notice action={<button className={ui.linkButton} onClick={() => void load()} type="button">Retry</button>} role="alert" tone="error">{listError}</Notice>}
    {loading && items.length === 0 && <TableSkeleton label="Loading users" />}
    {!loading && !listError && items.length === 0 && <div className="mt-[14px]"><EmptyState>No users match your filters.</EmptyState></div>}
    {items.length > 0 && <div className={`${ui.tableWrap} mt-[14px]`}><table className={`${ui.table} min-w-[860px]`}>
      <thead><tr className={ui.headRow}>{["Name", "Email at this hospital", "Roles here", "Status", "Last login", "Actions"].map((heading) => <th className={`${ui.th} ${heading === "Actions" ? "text-right" : ""}`} key={heading} scope="col">{heading}</th>)}</tr></thead>
      <tbody>{items.map((user) => <tr className={ui.row} key={user.id}>
        <td className={ui.td}><div className="flex items-center gap-[10px]">
          <span aria-hidden="true" className="flex size-[30px] shrink-0 items-center justify-center rounded-full bg-[#fbebe2] text-[10px] font-semibold text-[#c75100]">{`${user.firstName.charAt(0)}${user.lastName.charAt(0)}`.toUpperCase()}</span>
          <span className="font-semibold">{[user.title, user.firstName, user.lastName].filter(Boolean).join(" ")}</span>
        </div></td>
        <td className={ui.td}>{user.email}</td>
        <td className={ui.td}><div className="flex flex-wrap gap-[4px]">{user.roles.map((item) => <Badge key={item} tone={item === "hospital_admin" ? "orange" : item === "doctor" ? "blue" : "neutral"}>{ROLES[item]}</Badge>)}</div></td>
        <td className={ui.td}><Badge tone={user.status === "active" ? "green" : "neutral"}>{user.status}</Badge></td>
        <td className={`${ui.tdMuted} whitespace-nowrap`}>{user.lastLoginAt ? bangkokDateTime.format(new Date(user.lastLoginAt)) : "—"}</td>
        <td className={`${ui.td} text-right`}><button className={ui.rowButton} disabled={busy || loading} onClick={() => void openUser(user.id)} type="button">Manage</button></td>
      </tr>)}</tbody>
    </table></div>}
    {cursor && <LoadMore disabled={loading || busy} onClick={() => void load(cursor)} />}
    {detail && <div aria-labelledby="user-title" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-[#211b17]/45 px-4 py-6" role="dialog">
      <button aria-label="Close user details" className="absolute inset-0 cursor-default" disabled={busy} onClick={closeDetail} tabIndex={-1} type="button" />
      <div className="relative z-10 flex max-h-[calc(100vh-48px)] w-[600px] max-w-full flex-col overflow-hidden rounded-[17px] bg-white shadow-[0_20px_45px_rgba(33,27,23,0.22)]">
        <button aria-label="Close" className="absolute right-[14px] top-[14px] z-10 flex size-[27px] items-center justify-center rounded-full border border-[#e5dfdb] bg-white text-[17px] leading-none text-[#756d67] transition hover:bg-[#f7f4f1] hover:text-[#211b17] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708]" disabled={busy} onClick={closeDetail} type="button">
          <span aria-hidden="true" className="-mt-[2px]">×</span>
        </button>

        <header className="flex items-center gap-[12px] border-b border-[#efe9e5] px-[24px] pb-[16px] pt-[22px] pr-[56px]">
          <span aria-hidden="true" className="flex size-[42px] shrink-0 items-center justify-center rounded-full bg-[#fbebe2] text-[13px] font-semibold text-[#c75100]">
            {`${detail.firstName.charAt(0)}${detail.lastName.charAt(0)}`.toUpperCase()}
          </span>
          <div className="min-w-0">
            <h2 className="truncate text-[17px] font-semibold leading-[1.25] tracking-[-0.02em] text-[#211b17]" id="user-title">
              Manage {[detail.title, detail.firstName, detail.lastName].filter(Boolean).join(" ")}
            </h2>
            <div className="mt-[5px] flex flex-wrap items-center gap-[6px]">
              <span className={`rounded-full px-[8px] py-[2px] text-[10px] font-semibold ${detail.status === "active" ? "bg-[#e3f4e4] text-[#278044]" : "bg-[#f1ede9] text-[#625b56]"}`}>
                {detail.status === "active" ? "Active" : "Disabled"}
              </span>
              <span className="text-[10px] text-[#827a74]">Other hospital memberships: {detail.otherHospitalMembershipCount}</span>
            </div>
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-[24px] py-[18px]">
          <form id="manage-user-form" noValidate onSubmit={(event) => void save(event)}>
            <h3 className={sectionTitleClass}>Profile</h3>
            <div className="mt-[10px] grid gap-x-[12px] gap-y-[14px] sm:grid-cols-2">
              {field("title", "Title", { placeholder: "Dr., Mr., Ms." })}
              {selectField("gender", "Gender", form.gender ?? "", [["male", "Male"], ["female", "Female"], ["other", "Other"]])}
              {field("firstName", "First name", { autoComplete: "given-name" })}
              {field("lastName", "Last name", { autoComplete: "family-name" })}
              {field("phoneNumber", "Phone number", { type: "tel", placeholder: "+66812345678", autoComplete: "tel" })}
              {field("emailAtThisHospital", "Email at this hospital", { type: "email", autoComplete: "email" })}
            </div>

            <h3 className={`${sectionTitleClass} mt-[22px]`}>Identity</h3>
            <p className="mt-[3px] text-[10px] text-[#827a74]">Current numbers are hidden. Enter a new number only to replace it.</p>
            <div className="mt-[10px] grid gap-x-[12px] gap-y-[14px] sm:grid-cols-2">
              {selectField("identityDocumentType", "Identity document type",
                form.identityDocumentType === undefined ? detail.identityDocumentType ?? "" : form.identityDocumentType ?? "",
                [["thai_national_id", "Thai national ID"], ["passport", "Passport"]])}
              {field("identityDocumentNumber", "New identity document number", { hint: "Leave blank to keep the current number." })}
              {field("medicalLicenseNumber", "New medical license number", { hint: "Doctors only. Leave blank to keep it." })}
            </div>
          </form>

          <section aria-labelledby="manage-user-roles" className="mt-[22px] rounded-[12px] border border-[#efe9e5] bg-[#fdfcfa] p-[14px]">
            <h3 className={sectionTitleClass} id="manage-user-roles">Roles at this hospital</h3>
            <ul className="mt-[10px] flex flex-wrap gap-[6px]">
              {detail.roles.map((item) => <li className="inline-flex h-[28px] items-center gap-[4px] rounded-full border border-[#e4dfdb] bg-white pl-[11px] pr-[4px] text-[11px] font-semibold text-[#211b17]" key={item}>
                {ROLES[item]}
                <button className="flex size-[20px] items-center justify-center rounded-full text-[13px] leading-none text-[#827a74] transition hover:bg-[#ffe8e6] hover:text-[#c4342b] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#c95708] disabled:opacity-50" disabled={busy} onClick={() => void changeRole(item, "remove")} type="button">
                  <span aria-hidden="true">×</span><span className="sr-only">Remove {ROLES[item]}</span>
                </button>
              </li>)}
              {detail.roles.length === 0 && <li className="text-[11px] text-[#827a74]">No roles at this hospital.</li>}
            </ul>
            <div className="mt-[12px] flex flex-wrap items-end gap-[8px]">
              <div className="min-w-[180px] flex-1">
                <label className={modalLabelClass} htmlFor="manage-user-new-role">Role to add</label>
                <select className={`${modalInputClass} cursor-pointer`} id="manage-user-new-role" onChange={(event) => setNewRole(event.target.value as HospitalRole)} value={newRole}>
                  {Object.entries(ROLES).map(([value, label]) => <option disabled={detail.roles.includes(value as HospitalRole)} key={value} value={value}>{label}</option>)}
                </select>
              </div>
              <button className={modalSecondaryButtonClass} disabled={busy || detail.roles.includes(newRole)} onClick={() => void changeRole(newRole, "add")} type="button">Add role</button>
            </div>
          </section>
        </div>

        <footer className="border-t border-[#efe9e5] px-[24px] py-[14px]">
          {actionError && <p className="mb-[10px] rounded-[9px] bg-[#ffe8e6] px-[12px] py-[8px] text-[11px] text-[#c4342b]" role="alert">{actionError}</p>}
          {success && <p className="mb-[10px] rounded-[9px] bg-[#e3f4e4] px-[12px] py-[8px] text-[11px] text-[#278044]" role="status">{success}</p>}
          <div className="flex justify-end gap-[8px]">
            <button className={modalSecondaryButtonClass} disabled={busy} onClick={closeDetail} type="button">Close</button>
            <button className={modalPrimaryButtonClass} disabled={busy} form="manage-user-form" type="submit">{saving ? "Saving..." : "Save changes"}</button>
          </div>
        </footer>
      </div>
    </div>}
  </HospitalAdminShell>;
}
