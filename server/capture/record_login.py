import socket
from concurrent.futures import ThreadPoolExecutor
from contextlib import suppress
from threading import Lock
from typing import Any, cast

from server.capture.login_capture import (
    BACKHOME_DETAIL_COMMAND,
    BACKHOME_DETAIL_REQUEST,
    LOGIN_END_COMMAND,
    LOGIN_START_COMMAND,
    READ_CHUNK_BYTES,
    decode_backhome_detail,
    parse_login_stream,
)
from server.network.protocol.codec import decode
from server.network.transport import (
    DOWN_HEADER,
    UP_HEADER,
    FrameParser,
    unpack_down,
    unpack_up,
)


class LoginRecorder:
    def __init__(self, output, *, backhome_output=None):
        self.output = output
        self.backhome_output = backhome_output
        self.up_parser = FrameParser("up")
        self.down_parser = FrameParser("down")
        self.lock = Lock()
        self.stream = bytearray()
        self.authenticated = False
        self.source_uid = None
        self._login_uids = set()
        self.started = False
        self.login_ready = False
        self.backhome_requested = False
        self.backhome_ready = False
        self.discard_partial_prelude = False
        self.saved = False
        self.backhome_saved = False
        self.error = None

    def feed_up(self, data):
        with self.lock:
            if (
                self.error is not None
                or self.backhome_saved
                or (self.started and self.backhome_output is None)
            ):
                return
            for frame in self.up_parser.feed(data):
                if len(frame) < UP_HEADER:
                    self.error = ValueError("上行登录帧头不完整")
                    return
                command = int.from_bytes(frame[5:9], "little")
                if (
                    command == 10042
                    and not self.authenticated
                    and len(self._login_uids) < 2
                ):
                    try:
                        uid = decode(unpack_up(frame)["payload"], "cs_10042").get(
                            "user_id"
                        )
                    except (ValueError, TypeError, IndexError):
                        uid = None
                    if type(uid) is int and uid > 0:
                        self._login_uids.add(uid)
                if (
                    not self.started
                    and self.authenticated
                    and command == LOGIN_START_COMMAND
                ):
                    self.started = True
                    # Discard the prelude only after its partial frame is complete
                    self.discard_partial_prelude = bool(self.down_parser.buf)
                    if self.backhome_output is None:
                        self.up_parser.buf = b""
                        return
                if self.login_ready and command == BACKHOME_DETAIL_REQUEST:
                    self.backhome_requested = True

    def feed_down(self, data):
        with self.lock:
            if (
                self.error is not None
                or self.backhome_saved
                or (self.saved and self.backhome_output is None)
            ):
                return False
            try:
                for frame in self.down_parser.feed(data):
                    if self.discard_partial_prelude:
                        self.discard_partial_prelude = False
                        continue
                    if len(frame) < DOWN_HEADER:
                        raise ValueError("下行登录帧头不完整")
                    command = int.from_bytes(frame[5:7], "big")
                    if frame[4] == 1:
                        command |= 0x10000
                    if command == 10043:
                        packet = unpack_down(frame)
                        if (
                            self.authenticated
                            or decode(packet["payload"], "sc_10043").get("result") != 0
                        ):
                            raise ValueError("登录未成功或同一连接出现了重复的登录确认")
                        if len(self._login_uids) == 1:
                            self.source_uid = self._login_uids.pop()
                        self._login_uids.clear()
                        self.authenticated = True
                    elif self.login_ready:
                        if command == LOGIN_END_COMMAND:
                            raise ValueError("同一连接出现了重复的登录结束帧")
                        if (
                            self.backhome_requested
                            and command == BACKHOME_DETAIL_COMMAND
                        ):
                            self.backhome_requested = False
                            try:
                                decode_backhome_detail(unpack_down(frame)["payload"])
                            except ValueError:
                                print(
                                    "后宅详情未成功，可以重新进入后宅后再试。",
                                    flush=True,
                                )
                                continue
                            self.stream.extend(frame)
                            self.backhome_ready = True
                            return True
                    elif self.started:
                        self.stream.extend(frame)
                        if command == LOGIN_END_COMMAND:
                            self.login_ready = True
                            return True
            except ValueError as exc:
                self.error = exc
                self.stream.clear()
            return False

    def save(self):
        output = self.backhome_output if self.backhome_ready else self.output
        try:
            frames = parse_login_stream(self.stream, allow_backhome=self.backhome_ready)
            with cast(Any, output).open("xb") as archive:
                archive.write(self.stream)
            if self.backhome_ready:
                self.backhome_saved = True
            else:
                self.saved = True
            print(
                f"已保存 {len(frames)} 帧、{len(self.stream)} 字节到 {output}",
                flush=True,
            )
            return output
        except (OSError, ValueError) as exc:
            self.error = exc
        finally:
            if (
                self.backhome_output is None
                or self.backhome_saved
                or self.error is not None
            ):
                self.stream.clear()


def _shutdown(sock, mode):
    with suppress(OSError):
        sock.shutdown(mode)


def _forward(source, destination, observe, on_forwarded=None):
    try:
        while data := source.recv(READ_CHUNK_BYTES):
            complete = observe(data)
            destination.sendall(data)
            if complete and on_forwarded is not None:
                on_forwarded()
    except OSError:
        _shutdown(source, socket.SHUT_RDWR)
        _shutdown(destination, socket.SHUT_RDWR)
        raise
    _shutdown(destination, socket.SHUT_WR)


def relay_login(client, upstream, output, *, on_saved=None, backhome_output=None):
    recorder = LoginRecorder(output, backhome_output=backhome_output)

    def finish():
        saved = recorder.save()
        if saved is None:
            return
        if backhome_output is not None and not recorder.backhome_saved:
            print(
                "账号快照已保存。请在同一连接进入自己的后宅，等候详情 58003。",
                flush=True,
            )
        elif on_saved is not None:
            on_saved(saved, recorder.source_uid)

    with ThreadPoolExecutor(max_workers=1) as executor:
        # Observe before forwarding so a response cannot precede the marker
        upload = executor.submit(_forward, client, upstream, recorder.feed_up)
        try:
            _forward(upstream, client, recorder.feed_down, finish)
            upload.result()
        finally:
            _shutdown(client, socket.SHUT_RDWR)
            _shutdown(upstream, socket.SHUT_RDWR)
    if recorder.error is not None:
        raise recorder.error
    if not recorder.saved:
        if not recorder.started:
            raise ValueError("连接已结束，未收到鉴权成功后的登录开始请求 10200")
        raise ValueError("连接已结束，未捕获到登录结束帧 10201")
    if backhome_output is not None and not recorder.backhome_saved:
        raise ValueError(
            f"连接已结束，未收到成功的后宅详情 58003。账号快照仍在 {output}"
        )


def record_connection(
    upstream_host,
    upstream_port,
    output,
    *,
    listen_host="127.0.0.1",
    listen_port=18105,
    on_saved=None,
    backhome_output=None,
):
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as listener:
        listener.bind((listen_host, listen_port))
        listener.listen(1)
        print(f"等待客户端连接 {listen_host}:{listen_port}", flush=True)
        client, _ = listener.accept()
    with (
        client,
        socket.create_connection(
            (upstream_host, upstream_port), timeout=10
        ) as upstream,
    ):
        upstream.settimeout(None)
        relay_login(
            client, upstream, output, on_saved=on_saved, backhome_output=backhome_output
        )
