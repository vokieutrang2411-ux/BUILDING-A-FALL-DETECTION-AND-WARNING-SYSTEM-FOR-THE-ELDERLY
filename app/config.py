import os
from dataclasses import dataclass


@dataclass
class Settings:
    cam_id: int = int(os.getenv("CAM_ID", "0"))
    backend_camera_id: int = int(os.getenv("BACKEND_CAMERA_ID", "1"))
    live_frame_interval: float = float(os.getenv("LIVE_FRAME_INTERVAL", "0.1"))
    live_jpeg_quality: int = int(os.getenv("LIVE_JPEG_QUALITY", "80"))
    video_path: str = os.getenv("VIDEO_PATH", "VideoTest/video4.mp4")
    output_path: str = os.getenv("OUTPUT_PATH", "output_fall.mp4")

    save_before: int = int(os.getenv("SAVE_BEFORE", "60"))
    save_after: int = int(os.getenv("SAVE_AFTER", "90"))

    img_dir: str = os.getenv("IMG_DIR", "backend/storage/snapshots")
    vid_dir: str = os.getenv("VID_DIR", "backend/storage/clips")

    model_path: str = os.getenv("MODEL_PATH", "yolo11n.pt")
    lstm_schema_path: str = os.getenv("LSTM_SCHEMA_PATH", "artifacts/feature_schema.json")
    lstm_model_path: str = os.getenv("LSTM_MODEL_PATH", "artifacts/fall_lstm.pt")
    lstm_scaler_path: str = os.getenv("LSTM_SCALER_PATH", "artifacts/scaler.pkl")
