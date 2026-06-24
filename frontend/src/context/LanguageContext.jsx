import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { translations } from "../i18n/translations.js";

const STORAGE_KEY = "app_language";
const LanguageContext = createContext(null);

function normalizeLanguage(value) {
  return value === "vi" ? "vi" : "en";
}

export function LanguageProvider({ children }) {
  const [language, setLanguageState] = useState(() => normalizeLanguage(localStorage.getItem(STORAGE_KEY) || "en"));

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, language);
    document.documentElement.lang = language;
  }, [language]);

  const value = useMemo(() => {
    const dictionary = translations[language] || translations.en;
    return {
      language,
      setLanguage(nextLanguage) {
        setLanguageState(normalizeLanguage(nextLanguage));
      },
      t(key) {
        return dictionary[key] || translations.en[key] || key;
      },
    };
  }, [language]);

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error("useLanguage must be used inside LanguageProvider");
  }
  return ctx;
}
