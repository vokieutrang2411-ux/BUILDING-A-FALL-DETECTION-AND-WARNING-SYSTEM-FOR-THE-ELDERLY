import os
from datetime import datetime

import cv2

from app.config import Settings
from app.events.handler import FallEventHandler
from app.inference.detector import YoloPoseDetector
from app.inference.pipeline import InferencePipeline
from app.inference.pose import PoseEstimator
from app.logic.lstm_runtime import SequenceFallDetector
from app.overlay.draw import draw_bbox, draw_pose, draw_status
from app.recording.clipper import ensure_dirs, save_image


def run_offline_video(
    video_path: str | None = None,
    output_path: str | None = None,
    display: bool = True,
) -> dict:
    cfg = Settings()
    source_path = video_path or cfg.video_path
    if not os.path.exists(source_path):
        raise FileNotFoundError(f"Video file not found: {source_path}")

    runs_dir = os.path.join("artifacts", "offline_runs")
    ensure_dirs(cfg.img_dir, runs_dir)

    cap = cv2.VideoCapture(source_path)
    if not cap.isOpened():
        raise RuntimeError(f"Cannot open video file: {source_path}")

    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)) or 640
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT)) or 480

    if output_path is None:
        video_name = os.path.splitext(os.path.basename(source_path))[0]
        output_path = os.path.join(runs_dir, f"{video_name}_annotated.mp4")

    detector = YoloPoseDetector(cfg.model_path)
    pose = PoseEstimator()
    pipeline = InferencePipeline(detector, pose, 0.05)
    sequence_fall = SequenceFallDetector.from_artifacts(
        schema_path=cfg.lstm_schema_path,
        model_path=cfg.lstm_model_path,
        scaler_path=cfg.lstm_scaler_path,
    )
    print(f"[offline-test] LSTM detector loaded from {cfg.lstm_model_path}")

    writer = None
    codec_candidates = ["avc1", "H264", "mp4v"]
    for codec in codec_candidates:
        trial = cv2.VideoWriter(output_path, cv2.VideoWriter_fourcc(*codec), fps, (width, height))
        if trial.isOpened():
            writer = trial
            break
        trial.release()
    if writer is None:
        cap.release()
        raise RuntimeError(f"Cannot create output video: {output_path}")

    events = FallEventHandler(cfg.save_after)
    event_rows = []
    frame_index = 0
    event_index = 0

    while True:
        ret, frame = cap.read()
        if not ret:
            break

        frame_index += 1
        result = pipeline.run(frame)
        prediction = sequence_fall.update(frame.shape, result["bbox"], result["landmarks"])
        model_score = prediction.probability
        fall_detected = prediction.detected
        counter_value = prediction.frames_seen

        draw_bbox(frame, result["bbox"])
        draw_pose(pose, frame, result["bbox"], result["landmarks"])
        status = "FALL" if fall_detected else ("WARMUP" if not prediction.ready else "NORMAL")
        system_time = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        draw_status(
            frame,
            status,
            counter_value,
            result["ratio"],
            system_time,
            probability=model_score,
        )

        if events.should_start_event(fall_detected):
            ts = events.start_event()
            snapshot_path = os.path.join(cfg.img_dir, f"offline_fall_{ts}.jpg")
            save_image(snapshot_path, frame)
            event_index += 1
            event_rows.append(
                {
                    "event_no": event_index,
                    "frame_index": frame_index,
                    "time_sec": round(frame_index / max(fps, 1.0), 2),
                    "confidence": round(float(model_score), 4),
                    "snapshot_path": snapshot_path,
                }
            )
            print(
                f"[offline-test] Fall event #{event_index} at frame {frame_index}, "
                f"time={frame_index / max(fps, 1.0):.2f}s, score={float(model_score):.4f}"
            )

        events.set_prev(fall_detected)
        writer.write(frame)

        if display:
            cv2.imshow("Offline Fall Detection", frame)
            if cv2.waitKey(1) == 27:
                break

    cap.release()
    writer.release()
    if display:
        cv2.destroyAllWindows()

    print(f"[offline-test] Output video: {output_path}")
    print(f"[offline-test] Total detected events: {len(event_rows)}")

    return {
        "video_path": source_path,
        "output_path": output_path,
        "events": event_rows,
    }
