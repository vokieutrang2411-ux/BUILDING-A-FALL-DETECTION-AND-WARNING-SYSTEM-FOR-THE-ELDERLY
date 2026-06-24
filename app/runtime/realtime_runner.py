import os
import cv2
import time
from datetime import datetime, timezone

from app.config import Settings
from app.events.handler import FallEventHandler
from app.integration.backend_client import BackendClient
from app.inference.detector import YoloPoseDetector
from app.inference.pose import PoseEstimator
from app.inference.pipeline import InferencePipeline
from app.logic.lstm_runtime import SequenceFallDetector
from app.logic.risk_scorer import RiskScorer
from app.overlay.draw import draw_bbox, draw_pose, draw_status
from app.recording.clipper import ensure_dirs, save_image
from app.recording.recorder import PrePostRecorder
from app.video.capture import VideoCapture
from backend.app.services.llm_service import generate_reason_details


def build_fall_reasons(result: dict, prediction, confidence: float) -> list[str]:
    reasons = []

    if float(result.get("ratio", 0.0)) >= 1.2:
        reasons.append("Body is in a horizontal position")
    if result.get("is_pose_fall"):
        reasons.append("Pose changed abruptly")
    if float(confidence) >= 0.7:
        reasons.append("Sudden downward movement detected")

    if not reasons:
        reasons.append("Fall pattern detected from temporal body movement")

    return reasons


def run_realtime():
    cfg = Settings()
    ensure_dirs(cfg.img_dir, cfg.vid_dir)

    detector = YoloPoseDetector(cfg.model_path)
    pose = PoseEstimator()
    pipeline = InferencePipeline(detector, pose, 0.05)
    sequence_fall = SequenceFallDetector.from_artifacts(
        schema_path=cfg.lstm_schema_path,
        model_path=cfg.lstm_model_path,
        scaler_path=cfg.lstm_scaler_path,
    )
    risk_scorer = RiskScorer()
    print(f"[fall-detection] LSTM detector loaded from {cfg.lstm_model_path}")

    recorder = PrePostRecorder(cfg.save_before)
    events = FallEventHandler(cfg.save_after)
    backend = BackendClient()
    event_confidence = 0.0
    event_payload = {
        "label": "fall",
        "confidence": 0.0,
        "reasons": [],
    }
    img_path = ""
    last_live_frame_at = 0.0

    cap = VideoCapture(cfg.cam_id)
    fps = cap.fps()
    w, h = cap.size()

    while True:
        ret, frame = cap.read()
        if not ret:
            break

        recorder.push(frame)
        result = pipeline.run(frame)
        prediction = sequence_fall.update(frame.shape, result["bbox"], result["landmarks"])
        model_score = prediction.probability
        fall_detected = prediction.detected
        counter_value = prediction.frames_seen

        # Calculate proactive risk score
        risk_score, is_high_risk = risk_scorer.update(
            sequence_fall.last_features, model_score
        )
        if risk_score >= 10:
            print(f"[DEBUG] Risk Score: {risk_score} | High Risk: {is_high_risk}")
            
        if is_high_risk and not fall_detected:
            backend.publish_risk_warning(cfg.backend_camera_id, risk_score)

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
            img_path = os.path.join(cfg.img_dir, f"fall_{ts}.jpg")
            save_image(img_path, frame)
            recorder.start()
            event_confidence = model_score
            event_payload = {
                "label": "fall",
                "confidence": event_confidence,
                "reasons": build_fall_reasons(result, prediction, event_confidence),
            }
            event_payload["reasons"] = generate_reason_details(
                event_payload["label"],
                event_payload["confidence"],
                event_payload["reasons"],
            )

        if events.state.recording:
            event_confidence = max(event_confidence, model_score)
            recorder.append(frame)
            if events.update_recording():
                vid_path = os.path.join(cfg.vid_dir, f"fall_{events.state.ts}.mp4")
                recorder.save(vid_path, fps, (w, h))
                event_payload["confidence"] = event_confidence
                backend.ingest_event(
                    {
                        "camera_id": cfg.backend_camera_id,
                        "ts": datetime.now(timezone.utc).isoformat(),
                        "confidence": event_confidence,
                        "snapshot_path": img_path,
                        "clip_path": vid_path,
                        "label": event_payload["label"],
                        "reasons": event_payload["reasons"],
                        "meta": {
                            **event_payload,
                            "ratio": result["ratio"],
                            "counter": counter_value,
                            "model_score": model_score,
                            "pose_fall": result["is_pose_fall"],
                        },
                    }
                )

        events.set_prev(fall_detected)

        now = time.monotonic()
        if now - last_live_frame_at >= cfg.live_frame_interval:
            ok, encoded = cv2.imencode(
                ".jpg",
                frame,
                [int(cv2.IMWRITE_JPEG_QUALITY), cfg.live_jpeg_quality],
            )
            if ok:
                backend.publish_live_frame(cfg.backend_camera_id, encoded.tobytes())
            last_live_frame_at = now

        cv2.imshow("Realtime Fall Detection", frame)
        if cv2.waitKey(1) == 27:
            break

    cap.release()
    cv2.destroyAllWindows()
