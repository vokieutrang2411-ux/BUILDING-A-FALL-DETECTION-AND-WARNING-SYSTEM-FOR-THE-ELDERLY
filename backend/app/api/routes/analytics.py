from datetime import datetime, timedelta
from fastapi import APIRouter, Depends, Query
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.db import models
from app.deps import get_db, get_current_user

router = APIRouter()

def apply_visibility_filter(q, user, db: Session):
    if user.role == "admin":
        return q
    allowed_camera_ids = (
        db.query(models.Camera.id)
        .filter(
            or_(
                models.Camera.owner_user_id == user.id,
                models.Camera.owner_user_id.is_(None),
            )
        )
        .subquery()
    )
    return q.filter(
        or_(
            models.Event.user_id == user.id,
            models.Event.camera_id.in_(allowed_camera_ids),
        )
    )

@router.get("/summary")
def get_analytics_summary(
    days: int = Query(default=7, ge=0, le=3650),
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user)
):
    q = db.query(models.Event)
    
    if days > 0:
        from_date = datetime.utcnow() - timedelta(days=days)
        q = q.filter(models.Event.ts >= from_date)
        
    q = apply_visibility_filter(q, current_user, db)
    
    events = q.all()
    
    # Python in-memory aggregation
    trend_map = {}
    base = datetime.utcnow()
    
    if days > 0:
        for i in range(days - 1, -1, -1):
            dt = (base - timedelta(days=i)).strftime('%Y-%m-%d')
            trend_map[dt] = 0
        
    severity_counts = {"critical": 0, "high": 0, "medium": 0, "low": 0}
    ack_counts = {"acked": 0, "pending": 0}
    camera_counts = {}
    
    for ev in events:
        if ev.ts:
            dt_str = ev.ts.strftime('%Y-%m-%d')
            if dt_str in trend_map:
                trend_map[dt_str] += 1
            else:
                trend_map[dt_str] = 1
                
        sev = ev.severity or "low"
        if sev in severity_counts:
            severity_counts[sev] += 1
        else:
            severity_counts[sev] = 1
            
        if ev.ack:
            ack_counts["acked"] += 1
        else:
            ack_counts["pending"] += 1
            
        cid = ev.camera_id
        camera_counts[cid] = camera_counts.get(cid, 0) + 1
        
    trend = [{"date": k, "count": v} for k, v in sorted(trend_map.items())]
    
    camera_ids = list(camera_counts.keys())
    camera_names = {}
    if camera_ids:
        cams = db.query(models.Camera).filter(models.Camera.id.in_(camera_ids)).all()
        for c in cams:
            camera_names[c.id] = c.name
            
    top_cameras = [
        {"camera_id": cid, "camera_name": camera_names.get(cid, f"Camera {cid}"), "count": count}
        for cid, count in sorted(camera_counts.items(), key=lambda x: x[1], reverse=True)[:5]
    ]
    
    return {
        "trend": trend,
        "severity_distribution": [
            {"name": "Critical", "value": severity_counts.get("critical", 0)},
            {"name": "High", "value": severity_counts.get("high", 0)},
            {"name": "Medium", "value": severity_counts.get("medium", 0)},
            {"name": "Low", "value": severity_counts.get("low", 0)},
        ],
        "ack_ratio": [
            {"name": "Acknowledged", "value": ack_counts["acked"]},
            {"name": "Pending", "value": ack_counts["pending"]},
        ],
        "top_cameras": top_cameras
    }
