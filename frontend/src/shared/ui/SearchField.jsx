import React from "react";
import { Search } from "lucide-react";
import TextInput from "./TextInput";

export default function SearchField({ className = "", ...props }) {
    return (
        <TextInput
            className={`ui-search-control ${className}`.trim()}
            icon={<Search size={16} />}
            {...props}
        />
    );
}

SearchField.fieldControl = true;
