from datetime import datetime

from flask import Blueprint, request, jsonify
from flask_jwt_extended import jwt_required, get_jwt_identity

from app.extensions import db
from app.models import Task

tasks_bp = Blueprint("tasks", __name__)

VALID_PRIORITIES = {"low", "medium", "high"}
VALID_STATUSES = {"todo", "inprogress", "done"}


def parse_due_date(value):
    """Returns (date_or_None, error_message_or_None)."""
    if value in (None, ""):
        return None, None
    try:
        return datetime.strptime(value, "%Y-%m-%d").date(), None
    except (ValueError, TypeError):
        return None, "due_date must be in YYYY-MM-DD format."


def validate_task_payload(data, partial=False):
    """Validates task fields. In partial mode, only validates fields present."""
    errors = {}
    cleaned = {}

    if not partial or "title" in data:
        title = (data.get("title") or "").strip()
        if not title:
            errors["title"] = "Title is required."
        elif len(title) > 255:
            errors["title"] = "Title must be under 255 characters."
        else:
            cleaned["title"] = title

    if "description" in data:
        cleaned["description"] = (data.get("description") or "").strip()

    if "due_date" in data:
        due_date, err = parse_due_date(data.get("due_date"))
        if err:
            errors["due_date"] = err
        else:
            cleaned["due_date"] = due_date

    if not partial or "priority" in data:
        priority = (data.get("priority") or "medium").strip().lower()
        if priority not in VALID_PRIORITIES:
            errors["priority"] = f"priority must be one of {sorted(VALID_PRIORITIES)}."
        else:
            cleaned["priority"] = priority

    if not partial or "status" in data:
        status = (data.get("status") or "todo").strip().lower()
        if status not in VALID_STATUSES:
            errors["status"] = f"status must be one of {sorted(VALID_STATUSES)}."
        else:
            cleaned["status"] = status

    return cleaned, errors


@tasks_bp.get("")
@jwt_required()
def list_tasks():
    user_id = get_jwt_identity()
    query = Task.query.filter_by(user_id=user_id)

    status = request.args.get("status")
    priority = request.args.get("priority")

    if status:
        status = status.strip().lower()
        if status not in VALID_STATUSES:
            return jsonify({"error": f"status filter must be one of {sorted(VALID_STATUSES)}."}), 400
        query = query.filter_by(status=status)

    if priority:
        priority = priority.strip().lower()
        if priority not in VALID_PRIORITIES:
            return jsonify({"error": f"priority filter must be one of {sorted(VALID_PRIORITIES)}."}), 400
        query = query.filter_by(priority=priority)

    tasks = query.order_by(Task.created_at.desc()).all()
    return jsonify({"tasks": [t.to_dict() for t in tasks], "count": len(tasks)}), 200


@tasks_bp.post("")
@jwt_required()
def create_task():
    user_id = get_jwt_identity()
    data = request.get_json(silent=True) or {}

    cleaned, errors = validate_task_payload(data, partial=False)
    if errors:
        return jsonify({"error": "Validation failed.", "details": errors}), 400

    task = Task(user_id=user_id, **cleaned)
    db.session.add(task)
    db.session.commit()
    return jsonify({"task": task.to_dict()}), 201


def get_owned_task_or_none(task_id, user_id):
    return Task.query.filter_by(id=task_id, user_id=user_id).first()


@tasks_bp.get("/<task_id>")
@jwt_required()
def get_task(task_id):
    user_id = get_jwt_identity()
    task = get_owned_task_or_none(task_id, user_id)
    if not task:
        return jsonify({"error": "Task not found."}), 404
    return jsonify({"task": task.to_dict()}), 200


@tasks_bp.patch("/<task_id>")
@tasks_bp.put("/<task_id>")
@jwt_required()
def update_task(task_id):
    user_id = get_jwt_identity()
    task = get_owned_task_or_none(task_id, user_id)
    if not task:
        return jsonify({"error": "Task not found."}), 404

    data = request.get_json(silent=True) or {}
    # PUT expects a full representation; PATCH allows partial.
    partial = request.method == "PATCH"

    cleaned, errors = validate_task_payload(data, partial=partial)
    if errors:
        return jsonify({"error": "Validation failed.", "details": errors}), 400

    for field, value in cleaned.items():
        setattr(task, field, value)

    db.session.commit()
    return jsonify({"task": task.to_dict()}), 200


@tasks_bp.delete("/<task_id>")
@jwt_required()
def delete_task(task_id):
    user_id = get_jwt_identity()
    task = get_owned_task_or_none(task_id, user_id)
    if not task:
        return jsonify({"error": "Task not found."}), 404

    db.session.delete(task)
    db.session.commit()
    return jsonify({"message": "Task deleted."}), 200
