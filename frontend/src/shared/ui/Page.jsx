import React from "react";

export default function Page({ title, subtitle, actions, className = "", children }) {
    return (
        <div className={`page-wrap ${className}`.trim()}>
            <div className="page-header">
                <div>
                    <h1 className="page-title">{title}</h1>
                    {subtitle && <p className="page-subtitle">{subtitle}</p>}
                </div>
                {actions && <div className="actions">{actions}</div>}
            </div>

            {children}
        </div>
    );
}
