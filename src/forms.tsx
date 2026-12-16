import { useState, type FormEvent } from "react";
import { api, type RecordData } from "./api";
import { Field, Notice } from "./ui";
export function EventForm({
  event,
  onSaved,
}: {
  event?: RecordData;
  onSaved: () => void;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    setError("");
    try {
      await api(
        event ? `/events/${event.id}` : "/events",
        event ? "PATCH" : "POST",
        {
          ...d,
          distance_km: Number(d.distance_km),
          min_read_interval_seconds: Number(d.min_read_interval_seconds),
          registration_open: d.registration_open === "true",
          start_time: d.start_time
            ? new Date(d.start_time as string).toISOString()
            : null,
        },
      );
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="form">
      <Notice message={error} error />
      <div className="form-grid">
        <Field label="Nome do evento">
          <input
            name="name"
            required
            minLength={3}
            defaultValue={event?.name}
            placeholder="Nome da sua corrida"
          />
        </Field>
        <Field
          label="Endereço da página"
          hint="Use letras minúsculas, números e hífens."
        >
          <input
            name="slug"
            required
            pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
            defaultValue={event?.slug}
            placeholder="corrida-da-cidade"
          />
        </Field>
        <Field label="Data">
          <input
            type="date"
            name="date"
            required
            defaultValue={event?.date?.slice(0, 10)}
          />
        </Field>
        <Field label="Local">
          <input
            name="location"
            required
            defaultValue={event?.location}
            placeholder="Cidade, ponto de encontro"
          />
        </Field>
        <Field label="Distância (km)">
          <input
            type="number"
            min="0.1"
            max="1000"
            step="0.1"
            name="distance_km"
            required
            defaultValue={event?.distance_km || 5}
          />
        </Field>
        <Field label="Horário da largada">
          <input
            type="datetime-local"
            name="start_time"
            defaultValue={
              event?.start_time
                ? new Date(
                    new Date(event.start_time).getTime() -
                      new Date().getTimezoneOffset() * 60000,
                  )
                    .toISOString()
                    .slice(0, 16)
                : ""
            }
          />
        </Field>
        <Field label="Situação">
          <select name="status" defaultValue={event?.status || "draft"}>
            <option value="draft">Rascunho</option>
            <option value="open">Inscrições abertas</option>
            <option value="live">Em andamento</option>
            <option value="finished">Finalizado</option>
          </select>
        </Field>
        <Field label="Receber inscrições">
          <select
            name="registration_open"
            defaultValue={String(event?.registration_open ?? false)}
          >
            <option value="false">Não, por enquanto</option>
            <option value="true">Sim, abrir formulário</option>
          </select>
        </Field>
        <Field label="Modo de classificação">
          <select name="timing_mode" defaultValue={event?.timing_mode || "gun"}>
            <option value="gun">Tempo bruto — largada oficial</option>
            <option value="chip">Tempo líquido — passagem individual</option>
          </select>
        </Field>
        <Field
          label="Ponto de chegada (leitor:antena)"
          hint="Deve coincidir com o identificador nas leituras RFID."
        >
          <input
            name="finish_reader"
            defaultValue={event?.finish_reader || ""}
            placeholder="1:1"
          />
        </Field>
        <Field label="Ponto de largada (modo líquido)">
          <input
            name="start_reader"
            defaultValue={event?.start_reader || ""}
            placeholder="1:2"
          />
        </Field>
        <Field label="Intervalo mínimo entre leituras (segundos)">
          <input
            type="number"
            name="min_read_interval_seconds"
            min="0"
            max="3600"
            defaultValue={event?.min_read_interval_seconds ?? 10}
            required
          />
        </Field>
      </div>
      <Field label="Sobre o evento">
        <textarea
          name="description"
          rows={4}
          required
          defaultValue={event?.description}
          placeholder="Conte os detalhes, programação e orientações para os atletas."
        />
      </Field>
      <Field label="Banner do evento (URL HTTPS, opcional)">
        <input
          type="url"
          name="hero_url"
          defaultValue={event?.hero_url}
          placeholder="https://…"
        />
      </Field>
      <div className="form-grid">
        <Field label="Organização do evento">
          <input
            name="organizer_name"
            defaultValue={event?.organizer_name || ""}
            placeholder="Nome da organização"
          />
        </Field>
        <Field label="E-mail de atendimento">
          <input
            type="email"
            name="contact_email"
            defaultValue={event?.contact_email || ""}
            placeholder="contato@organizador.com.br"
          />
        </Field>
        <Field label="WhatsApp de atendimento">
          <input
            type="tel"
            name="contact_whatsapp"
            defaultValue={event?.contact_whatsapp || ""}
            placeholder="(11) 99999-9999"
          />
        </Field>
        <Field label="Regulamento (URL HTTPS)">
          <input
            type="url"
            name="regulation_url"
            defaultValue={event?.regulation_url || ""}
            placeholder="https://…"
          />
        </Field>
      </div>
      <div className="form-actions">
        <button className="button primary" disabled={busy}>
          {busy ? "Salvando…" : "Salvar evento"}
        </button>
      </div>
    </form>
  );
}
export function AthleteFields({ athlete }: { athlete?: RecordData }) {
  return (
    <div className="form-grid">
      <Field label="Nome completo">
        <input
          name="full_name"
          required
          minLength={5}
          autoComplete="name"
          defaultValue={athlete?.full_name}
        />
      </Field>
      <Field label="CPF">
        <input
          name="cpf"
          required
          inputMode="numeric"
          minLength={11}
          maxLength={14}
          placeholder="000.000.000-00"
          defaultValue={athlete?.cpf}
        />
      </Field>
      <Field label="E-mail">
        <input
          type="email"
          name="email"
          required
          autoComplete="email"
          defaultValue={athlete?.email}
        />
      </Field>
      <Field label="WhatsApp">
        <input
          name="whatsapp"
          required
          type="tel"
          minLength={10}
          autoComplete="tel"
          placeholder="(11) 99999-9999"
          defaultValue={athlete?.whatsapp}
        />
      </Field>
      <Field label="Nascimento">
        <input
          name="birth_date"
          required
          type="date"
          max={new Date().toISOString().slice(0, 10)}
          defaultValue={athlete?.birth_date}
        />
      </Field>
      <Field label="Sexo">
        <select name="sex" required defaultValue={athlete?.sex || ""}>
          <option value="" disabled>
            Selecione
          </option>
          <option value="F">Feminino</option>
          <option value="M">Masculino</option>
          <option value="X">Outro</option>
        </select>
      </Field>
      <Field label="Equipe">
        <input
          name="team"
          required
          defaultValue={athlete?.team}
          placeholder="Sua equipe ou Avulso"
        />
      </Field>
      <Field label="Categoria de referência">
        <input
          name="category"
          defaultValue={athlete?.category}
          placeholder="Definida na inscrição de cada evento"
        />
      </Field>
    </div>
  );
}
export function AthleteForm({
  athlete,
  onSaved,
}: {
  athlete?: RecordData;
  onSaved: () => void;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="form"
      onSubmit={async (e) => {
        e.preventDefault();
        const data = Object.fromEntries(new FormData(e.currentTarget));
        setBusy(true);
        try {
          await api(
            athlete ? `/athletes/${athlete.id}` : "/athletes",
            athlete ? "PATCH" : "POST",
            data,
          );
          onSaved();
        } catch (e) {
          setError((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <Notice message={error} error />
      <AthleteFields athlete={athlete} />
      <button className="button primary" disabled={busy}>
        {busy ? "Salvando…" : "Salvar atleta"}
      </button>
    </form>
  );
}
export function CategoryForm({
  eventId,
  onSaved,
}: {
  eventId: string;
  onSaved: () => void;
}) {
  const [error, setError] = useState("");
  return (
    <form
      className="form"
      onSubmit={async (e) => {
        e.preventDefault();
        const d = Object.fromEntries(new FormData(e.currentTarget));
        try {
          await api(`/events/${eventId}/categories`, "POST", {
            ...d,
            min_age: Number(d.min_age),
            max_age: Number(d.max_age),
          });
          onSaved();
        } catch (e) {
          setError((e as Error).message);
        }
      }}
    >
      <Notice message={error} error />
      <Field label="Nome da categoria">
        <input name="name" required placeholder="Feminino · 30 a 34 anos" />
      </Field>
      <div className="form-grid">
        <Field label="Sexo">
          <select name="sex">
            <option value="ALL">Todos</option>
            <option value="F">Feminino</option>
            <option value="M">Masculino</option>
            <option value="X">Outro</option>
          </select>
        </Field>
        <Field label="Idade mínima">
          <input
            name="min_age"
            type="number"
            min="0"
            max="120"
            defaultValue="0"
            required
          />
        </Field>
        <Field label="Idade máxima">
          <input
            name="max_age"
            type="number"
            min="0"
            max="120"
            defaultValue="99"
            required
          />
        </Field>
      </div>
      <p className="muted">
        A idade é calculada na data do evento. Cadastre os intervalos conforme o
        regulamento.
      </p>
      <button className="button primary">Criar categoria</button>
    </form>
  );
}
