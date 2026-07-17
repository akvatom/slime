import React from "react";

export default function TableShell({ children }) {
    return (
        <div className="card">
            <div className="table-wrap">
                {children}
            </div>
        </div>
    );
}