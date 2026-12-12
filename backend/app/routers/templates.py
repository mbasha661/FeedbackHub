"""Form templates: GET /api/v1/templates (public)."""

from fastapi import APIRouter

from app.schemas.form import TemplateInfo
from app.services.templates import list_templates

router = APIRouter(prefix="/templates", tags=["templates"])


@router.get("", response_model=list[TemplateInfo])
def get_templates() -> list[TemplateInfo]:
    """List the static form templates with their question counts."""
    return [
        TemplateInfo(
            id=template.id,
            name=template.name,
            description=template.description,
            question_count=template.question_count,
        )
        for template in list_templates()
    ]
