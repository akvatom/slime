import React from "react";

export default function BadgeList({ as: Component = "div", className = "", children, ...props }) {
    return (
        <Component className={`badge-list ${className}`.trim()} {...props}>
            {children}
        </Component>
    );
}
