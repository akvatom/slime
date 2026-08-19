import React from "react";

export default function Badge({ as: Component = "span", className = "", children, ...props }) {
    return (
        <Component className={`badge ${className}`.trim()} {...props}>
            {children}
        </Component>
    );
}
