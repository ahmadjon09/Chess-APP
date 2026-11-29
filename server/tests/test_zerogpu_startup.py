"""Exercise the pinned spaces startup report against a local fake device API.

This checks the integration without claiming to emulate Hugging Face's full
ZeroGPU infrastructure or running an actual GPU workload.
"""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import os
import threading

from test_space_startup import main as run_space_smoke_test


class DeviceAPI(BaseHTTPRequestHandler):
    reports = 0

    def do_POST(self):
        if self.path != '/startup-report':
            self.send_error(404)
            return
        type(self).reports += 1
        self.send_response(200)
        self.end_headers()

    def log_message(self, *args):
        pass


if __name__ == '__main__':
    api = ThreadingHTTPServer(('127.0.0.1', 0), DeviceAPI)
    thread = threading.Thread(target=api.serve_forever, daemon=True)
    thread.start()
    os.environ['SPACES_ZERO_GPU'] = 'true'
    os.environ['SPACES_ZERO_DEVICE_API_URL'] = f'http://127.0.0.1:{api.server_port}'
    try:
        run_space_smoke_test()
        assert DeviceAPI.reports == 1, f'Expected one startup report, got {DeviceAPI.reports}'
        print('ZeroGPU startup report received exactly once')
    finally:
        api.shutdown()
        api.server_close()
        thread.join()
