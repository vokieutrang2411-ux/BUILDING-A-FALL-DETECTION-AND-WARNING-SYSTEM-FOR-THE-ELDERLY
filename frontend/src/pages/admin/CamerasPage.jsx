import React, { useEffect, useState } from "react";
import Button from "../../components/ui/Button.jsx";
import Card from "../../components/ui/Card.jsx";
import DataTable from "../../components/ui/DataTable.jsx";
import Modal from "../../components/ui/Modal.jsx";
import { useLanguage } from "../../context/LanguageContext.jsx";
import { useToast } from "../../context/ToastContext.jsx";
import { apiFetch } from "../../services/api.js";

const EMPTY_FORM = { name: "", rtsp_url: "", owner_user_id: "" };

export default function CamerasPage() {
  const { t } = useLanguage();
  const { pushToast } = useToast();
  const [cameras, setCameras] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);

  const columns = [
    { key: "id", label: "ID" },
    { key: "name", label: t("name") },
    { key: "source", label: t("source") },
    { key: "owner", label: t("owner") },
    { key: "status", label: t("status") },
    { key: "action", label: t("actions") }
  ];

  async function load() {
    setLoading(true);
    try {
      const data = await apiFetch("/cameras");
      setCameras(data);
    } catch {
      setCameras([]);
      pushToast(t("failedToLoadCameras"), "error");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load().catch(() => null);
  }, []);

  function openCreate() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  }

  function openEdit(cam) {
    setEditing(cam);
    setForm({
      name: cam.name || "",
      rtsp_url: cam.rtsp_url || "",
      owner_user_id: cam.owner_user_id ? String(cam.owner_user_id) : ""
    });
    setModalOpen(true);
  }

  async function submitForm(e) {
    e.preventDefault();
    const payload = {
      name: form.name,
      rtsp_url: form.rtsp_url,
      owner_user_id: form.owner_user_id ? Number(form.owner_user_id) : null
    };

    try {
      if (editing) {
        await apiFetch(`/cameras/${editing.id}`, {
          method: "PATCH",
          body: JSON.stringify(payload)
        });
        pushToast(t("cameraUpdated"), "success");
      } else {
        await apiFetch("/cameras", {
          method: "POST",
          body: JSON.stringify({ ...payload, enabled: true })
        });
        pushToast(t("cameraAdded"), "success");
      }
      setModalOpen(false);
      await load();
    } catch {
      pushToast(t("saveFailed"), "error");
    }
  }

  async function toggle(cam) {
    try {
      await apiFetch(`/cameras/${cam.id}`, {
        method: "PATCH",
        body: JSON.stringify({ enabled: !cam.enabled })
      });
      pushToast(cam.enabled ? t("cameraDisabled") : t("cameraEnabled"), "success");
      await load();
    } catch {
      pushToast(t("actionFailed"), "error");
    }
  }

  async function removeCamera(id) {
    try {
      await apiFetch(`/cameras/${id}`, { method: "DELETE" });
      pushToast(t("cameraRemoved"), "success");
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
            <h2>{t("camerasTitle")}</h2>
            <p>{t("camerasSubtitle")}</p>
          </div>
          <Button onClick={openCreate}>{t("addCamera")}</Button>
        </div>

        <DataTable columns={columns} loading={loading} rowsCount={cameras.length} emptyText={t("noCamerasConfigured")}>
          {cameras.map((cam) => (
            <tr key={cam.id}>
              <td>#{cam.id}</td>
              <td>{cam.name}</td>
              <td className="truncate-cell">{cam.rtsp_url}</td>
              <td>{cam.owner_user_id ?? "-"}</td>
              <td>{cam.enabled ? t("enabled") : t("disabled")}</td>
              <td>
                <div className="inline-actions">
                  <Button variant="secondary" onClick={() => openEdit(cam)}>
                    {t("edit")}
                  </Button>
                  <Button variant="secondary" onClick={() => toggle(cam)}>
                    {cam.enabled ? t("disable") : t("enable")}
                  </Button>
                  <Button variant="danger" onClick={() => removeCamera(cam.id)}>
                    {t("delete")}
                  </Button>
                </div>
              </td>
            </tr>
          ))}
        </DataTable>
      </Card>

      <Modal
        open={modalOpen}
        title={editing ? t("editCamera") : t("addCamera")}
        onClose={() => setModalOpen(false)}
        actions={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              {t("cancel")}
            </Button>
            <Button onClick={submitForm}>{editing ? t("save") : t("create")}</Button>
          </>
        }
      >
        <form className="form-stack" onSubmit={submitForm}>
          <input
            className="ui-input"
            placeholder={t("cameraName")}
            value={form.name}
            onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
            required
          />
          <input
            className="ui-input"
            placeholder={t("rtspSourceUrl")}
            value={form.rtsp_url}
            onChange={(e) => setForm((p) => ({ ...p, rtsp_url: e.target.value }))}
            required
          />
          <input
            className="ui-input"
            placeholder={t("ownerUserIdOptional")}
            value={form.owner_user_id}
            onChange={(e) => setForm((p) => ({ ...p, owner_user_id: e.target.value }))}
          />
        </form>
      </Modal>
    </div>
  );
}
