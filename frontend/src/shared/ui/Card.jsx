import React from "react";

export default function Card({ title, children, className = "", titleActions, actions }) {
    return (
        <div className={`card ${className}`.trim()}>
            {(title || titleActions || actions) && (
                <div className="card-heading">
                    {title && <h3 className="card-title">{title}</h3>}
                    {(titleActions || actions) && <div className="card-title-actions">{titleActions || actions}</div>}
                </div>
            )}
            {children}
        </div>
    );
}
