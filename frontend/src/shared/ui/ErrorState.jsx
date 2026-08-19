import React from "react";

export default function ErrorState({ code, title, description, children }) {
    return (
        <div className="error-page">
            <div className="error-card">
                <div className="error-code">{code}</div>
                <h1>{title}</h1>
                <p>{description}</p>
                {children}
            </div>
        </div>
    );
}
