#!/usr/bin/env python3
"""Run named local tasks through an authenticated API on Windows."""

import argparse
import ipaddress
import json
import os
import re
import secrets
import ssl
import subprocess
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from tempfile import TemporaryFile


PRIVATE_NETWORKS = tuple(
    ipaddress.IPv4Network(network)
    for network in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")
)
TASK_NAME = re.compile(r"[a-z0-9][a-z0-9_-]*")
OUTPUT_LIMIT = 64 * 1024


def private_ip(address):
    return any(address in network for network in PRIVATE_NETWORKS)


def load_tasks(path):
    if os.name == "nt":
        system = Path(os.environ["SystemRoot"]) / "System32"
        tasks = {
            "hostname": [str(system / "hostname.exe")],
            "whoami": [str(system / "whoami.exe")],
            "windows-version": [str(system / "cmd.exe"), "/d", "/c", "ver"],
        }
    else:
        tasks = {"hostname": ["hostname"], "whoami": ["whoami"]}
    if path is None:
        return tasks

    custom = json.loads(path.read_text(encoding="utf-8-sig"))
    if not isinstance(custom, dict):
        raise ValueError("Task file must be a JSON object of task names and command arrays.")
    for name, argv in custom.items():
        if not TASK_NAME.fullmatch(name):
            raise ValueError(f"Invalid task name: {name!r}")
        if (
            not isinstance(argv, list)
            or not argv
            or not all(isinstance(arg, str) and "\0" not in arg for arg in argv)
            or not argv[0]
        ):
            raise ValueError(f"Task {name!r} must be a nonempty command array.")
        tasks[name] = argv
    return tasks


def read_output(stream):
    stream.seek(0)
    data = stream.read(OUTPUT_LIMIT + 1)
    truncated = len(data) > OUTPUT_LIMIT
    data = data[:OUTPUT_LIMIT]
    encoding = "oem" if os.name == "nt" else "utf-8"
    return data.decode(encoding, errors="replace"), truncated


class TaskServer(HTTPServer):
    def __init__(self, address, allowed_client, tasks, task_timeout, tls):
        self.allowed_client = str(allowed_client)
        self.tasks = tasks
        self.task_timeout = task_timeout
        self.token = secrets.token_urlsafe(32)
        super().__init__(address, TaskHandler)
        if tls is not None:
            try:
                self.socket = tls.wrap_socket(
                    self.socket, server_side=True, do_handshake_on_connect=False
                )
            except OSError:
                self.server_close()
                raise

    def verify_request(self, request, client_address):
        return client_address[0] == self.allowed_client

    def get_request(self):
        connection, address = super().get_request()
        connection.settimeout(5)
        return connection, address


class TaskHandler(BaseHTTPRequestHandler):
    server: TaskServer

    def reply(self, status, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        if status == HTTPStatus.UNAUTHORIZED:
            self.send_header("WWW-Authenticate", "Bearer")
        self.end_headers()
        self.wfile.write(body)

    def authorized(self):
        header = self.headers.get("Authorization", "").encode("iso-8859-1")
        expected = f"Bearer {self.server.token}".encode("ascii")
        if secrets.compare_digest(header, expected):
            return True
        self.reply(HTTPStatus.UNAUTHORIZED, {"error": "Bearer token required"})
        return False

    def do_GET(self):
        if not self.authorized():
            return
        if self.path == "/tasks":
            self.reply(HTTPStatus.OK, {"tasks": sorted(self.server.tasks)})
        else:
            self.reply(HTTPStatus.NOT_FOUND, {"error": "Route not found"})

    def do_POST(self):
        if not self.authorized():
            return
        if self.headers.get("Transfer-Encoding") or self.headers.get(
            "Content-Length", "0"
        ) != "0":
            self.reply(HTTPStatus.BAD_REQUEST, {"error": "Send this request without a body"})
            return

        task = self.path.removeprefix("/tasks/")
        argv = self.server.tasks.get(task) if task != self.path else None
        if argv is None:
            self.reply(HTTPStatus.NOT_FOUND, {"error": "Task not found"})
            return

        try:
            with TemporaryFile() as stdout, TemporaryFile() as stderr:
                result = subprocess.run(
                    argv,
                    stdin=subprocess.DEVNULL,
                    stdout=stdout,
                    stderr=stderr,
                    timeout=self.server.task_timeout,
                    check=False,
                )
                out, out_truncated = read_output(stdout)
                err, err_truncated = read_output(stderr)
        except subprocess.TimeoutExpired:
            self.reply(HTTPStatus.GATEWAY_TIMEOUT, {"error": "Task timed out"})
            return
        except OSError as error:
            self.reply(HTTPStatus.INTERNAL_SERVER_ERROR, {"error": str(error)})
            return
        self.reply(
            HTTPStatus.OK,
            {
                "task": task,
                "exit_code": result.returncode,
                "stdout": out,
                "stderr": err,
                "output_truncated": out_truncated or err_truncated,
            },
        )


def main():
    parser = argparse.ArgumentParser(
        description=__doc__,
        epilog=(
            "GET /tasks lists tasks. POST /tasks/<name> runs one task without a request body. "
            "Both use the Bearer token printed on startup. "
            "The server uses HTTP by default. Supply --cert and --key for HTTPS. "
            'A task file adds local commands such as {"test": ["C:\\\\path\\\\test.exe", "--smoke"]}. '
            "Tasks run from the directory where the API was started."
        ),
    )
    parser.add_argument("--listen", type=ipaddress.IPv4Address, default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--allow-client", type=ipaddress.IPv4Address, help="Mac's LAN IPv4")
    parser.add_argument("--cert", type=Path, help="TLS certificate PEM file")
    parser.add_argument("--key", type=Path, help="TLS private key PEM file")
    parser.add_argument("--tasks", type=Path, help="JSON task file on the server machine")
    parser.add_argument("--timeout", type=int, default=120, help="Task timeout in seconds")
    args = parser.parse_args()

    if not 0 <= args.port <= 65535 or args.timeout < 1:
        parser.error("Port must be between 0 and 65535 and timeout must be positive.")
    if not args.listen.is_loopback and not private_ip(args.listen):
        parser.error("Use loopback or a specific private IPv4 address for --listen.")
    if not args.listen.is_loopback and (
        args.allow_client is None or not private_ip(args.allow_client)
    ):
        parser.error("LAN mode requires a private --allow-client address.")
    if (args.cert is None) != (args.key is None):
        parser.error("--cert and --key must be supplied together.")

    tls = None
    try:
        tasks = load_tasks(args.tasks)
        if args.cert is not None:
            tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
            tls.minimum_version = ssl.TLSVersion.TLSv1_2
            tls.load_cert_chain(args.cert, args.key)
        server = TaskServer(
            (str(args.listen), args.port),
            args.allow_client or args.listen,
            tasks,
            args.timeout,
            tls,
        )
    except (ValueError, OSError) as error:
        parser.error(str(error))

    with server:
        scheme = "https" if tls else "http"
        print(f"Listening at {scheme}://{args.listen}:{server.server_port}", flush=True)
        print(f"Bearer token: {server.token}", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
