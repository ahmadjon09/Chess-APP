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
                   CORS_ORIGINS='https://other.example', GRADIO_SSR_MODE='true', JWT_ACCESS_SECRET='test-access-secret',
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
                origin = 'https://chess.vebox.uz'
                for path, method in [('/api/auth/login', 'POST'), ('/api/auth/refresh', 'POST'),
                                     ('/api/leaderboard?period=alltime', 'GET'),
                                     ('/socket.io/?EIO=4&transport=polling', 'GET')]:
                    preflight = httpx.options(base + path, headers={
                        'Origin': origin, 'Access-Control-Request-Method': method,
                        'Access-Control-Request-Headers': 'authorization,content-type',
                    })
                    assert preflight.status_code in (200, 204), (path, preflight.status_code, preflight.text)
                    assert preflight.headers.get_list('access-control-allow-origin') == [origin], preflight.headers
                    assert preflight.headers.get('access-control-allow-credentials') == 'true', preflight.headers
                response = httpx.get(base + '/api/leaderboard?period=alltime', headers={'Origin': origin})
                assert response.headers.get_list('access-control-allow-origin') == [origin], response.headers
                assert response.headers.get('access-control-allow-credentials') == 'true', response.headers
                login = httpx.post(base + '/api/auth/login', headers={'Origin': origin}, json={
                    'identifier': 'admin@farzin.uz', 'password': 'AdminChess2026!',
                })
                assert login.status_code == 200, (login.status_code, login.text)
                assert login.headers.get_list('access-control-allow-origin') == [origin], login.headers
                assert login.headers.get('access-control-allow-credentials') == 'true', login.headers
                cookie = login.headers.get('set-cookie', '').lower()
                assert 'httponly' in cookie and 'samesite=none' in cookie and 'secure' in cookie, cookie
                # Use a fresh request each time: the cross-origin client sends no cookies.
                refresh_token = login.json()['refreshToken']
                refreshed = httpx.post(base + '/api/auth/refresh', headers={'Origin': origin},
                                       json={'refreshToken': refresh_token})
                assert refreshed.status_code == 200, (refreshed.status_code, refreshed.text)
                new_token = refreshed.json()['refreshToken']
                assert new_token != refresh_token
                logged_out = httpx.post(base + '/api/auth/logout', headers={'Origin': origin},
                                        json={'refreshToken': new_token})
                assert logged_out.status_code == 200
                revoked = httpx.post(base + '/api/auth/refresh', headers={'Origin': origin},
                                     json={'refreshToken': new_token})
                assert revoked.status_code == 401, (revoked.status_code, revoked.text)
                denied = httpx.options(base + '/api/auth/login', headers={
                    'Origin': 'https://untrusted.example', 'Access-Control-Request-Method': 'POST',
                })
                assert denied.headers.get('access-control-allow-origin') != 'https://untrusted.example', denied.headers

                async def check_websocket():
                    async with websockets.connect(
                        f'ws://127.0.0.1:{public_port}/socket.io/?EIO=4&transport=websocket',
                        origin='https://chess.vebox.uz',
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
