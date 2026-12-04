"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/apiClient";
import { ROLES } from "@/lib/roles";
import Icon from "@/components/Icon";
import { useCurrentProfile } from "@/lib/useCurrentProfile";
import AccountDialog from "./AccountDialog";
import UserAccountsTable from "./UserAccountsTable";
import styles from "./UserAccounts.module.css";

const ALL_ROLE_OPTIONS = ["admin", "punong", "secretary", "lupon", "complainant", "respondent"];

export default function UsersPage() {
  const currentUserId = useCurrentProfile()?.id;
  const [accountDialog, setAccountDialog] = useState(null);
  const [users, setUsers] = useState([]);
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [showAddForm, setShowAddForm] = useState(false);
  const [addForm, setAddForm] = useState({ fullName: "", email: "", phoneNumber: "", role: "complainant" });
  const [addError, setAddError] = useState("");
  const [adding, setAdding] = useState(false);
  const [addedCredentials, setAddedCredentials] = useState(null);
  const [resetCredentials, setResetCredentials] = useState(null);
  const [resettingId, setResettingId] = useState(null);

  function load() {
    setLoading(true);
    apiFetch("/users")
      .then(setUsers)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
  }, []);

  async function updateUser(id, changes) {
    const updated = await apiFetch(`/users/${id}`, { method: "PATCH", body: JSON.stringify(changes) });
    setUsers((current) => current.map((user) => user.id === id ? { ...user, ...updated, email: user.email } : user));
  }

  async function handleStatusChange(user) {
    const deactivating = user.status !== "Inactive";
    if (deactivating && !window.confirm(`Deactivate ${user.full_name}? They will lose dashboard and API access.`)) return;
    setError("");
    try {
      await updateUser(user.id, { status: deactivating ? "Inactive" : "Active" });
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleResetPassword(user) {
    if (!confirm(`Reset password for ${user.full_name}? A new temporary password will be generated.`)) return;
    setResettingId(user.id);
    setError("");
    try {
      const res = await apiFetch(`/users/${user.id}/reset-password`, { method: "POST" });
      setResetCredentials({ userName: user.full_name, tempPassword: res.tempPassword });
    } catch (err) {
      setError(err.message);
    } finally {
      setResettingId(null);
    }
  }

  async function handleAddUser(e) {
    e.preventDefault();
    if (!addForm.fullName.trim()) return;
    setAddError("");
    setAdding(true);
    try {
      const created = await apiFetch("/users", {
        method: "POST",
        body: JSON.stringify({
          fullName: addForm.fullName.trim(),
          email: addForm.email.trim() || undefined,
          phoneNumber: addForm.phoneNumber.trim() || undefined,
          role: addForm.role,
        }),
      });
      setAddedCredentials({ email: created.email, tempPassword: created.tempPassword });
      setAddForm({ fullName: "", email: "", phoneNumber: "", role: "complainant" });
      load();
    } catch (err) {
      setAddError(err.message);
    } finally {
      setAdding(false);
    }
  }

  function closeAddForm() {
    setShowAddForm(false);
    setAddedCredentials(null);
    setAddError("");
    setAddForm({ fullName: "", email: "", phoneNumber: "", role: "complainant" });
  }

  const activeAdminCount = users.filter((user) => user.role === "admin" && user.status === "Active").length;
  const searchTerm = query.trim().toLowerCase();
  const filteredUsers = users.filter((u) => {
    if (roleFilter !== "all" && u.role !== roleFilter) return false;
    if (!searchTerm) return true;
    return (
      (u.full_name || "").toLowerCase().includes(searchTerm) ||
      (ROLES[u.role] || "").toLowerCase().includes(searchTerm) ||
      (u.role || "").toLowerCase().includes(searchTerm) ||
      (u.email || "").toLowerCase().includes(searchTerm) ||
      (u.phone_number || "").toLowerCase().includes(searchTerm)
    );
  });

  return (
    <div className={styles.page}>
      <div className={styles.heading}>
        <div>
          <h1 className="font-display text-2xl font-semibold sm:text-3xl">User Accounts</h1>
          <p className="text-sm text-foreground-muted mt-1">
            {users.length} registered account{users.length === 1 ? "" : "s"}
          </p>
        </div>
        <div className={styles.controls}>
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            aria-label="Filter accounts by role"
            className={styles.control}
          >
            <option value="all">All Roles</option>
            {ALL_ROLE_OPTIONS.map((r) => (
              <option key={r} value={r}>
                {ROLES[r]}
              </option>
            ))}
          </select>
          <div className={styles.search}>
            <Icon
              name="search"
              className="w-4 h-4 text-foreground-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            />
            <input
              type="search"
              aria-label="Search accounts"
              placeholder="Search name, login ID, or phone"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className={styles.control}
            />
          </div>
          <button
            type="button"
            onClick={() => (showAddForm ? closeAddForm() : setShowAddForm(true))}
            aria-expanded={showAddForm}
            className={`admin-button ${styles.pageButton} ${showAddForm ? "admin-button-secondary" : "admin-button-primary"}`}
          >
            {!showAddForm && <Icon name="plus" />}
            {showAddForm ? "Cancel" : "Add User"}
          </button>
        </div>
      </div>

      {resetCredentials && (
        <div className="bg-white border border-emerald-300 rounded-lg p-5 mb-6 max-w-lg bg-emerald-50/80 shadow-xs">
          <div className="text-sm">
            <p className="font-bold text-emerald-900 mb-1 flex items-center gap-2">
              <Icon name="check-circle" className="w-5 h-5 text-emerald-600" />
              Password Reset Successful for {resetCredentials.userName}!
            </p>
            <p className="text-xs text-emerald-800 mb-2">
              Give this new temporary password to the user for login:
            </p>
            <p className="font-mono font-bold text-xl text-emerald-900 bg-white border border-emerald-200 rounded px-3 py-2 mb-3 inline-block select-all">
              {resetCredentials.tempPassword}
            </p>
            <div>
              <button
                type="button"
                onClick={() => setResetCredentials(null)}
                className="admin-button admin-button-secondary"
              >
                Close Banner
              </button>
            </div>
          </div>
        </div>
      )}

      {showAddForm && (
        <div className={`admin-panel ${styles.formCard} p-4 mb-4 max-w-md`}>
          {addedCredentials ? (
            <div className="text-sm">
              <p className="font-medium text-emerald-700 mb-2">Account created successfully — give these credentials to the user:</p>
              <p className="font-mono text-xs text-slate-800 font-semibold mb-1">Email / Login ID: {addedCredentials.email}</p>
              <p className="font-mono font-bold text-base text-blue-600 mb-3">Temp password: {addedCredentials.tempPassword}</p>
              <button
                type="button"
                onClick={closeAddForm}
                className="admin-button admin-button-success"
              >
                Done
              </button>
            </div>
          ) : (
            <form onSubmit={handleAddUser} className="flex flex-col gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-xs font-medium tracking-wide uppercase text-foreground-muted">Full name</span>
                <input
                  value={addForm.fullName}
                  onChange={(e) => setAddForm({ ...addForm, fullName: e.target.value })}
                  placeholder="e.g. James Gimelga"
                  className={styles.control}
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-medium tracking-wide uppercase text-foreground-muted">Role</span>
                <select
                  value={addForm.role}
                  onChange={(e) => setAddForm({ ...addForm, role: e.target.value })}
                  className={styles.control}
                >
                  {ALL_ROLE_OPTIONS.map((r) => (
                    <option key={r} value={r}>
                      {ROLES[r]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-medium tracking-wide uppercase text-foreground-muted">Email (Login ID)</span>
                <input
                  type="email"
                  value={addForm.email}
                  onChange={(e) => setAddForm({ ...addForm, email: e.target.value })}
                  placeholder="e.g. james@gmail.com"
                  className={styles.control}
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-medium tracking-wide uppercase text-foreground-muted">Phone number (optional)</span>
                <input
                  type="tel"
                  value={addForm.phoneNumber}
                  onChange={(e) => setAddForm({ ...addForm, phoneNumber: e.target.value })}
                  placeholder="09171234567"
                  className={styles.control}
                />
              </label>
              {addError && <p className="text-xs text-danger font-medium">{addError}</p>}
              <div className="flex justify-end gap-2 mt-1">
                <button
                  type="button"
                  onClick={closeAddForm}
                  className="admin-button admin-button-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={adding || !addForm.fullName.trim()}
                  aria-busy={adding}
                  className="admin-button admin-button-primary"
                >
                  {adding && <Icon name="refresh-cw" className="motion-safe:animate-spin" />}
                  {adding ? "Creating…" : "Create account"}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {loading && <p className="text-foreground-muted">Loading user accounts…</p>}
      {error && <p role="alert" className="text-danger">{error}</p>}

      {(!loading || users.length > 0) && (!error || users.length > 0) && (
        <UserAccountsTable
          users={filteredUsers}
          currentUserId={currentUserId}
          activeAdminCount={activeAdminCount}
          onView={(user) => setAccountDialog({ user, mode: "view" })}
          onEdit={(user) => setAccountDialog({ user, mode: "edit" })}
          onStatus={handleStatusChange}
          onReset={handleResetPassword}
          resettingId={resettingId}
        />
      )}
      {accountDialog && (
        <AccountDialog
          {...accountDialog}
          roles={ALL_ROLE_OPTIONS}
          canChangeRole={accountDialog.user.id !== currentUserId
            && (accountDialog.user.role !== "admin" || accountDialog.user.status !== "Active" || activeAdminCount > 1)}
          onClose={() => setAccountDialog(null)}
          onSave={updateUser}
        />
      )}
    </div>
  );
}
