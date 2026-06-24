import React, { useEffect, useState } from "react";
import Button from "../../components/ui/Button.jsx";
import Card from "../../components/ui/Card.jsx";
import { useLanguage } from "../../context/LanguageContext.jsx";
import { useToast } from "../../context/ToastContext.jsx";
import { apiFetch } from "../../services/api.js";

const DEFAULTS = {
  confThres: 0.25,
  fallWindow: 8,
  aspectRatioThres: 1.4,
  poseYDiff: 0.05,
  preBufferSec: 2,
  postBufferSec: 3,
  cooldownSec: 5,
  storageDays: 7,
  notifyEnabled: true,
  notifyChannels: "in-app"
};

export default function SettingsPage() {
  const { language, setLanguage, t } = useLanguage();
  const { pushToast } = useToast();
  const [form, setForm] = useState(DEFAULTS);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    apiFetch("/settings")
      .then((data) => setForm(data))
      .catch(() => setForm(DEFAULTS));
  }, []);

  function setField(key, value) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function onSave(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const data = await apiFetch("/settings", {
        method: "PUT",
        body: JSON.stringify(form)
      });
      setForm(data);
      pushToast(t("settingsSaved"), "success");
    } catch {
      pushToast(t("saveFailed"), "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="page-stack">
      <Card>
        <div className="section-head">
          <div>
            <h2>{t("systemSettings")}</h2>
            <p>{t("settingsSubtitle")}</p>
          </div>
          <div className="inline-actions">
            <Button variant="secondary" onClick={() => setForm(DEFAULTS)}>{t("reset")}</Button>
            <Button loading={saving} onClick={onSave}>{t("save")}</Button>
          </div>
        </div>
      </Card>

      <form className="settings-grid" onSubmit={onSave}>
        <Card>
          <h3>{t("detectionThresholds")}</h3>
          <div className="form-grid">
            <label>{t("confidenceThreshold")}</label>
            <input className="ui-input" type="number" step="0.01" value={form.confThres} onChange={(e) => setField("confThres", Number(e.target.value))} />
            <label>{t("fallWindow")}</label>
            <input className="ui-input" type="number" value={form.fallWindow} onChange={(e) => setField("fallWindow", Number(e.target.value))} />
            <label>{t("aspectRatioThreshold")}</label>
            <input className="ui-input" type="number" step="0.01" value={form.aspectRatioThres} onChange={(e) => setField("aspectRatioThres", Number(e.target.value))} />
            <label>{t("poseYDiff")}</label>
            <input className="ui-input" type="number" step="0.01" value={form.poseYDiff} onChange={(e) => setField("poseYDiff", Number(e.target.value))} />
          </div>
        </Card>

        <Card>
          <h3>{t("storageBuffer")}</h3>
          <div className="form-grid">
            <label>{t("preBuffer")}</label>
            <input className="ui-input" type="number" value={form.preBufferSec} onChange={(e) => setField("preBufferSec", Number(e.target.value))} />
            <label>{t("postBuffer")}</label>
            <input className="ui-input" type="number" value={form.postBufferSec} onChange={(e) => setField("postBufferSec", Number(e.target.value))} />
            <label>{t("cooldown")}</label>
            <input className="ui-input" type="number" value={form.cooldownSec} onChange={(e) => setField("cooldownSec", Number(e.target.value))} />
            <label>{t("retention")}</label>
            <input className="ui-input" type="number" value={form.storageDays} onChange={(e) => setField("storageDays", Number(e.target.value))} />
          </div>
        </Card>

        <Card>
          <h3>{t("notifications")}</h3>
          <div className="form-grid">
            <label>{t("enableNotifications")}</label>
            <select className="ui-input" value={form.notifyEnabled ? "true" : "false"} onChange={(e) => setField("notifyEnabled", e.target.value === "true")}>
              <option value="true">{t("enabled")}</option>
              <option value="false">{t("disabled")}</option>
            </select>
            <label>{t("channels")}</label>
            <input className="ui-input" value={form.notifyChannels} onChange={(e) => setField("notifyChannels", e.target.value)} />
            <label>{t("timezoneDisplay")}</label>
            <input className="ui-input" value="Asia/Ho_Chi_Minh" readOnly />
          </div>
        </Card>

        <Card>
          <h3>{t("localization")}</h3>
          <div className="form-grid">
            <label>{t("interfaceLanguage")}</label>
            <select className="ui-input" value={language} onChange={(e) => setLanguage(e.target.value)}>
              <option value="vi">{t("languageVietnamese")}</option>
              <option value="en">{t("languageEnglish")}</option>
            </select>
          </div>
        </Card>
      </form>
    </div>
  );
}
