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
import { api, dateBR, time, statusLabel, type RecordData } from "./api";
import { Badge, Empty, Field, Loading, Modal, Notice, SearchBox } from "./ui";
import { AthleteFields, AthleteForm, CategoryForm, EventForm } from "./forms";

import { useResource } from "./hooks";
import { Brand, EventCard } from "./public-pages";
import { RegistrationsTable } from "./tables";
import { Timing, Results, Offline } from "./operations";
type User = RecordData;
const navItems = [
  ["", "Visão geral", LayoutDashboard],
  ["eventos", "Eventos", CalendarDays],
  ["atletas", "Atletas", Users],
  ["inscricoes", "Inscrições e tags", ClipboardCheck],
  ["cronometragem", "Cronometragem", Radio],
  ["resultados", "Resultados", Trophy],
  ["offline", "Operação offline", WifiOff],
  ["backups", "Backups", Download],
  ["usuarios", "Usuários", ShieldCheck],
  ["auditoria", "Auditoria", FileText],
  ["ajuda", "Central de ajuda", HelpCircle],
] as const;
export default function Admin() {
  const [user, setUser] = useState<User | null>(null);
  const [initial, setInitial] = useState(true);
  const [menu, setMenu] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState("");
  const events = useResource(user ? "/events" : null, revision);
  useEffect(() => {
    api("/auth/me")
      .then(setUser)
      .catch(() => setUser(null))
      .finally(() => setInitial(false));
    const on = () => setOnline(navigator.onLine);
    window.addEventListener("online", on);
    window.addEventListener("offline", on);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", on);
    };
  }, []);
  useEffect(() => {
    if (
      events.data?.length &&
      !events.data.some((e: RecordData) => e.id === selected)
    )
      setSelected(events.data[0].id);
  }, [events.data, selected]);
  if (initial) return <Loading />;
  if (!user) return <Navigate to="/login" replace />;
  const list = Array.isArray(events.data) ? events.data : [];
  const refresh = () => setRevision((r) => r + 1);
  return (
    <div className="admin-shell">
      <aside className={`sidebar ${menu ? "visible" : ""}`}>
        <div className="sidebar-brand">
          <Brand light />
          <button
            className="mobile-only icon-button"
            onClick={() => setMenu(false)}
            aria-label="Fechar menu"
          >
            <X />
          </button>
        </div>
        <div className="workspace">
          <span className="workspace-icon">
            <Timer size={20} />
          </span>
          <div>
            <strong>Central de operações</strong>
            <span>{statusLabel[user.role]}</span>
          </div>
        </div>
        <span className="nav-label">GERENCIAMENTO</span>
        <nav>
          {navItems
            .filter(
              ([v]) =>
                user.role === "super_admin" ||
                !["usuarios", "auditoria", "backups"].includes(v),
            )
            .map(([v, l, Icon]) => (
              <NavLink
                key={v}
                to={`/admin${v ? `/${v}` : ""}`}
                end={!v}
                onClick={() => setMenu(false)}
              >
                <Icon size={19} />
                <span>{l}</span>
                {v === "cronometragem" && <span className="nav-live" />}
              </NavLink>
            ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="security-note">
            <ShieldCheck size={19} />
            <span>
              Dados protegidos
              <br />
              <small>Acesso por permissão</small>
            </span>
          </div>
          <button
            className="user-button"
            onClick={async () => {
              await api("/auth/logout", "POST", {});
              setUser(null);
            }}
          >
            <span className="avatar">
              {(user.name || user.email || "A")[0].toUpperCase()}
            </span>
            <span>
              <strong>{user.name || "Administrador"}</strong>
              <small>Sair da plataforma</small>
            </span>
            <LogOut size={17} />
          </button>
        </div>
      </aside>
      {menu && <div className="sidebar-shade" onClick={() => setMenu(false)} />}
      <div className="admin-body">
        <header className="admin-topbar">
          <div className="breadcrumb">
            <button
              className="mobile-only icon-button"
              onClick={() => setMenu(true)}
              aria-label="Abrir menu"
            >
              <Menu />
            </button>
            <span>Workspace</span>
            <ChevronRight size={14} />
            <strong>Meu Personal Crono</strong>
          </div>
          <div className="topbar-right">
            <span className={`connection ${online ? "" : "offline"}`}>
              {online ? <Wifi size={15} /> : <WifiOff size={15} />}
              <span>{online ? "Conexão disponível" : "Sem internet"}</span>
              <i />
            </span>
            <Link
              to="/"
              target="_blank"
              className="icon-button"
              aria-label="Abrir site público"
            >
              <ExternalLink size={18} />
            </Link>
            <span className="avatar small">{(user.name || "A")[0]}</span>
          </div>
        </header>
        <main className="admin-main">
          <Routes>
            <Route
              index
              element={
                <Dashboard user={user} events={list} refreshKey={revision} />
              }
            />
            <Route
              path="eventos"
              element={
                <EventsAdmin
                  events={list}
                  refresh={refresh}
                  canCreate={user.role === "super_admin"}
                />
              }
            />
            <Route
              path="atletas"
              element={<Athletes canEdit={user.role === "super_admin"} />}
            />
            <Route
              path="inscricoes"
              element={
                <ScopedPage
                  title="Inscrições e tags"
                  subtitle="Cada atleta no seu evento. Cada tag na pessoa certa."
                  events={list}
                  selected={selected}
                  onSelect={setSelected}
                >
                  <Registrations eventId={selected} />
                </ScopedPage>
              }
            />
            <Route
              path="cronometragem"
              element={
                <ScopedPage
                  title="Cronometragem"
                  subtitle="Acompanhe as leituras RFID e a operação da prova."
                  events={list}
                  selected={selected}
                  onSelect={setSelected}
                >
                  <Timing eventId={selected} />
                </ScopedPage>
              }
            />
            <Route
              path="resultados"
              element={
                <ScopedPage
                  title="Resultados"
                  subtitle="Revise, aprove e publique com controle em cada etapa."
                  events={list}
                  selected={selected}
                  onSelect={setSelected}
                >
                  <Results eventId={selected} />
                </ScopedPage>
              }
            />
            <Route
              path="offline"
              element={
                <ScopedPage
                  title="Operação offline"
                  subtitle="Prepare sua prova para funcionar mesmo sem internet."
                  events={list}
                  selected={selected}
                  onSelect={setSelected}
                >
                  <Offline eventId={selected} />
                </ScopedPage>
              }
            />
            <Route
              path="usuarios"
              element={
                user.role === "super_admin" ? (
                  <UsersAdmin events={list} />
                ) : (
                  <Navigate to="/admin" />
                )
              }
            />
            <Route
              path="backups"
              element={
                user.role === "super_admin" ? (
                  <Backups />
                ) : (
                  <Navigate to="/admin" />
                )
              }
            />
            <Route
              path="auditoria"
              element={
                user.role === "super_admin" ? (
                  <Audit />
                ) : (
                  <Navigate to="/admin" />
                )
              }
            />
            <Route path="ajuda" element={<Help />} />
            <Route path="*" element={<Navigate to="/admin" />} />
          </Routes>
          <div className="admin-footer">
            <span>Meu Personal Crono</span>
            <span>Precisão que acompanha seu ritmo.</span>
            <Link to="/privacidade">Privacidade</Link>
          </div>
        </main>
      </div>
    </div>
  );
}
function PageHead({
  title,
  subtitle,
  children,
  eyebrow,
}: {
  title: string;
  subtitle: string;
  children?: ReactNode;
  eyebrow?: string;
}) {
  return (
    <div className="page-head">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </div>
      {children}
    </div>
  );
}
function Dashboard({
  user,
  events,
  refreshKey,
}: {
  user: User;
  events: RecordData[];
  refreshKey: number;
}) {
  const { data: d, error } = useResource("/dashboard", refreshKey);
  const first = (user.name || "Organizador").split(" ")[0];
  return (
    <>
      <PageHead
        eyebrow="SEU CENTRO DE CONTROLE"
        title={`Olá, ${first}. Vamos dar a largada?`}
        subtitle="Uma visão completa dos seus eventos, atletas e resultados."
      >
        <Link className="button primary" to="/admin/eventos">
          <Plus size={18} /> Gerenciar eventos
        </Link>
      </PageHead>
      <Notice message={error} error />
      <div className="stats-grid">
        {[
          [CalendarDays, "Eventos cadastrados", d?.events, "eventos"],
          [Users, "Atletas na base", d?.athletes, "atletas"],
          [ClipboardCheck, "Inscrições", d?.registrations, "inscricoes"],
          [Radio, "Leituras RFID", d?.reads, "cronometragem"],
        ].map(([Icon, label, value, path]: any) => (
          <Link className="stat-card" key={label} to={`/admin/${path}`}>
            <div className="stat-top">
              <span className="stat-icon">
                <Icon size={20} />
              </span>
              <ArrowRight size={16} />
            </div>
            <strong>{value ?? "—"}</strong>
            <span>{label}</span>
            <small>
              Ver detalhes <ChevronRight size={12} />
            </small>
          </Link>
        ))}
      </div>
      <div className="dashboard-row">
        <section className="panel dashboard-events">
          <div className="panel-head">
            <div>
              <h2>Seus eventos</h2>
              <p className="muted">
                O próximo desafio começa com uma boa organização.
              </p>
            </div>
            <Link to="/admin/eventos" className="text-link">
              Ver todos <ArrowRight size={15} />
            </Link>
          </div>
          {events.length ? (
            <div className="mini-events">
              {events.slice(0, 3).map((e) => (
                <Link key={e.id} to="/admin/eventos">
                  <div className="calendar-block">
                    <strong>{e.date?.slice(8, 10) || "—"}</strong>
                    <span>
                      {e.date
                        ? new Date(
                            `${e.date.slice(0, 10)}T12:00:00`,
                          ).toLocaleDateString("pt-BR", { month: "short" })
                        : ""}
                    </span>
                  </div>
                  <div className="mini-event-name">
                    <h3>{e.name}</h3>
                    <span>
                      <MapPin size={13} />
                      {e.location}
                    </span>
                  </div>
                  <Badge status={e.status} />
                  <ChevronRight size={18} />
                </Link>
              ))}
            </div>
          ) : (
            <Empty
              title="Sua próxima corrida começa aqui"
              text="Cadastre um evento, configure as categorias e abra as inscrições."
              action={
                <Link to="/admin/eventos" className="button outline compact">
                  <Plus size={16} /> Criar primeiro evento
                </Link>
              }
            />
          )}
        </section>
        <section className="operation-card">
          <div className="operation-top">
            <span className="operation-icon">
              <Radio size={23} />
            </span>
            <span className="eyebrow">PRONTO PARA A PROVA</span>
          </div>
          <h2>
            Da largada
            <br />à última chegada.
          </h2>
          <p>
            Conecte o middleware RFID e acompanhe cada passagem em tempo real.
          </p>
          <Link to="/admin/cronometragem" className="button lime">
            Central de cronometragem <ArrowRight size={17} />
          </Link>
          <div className="operation-lines" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </div>
        </section>
      </div>
      <div className="dashboard-row secondary">
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>Fluxo da sua operação</h2>
              <p className="muted">
                Tudo no lugar, do cadastro à classificação.
              </p>
            </div>
            <Flag size={20} />
          </div>
          <div className="workflow">
            {[
              [
                CalendarDays,
                "Configure",
                "Evento e categorias",
                "/admin/eventos",
              ],
              [Users, "Inscreva", "Atletas e tags RFID", "/admin/inscricoes"],
              [
                Radio,
                "Cronometre",
                "Leituras e classificação",
                "/admin/cronometragem",
              ],
              [
                CheckCheck,
                "Publique",
                "Revisão e aprovação",
                "/admin/resultados",
              ],
            ].map(([Icon, title, text, to]: any, i) => (
              <Link to={to} key={title}>
                <span className="workflow-number">0{i + 1}</span>
                <Icon size={21} />
                <h3>{title}</h3>
                <p>{text}</p>
              </Link>
            ))}
          </div>
        </section>
        <section className="panel assurance">
          <ShieldCheck size={24} />
          <h3>Você no controle da publicação</h3>
          <p>
            Resultados de cronometragem passam por revisão e aprovação antes de
            aparecerem no site do evento.
          </p>
          <Link to="/admin/resultados" className="text-link">
            Revisar resultados <ArrowRight size={15} />
          </Link>
        </section>
      </div>
      <div className="offline-callout">
        <WifiOff size={23} />
        <div>
          <strong>A prova continua, mesmo sem internet.</strong>
          <p>
            Prepare o servidor local e baixe os dados do evento antes de ir para
            a largada.
          </p>
        </div>
        <Link to="/admin/offline" className="button outline compact">
          Preparar operação <ArrowRight size={16} />
        </Link>
      </div>
    </>
  );
}
function EventsAdmin({
  events,
  refresh,
  canCreate,
}: {
  events: RecordData[];
  refresh: () => void;
  canCreate: boolean;
}) {
  const [q, setQ] = useState("");
  const [modal, setModal] = useState<RecordData | null | false>(false);
  const [categories, setCategories] = useState(false);
  const [detail, setDetail] = useState<RecordData | null>(null);
  const [error, setError] = useState("");
  async function open(e: RecordData) {
    try {
      setDetail(await api(`/events/${e.id}`));
      setModal(e);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <>
      <PageHead
        title="Eventos"
        subtitle="Uma operação independente para cada linha de chegada."
      >
        {canCreate && (
          <button
            className="button primary"
            onClick={() => {
              setDetail(null);
              setModal(null);
            }}
          >
            <Plus size={18} /> Novo evento
          </button>
        )}
      </PageHead>
      <Notice message={error} error />
      <div className="list-toolbar">
        <SearchBox
          value={q}
          onChange={setQ}
          placeholder="Buscar por nome ou cidade"
        />
        <span className="muted">
          {events.length} evento{events.length !== 1 ? "s" : ""}
        </span>
      </div>
      {events.length ? (
        <div className="event-grid">
          {events
            .filter((e) =>
              `${e.name} ${e.location}`.toLowerCase().includes(q.toLowerCase()),
            )
            .map((e) => (
              <EventCard key={e.id} event={e} admin onEdit={() => open(e)} />
            ))}
        </div>
      ) : (
        <section className="panel">
          <Empty
            title="Vamos organizar sua primeira corrida?"
            text="Crie o evento e personalize a página, as categorias e as inscrições."
            action={
              canCreate ? (
                <button
                  className="button primary"
                  onClick={() => setModal(null)}
                >
                  <Plus size={17} /> Novo evento
                </button>
              ) : undefined
            }
          />
        </section>
      )}
      {modal !== false && (
        <Modal
          title={modal ? "Gerenciar evento" : "Novo evento"}
          onClose={() => setModal(false)}
        >
          {modal && (
            <div className="tabs">
              <button
                className={!categories ? "active" : ""}
                onClick={() => setCategories(false)}
              >
                Informações
              </button>
              <button
                className={categories ? "active" : ""}
                onClick={() => setCategories(true)}
              >
                Categorias
              </button>
            </div>
          )}
          {!categories || !modal ? (
            <EventForm
              event={modal || undefined}
              onSaved={() => {
                setModal(false);
                refresh();
              }}
            />
          ) : (
            <>
              <div className="category-list">
                {(detail?.categories || []).map((c: RecordData) => (
                  <div key={c.id}>
                    <strong>{c.name}</strong>
                    <Badge>
                      {c.sex === "ALL" ? "Todos" : c.sex} · {c.min_age}–
                      {c.max_age} anos
                    </Badge>
                  </div>
                ))}
              </div>
              <h3>Adicionar categoria</h3>
              <CategoryForm
                eventId={modal.id}
                onSaved={async () => {
                  setDetail(await api(`/events/${modal.id}`));
                  refresh();
                }}
              />
            </>
          )}
        </Modal>
      )}
    </>
  );
}
function Athletes({ canEdit }: { canEdit: boolean }) {
  const [tick, setTick] = useState(0);
  const { data, error, loading } = useResource("/athletes", tick);
  const [modal, setModal] = useState<RecordData | null | false>(false);
  const [q, setQ] = useState("");
  const rows = (Array.isArray(data) ? data : []).filter((r: RecordData) =>
    `${r.full_name} ${r.cpf} ${r.team}`.toLowerCase().includes(q.toLowerCase()),
  );
  return (
    <>
      <PageHead
        title="Atletas"
        subtitle="Uma base única, compartilhada entre os seus eventos."
      >
        {canEdit && (
          <button className="button primary" onClick={() => setModal(null)}>
            <Plus size={18} /> Novo atleta
          </button>
        )}
      </PageHead>
      <Notice message={error} error />
      <section className="panel">
        <div className="panel-head">
          <h2>
            Base de atletas <span className="count">{data?.length || 0}</span>
          </h2>
          <SearchBox
            value={q}
            onChange={setQ}
            placeholder="Nome, CPF ou equipe"
          />
        </div>
        {loading ? (
          <Loading />
        ) : rows.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Atleta</th>
                  <th>CPF</th>
                  <th>Equipe</th>
                  <th>Contato</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((a: RecordData) => (
                  <tr key={a.id}>
                    <td>
                      <strong>{a.full_name}</strong>
                      <small>
                        {a.birth_date ? dateBR(a.birth_date) : ""} · {a.sex}
                      </small>
                    </td>
                    <td className="mono">{a.cpf}</td>
                    <td>{a.team}</td>
                    <td>
                      {a.email}
                      <small>{a.whatsapp}</small>
                    </td>
                    {canEdit && (
                      <td>
                        <button
                          className="button outline compact"
                          onClick={() => setModal(a)}
                        >
                          Editar
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty text="Cadastre atletas aqui ou receba inscrições pela página de cada evento." />
        )}
      </section>
      {modal !== false && (
        <Modal
          title={modal ? "Editar atleta" : "Novo atleta"}
          onClose={() => setModal(false)}
        >
          <AthleteForm
            athlete={modal || undefined}
            onSaved={() => {
              setModal(false);
              setTick((t) => t + 1);
            }}
          />
        </Modal>
      )}
    </>
  );
}
function ScopedPage({
  title,
  subtitle,
  events,
  selected,
  onSelect,
  children,
}: {
  title: string;
  subtitle: string;
  events: RecordData[];
  selected: string;
  onSelect: (id: string) => void;
  children: ReactNode;
}) {
  return (
    <>
      <PageHead title={title} subtitle={subtitle}>
        <select
          className="event-select"
          value={selected}
          onChange={(e) => onSelect(e.target.value)}
          aria-label="Selecionar evento"
        >
          <option value="">Selecione um evento</option>
          {events.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
            </option>
          ))}
        </select>
      </PageHead>
      {selected ? (
        children
      ) : (
        <section className="panel">
          <Empty
            title="Selecione seu evento"
            text="Escolha um evento para começar. Se necessário, cadastre sua primeira corrida."
            action={
              <Link to="/admin/eventos" className="button outline">
                Gerenciar eventos
              </Link>
            }
          />
        </section>
      )}
    </>
  );
}
function Registrations({ eventId }: { eventId: string }) {
  const [tick, setTick] = useState(0);
  const reg = useResource(`/events/${eventId}/registrations`, tick);
  const cats = useResource(`/events/${eventId}/categories`, tick);
  const ath = useResource("/athletes");
  const [q, setQ] = useState("");
  const [modal, setModal] = useState<RecordData | null | false>(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [newAthlete, setNewAthlete] = useState(false);
  useEffect(() => {
    setModal(false);
    setError("");
  }, [eventId]);
  const rows = (Array.isArray(reg.data) ? reg.data : []).filter(
    (r: RecordData) =>
      `${r.athlete?.full_name} ${r.tag} ${r.bib}`
        .toLowerCase()
        .includes(q.toLowerCase()),
  );
  return (
    <>
      <Notice message={reg.error} error />
      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>
              Inscritos <span className="count">{reg.data?.length || 0}</span>
            </h2>
            <p className="muted">
              Gerencie categorias, números de peito e tags.
            </p>
          </div>
          <button
            className="button primary compact"
            onClick={() => setModal(null)}
          >
            <Plus size={16} /> Inscrever atleta
          </button>
        </div>
        <div className="table-toolbar">
          <SearchBox
            value={q}
            onChange={setQ}
            placeholder="Buscar atleta, tag ou número"
          />
        </div>
        {reg.loading ? (
          <Loading />
        ) : (
          <RegistrationsTable rows={rows} onEdit={setModal} />
        )}
      </section>
      {modal !== false && (
        <Modal
          title={modal ? "Vincular número e tag" : "Inscrever atleta"}
          onClose={() => setModal(false)}
        >
          <form
            className="form"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError("");
              const d = Object.fromEntries(new FormData(e.currentTarget));
              try {
                await api(
                  modal
                    ? `/events/${eventId}/registrations/${modal.id}`
                    : `/events/${eventId}/registrations`,
                  modal ? "PATCH" : "POST",
                  newAthlete && !modal
                    ? {
                        athlete: Object.fromEntries(
                          Object.entries(d).filter(
                            ([k]) => !["category_id", "tag", "bib"].includes(k),
                          ),
                        ),
                        category_id: d.category_id,
                        tag: d.tag || null,
                        bib: d.bib || null,
                      }
                    : { ...d, tag: d.tag || null, bib: d.bib || null },
                );
                setTick((t) => t + 1);
                setModal(false);
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Notice message={error} error />
            {!modal && (
              <div className="tabs">
                <button
                  type="button"
                  className={!newAthlete ? "active" : ""}
                  onClick={() => setNewAthlete(false)}
                >
                  Atleta da base
                </button>
                <button
                  type="button"
                  className={newAthlete ? "active" : ""}
                  onClick={() => setNewAthlete(true)}
                >
                  Cadastrar atleta
                </button>
              </div>
            )}
            {modal ? (
              <p>
                <strong>{modal.athlete?.full_name}</strong>
              </p>
            ) : newAthlete ? (
              <AthleteFields />
            ) : (
              <Field label="Atleta da base">
                <select name="athlete_id" required defaultValue="">
                  <option value="" disabled>
                    Selecione o atleta
                  </option>
                  {(ath.data || []).map((a: RecordData) => (
                    <option key={a.id} value={a.id}>
                      {a.full_name} · {a.cpf}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <Field label="Categoria">
              <select
                name="category_id"
                required
                defaultValue={modal?.category_id || ""}
              >
                <option value="" disabled>
                  Selecione
                </option>
                {(cats.data || []).map((c: RecordData) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
            <div className="form-grid">
              <Field label="Número de peito">
                <input name="bib" defaultValue={modal?.bib || ""} />
              </Field>
              <Field label="Tag RFID (EPC)">
                <input
                  name="tag"
                  defaultValue={modal?.tag || ""}
                  placeholder="Código da etiqueta"
                />
              </Field>
            </div>
            <button className="button primary" disabled={busy}>
              {busy ? "Salvando…" : "Salvar inscrição"}
            </button>
          </form>
        </Modal>
      )}
    </>
  );
}
function UsersAdmin({ events }: { events: RecordData[] }) {
  const [tick, setTick] = useState(0);
  const { data, error } = useResource("/users", tick);
  const [edit, setEdit] = useState<RecordData | null | false>(false);
  const [role, setRole] = useState("event_manager");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <>
      <PageHead
        title="Usuários e permissões"
        subtitle="Acesso seguro para quem organiza cada evento."
      >
        <button
          className="button primary"
          onClick={() => {
            setRole("event_manager");
            setEdit(null);
          }}
        >
          <Plus size={18} /> Novo usuário
        </button>
      </PageHead>
      <Notice message={error} error />
      <section className="panel">
        <div className="panel-head">
          <h2>Equipe da plataforma</h2>
          <Badge>Somente super admin</Badge>
        </div>
        {data?.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Usuário</th>
                  <th>Permissão</th>
                  <th>Eventos</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.map((u: RecordData) => (
                  <tr key={u.id}>
                    <td>
                      <strong>{u.name}</strong>
                      <small>{u.email}</small>
                    </td>
                    <td>
                      <Badge>{statusLabel[u.role]}</Badge>
                    </td>
                    <td>
                      {u.role === "super_admin"
                        ? "Todos os eventos"
                        : (u.event_ids || [])
                            .map(
                              (id: string) =>
                                events.find((e) => e.id === id)?.name || id,
                            )
                            .join(", ") || "Nenhum evento"}
                    </td>
                    <td>
                      <Badge status={u.active === false ? "draft" : "open"}>
                        {u.active === false ? "Inativo" : "Ativo"}
                      </Badge>
                    </td>
                    <td>
                      <button
                        className="button outline compact"
                        onClick={() => {
                          setRole(u.role);
                          setEdit(u);
                        }}
                      >
                        Editar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Loading />
        )}
      </section>
      {edit !== false && (
        <Modal
          title={edit ? "Editar usuário" : "Novo usuário"}
          onClose={() => setEdit(false)}
        >
          <form
            className="form"
            onSubmit={async (e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              const body: RecordData = {
                name: fd.get("name"),
                role,
                event_ids: fd.getAll("event_ids"),
                active: fd.get("active") === "true",
              };
              if (!edit) body.email = fd.get("email");
              if (fd.get("password")) body.password = fd.get("password");
              setBusy(true);
              setErr("");
              try {
                await api(
                  edit ? `/users/${edit.id}` : "/users",
                  edit ? "PATCH" : "POST",
                  body,
                );
                setEdit(false);
                setTick((t) => t + 1);
              } catch (e) {
                setErr((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Notice message={err} error />
            <Field label="Nome">
              <input name="name" required defaultValue={edit?.name} />
            </Field>
            <Field label="E-mail">
              <input
                name="email"
                type="email"
                required
                readOnly={!!edit}
                defaultValue={edit?.email}
              />
            </Field>
            <Field label={edit ? "Nova senha (opcional)" : "Senha inicial"}>
              <input
                type="password"
                name="password"
                minLength={12}
                required={!edit}
                autoComplete="new-password"
              />
            </Field>
            <div className="form-grid">
              <Field label="Nível de acesso">
                <select value={role} onChange={(e) => setRole(e.target.value)}>
                  <option value="event_manager">Gerente de evento</option>
                  <option value="super_admin">Super admin</option>
                </select>
              </Field>
              <Field label="Status">
                <select
                  name="active"
                  defaultValue={String(edit?.active ?? true)}
                >
                  <option value="true">Ativo</option>
                  <option value="false">Inativo</option>
                </select>
              </Field>
            </div>
            {role === "event_manager" && (
              <fieldset className="event-permissions">
                <legend>Eventos permitidos</legend>
                {events.map((e) => (
                  <label className="check-field" key={e.id}>
                    <input
                      type="checkbox"
                      name="event_ids"
                      value={e.id}
                      defaultChecked={edit?.event_ids?.includes(e.id)}
                    />
                    {e.name}
                  </label>
                ))}
                {!events.length && (
                  <p className="muted">
                    Cadastre um evento antes de atribuir o acesso.
                  </p>
                )}
              </fieldset>
            )}
            <button className="button primary" disabled={busy}>
              {busy ? "Salvando…" : "Salvar usuário"}
            </button>
          </form>
        </Modal>
      )}
    </>
  );
}
function Backups() {
  const [tick, setTick] = useState(0);
  const files = useResource("/backups", tick);
  const status = useResource("/backups/status", tick);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <>
      <PageHead
        title="Backups e recuperação"
        subtitle="Cópias criptografadas para proteger o histórico da operação."
      >
        <button
          className="button primary"
          disabled={busy || !status.data?.configured}
          onClick={async () => {
            setBusy(true);
            setError("");
            try {
              await api("/backups", "POST", {});
              setMessage("Backup criado e criptografado com sucesso.");
              setTick((t) => t + 1);
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Download size={17} />
          {busy ? "Criando backup…" : "Criar backup agora"}
        </button>
      </PageHead>
      <Notice
        message={
          error || files.error || status.error || status.data?.last_error
        }
        error
      />
      <Notice message={message} />
      <div className="backup-summary">
        <section className="panel">
          <ShieldCheck size={25} />
          <h3>
            {status.data?.configured
              ? "Proteção configurada"
              : "Configure a chave de backup"}
          </h3>
          <p>
            {status.data?.configured
              ? `Cópias automáticas a cada ${status.data.interval_hours} horas. Retenção de ${status.data.retention_days} dias.`
              : "Defina BACKUP_ENCRYPTION_KEY no servidor e siga o manual de recuperação para ativar as cópias criptografadas."}
          </p>
        </section>
        <section className="panel">
          <Clock3 size={25} />
          <h3>Último backup concluído</h3>
          <p>
            {status.data?.last_success_at
              ? new Date(status.data.last_success_at).toLocaleString("pt-BR")
              : "Nenhum backup concluído nesta execução."}
          </p>
        </section>
        <section className="panel">
          <FileText size={25} />
          <h3>Plano de recuperação</h3>
          <p>
            Baixe uma cópia para armazenamento externo e mantenha a chave
            separada dos arquivos.
          </p>
          <a
            className="text-link"
            href="/docs/BACKUP_E_RECUPERACAO.md"
            target="_blank"
          >
            Consultar procedimento <ArrowRight size={14} />
          </a>
        </section>
      </div>
      <section className="panel">
        <div className="panel-head">
          <h2>
            Cópias disponíveis{" "}
            <span className="count">{files.data?.length || 0}</span>
          </h2>
          <button
            className="icon-button"
            aria-label="Atualizar backups"
            onClick={() => setTick((t) => t + 1)}
          >
            <RefreshCw size={18} />
          </button>
        </div>
        {files.loading ? (
          <Loading />
        ) : files.data?.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Arquivo</th>
                  <th>Criado em</th>
                  <th>Tamanho</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {files.data.map((f: RecordData) => (
                  <tr key={f.name}>
                    <td>
                      <strong>{f.name}</strong>
                    </td>
                    <td>{new Date(f.created_at).toLocaleString("pt-BR")}</td>
                    <td>{(f.size_bytes / 1024).toFixed(1)} KB</td>
                    <td>
                      <a
                        className="button outline compact"
                        href={`/api/backups/${encodeURIComponent(f.name)}`}
                        download
                      >
                        <Download size={14} /> Baixar
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            title="Nenhuma cópia disponível"
            text="Crie o primeiro backup e valide o procedimento de restauração antes da prova."
          />
        )}
      </section>
      <div className="soft-note">
        <ShieldCheck size={21} />
        <p>
          Backups no mesmo servidor protegem contra falhas operacionais, mas
          precisam de uma cópia externa para recuperação após perda do servidor.
          O procedimento de restauração está no manual.
        </p>
      </div>
    </>
  );
}
function Audit() {
  const { data, error, loading } = useResource("/audit");
  return (
    <>
      <PageHead
        title="Auditoria"
        subtitle="Rastreabilidade para as decisões e alterações da operação."
      />
      <Notice message={error} error />
      <section className="panel">
        <div className="panel-head">
          <h2>Histórico de atividade</h2>
          <ShieldCheck size={20} />
        </div>
        {loading ? (
          <Loading />
        ) : data?.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Ação</th>
                  <th>Usuário</th>
                  <th>Evento</th>
                  <th>Detalhes</th>
                </tr>
              </thead>
              <tbody>
                {data.map((r: RecordData) => (
                  <tr key={r.id}>
                    <td>
                      {new Date(r.created_at || r.timestamp).toLocaleString(
                        "pt-BR",
                      )}
                    </td>
                    <td>
                      <strong>{r.action}</strong>
                    </td>
                    <td>{r.user_email || r.user_id || "Sistema"}</td>
                    <td>{r.event_id || "—"}</td>
                    <td className="audit-detail">
                      {typeof r.detail === "string"
                        ? r.detail
                        : JSON.stringify(r.detail || {})}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty text="As ações administrativas aparecerão neste histórico." />
        )}
      </section>
    </>
  );
}
function Help() {
  return (
    <>
      <PageHead
        title="Central de ajuda"
        subtitle="Do primeiro cadastro à publicação dos resultados."
      />
      <section className="help-hero">
        <div>
          <span className="eyebrow">GUIA DO SUPER ADMIN</span>
          <h2>
            Uma operação segura começa
            <br />
            com uma equipe preparada.
          </h2>
          <p>
            Consulte o manual completo para configurar eventos, conectar o RFID,
            trabalhar offline e cuidar dos backups.
          </p>
          <a
            href="/docs/SUPER_ADMIN.md"
            target="_blank"
            className="button lime"
          >
            <FileText size={18} /> Abrir documentação completa
          </a>
        </div>
        <HelpCircle size={125} />
      </section>
      <div className="help-grid">
        {[
          [
            "01",
            "Configure seu evento",
            "Cadastre nome, data, local, distância e horário da largada. Em Gerenciar evento → Categorias, defina o sexo e os intervalos de idade.",
          ],
          [
            "02",
            "Abra as inscrições",
            "Ative as inscrições no evento e compartilhe a página pública. O CPF identifica o atleta na base compartilhada; cada evento tem sua própria inscrição.",
          ],
          [
            "03",
            "Vincule as tags",
            "Em Inscrições e tags, atribua o número de peito e o EPC da etiqueta RFID. Confira a leitura de cada etiqueta antes da largada.",
          ],
          [
            "04",
            "Conecte o middleware",
            "Na Cronometragem, informe o endereço, token, consumidor e dispositivo. Salve, consulte e inicie a captura. Teste o relógio e a rede dos equipamentos.",
          ],
          [
            "05",
            "Revise e publique",
            "Confira a classificação e corrija exceções com justificativa. Aprove a revisão e depois publique a versão aprovada na página do evento.",
          ],
          [
            "06",
            "Prepare o plano offline",
            "Instale o servidor local, importe o pacote do evento e teste tudo sem internet. Ao reconectar, exporte os dados locais e sincronize na nuvem.",
          ],
        ].map(([n, title, text]) => (
          <section key={n} className="panel">
            <span className="step-circle">{n}</span>
            <h3>{title}</h3>
            <p>{text}</p>
          </section>
        ))}
      </div>
      <div className="soft-note">
        <ShieldCheck size={22} />
        <p>
          Faça backup antes e depois de cada prova. Guarde uma cópia protegida
          fora do servidor e teste a restauração periodicamente. Senhas e tokens
          devem ficar somente nas configurações seguras.
        </p>
      </div>
    </>
  );
}
