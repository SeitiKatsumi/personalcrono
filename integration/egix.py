"""EGIX consultation API adapter.

Protocol source: https://ajuda-agente.egix.com.br/integracao/api-de-consulta
Only the documented paged pull protocol is used; no inbound LAN port is needed.
"""

from __future__ import annotations

import hashlib
import ipaddress
import json
import os
import re
import socket
import ssl
from dataclasses import dataclass
from datetime import datetime, timezone
from urllib.parse import quote, urlsplit

import httpx


class EgixError(ValueError):
    """A safe error suitable for an operator; never includes credentials."""


def validate_base_url(value: str) -> str:
    value = value.strip().rstrip("/")
    parsed = urlsplit(value)
    if parsed.scheme not in ("https", "http") or not parsed.hostname:
        raise EgixError("Informe a URL HTTPS do middleware, sem caminho.")
    if (
        parsed.username
        or parsed.password
        or parsed.query
        or parsed.fragment
        or parsed.path not in ("", "/")
    ):
        raise EgixError("A URL não pode conter credenciais, caminho ou parâmetros.")
    try:
        port = parsed.port or (443 if parsed.scheme == "https" else 80)
    except ValueError as exc:
        raise EgixError("Porta do middleware inválida.") from exc
    authority = f"{parsed.hostname.lower()}:{port}"
    allowed = {
        x.strip().lower()
        for x in os.getenv("EGIX_ALLOWED_HOSTS", "").split(",")
        if x.strip()
    }
    if authority not in allowed and parsed.netloc.lower() not in allowed:
        raise EgixError(
            "Destino não autorizado. O administrador do servidor deve configurar EGIX_ALLOWED_HOSTS com o host e a porta exatos."
        )
    if (
        parsed.scheme == "http"
        and os.getenv("EGIX_ALLOW_HTTP", "false").lower() != "true"
    ):
        raise EgixError(
            "Use HTTPS com certificado verificado. HTTP está desabilitado neste servidor."
        )
    try:
        addresses = socket.getaddrinfo(parsed.hostname, port, type=socket.SOCK_STREAM)
    except OSError as exc:
        raise EgixError("Não foi possível resolver o endereço do middleware.") from exc
    for address in addresses:
        ip = ipaddress.ip_address(address[4][0])
        if ip.is_link_local or ip.is_multicast or ip.is_unspecified:
            raise EgixError("Endereço de rede reservado não permitido.")
    return value


def validate_consumer(value: str) -> str:
    if not re.fullmatch(r"[a-z0-9][a-z0-9_-]{0,39}", value):
        raise EgixError(
            "Consumidor: use de 1 a 40 letras minúsculas, números, hífen ou sublinhado."
        )
    return value


def normalize_timestamp(value: str) -> str:
    try:
        instant = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except (ValueError, TypeError, AttributeError) as exc:
        raise EgixError(
            "O middleware retornou um horário inválido; o cursor foi preservado."
        ) from exc
    if instant.tzinfo is None:
        raise EgixError(
            "Leitura sem fuso horário. A API EGIX deve retornar UTC ISO 8601."
        )
    return instant.astimezone(timezone.utc).isoformat(timespec="milliseconds")


@dataclass
class Page:
    reads: list[dict]
    next_cursor: int
    last_seq: int
    has_more: bool


