import React, { useState, useEffect } from "react";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend
} from 'recharts';
import { useLanguage } from "../../context/LanguageContext.jsx";
import Card from "../../components/ui/Card.jsx";
import { apiFetch } from "../../services/api.js";

export default function AnalyticsPage() {
  const { t } = useLanguage();
  const [days, setDays] = useState(7);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiFetch(`/analytics/summary?days=${days}`)
      .then(setData)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [days]);

  if (loading || !data) {
    return <div className="page-stack"><Card>{t("loadingAnalytics")}</Card></div>;
  }

  const isLight = document.body.getAttribute("data-theme") === "light";
  const CHART_COLORS = isLight 
    ? ['#cf3f52', '#b57907', '#1088d2', '#138b65'] 
    : ['#ff667a', '#ffbf60', '#4dc4ff', '#3fcd9a'];
  const ACK_PIE_COLORS = isLight ? ['#138b65', '#5f7193'] : ['#3fcd9a', '#97a8cb'];
  const primaryColor = isLight ? '#1088d2' : '#4dc4ff';

  return (
    <div className="page-stack">
      <Card>
        <div className="section-head" style={{ marginBottom: '0' }}>
          <div>
            <h2>{t("titleAdminAnalytics")}</h2>
            <p>{t("analyticsOverview")}</p>
          </div>
          <div>
            <select 
              value={days} 
              onChange={e => setDays(Number(e.target.value))}
              style={{ 
                padding: '0.5rem 1rem', 
                borderRadius: '6px', 
                background: 'var(--panel-soft)', 
                color: 'var(--text)', 
                border: '1px solid var(--line)',
                outline: 'none',
                cursor: 'pointer'
              }}
            >
              <option value={7}>{t("last7Days")}</option>
              <option value={30}>{t("last30Days")}</option>
              <option value={0}>{t("allTime")}</option>
            </select>
          </div>
        </div>
      </Card>

      <div className="kpi-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(400px, 1fr))' }}>
        <Card>
          <h3>{t("trend")} {days > 0 ? `(${days} days)` : ""}</h3>
          <div style={{ height: 300, marginTop: '1rem' }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.trend}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" vertical={false} />
                <XAxis dataKey="date" stroke="var(--muted)" fontSize={12} tickMargin={10} />
                <YAxis stroke="var(--muted)" fontSize={12} tickMargin={10} allowDecimals={false} />
                <Tooltip 
                  contentStyle={{ backgroundColor: 'var(--panel)', borderColor: 'var(--line)', color: 'var(--text)', borderRadius: '6px' }}
                  cursor={{ fill: 'var(--panel-soft)' }}
                />
                <Bar dataKey="count" name={t("incidents")} fill={primaryColor} radius={[4, 4, 0, 0]} maxBarSize={50} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <h3>{t("severityDistribution")}</h3>
          <div style={{ height: 300, marginTop: '1rem' }}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data.severity_distribution.filter(d => d.value > 0)}
                  cx="50%" cy="50%"
                  innerRadius={70} outerRadius={110}
                  paddingAngle={5}
                  dataKey="value"
                >
                  {data.severity_distribution.filter(d => d.value > 0).map((entry, index) => {
                    const colorIndex = data.severity_distribution.findIndex(e => e.name === entry.name);
                    return <Cell key={`cell-${index}`} fill={CHART_COLORS[colorIndex]} />;
                  })}
                </Pie>
                <Tooltip contentStyle={{ backgroundColor: 'var(--panel)', borderColor: 'var(--line)', color: 'var(--text)', borderRadius: '6px' }} />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <h3>{t("acknowledgeRatio")}</h3>
          <div style={{ height: 300, marginTop: '1rem' }}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data.ack_ratio.filter(d => d.value > 0)}
                  cx="50%" cy="50%"
                  outerRadius={110}
                  dataKey="value"
                >
                  {data.ack_ratio.filter(d => d.value > 0).map((entry, index) => {
                    const colorIndex = data.ack_ratio.findIndex(e => e.name === entry.name);
                    return <Cell key={`cell-${index}`} fill={ACK_PIE_COLORS[colorIndex]} />;
                  })}
                </Pie>
                <Tooltip contentStyle={{ backgroundColor: 'var(--panel)', borderColor: 'var(--line)', color: 'var(--text)', borderRadius: '6px' }} />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <h3>{t("topCamerasIncidentCount")}</h3>
          <div style={{ marginTop: '1rem' }}>
            {data.top_cameras.length > 0 ? (
              <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
                {data.top_cameras.map((cam, idx) => (
                  <li key={idx} style={{ display: 'flex', justifyContent: 'space-between', padding: '1rem 0', borderBottom: '1px solid var(--border)' }}>
                    <span style={{ fontWeight: 500 }}>{cam.camera_name}</span>
                    <span style={{ fontWeight: 'bold', color: 'var(--text-muted)' }}>{cam.count} {t("incidents")}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted-text">{t("noDataAvailable")}</p>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
