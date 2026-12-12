"""API routers, mounted under /api/v1 by app.main."""

from app.routers import admin, ai, forms, insights, public, responses, templates

__all__ = ["admin", "ai", "forms", "insights", "public", "responses", "templates"]
