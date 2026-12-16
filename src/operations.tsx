import { useEffect, useState, type ReactNode } from "react";
import {
  BrowserRouter,
  Routes,
  Route,
  Link,
  NavLink,
  Navigate,
  useParams,
} from "react-router-dom";
import {
  Activity,
  ArrowDownToLine,
  ArrowRight,
  ArrowUpFromLine,
  CalendarDays,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Clock3,
  Download,
  ExternalLink,
  FileText,
  Flag,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  MoreHorizontal,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  Timer,
  Trophy,
  Users,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import {
  api,
  dateBR,
  time,
  parseTime,
  statusLabel,
  type RecordData,
} from "./api";
import { Badge, Empty, Field, Loading, Modal, Notice, SearchBox } from "./ui";
import { AthleteFields, AthleteForm, CategoryForm, EventForm } from "./forms";

import { useResource } from "./hooks";
import { ResultsTable } from "./tables";
export function Timing({ eventId }: { eventId: string }) {
  const [tick, setTick] = useState(0);
  const { data: config, error } = useResource(
    `/events/${eventId}/integration`,
    tick,
  );
  const reads = useResource(`/events/${eventId}/reads`, tick);
  const [message, setMessage] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [manual, setManual] = useState(false);
  useEffect(() => {
    const t = setInterval(() => setTick((t) => t + 1), 5000);
    return () => clearInterval(t);
  }, [eventId]);
  async function action(action: string) {
    setBusy(true);
    setErr("");
    try {
      await api(`/events/${eventId}/integration/${action}`, "POST", {});
      setMessage(
        action === "start"
          ? "Captura iniciada."
          : action === "stop"
            ? "Captura pausada."
            : "Consulta concluída.",
      );
      setTick((t) => t + 1);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Notice message={error || err} error />
      <Notice message={message} />
      <div className="timing-summary">
        <section className="panel reader-state">
          <span className={`reader-icon ${config?.running ? "active" : ""}`}>
            <Radio size={30} />
          </span>
          <div>
            <Badge status={config?.running ? "live" : "draft"}>
              {config?.running ? "Captura em andamento" : "Captura parada"}
            </Badge>
            <h2>
              {config?.configured
                ? "Middleware configurado"
                : "Conecte seu middleware"}
            </h2>
            <p className="muted">
              {config?.last_poll_at
                ? `Última consulta: ${new Date(config.last_poll_at).toLocaleTimeString("pt-BR")}`
                : "Configure a conexão antes de iniciar a leitura."}
            </p>
          </div>
          <div className="reader-buttons">
            <button
              className="button primary compact"
              disabled={!config?.configured || busy}
              onClick={() => action(config?.running ? "stop" : "start")}
            >
              {config?.running ? "Pausar captura" : "Iniciar captura"}
            </button>
            <button
              className="button outline compact"
              disabled={!config?.configured || busy}
              onClick={() => action("poll")}
            >
              <RefreshCw size={15} /> Consultar agora
            </button>
          </div>
        </section>
      </div>
      {config?.last_error && <Notice message={config.last_error} error />}
      <div className="timing-layout">
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>Leituras em tempo real</h2>
              <p className="muted">Atualização automática a cada 5 segundos.</p>
            </div>
            <Badge>{reads.data?.length || 0} registros</Badge>
          </div>
          {reads.data?.length ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Tag RFID</th>
                    <th>Passagem</th>
                    <th>Leitor</th>
                  </tr>
                </thead>
                <tbody>
                  {[...(reads.data || [])].slice(-100).map((r: RecordData) => (
                    <tr key={r.id || r.external_id}>
                      <td className="mono">{r.tag}</td>
                      <td className="mono">
                        {r.timestamp
                          ? new Date(r.timestamp).toLocaleTimeString("pt-BR", {
                              hour12: false,
                            })
                          : "—"}
                      </td>
                      <td>{r.reader || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty
              title="Aguardando a primeira passagem"
              text="As leituras aparecerão aqui quando a captura estiver ativa e o equipamento detectar uma tag."
            />
          )}
          <div className="panel-bottom">
            <button className="text-link" onClick={() => setManual(true)}>
              <Plus size={15} /> Registrar passagem manual
            </button>
          </div>
        </section>
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>Conexão RFID</h2>
              <p className="muted">API de consulta EGIX Agente</p>
            </div>
            <Settings2 size={19} />
          </div>
          <form
            className="form"
            key={config?.base_url || "config"}
            onSubmit={async (e) => {
              e.preventDefault();
              const d = Object.fromEntries(new FormData(e.currentTarget));
              setBusy(true);
              setErr("");
              try {
                const body: RecordData = {
                  ...d,
                  poll_interval_seconds: Number(d.poll_interval_seconds),
                };
                if (!body.token) delete body.token;
                if (!body.ca_certificate) delete body.ca_certificate;
                await api(`/events/${eventId}/integration`, "PUT", body);
                setMessage("Conexão salva.");
                setTick((t) => t + 1);
              } catch (e) {
                setErr((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Field label="URL do middleware">
              <input
                name="base_url"
                type="url"
                required
                defaultValue={config?.base_url}
                placeholder="https://middleware.local"
              />
            </Field>
            <Field
              label="Token de acesso"
              hint={
                config?.has_token
                  ? "Token já configurado. Deixe vazio para manter."
                  : "Use o token fornecido no middleware."
              }
            >
              <input name="token" type="password" autoComplete="new-password" />
            </Field>
            <Field label="Nome do consumidor">
              <input
                name="consumer_name"
                required
                defaultValue={config?.consumer_name || "personal-crono"}
              />
            </Field>
            <Field label="Identificação do dispositivo">
              <input
                name="device_id"
                required
                defaultValue={config?.device_id}
                placeholder="ID do equipamento"
              />
            </Field>
            <div className="form-grid">
              <Field label="Leitor (opcional)">
                <input name="reader" defaultValue={config?.reader} />
              </Field>
              <Field label="Antena (opcional)">
                <input name="antenna" defaultValue={config?.antenna} />
              </Field>
            </div>
            <Field label="Intervalo de consulta (segundos)">
              <input
                name="poll_interval_seconds"
                type="number"
                min="1"
                max="300"
                required
                defaultValue={config?.poll_interval_seconds || 2}
              />
            </Field>
            <details>
              <summary>Certificado de confiança (PEM)</summary>
              <Field label="CA do middleware (opcional)">
                <textarea
                  name="ca_certificate"
                  rows={3}
                  placeholder="-----BEGIN CERTIFICATE-----"
                />
              </Field>
            </details>
            <button className="button primary" disabled={busy}>
              {busy ? "Salvando…" : "Salvar conexão"}
            </button>
            <p className="muted small-text">
              Para equipamentos na rede da prova, execute o servidor local. A
              nuvem precisa de um endereço acessível e autorizado.
            </p>
          </form>
        </section>
      </div>
      {manual && (
        <Modal
          title="Registrar passagem manual"
          onClose={() => setManual(false)}
        >
          <form
            className="form"
            onSubmit={async (e) => {
              e.preventDefault();
              const d = Object.fromEntries(new FormData(e.currentTarget));
              try {
                await api(`/events/${eventId}/reads`, "POST", {
                  ...d,
                  timestamp: new Date(d.timestamp as string).toISOString(),
                  external_id: crypto.randomUUID(),
                });
                setManual(false);
                setTick((t) => t + 1);
              } catch (e) {
                setErr((e as Error).message);
              }
            }}
          >
            <Field label="Tag RFID">
              <input name="tag" required />
            </Field>
            <Field label="Data e hora da passagem">
              <input
                type="datetime-local"
                step="0.001"
                name="timestamp"
                required
              />
            </Field>
            <Field label="Identificação do ponto">
              <input name="reader" required defaultValue="chegada" />
            </Field>
            <button className="button primary">Registrar passagem</button>
          </form>
        </Modal>
      )}
    </>
  );
}
export function Results({ eventId }: { eventId: string }) {
  const [tick, setTick] = useState(0);
  const { data, error, loading } = useResource(
    `/events/${eventId}/results`,
    tick,
  );
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [sex, setSex] = useState("");
  const [edit, setEdit] = useState<RecordData | null>(null);
  const [modal, setModal] = useState("");
  const [message, setMessage] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const rows = data?.rows || [];
  const cats = [
    ...new Set(rows.map((r: RecordData) => r.category).filter(Boolean)),
  ] as string[];
  const filtered = rows.filter(
    (r: RecordData) =>
      `${r.full_name} ${r.bib}`.toLowerCase().includes(q.toLowerCase()) &&
      (!category || r.category === category) &&
      (!sex || r.sex === sex),
  );
  async function transition(reason?: string) {
    setBusy(true);
    setErr("");
    try {
      await api(
        `/events/${eventId}/${modal}`,
        "POST",
        modal === "approve" ? { review_reason: reason } : {},
      );
      setMessage(
        modal === "approve"
          ? "Revisão aprovada. Confira e publique quando estiver pronto."
          : "Resultados publicados na página do evento.",
      );
      setModal("");
      setTick((t) => t + 1);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function download() {
    const columns = [
      "Posição",
      "Número",
      "Atleta",
      "Equipe",
      "Sexo",
      "Categoria",
      "Bruto",
      "Líquido",
      "Posição categoria",
      "Status",
    ];
    const records = filtered.map((r: RecordData) => [
      r.position,
      r.bib,
      r.full_name,
      r.team,
      r.sex,
      r.category,
      time(r.gross_ms),
      time(r.net_ms),
      r.category_position,
      r.status,
    ]);
    const content =
      "\ufeff" +
      [columns, ...records]
        .map((row) =>
          row
            .map(
              (v: unknown) => '"' + String(v ?? "").replaceAll('"', '""') + '"',
            )
            .join(";"),
        )
        .join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([content], { type: "text/csv;charset=utf-8" }),
    );
    a.download = "classificacao.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  }
  return (
    <>
      <Notice message={error || err} error />
      <Notice message={message} />
      <div className="publication-flow">
        <div className="publication-step active">
          <span>01</span>
          <div>
            <strong>Revisão</strong>
            <small>Confira passagens e classificação</small>
          </div>
          <ClipboardCheck size={20} />
        </div>
        <ChevronRight size={18} />
        <div className={`publication-step ${data?.approved ? "active" : ""}`}>
          <span>02</span>
          <div>
            <strong>Aprovação</strong>
            <small>
              {data?.approved ? "Revisão aprovada" : "Aguardando conferência"}
            </small>
          </div>
          <ShieldCheck size={20} />
        </div>
        <ChevronRight size={18} />
        <div className={`publication-step ${data?.published ? "active" : ""}`}>
          <span>03</span>
          <div>
            <strong>Publicação</strong>
            <small>
              {data?.published ? "Disponível no site" : "Aguardando publicação"}
            </small>
          </div>
          <Trophy size={20} />
        </div>
      </div>
      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>
              Classificação <span className="count">{rows.length}</span>
            </h2>
            <p className="muted">
              {data?.published
                ? "A versão aprovada está disponível na página pública."
                : "A classificação interna ainda não está visível ao público."}
            </p>
          </div>
          <div className="action-group">
            <button
              className="button outline compact"
              disabled={!rows.length}
              onClick={download}
            >
              <Download size={15} /> CSV
            </button>
            <button
              className="icon-button"
              aria-label="Atualizar resultados"
              onClick={() => setTick((t) => t + 1)}
            >
              <RefreshCw size={18} />
            </button>
          </div>
        </div>
        <div className="table-toolbar">
          <SearchBox value={q} onChange={setQ} placeholder="Nome ou número" />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            aria-label="Filtrar categoria"
          >
            <option value="">Todas as categorias</option>
            {cats.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <select
            value={sex}
            onChange={(e) => setSex(e.target.value)}
            aria-label="Filtrar sexo"
          >
            <option value="">Todos os sexos</option>
            <option value="F">Feminino</option>
            <option value="M">Masculino</option>
            <option value="X">Outro</option>
          </select>
        </div>
        {loading ? (
          <Loading />
        ) : filtered.length ? (
          <ResultsTable rows={filtered} onEdit={setEdit} />
        ) : (
          <Empty
            title="Classificação aguardando atletas"
            text="Inscreva atletas, vincule as tags e registre as passagens para calcular os resultados."
          />
        )}
        <div className="publish-actions">
          <span>
            <ShieldCheck size={18} />
            {data?.approved
              ? `Versão ${data?.revision || 1} aprovada`
              : "Revisão obrigatória antes de publicar"}
          </span>
          <div className="action-group">
            <button
              className="button outline"
              disabled={!rows.length || busy}
              onClick={() => setModal("approve")}
            >
              <ClipboardCheck size={17} /> Aprovar revisão
            </button>
            <button
              className="button primary"
              disabled={!data?.approved || busy}
              onClick={() => setModal("publish")}
            >
              <ExternalLink size={17} /> Publicar resultados
            </button>
          </div>
        </div>
      </section>
      {modal && (
        <Modal
          title={
            modal === "approve"
              ? "Aprovar classificação"
              : "Publicar resultados oficiais"
          }
          onClose={() => setModal("")}
        >
          <Notice message={err} error />
          {modal === "approve" ? (
            <form
              className="form"
              onSubmit={(e) => {
                e.preventDefault();
                transition(
                  new FormData(e.currentTarget).get("reason") as string,
                );
              }}
            >
              <p>
                Confirme que as passagens, categorias, status e ajustes foram
                conferidos. A aprovação registra uma versão da classificação.
              </p>
              <Field label="Registro da revisão">
                <textarea
                  name="reason"
                  required
                  minLength={5}
                  rows={3}
                  placeholder="Descreva as conferências realizadas."
                />
              </Field>
              <button className="button primary" disabled={busy}>
                {busy ? "Aprovando…" : "Confirmar aprovação"}
              </button>
            </form>
          ) : (
            <>
              <p>
                A versão aprovada será exibida na página pública do evento.
                Novos dados precisarão de outra revisão e aprovação.
              </p>
              <button
                className="button primary"
                disabled={busy}
                onClick={() => transition()}
              >
                {busy ? "Publicando…" : "Confirmar publicação"}
              </button>
            </>
          )}
        </Modal>
      )}
      {edit && (
        <Modal
          title={`Revisar · ${edit.full_name}`}
          onClose={() => setEdit(null)}
        >
          <form
            className="form"
            onSubmit={async (e) => {
              e.preventDefault();
              const d = Object.fromEntries(new FormData(e.currentTarget));
              setErr("");
              try {
                await api(
                  `/events/${eventId}/results/${edit.registration_id}`,
                  "PUT",
                  {
                    ...d,
                    gross_ms: parseTime(d.gross_ms),
                    net_ms: parseTime(d.net_ms),
                  },
                );
                setEdit(null);
                setTick((t) => t + 1);
              } catch (e) {
                setErr((e as Error).message);
              }
            }}
          >
            <Notice message={err} error />
            <Field label="Status">
              <select name="status" defaultValue={edit.status}>
                <option value="finished">Concluiu</option>
                <option value="dnf">Não completou (DNF)</option>
                <option value="dns">Não largou (DNS)</option>
                <option value="dsq">Desclassificado (DSQ)</option>
              </select>
            </Field>
            <div className="form-grid">
              <Field label="Tempo bruto (hh:mm:ss.mmm)">
                <input
                  type="text"
                  placeholder="00:24:21.750"
                  name="gross_ms"
                  defaultValue={
                    edit.gross_ms === null ? "" : time(edit.gross_ms)
                  }
                />
              </Field>
              <Field label="Tempo líquido (hh:mm:ss.mmm)">
                <input
                  type="text"
                  placeholder="00:24:21.750"
                  name="net_ms"
                  defaultValue={edit.net_ms === null ? "" : time(edit.net_ms)}
                />
              </Field>
            </div>
            <Field label="Motivo do ajuste">
              <textarea name="reason" required minLength={5} rows={3} />
            </Field>
            <button className="button primary">Salvar revisão</button>
          </form>
        </Modal>
      )}
    </>
  );
}
export function Offline({ eventId }: { eventId: string }) {
  const [message, setMessage] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  async function exportPackage() {
    setBusy(true);
    setErr("");
    try {
      const d = await api(`/events/${eventId}/export`);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(
        new Blob([JSON.stringify(d, null, 2)], { type: "application/json" }),
      );
      a.download = `evento-${eventId}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      setMessage(
        "Pacote exportado. Armazene o arquivo em local seguro: ele contém dados pessoais dos inscritos.",
      );
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function importFile(sync = false) {
    if (!file) return;
    setBusy(true);
    setErr("");
    try {
      const payload = JSON.parse(await file.text());
      const result = await api(
        sync ? `/events/${eventId}/sync` : "/offline/import",
        "POST",
        payload,
      );
      setMessage(
        `Pacote ${sync ? "sincronizado" : "importado"} com sucesso.${result?.message ? " " + result.message : ""}`,
      );
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Notice message={message} />
      <Notice message={err} error />
      <section className="offline-intro">
        <WifiOff size={35} />
        <div>
          <h2>Conectado à prova. Com ou sem internet.</h2>
          <p>
            O servidor local mantém os cadastros, as passagens RFID e a
            classificação na rede do evento. A internet será necessária para
            sincronizar com o site público.
          </p>
        </div>
      </section>
      <div className="offline-grid">
        <section className="panel">
          <span className="step-circle">01</span>
          <h2>Prepare o evento</h2>
          <p>
            Antes da prova, exporte os dados atualizados do evento. O pacote
            inclui os atletas, inscrições, categorias e leituras disponíveis.
          </p>
          <button
            className="button primary"
            disabled={busy}
            onClick={exportPackage}
          >
            <ArrowDownToLine size={18} /> Baixar pacote do evento
          </button>
        </section>
        <section className="panel">
          <span className="step-circle">02</span>
          <h2>Opere no servidor local</h2>
          <p>
            Inicie a instalação local na porta 80, acesse pelo computador da
            prova e importe o pacote para trabalhar sem depender da nuvem.
          </p>
          <a
            href="/docs/SUPER_ADMIN.md"
            target="_blank"
            className="button outline"
          >
            <FileText size={17} /> Ver instalação local
          </a>
        </section>
        <section className="panel">
          <span className="step-circle">03</span>
          <h2>Importe e sincronize</h2>
          <p>
            Selecione um pacote exportado. Importe na instalação local ou envie
            as novas inscrições e leituras para o evento na nuvem.
          </p>
          <Field label="Pacote do evento (.json)">
            <input
              type="file"
              accept=".json,application/json"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
            />
          </Field>
          <div className="action-group">
            <button
              className="button outline"
              disabled={!file || busy}
              onClick={() => importFile(false)}
            >
              <ArrowUpFromLine size={16} /> Importar
            </button>
            <button
              className="button primary"
              disabled={!file || busy}
              onClick={() => importFile(true)}
            >
              <RefreshCw size={16} /> Sincronizar
            </button>
          </div>
        </section>
      </div>
      <div className="soft-note">
        <ShieldCheck size={22} />
        <p>
          O modo offline completo requer o servidor local instalado e preparado.
          Instalar o aplicativo no navegador permite abrir a interface, mas não
          substitui o banco local nem a conexão com o equipamento. Depois de
          sincronizar, revise e aprove os resultados antes de publicar.
        </p>
      </div>
    </>
  );
}