def parse_page(payload: dict, after: int, device_id: str) -> Page:
    if not isinstance(payload, dict) or not isinstance(payload.get("reads"), list):
        raise EgixError(
            "Resposta EGIX fora do formato documentado; o cursor foi preservado."
        )
    next_cursor, last_seq = payload.get("next"), payload.get("lastSeq")
    if (
        type(next_cursor) is not int
        or type(last_seq) is not int
        or type(payload.get("hasMore")) is not bool
        or max(next_cursor, last_seq) > 9223372036854775807
    ):
        raise EgixError(
            "Resposta sem cursor EGIX inteiro de 64 bits ou hasMore booleano."
        )
    if next_cursor < after or last_seq < 0 or len(payload["reads"]) > 5000:
        raise EgixError("Cursor EGIX regressivo ou página acima do limite.")
    normalized = []
    previous = after
    for raw in payload["reads"]:
        if not isinstance(raw, dict):
            raise EgixError("Leitura EGIX inválida.")
        try:
            seq = raw["seq"]
            tag = raw["epc"].strip().upper()
            reader = raw["readerId"]
            antenna = raw["antenna"]
        except (KeyError, TypeError, ValueError, AttributeError) as exc:
            raise EgixError(
                "Leitura EGIX sem seq, EPC, leitor ou antena válidos."
            ) from exc
        if (
            any(type(value) is not int for value in (seq, reader, antenna))
            or seq <= previous
            or seq > min(next_cursor, last_seq)
            or not re.fullmatch(r"[0-9A-F]{2,128}", tag)
            or antenna < 1
            or reader < 1
        ):
            raise EgixError(
                "Sequência ou EPC inválido; o cursor foi preservado para revisão."
            )
        previous = seq
        normalized.append(
            {
                "tag": tag,
                "timestamp": normalize_timestamp(raw.get("readAt")),
                "reader": f"{reader}:{antenna}",
                "antenna": str(antenna),
                "external_id": f"egix:{device_id}:{seq}",
                "raw_json": raw,
            }
        )
    if payload.get("hasMore") and next_cursor == after:
        raise EgixError("EGIX informou mais dados sem avançar o cursor.")
    return Page(normalized, next_cursor, last_seq, bool(payload.get("hasMore", False)))


class EgixClient:
    def __init__(self, base_url: str, token: str, ca_certificate: str | None = None):
        self.base_url = validate_base_url(base_url)
        if not token or "\n" in token or "\r" in token:
            raise EgixError("Token de consumidor ausente ou inválido.")
        context = ssl.create_default_context()
        if ca_certificate:
            try:
                context.load_verify_locations(cadata=ca_certificate)
            except ssl.SSLError as exc:
                raise EgixError(
                    "Certificado CA inválido. Use PEM e confira a impressão digital no equipamento."
                ) from exc
        self.client = httpx.Client(
            verify=context,
            timeout=httpx.Timeout(20, connect=5),
            follow_redirects=False,
            trust_env=False,
            headers={"Authorization": f"Bearer {token}", "Accept": "application/json"},
        )

    def close(self):
        self.client.close()

    def _request(self, method: str, path: str, **kwargs) -> dict:
        try:
            with self.client.stream(
                method, self.base_url + "/api/v1" + path, **kwargs
            ) as response:
                if response.status_code in (401, 403):
                    raise EgixError(
                        "Middleware recusou o consumidor. Confira token, permissão e senha padrão do equipamento."
                    )
                if response.status_code == 429:
                    raise EgixError("Limite EGIX atingido; a coleta tentará novamente.")
                if not 200 <= response.status_code < 300:
                    raise EgixError(
                        f"Middleware retornou HTTP {response.status_code}; os dados locais foram preservados."
                    )
                chunks, size = [], 0
                for chunk in response.iter_bytes():
                    size += len(chunk)
                    if size > 4_000_000:
                        raise EgixError("Resposta EGIX acima do limite de segurança.")
                    chunks.append(chunk)
                return json.loads(b"".join(chunks))
        except EgixError:
            raise
        except httpx.TimeoutException as exc:
            raise EgixError(
                "Middleware não respondeu no prazo. Confira conexão LAN/Wi-Fi."
            ) from exc
        except httpx.HTTPError as exc:
            raise EgixError(
                "Falha de conexão ou certificado. Confira host, rede e certificado confiável."
            ) from exc
        except (ValueError, UnicodeError) as exc:
            raise EgixError(
                "Middleware retornou JSON inválido; o cursor foi preservado."
            ) from exc

    def fetch(
        self,
        after: int,
        device_id: str,
        reader: int | None = None,
        antenna: int | None = None,
        from_time: str | None = None,
    ) -> Page:
        params = {"after": after, "limit": 1000}
        if reader is not None:
            params["reader"] = reader
        if antenna is not None:
            params["antenna"] = antenna
        if from_time:
            params["from"] = normalize_timestamp(from_time)
        return parse_page(
            self._request("GET", "/reads", params=params), after, device_id
        )

    def ack(self, consumer: str, seq: int):
        self._request(
            "POST",
            f"/consumers/{quote(validate_consumer(consumer), safe='')}/ack",
            json={"seq": seq},
        )


def certificate_fingerprint(pem: str) -> str:
    try:
        der = ssl.PEM_cert_to_DER_cert(pem)
        return hashlib.sha256(der).hexdigest().upper()
    except (ValueError, ssl.SSLError) as exc:
        raise EgixError("Certificado PEM inválido.") from exc
