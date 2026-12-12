"""Form builder schemas: forms, questions, ordering and templates (camelCase over the wire)."""

from __future__ import annotations

from datetime import datetime
from typing import Annotated, Self
from uuid import UUID

from pydantic import Field, StringConstraints, field_validator, model_validator

from app.models import FormStatus, QuestionType
from app.schemas.common import CamelModel
from app.schemas.question import QuestionOut
from app.services.templates import TemplateId

MAX_QUESTIONS_PER_FORM = 50
MIN_CHOICE_OPTIONS = 2
MAX_CHOICE_OPTIONS = 20
MAX_OPTION_LENGTH = 200
MAX_TITLE_LENGTH = 200
MAX_DESCRIPTION_LENGTH = 2000
MAX_THANK_YOU_LENGTH = 500
MAX_LABEL_LENGTH = 500
MAX_HELP_TEXT_LENGTH = 500

CHOICE_TYPES: frozenset[QuestionType] = frozenset(
    {QuestionType.MULTIPLE_CHOICE, QuestionType.CHECKBOXES}
)

Title = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=MAX_TITLE_LENGTH)
]
Label = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=MAX_LABEL_LENGTH)
]
OptionText = Annotated[str, StringConstraints(strip_whitespace=True, max_length=MAX_OPTION_LENGTH)]


def _blank_to_none(value: str | None) -> str | None:
    """Strip a free-text value and turn an empty string into None."""
    if value is None:
        return None
    stripped = value.strip()
    return stripped or None


def validate_options(question_type: QuestionType, options: list[str]) -> list[str]:
    """
    Check a question's options against its type.

    Choice types need 2-20 unique, non-empty options of at most 200 chars each; every other
    type must have no options.

    Args:
        question_type: The question's type
        options: Candidate options (already stripped)

    Returns:
        The validated options list

    Raises:
        ValueError: if the options do not fit the type
    """
    if question_type not in CHOICE_TYPES:
        if options:
            raise ValueError(f"{question_type.value} questions must not have options")
        return []
    if any(not option for option in options):
        raise ValueError("Options must not be empty")
    if any(len(option) > MAX_OPTION_LENGTH for option in options):
        raise ValueError(f"Options must be at most {MAX_OPTION_LENGTH} characters")
    if not MIN_CHOICE_OPTIONS <= len(options) <= MAX_CHOICE_OPTIONS:
        raise ValueError(
            f"{question_type.value} questions need {MIN_CHOICE_OPTIONS}-"
            f"{MAX_CHOICE_OPTIONS} options"
        )
    if len(set(options)) != len(options):
        raise ValueError("Options must be unique")
    return options


# --------------------------------------------------------------------------- forms


class CreateFormRequest(CamelModel):
    """Body of `POST /forms`."""

    title: Title
    description: str | None = Field(default=None, max_length=MAX_DESCRIPTION_LENGTH)
    template: TemplateId = "blank"

    @field_validator("description")
    @classmethod
    def _clean_description(cls, value: str | None) -> str | None:
        return _blank_to_none(value)


class FormUpdate(CamelModel):
    """Body of `PUT /forms/{id}`. Only the fields that are sent are changed."""

    title: Title | None = None
    description: str | None = Field(default=None, max_length=MAX_DESCRIPTION_LENGTH)
    thank_you_message: str | None = Field(default=None, max_length=MAX_THANK_YOU_LENGTH)

    @field_validator("description", "thank_you_message")
    @classmethod
    def _clean_text(cls, value: str | None) -> str | None:
        return _blank_to_none(value)

    @model_validator(mode="after")
    def _title_not_null(self) -> Self:
        if "title" in self.model_fields_set and self.title is None:
            raise ValueError("title cannot be null")
        return self


class FormOut(CamelModel):
    """A form with its active questions (matches the frontend `Form` type)."""

    id: UUID
    slug: str
    title: str
    description: str | None
    status: FormStatus
    admin_locked: bool
    thank_you_message: str | None
    questions: list[QuestionOut]
    response_count: int
    created_at: datetime
    updated_at: datetime
    published_at: datetime | None
    closed_at: datetime | None


class FormCreated(CamelModel):
    """Returned once on create/duplicate: the only time the plaintext manage token is sent."""

    form: FormOut
    manage_token: str
    manage_url: str
    public_url: str


# --------------------------------------------------------------------------- questions


class QuestionCreate(CamelModel):
    """Body of `POST /forms/{id}/questions` (the question is appended at the end)."""

    type: QuestionType
    label: Label
    help_text: str | None = Field(default=None, max_length=MAX_HELP_TEXT_LENGTH)
    required: bool = False
    options: list[OptionText] = Field(default_factory=list, max_length=MAX_CHOICE_OPTIONS)

    @field_validator("help_text")
    @classmethod
    def _clean_help_text(cls, value: str | None) -> str | None:
        return _blank_to_none(value)

    @model_validator(mode="after")
    def _check_options(self) -> Self:
        self.options = validate_options(self.type, self.options)
        return self


class QuestionUpdate(CamelModel):
    """
    Body of `PUT /forms/{id}/questions/{qid}`. Only the fields that are sent are changed.

    When `type` changes to a non-choice type, options are cleared; when it changes to a choice
    type, the resulting options (sent or existing) are validated by the service.
    """

    type: QuestionType | None = None
    label: Label | None = None
    help_text: str | None = Field(default=None, max_length=MAX_HELP_TEXT_LENGTH)
    required: bool | None = None
    options: list[OptionText] | None = Field(default=None, max_length=MAX_CHOICE_OPTIONS)

    @field_validator("help_text")
    @classmethod
    def _clean_help_text(cls, value: str | None) -> str | None:
        return _blank_to_none(value)

    @model_validator(mode="after")
    def _no_nulls(self) -> Self:
        for name in ("type", "label", "required", "options"):
            if name in self.model_fields_set and getattr(self, name) is None:
                raise ValueError(f"{name} cannot be null")
        return self


class QuestionOrder(CamelModel):
    """Body of `PUT /forms/{id}/questions/order`: every active question id, in the new order."""

    question_ids: list[int] = Field(max_length=MAX_QUESTIONS_PER_FORM)


# --------------------------------------------------------------------------- templates


class TemplateInfo(CamelModel):
    """A template as listed by `GET /templates`."""

    id: TemplateId
    name: str
    description: str
    question_count: int
