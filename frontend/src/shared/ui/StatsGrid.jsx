import React from "react";

export default function StatsGrid({ as: Component = "div", className = "", children, ...props }) {
    return (
        <Component className={`stats-grid ${className}`.trim()} {...props}>
            {children}
        </Component>
    );
}
