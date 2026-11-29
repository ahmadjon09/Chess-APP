"""Smoke-test Space startup with PORT reserved and a real Socket.IO backend."""
import asyncio
import os
from pathlib import Path
import shutil
import socket
import subprocess
import tempfile
import time

import httpx
import websockets

ROOT = Path(__file__).resolve().parents[1]


def main():
    with tempfile.TemporaryDirectory() as tmp, socket.socket() as reserved, socket.socket() as public:
        shutil.copytree(ROOT, Path(tmp) / 'space', ignore=shutil.ignore_patterns(
            'node_modules', '__pycache__', '.dev-store.json', '.env', 'tests'))
        reserved.bind(('127.0.0.1', 0))
        reserved.listen()
        public.bind(('127.0.0.1', 0))
        public_port = public.getsockname()[1]
        public.close()
        env = os.environ.copy()
        env.update(PORT=str(reserved.getsockname()[1]), GRADIO_SERVER_PORT=str(public_port),
                   GRADIO_SSR_MODE='true', JWT_ACCESS_SECRET='test-access-secret',
                   JWT_REFRESH_SECRET='test-refresh-secret', NO_PROXY='127.0.0.1,localhost')
        with tempfile.TemporaryFile(mode='w+') as log:
            process = subprocess.Popen([os.sys.executable, 'app.py'], cwd=Path(tmp) / 'space',
                                       env=env, stdout=log, stderr=subprocess.STDOUT)
            try:
                base = f'http://127.0.0.1:{public_port}'
                deadline = time.monotonic() + 90
                while time.monotonic() < deadline:
                    if process.poll() is not None:
                        raise RuntimeError('Space exited during startup')
                    try:
                        response = httpx.get(base + '/api/health', timeout=2)
                        if response.status_code == 200:
                            break
                    except httpx.HTTPError:
                        pass
                    time.sleep(0.5)
                else:
                    raise RuntimeError('Space or backend did not become ready')
                assert httpx.get(base).status_code == 200
                assert httpx.get(base + '/socket.io/?EIO=4&transport=polling').status_code == 200

                async def check_websocket():
                    async with websockets.connect(
                        f'ws://127.0.0.1:{public_port}/socket.io/?EIO=4&transport=websocket',
                        origin='http://localhost:5173',
                    ) as ws:
                        assert (await asyncio.wait_for(ws.recv(), 5)).startswith('0')
                        await ws.send('40')
                        # The server may send lobby events alongside the connect acknowledgement.
                        for _ in range(5):
                            if (await asyncio.wait_for(ws.recv(), 5)).startswith('40'):
                                return
                        raise AssertionError('Socket.IO connect acknowledgement missing')

                asyncio.run(check_websocket())
                print('Space UI, health, polling and WebSocket OK with reserved PORT')
            except Exception:
                log.seek(0)
                print(log.read())
                raise
            finally:
                process.terminate()
                try:
                    process.wait(timeout=10)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait()


if __name__ == '__main__':
    main()
