import React from "react";

export function StatLabel({ as: Component = "div", className = "", children, ...props }) {
    return (
        <Component className={`stat-label ${className}`.trim()} {...props}>
            {children}
        </Component>
    );
}

export function StatValue({ as: Component = "div", className = "", children, ...props }) {
    return (
        <Component className={`stat-value ${className}`.trim()} {...props}>
            {children}
        </Component>
    );
}

export default function StatCard({ as: Component = "div", className = "", children, ...props }) {
    return (
        <Component className={`stat-card ${className}`.trim()} {...props}>
            {children}
        </Component>
    );
}
