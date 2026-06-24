import mediapipe as mp


def _resolve_pose_module():
    if hasattr(mp, "solutions") and hasattr(mp.solutions, "pose"):
        return mp.solutions

    try:
        from mediapipe.python import solutions as mp_solutions

        if hasattr(mp_solutions, "pose"):
            return mp_solutions
    except Exception:
        pass

    raise RuntimeError(
        "Mediapipe installation is invalid. Reinstall with: python -m pip install --force-reinstall mediapipe"
    )


class PoseEstimator:
    def __init__(
        self,
        min_detection_confidence: float = 0.5,
        min_tracking_confidence: float = 0.5,
    ) -> None:
        mp_solutions = _resolve_pose_module()
        self.mp_pose = mp_solutions.pose
        self.mp_draw = mp_solutions.drawing_utils
        self.pose = self.mp_pose.Pose(
            static_image_mode=False,
            model_complexity=1,
            min_detection_confidence=min_detection_confidence,
            min_tracking_confidence=min_tracking_confidence,
        )

    def process(self, rgb_frame):
        return self.pose.process(rgb_frame)

    def draw(self, frame, pose_landmarks, offset=(0, 0)):
        x, y = offset
        self.mp_draw.draw_landmarks(
            frame[y:, x:],
            pose_landmarks,
            self.mp_pose.POSE_CONNECTIONS,
        )
