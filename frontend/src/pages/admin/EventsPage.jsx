import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import Button from "../../components/ui/Button.jsx";
import Badge from "../../components/ui/Badge.jsx";
import Card from "../../components/ui/Card.jsx";
import DataTable from "../../components/ui/DataTable.jsx";
import Modal from "../../components/ui/Modal.jsx";
import { useToast } from "../../context/ToastContext.jsx";
import { useAuth } from "../../context/AuthContext.jsx";
import { useLanguage } from "../../context/LanguageContext.jsx";
import useEventStream from "../../hooks/useEventStream.js";
import { apiFetch, downloadEventsCsv } from "../../services/api.js";
import { formatVNTime } from "../../services/time.js";
import { getSeverity } from "../../services/eventUtils.js";

function severityTone(severity) {
  if (severity === "critical") return "critical";
  if (severity === "high") return "high";
  if (severity === "medium") return "medium";
  return "low";
}

function statusTone(event) {
  return event.ack ? "ack" : "new";
}

export default function EventsPage({ mode = "admin" }) {
  const auth = useAuth();
  const { t } = useLanguage();
  const { pushToast } = useToast();
  const [events, setEvents] = useState([]);
  const [cameras, setCameras] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [newRowIds, setNewRowIds] = useState(() => new Set());
  const [confirm, setConfirm] = useState(null);
  const [filters, setFilters] = useState({ from: "", to: "", camera_id: "", status: "" });

  const columns = useMemo(
    () => [
      { key: "id", label: "ID" },
      { key: "camera", label: t("camera") },
      { key: "time", label: t("detectedTime") },
      { key: "severity", label: t("severity") },
      { key: "confidence", label: t("confidence") },
      { key: "reasons", label: t("reasons") },
      { key: "status", label: t("status") },
      { key: "detail", label: t("detail") },
      { key: "action", label: t("action") }
    ],
    [t]
  );

  const summary = useMemo(() => {
    const total = events.length;
    const critical = events.filter((e) => getSeverity(e.confidence) === "critical").length;
    const pending = events.filter((e) => !e.ack).length;
    return { total, critical, pending };
  }, [events]);

  async function loadEvents({ silent = false } = {}) {
    if (!silent) {
      setLoading(true);
    } else {
      setRefreshing(true);
    }

    try {
      const query = new URLSearchParams();
      if (filters.from) query.set("from", filters.from);
      if (filters.to) query.set("to", filters.to);
      if (filters.camera_id) query.set("cameraId", filters.camera_id);
      if (filters.status) query.set("status", filters.status);
      const qs = query.toString() ? `?${query.toString()}` : "";
      const data = await apiFetch(`/events${qs}`);
      setEvents(data);
    } catch {
      setEvents([]);
      pushToast(t("failedToLoadEvents"), "error");
    } finally {
      setLoading(false);
      window.setTimeout(() => setRefreshing(false), 180);
    }
  }

  useEffect(() => {
    loadEvents().catch(() => null);
    apiFetch("/cameras").then(setCameras).catch(() => setCameras([]));
  }, []);

  const onStreamEvent = useCallback((incoming) => {
    setEvents((prev) => {
      if (prev.some((e) => e.id === incoming.event_id)) return prev;
      const next = [
        {
          id: incoming.event_id,
          camera_id: incoming.camera_id,
          ts: incoming.ts,
          label: incoming.label || "fall",
          confidence: incoming.confidence,
          severity: incoming.severity || getSeverity(incoming.confidence),
          reasons: Array.isArray(incoming.reasons) ? incoming.reasons : [],
          ack: false,
          ack_by: null
        },
        ...prev
      ].slice(0, 200);

      setNewRowIds((oldSet) => {
        const nextSet = new Set(oldSet);
        nextSet.add(incoming.event_id);
        return nextSet;
      });
      window.setTimeout(() => {
        setNewRowIds((oldSet) => {
          const nextSet = new Set(oldSet);
          nextSet.delete(incoming.event_id);
          return nextSet;
        });
      }, 1200);

      return next;
    });
  }, []);

  useEventStream(onStreamEvent);

  function cameraName(cameraId) {
    const cam = cameras.find((c) => c.id === cameraId);
    return cam ? cam.name : cameraId ? `Camera ${cameraId}` : "Unknown";
  }

  async function ackEvent(eventId) {
    try {
      await apiFetch(`/events/${eventId}/ack`, {
        method: "PATCH",
        body: JSON.stringify({ ack_by: auth.user })
      });
      pushToast(t("eventUpdated"), "success");
      await loadEvents({ silent: true });
    } catch {
      pushToast(t("actionFailed"), "error");
    }
  }

  return (
    <div className="page-stack">
      <div className="kpi-grid">
        <Card>
          <div className="kpi-label">{t("totalIncidents")}</div>
          <div className="kpi-value">{summary.total}</div>
        </Card>
        <Card>
          <div className="kpi-label">{t("pendingReview")}</div>
          <div className="kpi-value">{summary.pending}</div>
        </Card>
        <Card>
          <div className="kpi-label">{t("critical")}</div>
          <div className="kpi-value">{summary.critical}</div>
        </Card>
      </div>

      <Card>
        <div className="section-head">
          <div>
            <h2>{t("eventsTitle")}</h2>
            <p>{t("eventsSubtitle")}</p>
          </div>
          {mode === "admin" && (
            <Button
              variant="secondary"
              onClick={() =>
                downloadEventsCsv({
                  cameraId: filters.camera_id,
                  status: filters.status,
                  from: filters.from,
                  to: filters.to
                })
              }
            >
              {t("export")}
            </Button>
          )}
        </div>

        <div className="filter-bar">
          <input
            className="ui-input"
            type="datetime-local"
            value={filters.from}
            onChange={(e) => setFilters((p) => ({ ...p, from: e.target.value }))}
          />
          <input
            className="ui-input"
            type="datetime-local"
            value={filters.to}
            onChange={(e) => setFilters((p) => ({ ...p, to: e.target.value }))}
          />
          <select
            className="ui-input"
            value={filters.camera_id}
            onChange={(e) => setFilters((p) => ({ ...p, camera_id: e.target.value }))}
          >
            <option value="">{t("allCameras")}</option>
            {cameras.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name || `Camera ${c.id}`}
              </option>
            ))}
          </select>
          <select
            className="ui-input"
            value={filters.status}
            onChange={(e) => setFilters((p) => ({ ...p, status: e.target.value }))}
          >
            <option value="">{t("allStatus")}</option>
            <option value="new">{t("statusNew")}</option>
            <option value="acknowledged">{t("statusAcknowledged")}</option>
          </select>
          <Button onClick={() => loadEvents({ silent: true })}>{t("apply")}</Button>
        </div>

        <DataTable
          columns={columns}
          loading={loading || refreshing}
          emptyText={t("noIncidentsFound")}
          rowsCount={events.length}
        >
          {events.map((e) => {
            const severity = getSeverity(e.confidence);
            return (
              <tr key={e.id} className={newRowIds.has(e.id) ? "row-flash" : ""}>
                <td>#{e.id}</td>
                <td>{cameraName(e.camera_id)}</td>
                <td>{formatVNTime(e.ts)}</td>
                <td>
                  <Badge tone={severityTone(severity)} pulse={severity === "critical"}>
                    {severity}
                  </Badge>
                </td>
                <td>{Number(e.confidence || 0).toFixed(2)}</td>
                <td>
                  {e.reasons?.length ? (
                    <div className="reason-inline">{e.reasons.join(", ")}</div>
                  ) : (
                    <span className="muted-text">-</span>
                  )}
                </td>
                <td>
                  <Badge tone={statusTone(e)}>{e.ack ? t("shortAck") : t("shortNew")}</Badge>
                </td>
                <td>
                  <Link className="link-inline" to={`/${mode === "admin" ? "admin" : "app"}/events/${e.id}`}>
                    {t("view")}
                  </Link>
                </td>
                <td>
                  {!e.ack ? (
                    <Button variant="secondary" className="ack-btn" onClick={() => setConfirm(e)}>
                      {t("ackResolve")}
                    </Button>
                  ) : (
                    <span className="muted-text">{e.ack_by || t("reviewed")}</span>
                  )}
                </td>
              </tr>
            );
          })}
        </DataTable>
      </Card>

      <Modal
        open={Boolean(confirm)}
        title={t("confirmAction")}
        onClose={() => setConfirm(null)}
        actions={
          <>
            <Button variant="secondary" onClick={() => setConfirm(null)}>
              {t("cancel")}
            </Button>
            <Button
              onClick={async () => {
                if (confirm) {
                  await ackEvent(confirm.id);
                }
                setConfirm(null);
              }}
            >
              {t("confirm")}
            </Button>
          </>
        }
      >
        {confirm && <p>{t("markIncidentAck").replace("{id}", confirm.id)}</p>}
      </Modal>
    </div>
  );
}
