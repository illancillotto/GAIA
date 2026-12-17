from __future__ import annotations

from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field


class GisUserMapItem(BaseModel):
    layer_id: UUID
    title: str
    group: Literal["consorzio", "regione"]
    visible: bool
    locked: bool
    personal_data: bool


class GisUserMapsResponse(BaseModel):
    user_id: int
    can_receive_maps: bool
    items: list[GisUserMapItem]


class GisUserMapsUpdate(BaseModel):
    grant: list[UUID] = Field(default_factory=list, max_length=500)
    revoke: list[UUID] = Field(default_factory=list, max_length=500)
