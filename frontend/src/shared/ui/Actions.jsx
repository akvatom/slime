import React from "react";

export default function Actions({ as: Component = "div", className = "", children, ...props }) {
    return (
        <Component className={`actions ${className}`.trim()} {...props}>
            {children}
        </Component>
    );
}
