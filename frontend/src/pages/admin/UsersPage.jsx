import React, { useEffect, useState } from "react";
import Button from "../../components/ui/Button.jsx";
import Card from "../../components/ui/Card.jsx";
import DataTable from "../../components/ui/DataTable.jsx";
import Modal from "../../components/ui/Modal.jsx";
import { useLanguage } from "../../context/LanguageContext.jsx";
import { useToast } from "../../context/ToastContext.jsx";
import { apiFetch } from "../../services/api.js";

const EMPTY_FORM = { username: "", password: "", role: "user", enabled: true };

export default function UsersPage() {
  const { t } = useLanguage();
  const { pushToast } = useToast();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);

  const columns = [
    { key: "id", label: "ID" },
    { key: "username", label: t("username") },
    { key: "role", label: t("role") },
    { key: "enabled", label: t("status") },
    { key: "password", label: t("password") },
    { key: "actions", label: t("actions") }
  ];

  async function load() {
    setLoading(true);
    try {
      const data = await apiFetch("/users");
      setUsers(data);
    } catch {
      setUsers([]);
      pushToast(t("failedToLoadUsers"), "error");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load().catch(() => null);
  }, []);

  async function createUser(e) {
    e.preventDefault();
    try {
      await apiFetch("/users", {
        method: "POST",
        body: JSON.stringify(form)
      });
      pushToast(t("userCreated"), "success");
      setForm(EMPTY_FORM);
      setModalOpen(false);
      await load();
    } catch {
      pushToast(t("createFailed"), "error");
    }
  }

  async function updateUser(id, payload) {
    try {
      await apiFetch(`/users/${id}`, {
        method: "PUT",
        body: JSON.stringify(payload)
      });
      pushToast(t("userUpdated"), "success");
      await load();
    } catch {
      pushToast(t("updateFailed"), "error");
    }
  }

  async function deleteUser(id) {
    try {
      await apiFetch(`/users/${id}`, { method: "DELETE" });
      pushToast(t("userDeleted"), "success");
      await load();
    } catch {
      pushToast(t("deleteFailed"), "error");
    }
  }

  return (
    <div className="page-stack">
      <Card>
        <div className="section-head">
          <div>
            <h2>{t("usersTitle")}</h2>
            <p>{t("usersSubtitle")}</p>
          </div>
          <Button onClick={() => setModalOpen(true)}>{t("addUser")}</Button>
        </div>

        <DataTable columns={columns} loading={loading} rowsCount={users.length} emptyText={t("noUsersConfigured")}>
          {users.map((u) => (
            <tr key={u.id}>
              <td>#{u.id}</td>
              <td>{u.username}</td>
              <td>
                <select
                  className="ui-input"
                  value={u.role}
                  onChange={(e) => updateUser(u.id, { role: e.target.value })}
                >
                  <option value="admin">admin</option>
                  <option value="user">user</option>
                </select>
              </td>
              <td>
                <select
                  className="ui-input"
                  value={u.enabled ? "true" : "false"}
                  onChange={(e) => updateUser(u.id, { enabled: e.target.value === "true" })}
                >
                  <option value="true">{t("enabled")}</option>
                  <option value="false">{t("disabled")}</option>
                </select>
              </td>
              <td>
                <input
                  className="ui-input"
                  placeholder={t("newPassword")}
                  onBlur={(e) => e.target.value && updateUser(u.id, { password: e.target.value })}
                />
              </td>
              <td>
                <Button variant="danger" onClick={() => deleteUser(u.id)}>
                  {t("delete")}
                </Button>
              </td>
            </tr>
          ))}
        </DataTable>
      </Card>

      <Modal
        open={modalOpen}
        title={t("createUser")}
        onClose={() => setModalOpen(false)}
        actions={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              {t("cancel")}
            </Button>
            <Button onClick={createUser}>{t("create")}</Button>
          </>
        }
      >
        <form className="form-stack" onSubmit={createUser}>
          <input
            className="ui-input"
            placeholder={t("username")}
            value={form.username}
            onChange={(e) => setForm((p) => ({ ...p, username: e.target.value }))}
            required
          />
          <input
            className="ui-input"
            type="password"
            placeholder={t("password")}
            value={form.password}
            onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
            required
          />
          <select
            className="ui-input"
            value={form.role}
            onChange={(e) => setForm((p) => ({ ...p, role: e.target.value }))}
          >
            <option value="user">user</option>
            <option value="admin">admin</option>
          </select>
          <select
            className="ui-input"
            value={form.enabled ? "true" : "false"}
            onChange={(e) => setForm((p) => ({ ...p, enabled: e.target.value === "true" }))}
          >
            <option value="true">{t("enabled")}</option>
            <option value="false">{t("disabled")}</option>
          </select>
        </form>
      </Modal>
    </div>
  );
}
