import React from "react";
import { Link } from "react-router-dom";
import Button from "../../../shared/ui/Button";
import Actions from "../../../shared/ui/Actions";
import ErrorState from "../../../shared/ui/ErrorState";

export default function ForbiddenPage() {
    return (
        <ErrorState
            code="403"
            title="Нет доступа"
            description="У вашей роли нет прав для просмотра этой страницы."
        >
            <Actions>
                <Link to="/">
                    <Button>На главную</Button>
                </Link>
            </Actions>
        </ErrorState>
    );
}
