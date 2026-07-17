import asyncio

from app.modules.core.alerts import run_alert_checks


alerts_worker_task: asyncio.Task | None = None


async def alerts_worker() -> None:
    while True:
        try:
            await asyncio.to_thread(run_alert_checks)
        except Exception:
            pass

        await asyncio.sleep(60)


async def start_alerts_worker() -> None:
    global alerts_worker_task

    if alerts_worker_task is None or alerts_worker_task.done():
        alerts_worker_task = asyncio.create_task(alerts_worker())


async def stop_alerts_worker() -> None:
    global alerts_worker_task

    if alerts_worker_task:
        alerts_worker_task.cancel()

        try:
            await alerts_worker_task
        except asyncio.CancelledError:
            pass