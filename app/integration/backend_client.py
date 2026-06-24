import os
from base64 import b64encode
import requests


class BackendClient:
    def __init__(self) -> None:
        self.base_url = os.getenv("BACKEND_URL", "http://localhost:8000")
        self.ingest_key = os.getenv("INGEST_KEY", "ingest-secret")
        self._live_frame_error_reported = False

    def ingest_event(self, payload: dict) -> None:
        url = f"{self.base_url}/events/ingest"
        headers = {"X-INGEST-KEY": self.ingest_key}
        try:
            response = requests.post(url, json=payload, headers=headers, timeout=3)
            if response.status_code >= 300:
                print(f"[backend] ingest failed status={response.status_code} body={response.text[:300]}")
        except requests.RequestException as exc:
            print(f"[backend] ingest exception: {exc}")

    def publish_live_frame(self, camera_id: int, jpeg_bytes: bytes) -> None:
        url = f"{self.base_url}/live/frame"
        headers = {"X-INGEST-KEY": self.ingest_key}
        payload = {
            "camera_id": camera_id,
            "image_base64": b64encode(jpeg_bytes).decode("ascii"),
        }
        try:
            response = requests.post(url, json=payload, headers=headers, timeout=1)
            if response.status_code >= 300 and not self._live_frame_error_reported:
                print(f"[backend] live frame failed status={response.status_code} body={response.text[:300]}")
                self._live_frame_error_reported = True
        except requests.RequestException as exc:
            if not self._live_frame_error_reported:
                print(f"[backend] live frame exception: {exc}")
                self._live_frame_error_reported = True

    def publish_risk_warning(self, camera_id: int, score: int) -> None:
        url = f"{self.base_url}/live/risk"
        headers = {"X-INGEST-KEY": self.ingest_key}
        payload = {
            "camera_id": camera_id,
            "score": score,
        }
        try:
            requests.post(url, json=payload, headers=headers, timeout=1)
        except requests.RequestException:
            pass
