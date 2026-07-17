import asyncio

from app.modules.core.notification_stream_worker import (
    start_notification_stream_worker,
    stop_notification_stream_worker,
)


async def main() -> None:
    await start_notification_stream_worker()

    try:
        while True:
            await asyncio.sleep(3600)
    finally:
        await stop_notification_stream_worker()


if __name__ == "__main__":
    asyncio.run(main())
