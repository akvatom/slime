from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.permissions import require_flag
from app.models.core.user import User
from app.schemas.core.alerts import (
    AlertChannelCreate,
    AlertChannelRead,
    AlertChannelUpdate,
    AlertRuleRead,
    AlertRuleUpdate,
)
from app.services.core.alert_service import AlertService

router = APIRouter(prefix="/alerts", tags=["alerts"])


@router.get("/rules", response_model=list[AlertRuleRead])
def list_alert_rules(
    current_user: User = Depends(require_flag("alerts_manage")),
    db: Session = Depends(get_db),
):
    return AlertService(db).list_rules()


@router.put("/rules/{rule_id}", response_model=AlertRuleRead)
def update_alert_rule(
    rule_id: int,
    data: AlertRuleUpdate,
    current_user: User = Depends(require_flag("alerts_manage")),
    db: Session = Depends(get_db),
):
    rule = AlertService(db).update_rule(rule_id, data)

    if not rule:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Alert rule not found",
        )

    return rule


@router.get("/channels", response_model=list[AlertChannelRead])
def list_alert_channels(
    current_user: User = Depends(require_flag("alerts_manage")),
    db: Session = Depends(get_db),
):
    return AlertService(db).list_channels()


@router.post("/channels", response_model=AlertChannelRead)
def create_alert_channel(
    data: AlertChannelCreate,
    current_user: User = Depends(require_flag("alerts_manage")),
    db: Session = Depends(get_db),
):
    channel = AlertService(db).create_channel(data)

    return {
        "id": channel.id,
        "name": channel.name,
        "type": channel.type,
        "enabled": channel.enabled,
        "config": data.config,
    }


@router.put("/channels/{channel_id}", response_model=AlertChannelRead)
def update_alert_channel(
    channel_id: int,
    data: AlertChannelUpdate,
    current_user: User = Depends(require_flag("alerts_manage")),
    db: Session = Depends(get_db),
):
    channel = AlertService(db).update_channel(channel_id, data)

    if not channel:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Alert channel not found",
        )

    return {
        "id": channel.id,
        "name": channel.name,
        "type": channel.type,
        "enabled": channel.enabled,
        "config": data.config,
    }


@router.delete("/channels/{channel_id}")
def delete_alert_channel(
    channel_id: int,
    current_user: User = Depends(require_flag("alerts_manage")),
    db: Session = Depends(get_db),
):
    deleted = AlertService(db).delete_channel(channel_id)

    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Alert channel not found",
        )

    return {"detail": "Alert channel deleted"}