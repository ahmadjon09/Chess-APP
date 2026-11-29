"""Gradio Space landing page and proxy for the existing Node chess API."""
import asyncio
import inspect
import os
import subprocess
from contextlib import asynccontextmanager, suppress
from pathlib import Path

import spaces
import gradio as gr
import httpx
import uvicorn
import websockets
from fastapi import FastAPI, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import Response

# ZeroGPU requires at least one decorated function. This compatibility marker
# is never called or exposed as a Gradio event: chess runs entirely on CPU.
@spaces.GPU(duration=1)
def zerogpu_compatibility_marker():
    return None


ROOT = Path(__file__).resolve().parent
BACKEND_PORT = 3001
HOP_HEADERS = {"connection", "keep-alive", "proxy-authenticate", "proxy-authorization",
               "te", "trailer", "transfer-encoding", "upgrade", "host", "content-length", "content-encoding"}
WS_HEADER_ARG = (
    "additional_headers"
    if "additional_headers" in inspect.signature(websockets.connect).parameters
    else "extra_headers"
)


@asynccontextmanager
async def lifespan(app):
    # Gradio Spaces install Python and apt packages at build time; install the
    # Node dependencies before launching the backend on a private port.
    subprocess.run(["npm", "ci", "--omit=dev"], cwd=ROOT, check=True)
    env = os.environ.copy()
    env.update(PORT=str(BACKEND_PORT), HOST="127.0.0.1", NODE_ENV="production")
    backend = subprocess.Popen(["node", "server.js"], cwd=ROOT, env=env)
    app.state.http = httpx.AsyncClient(timeout=65.0, follow_redirects=False)
    try:
        yield
    finally:
        await app.state.http.aclose()
        backend.terminate()
        try:
            backend.wait(timeout=5)
        except subprocess.TimeoutExpired:
            backend.kill()
            backend.wait()


app = FastAPI(lifespan=lifespan)


@app.api_route('/api/{path:path}', methods=['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD'])
@app.api_route('/socket.io', methods=['GET', 'POST', 'OPTIONS'])
@app.api_route('/socket.io/', methods=['GET', 'POST', 'OPTIONS'])
async def proxy_http(request: Request, path: str = ''):
    url = f'http://127.0.0.1:{BACKEND_PORT}{request.url.path}'
    try:
        response = await request.app.state.http.request(
            request.method, url, params=request.query_params,
            headers={**{k: v for k, v in request.headers.items() if k.lower() not in HOP_HEADERS},
                     'accept-encoding': 'identity'},
            content=await request.body(),
        )
    except httpx.RequestError:
        return Response('Chess backend is unavailable', status_code=503)
    result = Response(content=response.content, status_code=response.status_code)
    # Preserve duplicate Set-Cookie headers and avoid forwarding hop-by-hop headers.
    result.raw_headers = [(k, v) for k, v in response.headers.raw if k.decode('latin-1').lower() not in HOP_HEADERS]
    return result


@app.websocket('/socket.io')
@app.websocket('/socket.io/')
async def proxy_websocket(client: WebSocket):
    query = client.url.query
    url = f'ws://127.0.0.1:{BACKEND_PORT}/socket.io/' + (f'?{query}' if query else '')
    headers = {k: v for k, v in client.headers.items() if k.lower() in {'cookie', 'authorization'}}
    connect_kwargs = {'origin': client.headers.get('origin'), WS_HEADER_ARG: headers}
    try:
        async with websockets.connect(url, **connect_kwargs) as upstream:
            await client.accept()

            async def to_backend():
                while True:
                    message = await client.receive()
                    if message['type'] == 'websocket.disconnect':
                        break
                    if message.get('text') is not None:
                        await upstream.send(message['text'])
                    elif message.get('bytes') is not None:
                        await upstream.send(message['bytes'])

            async def to_client():
                async for message in upstream:
                    if isinstance(message, bytes):
                        await client.send_bytes(message)
                    else:
                        await client.send_text(message)

            tasks = [asyncio.create_task(to_backend()), asyncio.create_task(to_client())]
            done, pending = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
            for task in pending:
                task.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)
    except (OSError, websockets.WebSocketException, WebSocketDisconnect):
        with suppress(RuntimeError):
            await client.close(code=1011)


with gr.Blocks(title='FARZIN Chess') as ui:
    gr.Markdown('# FARZIN Chess\n\n## In deployment')

app = gr.mount_gradio_app(app, ui, path='/', ssr_mode=False)

if __name__ == '__main__':
    # spaces attaches startup reporting when Gradio is mounted.
    uvicorn.run(app, host='0.0.0.0', port=int(os.environ.get('GRADIO_SERVER_PORT', '7860')))
