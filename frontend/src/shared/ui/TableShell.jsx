import React from "react";

export default function TableShell({ children }) {
    return (
        <div className="card">
            <div className="table-wrap" tabIndex={0} role="region" aria-label="Таблица">
                {children}
            </div>
        </div>
    );
}