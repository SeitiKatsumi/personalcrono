import re
from datetime import UTC, date, datetime
from typing import Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    field_validator,
    model_validator,
)


def cpf_valid(value: str) -> bool:
    if len(value) != 11 or len(set(value)) == 1:
        return False
    for n in (9, 10):
        digit = (sum(int(value[i]) * (n + 1 - i) for i in range(n)) * 10) % 11
        if (0 if digit == 10 else digit) != int(value[n]):
            return False
    return True


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Login(Strict):
    email: EmailStr
    password: str = Field(min_length=1, max_length=200)


class UserCreate(Strict):
    name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=12, max_length=200)
    role: Literal["super_admin", "event_manager"] = "event_manager"
    event_ids: list[str] = Field(default_factory=list, max_length=500)
    active: bool = True


class UserPatch(Strict):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    password: str | None = Field(default=None, min_length=12, max_length=200)
    role: Literal["super_admin", "event_manager"] | None = None
    event_ids: list[str] | None = None
    active: bool | None = None


class EventData(Strict):
    name: str = Field(min_length=3, max_length=160)
    slug: str = Field(pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$", max_length=160)
    description: str = Field(default="", max_length=20000)
    location: str = Field(default="", max_length=200)
    date: date
    registration_open: bool = False
    status: Literal["draft", "open", "live", "finished"] = "draft"
    distance_km: float = Field(default=5, gt=0, le=1000)
    start_time: datetime | None = None
    hero_url: str = Field(default="", max_length=1000)
    organizer_name: str = Field(default="", max_length=160)
    contact_email: EmailStr | Literal[""] = ""
    contact_whatsapp: str = Field(default="", max_length=25)
    regulation_url: str = Field(default="", max_length=1000)
    min_read_interval_seconds: int = Field(default=10, ge=0, le=3600)
    timing_mode: Literal["gun", "chip"] = "gun"
    finish_reader: str = Field(default="", max_length=100)
    start_reader: str = Field(default="", max_length=100)

    @field_validator("start_time")
    @classmethod
    def aware(cls, v):
        if v and not v.tzinfo:
            raise ValueError("Informe o fuso horário na largada")
        return v.astimezone(UTC) if v else v

    @field_validator("hero_url")
    @classmethod
    def image_url(cls, v):
        if v and not v.startswith(("/assets/", "https://")):
            raise ValueError("Use imagem local ou HTTPS")
        return v

    @field_validator("contact_whatsapp")
    @classmethod
    def contact_phone(cls, v):
        if not v:
            return v
        value = re.sub(r"\D", "", v)
        if not 10 <= len(value) <= 15:
            raise ValueError("WhatsApp de contato inválido")
        return value

    @field_validator("regulation_url")
    @classmethod
    def rules_url(cls, v):
        if v and not v.startswith("https://"):
            raise ValueError("Use regulamento em HTTPS")
        return v


class CategoryData(Strict):
    name: str = Field(min_length=2, max_length=100)
    sex: Literal["M", "F", "X", "ALL"] = "ALL"
    min_age: int = Field(default=0, ge=0, le=120)
    max_age: int = Field(default=120, ge=0, le=120)

    @model_validator(mode="after")
    def ages(self):
        if self.min_age > self.max_age:
            raise ValueError("Faixa etária inválida")
        return self


class AthleteData(Strict):
    cpf: str
    full_name: str = Field(min_length=5, max_length=160)
    whatsapp: str
    email: EmailStr
    birth_date: date
    sex: Literal["M", "F", "X"]
    team: str = Field(min_length=2, max_length=120)
    category: str = Field(default="", max_length=100)

    @field_validator("cpf")
    @classmethod
    def cpf_number(cls, v):
        v = re.sub(r"\D", "", v)
        if not cpf_valid(v):
            raise ValueError("CPF inválido")
        return v

    @field_validator("whatsapp")
    @classmethod
    def phone(cls, v):
        v = re.sub(r"\D", "", v)
        if not 10 <= len(v) <= 15:
            raise ValueError("WhatsApp inválido")
        return v

    @field_validator("full_name")
    @classmethod
    def complete_name(cls, v):
        if len(v.split()) < 2:
            raise ValueError("Informe nome e sobrenome")
        return v

    @field_validator("birth_date")
    @classmethod
    def birth(cls, v):
        if v > date.today() or (date.today().year - v.year) > 120:
            raise ValueError("Data de nascimento inválida")
        return v


class RegistrationData(Strict):
    athlete_id: str | None = None
    athlete: AthleteData | None = None
    category_id: str
    bib: str | None = Field(default=None, max_length=30)
    tag: str | None = Field(default=None, max_length=128)
    consent: bool = False

    @model_validator(mode="after")
    def has_athlete(self):
        if not self.athlete_id and not self.athlete:
            raise ValueError("Informe o atleta")
        return self


class RegistrationPatch(Strict):
    category_id: str | None = None
    bib: str | None = Field(default=None, max_length=30)
    tag: str | None = Field(default=None, max_length=128)
    status: Literal["confirmed", "cancelled"] | None = None


class ReadData(Strict):
    tag: str = Field(min_length=1, max_length=128)
    timestamp: datetime
    reader: str = Field(default="", max_length=100)
    antenna: str = Field(default="", max_length=100)
    external_id: str | None = Field(default=None, max_length=200)
    raw_json: dict = Field(default_factory=dict)

    @field_validator("timestamp")
    @classmethod
    def timestamp_aware(cls, v):
        if not v.tzinfo:
            raise ValueError("Informe o fuso horário da leitura")
        return v.astimezone(UTC)


class Review(Strict):
    review_reason: str = Field(min_length=5, max_length=1000)


class ResultAdjustment(Strict):
    status: Literal["finished", "dnf", "dns", "dsq"]
    gross_ms: int | None = Field(default=None, ge=0, le=604800000)
    net_ms: int | None = Field(default=None, ge=0, le=604800000)
    reason: str = Field(min_length=5, max_length=1000)

    @model_validator(mode="after")
    def times(self):
        if self.status == "finished" and self.gross_ms is None:
            raise ValueError("Informe tempo bruto")
        if self.net_ms is not None and self.gross_ms is not None and self.net_ms > self.gross_ms:
            raise ValueError("Tempo líquido maior que o bruto")
        return self


class ReadBatch(Strict):
    reads: list[ReadData] = Field(max_length=5000)
