import React from "react";
import ReactDOM from "react-dom/client";
import { ThemeProvider } from "./app/theme";
import { AuthProvider } from "./app/auth";
import App from "./app/App";
import "./styles/index.css";
import ErrorBoundary from "./app/ErrorBoundary";
import { ToastProvider } from "./shared/ui/Toast";
import { applyBrandingToDocument } from "./app/branding";
applyBrandingToDocument();

ReactDOM.createRoot(document.getElementById("root")).render(
    <ThemeProvider>
        <AuthProvider>
            <ToastProvider>
                <App />
            </ToastProvider>
        </AuthProvider>
    </ThemeProvider>
);