from server.network.transport import FrameParser, unpack_down

LOGIN_START_COMMAND = 10200
LOGIN_END_COMMAND = 10201
BACKHOME_DETAIL_REQUEST = 58002
BACKHOME_DETAIL_COMMAND = 58003
READ_CHUNK_BYTES = 64 * 1024


def parse_login_stream(raw, *, allow_backhome=False):
    parser = FrameParser("down")
    frames = []
    for offset in range(0, len(raw), READ_CHUNK_BYTES):
        for frame in parser.feed(raw[offset : offset + READ_CHUNK_BYTES]):
            try:
                decoded = unpack_down(frame)
            except ValueError as exc:
                raise ValueError(f"第 {len(frames) + 1} 帧无效：{exc}") from exc
            if frame[2] == 1 and not decoded["compressed"]:
                raise ValueError(f"第 {len(frames) + 1} 帧的压缩负载无效")
            frames.append(decoded)

    if parser.buf:
        raise ValueError(f"文件末尾有 {len(parser.buf)} 个字节未组成完整帧")
    end_positions = [
        index for index, frame in enumerate(frames) if frame["cmd"] == LOGIN_END_COMMAND
    ]
    login_only = len(frames) >= 2 and end_positions == [len(frames) - 1]
    with_backhome = (
        allow_backhome
        and len(frames) >= 3
        and end_positions == [len(frames) - 2]
        and frames[-1]["cmd"] == BACKHOME_DETAIL_COMMAND
    )
    if not (login_only or with_backhome):
        if allow_backhome:
            raise ValueError(
                "需要一段完整的登录下行帧流，末尾为 10201 或 10201 紧接 58003"
            )
        raise ValueError("需要一段完整的登录下行帧流，且 10201 只在最后出现一次")
    return frames


def decode_backhome_detail(payload):
    from server.network.protocol.codec import decode

    detail = decode(payload, "sc_58003")
    if detail.get("result") != 0 or detail.get("_errors"):
        raise ValueError("后宅详情 58003 未成功或内容不完整")
    return detail
