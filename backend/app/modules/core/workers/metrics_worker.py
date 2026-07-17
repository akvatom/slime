import asyncio

from app.modules.core.metrics_queue import start_metrics_worker, stop_metrics_worker
from app.modules.core.metrics_stream_worker import start_metrics_stream_worker, stop_metrics_stream_worker


async def main() -> None:
    await start_metrics_worker()
    await start_metrics_stream_worker()

    try:
        while True:
            await asyncio.sleep(3600)
    finally:
        await stop_metrics_stream_worker()
        await stop_metrics_worker()


if __name__ == "__main__":
    asyncio.run(main())
