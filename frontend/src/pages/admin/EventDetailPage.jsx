import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import Button from "../../components/ui/Button.jsx";
import Badge from "../../components/ui/Badge.jsx";
import Card from "../../components/ui/Card.jsx";
import Modal from "../../components/ui/Modal.jsx";
import { useToast } from "../../context/ToastContext.jsx";
import { useAuth } from "../../context/AuthContext.jsx";
import { useLanguage } from "../../context/LanguageContext.jsx";
import { apiFetch, fileUrl } from "../../services/api.js";
import { formatVNTime } from "../../services/time.js";
import { getSeverity } from "../../services/eventUtils.js";

function toneFromSeverity(severity) {
  if (severity === "critical") return "critical";
  if (severity === "high") return "high";
  if (severity === "medium") return "medium";
  return "low";
}

export default function EventDetailPage({ mode = "admin" }) {
  const auth = useAuth();
  const { t } = useLanguage();
  const { pushToast } = useToast();
  const { id } = useParams();
  const [event, setEvent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [ackModalOpen, setAckModalOpen] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const data = await apiFetch(`/events/${id}`);
      setEvent(data);
    } catch {
      setEvent(null);
      pushToast(t("unableToLoadIncident"), "error");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load().catch(() => null);
  }, [id]);

  async function onAck() {
    if (!event) return;
    try {
      await apiFetch(`/events/${id}/ack`, {
        method: "PATCH",
        body: JSON.stringify({ ack_by: auth.user })
      });
      pushToast(t("incidentUpdated"), "success");
      setAckModalOpen(false);
      await load();
    } catch {
      pushToast(t("actionFailed"), "error");
    }
  }

  if (loading) {
    return <Card>{t("loadingIncidentDetail")}</Card>;
  }

  if (!event) {
    return <Card>{t("incidentNotFound")}</Card>;
  }

  const severity = getSeverity(event.confidence);

  return (
    <div className="page-stack">
      <Card>
        <div className="section-head">
          <div>
            <h2>{t("incidentTitle").replace("{id}", event.id)}</h2>
            <p>{t("incidentSubtitle")}</p>
          </div>
          <div className="inline-actions">
            <Badge tone={toneFromSeverity(severity)} pulse={severity === "critical"}>
              {severity}
            </Badge>
            <Badge tone={event.ack ? "ack" : "new"}>{event.ack ? t("shortAck") : t("shortNew")}</Badge>
          </div>
        </div>

        <div className="detail-grid">
          <Card className="sub-card">
            <div className="meta-item"><span>{t("camera")}</span><strong>{event.camera_id || "-"}</strong></div>
            <div className="meta-item"><span>{t("detected")}</span><strong>{formatVNTime(event.ts)}</strong></div>
            <div className="meta-item"><span>{t("confidence")}</span><strong>{Number(event.confidence || 0).toFixed(2)}</strong></div>
            <div className="meta-item"><span>{t("status")}</span><strong>{event.ack ? t("acknowledgedLabel") : t("statusNew")}</strong></div>
            {!event.ack ? (
              <Button onClick={() => setAckModalOpen(true)}>{t("ackResolve")}</Button>
            ) : (
              <div className="muted-text">{t("acknowledgedBy").replace("{user}", event.ack_by || t("reviewed"))}</div>
            )}
          </Card>

          <Card className="sub-card">
            <div className="media-title">{t("snapshot")}</div>
            {event.snapshot_path ? (
              <img className="media-preview" src={fileUrl(event.snapshot_path)} alt="snapshot" />
            ) : (
              <div className="empty-panel">{t("noSnapshotAvailable")}</div>
            )}
          </Card>
        </div>
      </Card>

      <Card>
        <div className="section-head">
          <h3>{t("videoEvidence")}</h3>
        </div>
        {event.clip_path ? (
          <video className="media-video" controls src={fileUrl(event.clip_path)} />
        ) : (
          <div className="empty-panel">{t("noClipAvailable")}</div>
        )}
      </Card>

      <Card>
        <div className="section-head">
          <h3>{t("timeline")}</h3>
        </div>
        <ul className="timeline-list clean">
          <li>{t("timelineDetectionCaptured").replace("{time}", formatVNTime(event.ts))}</li>
          <li>{t("timelineSnapshotArchived")}</li>
          <li>{event.ack ? t("timelineReviewedBy").replace("{user}", event.ack_by || t("reviewed")) : t("timelineAwaitingReview")}</li>
        </ul>
      </Card>

      <Card>
        <div className="section-head">
          <h3>{t("detectedReasons")}</h3>
        </div>
        {event.reasons?.length ? (
          <ul className="reason-list">
            {event.reasons.map((reason, index) => (
              <li key={`${reason}-${index}`}>{reason}</li>
            ))}
          </ul>
        ) : (
          <div className="empty-panel">{t("noDetectionReasonsAvailable")}</div>
        )}
      </Card>

      <div>
        <Link className="link-inline" to={`/${mode === "admin" ? "admin" : "app"}/events`}>
          {t("backToIncidentList")}
        </Link>
      </div>

      <Modal
        open={ackModalOpen}
        title={t("confirmStatusChange")}
        onClose={() => setAckModalOpen(false)}
        actions={
          <>
            <Button variant="secondary" onClick={() => setAckModalOpen(false)}>
              {t("cancel")}
            </Button>
            <Button onClick={onAck}>{t("confirm")}</Button>
          </>
        }
      >
        {t("markIncidentAck").replace("{id}", event.id)}
      </Modal>
    </div>
  );
}
