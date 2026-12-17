export type RecordData = Record<string, any>;
export async function api<T = any>(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    credentials: "same-origin",
    headers:
      body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  }).catch(() => {
    throw new Error(
      "Não foi possível conectar ao servidor. Verifique sua conexão ou acesse a estação local da prova.",
    );
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const detail = data?.detail;
    throw new Error(
      typeof detail === "string"
        ? detail
        : Array.isArray(detail)
          ? detail.map((d: any) => `${d.loc?.slice(-1)}: ${d.msg}`).join("; ")
          : `Não foi possível concluir (${res.status}).`,
    );
  }
  return data as T;
}
export function dateBR(value: string) {
  return value
    ? new Date(
        value.length === 10 ? `${value}T12:00:00` : value,
      ).toLocaleDateString("pt-BR", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
    : "Data a definir";
}
export function time(ms: number | null | undefined) {
  if (ms === null || ms === undefined) return "—";
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 3600)
    .toString()
    .padStart(2, "0")}:${Math.floor((s % 3600) / 60)
    .toString()
    .padStart(2, "0")}:${(s % 60).toString().padStart(2, "0")}.${Math.floor(
    ms % 1000,
  )
    .toString()
    .padStart(3, "0")}`;
}
export function parseTime(value: unknown): number | null {
  const input = String(value ?? "").trim();
  if (!input) return null;
  const match = /^(\d{1,3}):([0-5]\d):([0-5]\d)(?:[.,](\d{1,3}))?$/.exec(input);
  if (!match)
    throw new Error(
      "Informe o tempo no formato hh:mm:ss.mmm, por exemplo 00:24:21.750.",
    );
  const total =
    (Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3])) *
      1000 +
    Number((match[4] || "").padEnd(3, "0"));
  if (total > 604800000) throw new Error("O tempo deve ser de até 7 dias.");
  return total;
}
export const statusLabel: Record<string, string> = {
  draft: "Rascunho",
  open: "Inscrições abertas",
  live: "Em andamento",
  finished: "Finalizado",
  confirmed: "Confirmado",
  registered: "Inscrito",
  pending: "Pendente",
  dnf: "Não completou",
  dns: "Não largou",
  dsq: "Desclassificado",
  super_admin: "Super admin",
  event_manager: "Gerente de evento",
};
