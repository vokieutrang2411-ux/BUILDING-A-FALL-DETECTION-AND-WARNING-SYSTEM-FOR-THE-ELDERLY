import React, { useCallback, useEffect, useMemo, useState } from "react";
import { apiFetch, fileUrl, getLiveStreamUrl } from "../services/api.js";
import { useLanguage } from "../context/LanguageContext.jsx";
import { getSeverity, severityClass } from "../services/eventUtils.js";
import useEventStream from "../hooks/useEventStream.js";
import { formatVNTime } from "../services/time.js";

export default function LiveView() {
  const { t } = useLanguage();
  const [events, setEvents] = useState([]);
  const [cameras, setCameras] = useState([]);
  const [cameraId, setCameraId] = useState("");
  const [riskWarning, setRiskWarning] = useState(null);

  useEffect(() => {
    if (riskWarning) {
      const timer = setTimeout(() => setRiskWarning(null), 4000);
      return () => clearTimeout(timer);
    }
  }, [riskWarning]);

  useEffect(() => {
    apiFetch("/cameras")
      .then((data) => {
        setCameras(data);
        if (data.length > 0) {
          setCameraId(String(data[0].id));
        }
      })
      .catch(() => setCameras([]));
    apiFetch("/events?limit=20")
      .then((data) =>
        setEvents(
          data.map((e) => ({
            event_id: e.id,
            camera_id: e.camera_id,
            ts: e.ts,
            label: e.label || "fall",
            confidence: e.confidence,
            severity: e.severity,
            reasons: Array.isArray(e.reasons) ? e.reasons : [],
            snapshot_url: e.snapshot_path ? `/clips/${e.snapshot_path}` : "",
            clip_url: e.clip_path ? `/clips/${e.clip_path}` : ""
          }))
        )
      )
      .catch(() => setEvents([]));
  }, []);

  const onStreamEvent = useCallback((data) => {
    if (data.type === "risk_warning") {
      setRiskWarning({
        cameraId: data.camera_id,
        score: data.score,
        ts: Date.now()
      });
      return;
    }
    setEvents((prev) => [data, ...prev].slice(0, 20));
  }, []);

  useEventStream(onStreamEvent);

  const filteredEvents = useMemo(() => {
    if (!cameraId) return events;
    return events.filter((e) => String(e.camera_id) === String(cameraId));
  }, [events, cameraId]);

  const latest = filteredEvents[0];

  return (
    <div className="card">
      <div className="header">
        <h2>{t("liveView")}</h2>
        <span className="badge">{t("realtime")}</span>
      </div>
      <div className="filters" style={{ gridTemplateColumns: "280px 1fr" }}>
        <select className="input" value={cameraId} onChange={(e) => setCameraId(e.target.value)}>
          {cameras.length === 0 && <option value="">{t("allCameras")}</option>}
          {cameras.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name || `Camera ${c.id}`}
            </option>
          ))}
        </select>
        <div className="badge">
          {latest ? t("latestIncidentAt").replace("{time}", formatVNTime(latest.ts)) : t("noIncidentsYet")}
        </div>
      </div>
      <p style={{ color: "var(--muted)" }}>
        {t("fallbackLiveDescription")}
      </p>
      <div className="card" style={{ position: "relative" }}>
        <div className="header">
          <div>{t("liveCameraStream")}</div>
          <span className="badge">{t("plainVideo")}</span>
        </div>
        
        {riskWarning && (!cameraId || String(riskWarning.cameraId) === String(cameraId)) && (
          <div style={{
            position: "absolute", top: 65, left: "50%", transform: "translateX(-50%)",
            background: "var(--warn)", color: "#000", padding: "10px 24px",
            borderRadius: 8, fontWeight: "bold", zIndex: 10, animation: "criticalPulse 1s infinite"
          }}>
            ⚠️ High Risk Detected (Score: {riskWarning.score})
          </div>
        )}

        <img
          key={cameraId}
          src={getLiveStreamUrl(cameraId)}
          alt="live camera stream"
          style={{ width: "100%", borderRadius: 12, background: "#000", maxHeight: 480, objectFit: "contain" }}
        />
      </div>
      <div className="grid">
        {filteredEvents.length === 0 && <div>{t("noRealtimeEvents")}</div>}
        {filteredEvents.slice(0, 5).map((e) => (
          <div className="card" key={e.event_id}>
            <div className="header">
              <div className="status danger">{t("fallDetected")}</div>
              <span className={severityClass(getSeverity(e.confidence))}>
                {getSeverity(e.confidence)}
              </span>
            </div>
            <div>Event ID: {e.event_id}</div>
            <div>{t("camera")}: {e.camera_id}</div>
            <div>{t("time")}: {formatVNTime(e.ts)}</div>
            <div>{t("confidence")}: {e.confidence}</div>
            {e.reasons?.length > 0 && (
              <ul className="reason-list compact">
                {e.reasons.map((reason, index) => (
                  <li key={`${e.event_id}-${index}`}>{reason}</li>
                ))}
              </ul>
            )}
            {e.snapshot_url && (
              <img
                src={fileUrl(e.snapshot_url)}
                alt="snapshot"
                style={{ width: "100%", borderRadius: 12, marginTop: 8 }}
              />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
