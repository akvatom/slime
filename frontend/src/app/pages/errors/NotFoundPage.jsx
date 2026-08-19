import React from "react";
import { Link } from "react-router-dom";
import Button from "../../../shared/ui/Button";
import Actions from "../../../shared/ui/Actions";
import ErrorState from "../../../shared/ui/ErrorState";

export default function NotFoundPage() {
    return (
        <ErrorState
            code="404"
            title="Страница не найдена"
            description="Такой страницы нет или она была перемещена."
        >
            <Actions>
                <Link to="/">
                    <Button>На главную</Button>
                </Link>
            </Actions>
        </ErrorState>
    );
}
