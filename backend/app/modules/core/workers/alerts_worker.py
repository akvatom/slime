import asyncio

from app.modules.core.alerts_worker import start_alerts_worker, stop_alerts_worker


async def main() -> None:
    await start_alerts_worker()

    try:
        while True:
            await asyncio.sleep(3600)
    finally:
        await stop_alerts_worker()


if __name__ == "__main__":
    asyncio.run(main())
