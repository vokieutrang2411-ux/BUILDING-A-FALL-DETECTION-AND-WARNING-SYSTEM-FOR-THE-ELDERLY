import time
from base64 import b64decode
from binascii import Error as Base64Error
from threading import Lock

import cv2
import numpy as np
from fastapi import APIRouter, Header, HTTPException, Query
from fastapi.responses import StreamingResponse
from jose import JWTError, jwt
from pydantic import BaseModel

from app.config import Settings
from app.db import models
from app.db.session import SessionLocal
from app.ws import ws_manager
from app.integrations.discord_notifier import DiscordNotifier


router = APIRouter()
cfg = Settings()
_frame_lock = Lock()
_latest_frames: dict[int, tuple[bytes, float]] = {}
_placeholder_frame: bytes | None = None
_discord_cooldowns: dict[int, float] = {}


class LiveFramePayload(BaseModel):
    camera_id: int
    image_base64: str


class RiskWarningPayload(BaseModel):
    camera_id: int
    score: int


def verify_stream_token(token: str) -> models.User:
    db = SessionLocal()
    try:
        payload = jwt.decode(token, cfg.secret_key, algorithms=["HS256"])
        username = payload.get("sub")
        if not username:
            raise HTTPException(status_code=401, detail="Invalid token")
        user = db.query(models.User).filter(models.User.username == username).first()
        if not user or not user.enabled:
            raise HTTPException(status_code=401, detail="Invalid user")
        db.expunge(user)
        return user
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid token")
    finally:
        db.close()


def normalize_video_source(source: str):
    source = str(source).strip()
    if source.isdigit():
        return int(source)
    return source


def get_camera_source(camera_id: int | None, current_user: models.User):
    if camera_id is None:
        return cfg.live_cam_id

    db = SessionLocal()
    try:
        camera = db.query(models.Camera).filter(models.Camera.id == camera_id).first()
        if not camera or not camera.enabled:
            raise HTTPException(status_code=404, detail="Camera not found")
        if current_user.role != "admin" and camera.owner_user_id not in (None, current_user.id):
            raise HTTPException(status_code=403, detail="Camera access denied")
        return normalize_video_source(camera.rtsp_url)
    finally:
        db.close()


def get_placeholder_frame() -> bytes:
    global _placeholder_frame
    if _placeholder_frame is None:
        frame = np.zeros((360, 640, 3), dtype=np.uint8)
        cv2.putText(
            frame,
            "Waiting for live camera...",
            (70, 180),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.9,
            (235, 235, 235),
            2,
            cv2.LINE_AA,
        )
        ok, encoded = cv2.imencode(".jpg", frame, [int(cv2.IMWRITE_JPEG_QUALITY), 80])
        _placeholder_frame = encoded.tobytes() if ok else b""
    return _placeholder_frame


def get_published_frame(camera_id: int, max_age: float = 5.0) -> bytes | None:
    with _frame_lock:
        entry = _latest_frames.get(camera_id)
    if not entry:
        return None
    frame, ts = entry
    if time.monotonic() - ts > max_age:
        return None
    return frame


def published_mjpeg_frames(camera_id: int):
    while True:
        jpg = get_published_frame(camera_id) or get_placeholder_frame()
        yield (
            b"--frame\r\n"
            b"Content-Type: image/jpeg\r\n\r\n"
            + jpg
            + b"\r\n"
        )
        time.sleep(0.1)


def mjpeg_frames(source):
    cap = cv2.VideoCapture(source)
    if not cap.isOpened():
        raise RuntimeError(f"Cannot open live camera {source}")

    try:
        while True:
            ok, frame = cap.read()
            if not ok:
                time.sleep(0.1)
                continue

            ok, encoded = cv2.imencode(".jpg", frame, [int(cv2.IMWRITE_JPEG_QUALITY), 80])
            if not ok:
                continue

            jpg = encoded.tobytes()
            yield (
                b"--frame\r\n"
                b"Content-Type: image/jpeg\r\n\r\n"
                + jpg
                + b"\r\n"
            )
            time.sleep(0.03)
    finally:
        cap.release()


@router.post("/live/frame")
def publish_live_frame(payload: LiveFramePayload, x_ingest_key: str | None = Header(default=None)):
    if x_ingest_key != cfg.ingest_key:
        raise HTTPException(status_code=401, detail="Invalid ingest key")
    try:
        frame = b64decode(payload.image_base64, validate=True)
    except (Base64Error, ValueError):
        raise HTTPException(status_code=400, detail="Invalid frame payload")
    if not frame:
        raise HTTPException(status_code=400, detail="Empty frame payload")
    with _frame_lock:
        _latest_frames[payload.camera_id] = (frame, time.monotonic())
    return {"status": "ok"}


@router.post("/live/risk")
async def publish_risk_warning(payload: RiskWarningPayload, x_ingest_key: str | None = Header(default=None)):
    if x_ingest_key != cfg.ingest_key:
        raise HTTPException(status_code=401, detail="Invalid ingest key")
    
    await ws_manager.broadcast({
        "type": "risk_warning",
        "camera_id": payload.camera_id,
        "score": payload.score
    })

    now = time.monotonic()
    last_sent = _discord_cooldowns.get(payload.camera_id, 0.0)
    if now - last_sent > 60.0:
        db = SessionLocal()
        cam_name = str(payload.camera_id)
        try:
            camera = db.query(models.Camera).filter(models.Camera.id == payload.camera_id).first()
            if camera and camera.name:
                cam_name = camera.name
        finally:
            db.close()
            
        notifier = DiscordNotifier(cfg)
        notifier.notify_risk_warning(camera_name=cam_name, score=payload.score)
        _discord_cooldowns[payload.camera_id] = now

    return {"status": "ok"}


@router.get("/live/stream.mjpg")
def live_stream(
    token: str = Query(default=""),
    camera_id: int | None = Query(default=None),
    mode: str = Query(default="published"),
):
    if not cfg.live_stream_enabled:
        raise HTTPException(status_code=404, detail="Live stream disabled")
    current_user = verify_stream_token(token)
    source = get_camera_source(camera_id, current_user)
    if camera_id is not None and mode != "direct":
        return StreamingResponse(
            published_mjpeg_frames(camera_id),
            media_type="multipart/x-mixed-replace; boundary=frame",
        )
    try:
        return StreamingResponse(
            mjpeg_frames(source),
            media_type="multipart/x-mixed-replace; boundary=frame",
        )
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc))
