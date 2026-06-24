import math
import time

class RiskScorer:
    def __init__(self, threshold: int = 60, smoothing: float = 0.4) -> None:
        self.threshold = threshold
        self.smoothing = smoothing
        self.current_score = 0.0
        self.last_warning_time = 0.0

    def update(self, features: dict, lstm_probability: float) -> tuple[int, bool]:
        if not features:
            return int(self.current_score), False

        score = 0.0
        
        # 1. Aspect Ratio (Person is wide, likely falling or lying down)
        aspect_ratio = features.get("aspect_ratio", 0.0)
        if aspect_ratio > 1.2:
            score += 35
        elif aspect_ratio > 0.8:
            score += 20

        # 2. Downward movement speed (delta_cy)
        delta_cy = features.get("delta_cy", 0.0)
        if delta_cy > 0.015:
            score += 30
        elif delta_cy > 0.005:
            score += 15

        # 3. Torso angle (near horizontal)
        # Assuming 0 is horizontal, pi/2 is vertical (image coords).
        torso_angle = abs(features.get("torso_angle", 1.5))
        if torso_angle < 0.6 or torso_angle > 2.54: # Near horizontal
            score += 25
        elif torso_angle < 1.0 or torso_angle > 2.14: # Leaning ~33+ degrees
            score += 15

        # 4. Abrupt posture changes
        delta_aspect_ratio = abs(features.get("delta_aspect_ratio", 0.0))
        if delta_aspect_ratio > 0.05:
            score += 20
        elif delta_aspect_ratio > 0.02:
            score += 10

        # 5. LSTM suspicion
        if lstm_probability > 0.4:
            score += 30
        elif lstm_probability > 0.2:
            score += 15

        # Smooth the score (exponential moving average)
        self.current_score = (self.smoothing * self.current_score) + ((1.0 - self.smoothing) * score)
        
        # Cap at 100
        final_score = int(min(100.0, max(0.0, self.current_score)))
        
        # Determine if we should emit a high risk warning
        is_high_risk = False
        if final_score >= self.threshold:
            now = time.monotonic()
            if now - self.last_warning_time > 60.0: # Throttle warning to once every 60 seconds
                is_high_risk = True
                self.last_warning_time = now

        return final_score, is_high_risk
