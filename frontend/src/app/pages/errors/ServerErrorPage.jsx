import React from "react";
import { Link } from "react-router-dom";
import Button from "../../../shared/ui/Button";
import Actions from "../../../shared/ui/Actions";
import ErrorState from "../../../shared/ui/ErrorState";

export default function ServerErrorPage() {
    return (
        <ErrorState
            code="500"
            title="Ошибка сервера"
            description="Что-то пошло не так. Попробуйте обновить страницу."
        >
            <Actions>
                <Button onClick={() => window.location.reload()}>
                    Обновить
                </Button>

                <Link to="/">
                    <Button variant="secondary">На главную</Button>
                </Link>
            </Actions>
        </ErrorState>
    );
}
