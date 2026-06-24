import React from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { useLanguage } from "../context/LanguageContext.jsx";
import Button from "../components/ui/Button.jsx";

export default function AppShell({ mode }) {
  const auth = useAuth();
  const { t } = useLanguage();
  const nav = useNavigate();
  const location = useLocation();
  const [theme, setTheme] = React.useState(() => localStorage.getItem("theme") || "dark");
  const [pageVisible, setPageVisible] = React.useState(false);

  React.useEffect(() => {
    document.body.dataset.theme = theme;
    localStorage.setItem("theme", theme);
  }, [theme]);

  React.useEffect(() => {
    setPageVisible(false);
    const id = window.requestAnimationFrame(() => setPageVisible(true));
    return () => window.cancelAnimationFrame(id);
  }, [location.pathname]);

  function logout() {
    auth.logout();
    nav("/login");
  }

  const items =
    mode === "admin"
      ? [
        { to: "/admin/dashboard", label: t("navOverview") },
        { to: "/admin/events", label: t("navEvents") },
        { to: "/admin/analytics", label: t("navAnalytics") },
        { to: "/admin/cameras", label: t("navCameras") },
        { to: "/admin/users", label: t("navUsers") },
        { to: "/admin/settings", label: t("navSettings") }
      ]
      : [
        { to: "/app/dashboard", label: t("navDashboard") },
        { to: "/app/events", label: t("navEvents") },
        { to: "/app/live", label: t("navLive") }
      ];

  const titleByPath = {
    "/admin/dashboard": t("titleAdminDashboard"),
    "/admin/events": t("titleAdminEvents"),
    "/admin/analytics": t("titleAdminAnalytics"),
    "/admin/cameras": t("titleAdminCameras"),
    "/admin/users": t("titleAdminUsers"),
    "/admin/settings": t("titleAdminSettings"),
    "/app/dashboard": t("titleUserDashboard"),
    "/app/events": t("titleUserEvents"),
    "/app/live": t("titleUserLive"),
  };

  const subtitleByMode = {
    admin: t("subtitleAdmin"),
    user: t("subtitleUser"),
  };

  const pageTitle = titleByPath[location.pathname] || t("titleIncidentDetail");

  return (
    <div className="app-shell">
      <aside className="app-sidebar">
        <div className="app-brand">{t("appName")}</div>
        <div className="app-mode">{mode === "admin" ? t("adminWorkspace") : t("userWorkspace")}</div>
        <nav className="app-nav">
          {items.map((item) => (
            <NavLink key={item.to} to={item.to} className={({ isActive }) => (isActive ? "active" : "")}>
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="app-sidebar-footer">
          <div className="app-signed">{t("signedInAs")} {auth.user || t("unknownUser")}</div>
          <Button variant="secondary" onClick={logout}>{t("logout")}</Button>
        </div>
      </aside>

      <main className="app-main">
        <header className="app-header">
          <div>
            <h1>{pageTitle}</h1>
            <p>{subtitleByMode[mode]}</p>
          </div>
          <div className="app-header-actions">
            <Button variant="secondary" onClick={() => setTheme((prev) => (prev === "dark" ? "light" : "dark"))}>
              {theme === "dark" ? t("themeLight") : t("themeDark")}
            </Button>
          </div>
        </header>

        <section className={`app-content app-page-enter ${pageVisible ? "is-visible" : ""}`}>
          <Outlet />
        </section>
      </main>
    </div>
  );
}
