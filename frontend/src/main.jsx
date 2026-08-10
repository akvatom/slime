import React from "react";
import ReactDOM from "react-dom/client";
import { ThemeProvider } from "./app/theme";
import { AuthProvider } from "./app/auth";
import { I18nProvider } from "./app/i18n";
import App from "./app/App";
import "./styles/index.css";
import ErrorBoundary from "./app/ErrorBoundary";
import { ToastProvider } from "./shared/ui/Toast";
import { applyBrandingToDocument } from "./app/branding";
applyBrandingToDocument();

ReactDOM.createRoot(document.getElementById("root")).render(
    <ThemeProvider>
        <AuthProvider>
            <I18nProvider>
                <ToastProvider>
                    <App />
                </ToastProvider>
            </I18nProvider>
        </AuthProvider>
    </ThemeProvider>
);
