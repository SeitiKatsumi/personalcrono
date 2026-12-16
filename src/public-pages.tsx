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
import { RegistrationsTable, ResultsTable } from "./tables";
export function Brand({ light = false }: { light?: boolean }) {
  return (
    <Link className="brand" to="/" aria-label="Meu Personal Crono, início">
      <img
        src={light ? "/logo-light.webp" : "/logo-dark.webp"}
        alt="Meu Personal Crono"
        width="218"
        height="75"
      />
    </Link>
  );
}
export function Footer() {
  return (
    <footer>
      <Brand />
      <p>Precisão em cada chegada.</p>
      <nav>
        <Link to="/privacidade">Privacidade</Link>
        <Link to="/termos">Termos de uso</Link>
        <Link to="/contato">Contato</Link>
        <Link to="/login">Área do organizador</Link>
      </nav>
      <small>© {new Date().getFullYear()} Meu Personal Crono</small>
    </footer>
  );
}
export function PublicHeader() {
  return (
    <header className="public-header">
      <Brand />
      <nav>
        <Link to="/">Eventos</Link>
        <Link className="button outline compact" to="/login">
          Área do organizador <ArrowRight size={16} />
        </Link>
      </nav>
    </header>
  );
}
export function PublicHome() {
  const { data, error, loading } = useResource("/public/events");
  const [q, setQ] = useState("");
  const events = (Array.isArray(data) ? data : []).filter((e: RecordData) =>
    `${e.name} ${e.location}`.toLowerCase().includes(q.toLowerCase()),
  );
  return (
    <>
      <PublicHeader />
      <main className="public-main">
        <section className="public-hero">
          <div className="eyebrow">
            <span className="dot" /> SUA PRÓXIMA LINHA DE CHEGADA
          </div>
          <h1>
            Cada passo conta.
            <br />
            <span>O próximo é seu.</span>
          </h1>
          <p>
            Encontre seu evento, garanta sua inscrição e acompanhe os resultados
            oficiais em um só lugar.
          </p>
          <a href="#eventos" className="button lime">
            Explorar eventos <ArrowRight size={18} />
          </a>
          <div className="track-art" aria-hidden="true">
            <div />
            <div />
            <div />
            <Timer size={100} />
            <span>MEU PERSONAL CRONO</span>
          </div>
          <div className="hero-foot">
            <span>
              <Radio size={16} /> Cronometragem RFID
            </span>
            <span>
              <ShieldCheck size={16} /> Resultados verificados
            </span>
          </div>
        </section>
        <section id="eventos" className="public-events">
          <div className="section-head">
            <div>
              <div className="eyebrow">ENCONTRE SEU DESAFIO</div>
              <h2>Próximos eventos</h2>
            </div>
            <SearchBox
              value={q}
              onChange={setQ}
              placeholder="Buscar evento ou cidade"
            />
          </div>
          <Notice message={error} error />
          {loading ? (
            <Loading />
          ) : events.length ? (
            <div className="event-grid">
              {events.map((e: RecordData) => (
                <EventCard key={e.id} event={e} />
              ))}
            </div>
          ) : (
            <Empty
              title={
                q ? "Nenhum evento encontrado" : "Novos desafios estão chegando"
              }
              text={
                q
                  ? "Tente buscar por outro nome ou cidade."
                  : "Os eventos estarão disponíveis aqui assim que forem abertos pela organização."
              }
            />
          )}
        </section>
        <section className="public-values">
          <div>
            <Radio />
            <h3>Do chip à classificação</h3>
            <p>Leituras RFID conectadas à organização da prova.</p>
          </div>
          <div>
            <Users />
            <h3>Seu lugar na corrida</h3>
            <p>Inscrição por evento, categoria e equipe.</p>
          </div>
          <div>
            <Trophy />
            <h3>Resultados oficiais</h3>
            <p>Classificações publicadas após revisão da organização.</p>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
export function EventCard({
  event: e,
  admin = false,
  onEdit,
}: {
  event: RecordData;
  admin?: boolean;
  onEdit?: () => void;
}) {
  return (
    <article className="event-card">
      <div
        className={`event-card-banner ${e.hero_url ? "has-image" : ""}`}
        style={
          e.hero_url ? { backgroundImage: `url(${e.hero_url})` } : undefined
        }
      >
        <span className="distance">
          {e.distance_km || "—"} <small>KM</small>
        </span>
        <Flag size={52} className="event-flag" />
        <Badge status={e.status} />
      </div>
      <div className="event-card-body">
        <span className="card-date">
          <CalendarDays size={15} />
          {dateBR(e.date)}
        </span>
        <h3>{e.name}</h3>
        <p className="location">
          <MapPin size={15} />
          {e.location}
        </p>
        <div className="event-card-foot">
          {admin ? (
            <>
              <Link
                to={`/eventos/${e.slug}`}
                target="_blank"
                className="text-link"
              >
                Ver página <ExternalLink size={14} />
              </Link>
              <button onClick={onEdit} className="button outline compact">
                Gerenciar <ArrowRight size={15} />
              </button>
            </>
          ) : (
            <>
              <Badge status={e.registration_open ? "open" : "draft"}>
                {e.registration_open
                  ? "Inscrições abertas"
                  : "Consulte o evento"}
              </Badge>
              <Link
                to={`/eventos/${e.slug}`}
                className="round-button"
                aria-label={`Ver ${e.name}`}
              >
                <ArrowRight size={20} />
              </Link>
            </>
          )}
        </div>
      </div>
    </article>
  );
}
export function EventPublic() {
  const { slug } = useParams();
  const [tab, setTab] = useState("inscricao");
  const [tick, setTick] = useState(0);
  const {
    data: event,
    error,
    loading,
  } = useResource(`/public/events/${slug}`, tick);
  const entries = useResource(
    event ? `/public/events/${slug}/registrations` : null,
    tick,
  );
  const results = useResource(
    event ? `/public/events/${slug}/results` : null,
    tick,
  );
  const [message, setMessage] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [busy, setBusy] = useState(false);
  const rows = Array.isArray(results.data)
    ? results.data
    : results.data?.rows || [];
  const [search, setSearch] = useState("");
  const [publicCategory, setPublicCategory] = useState("");
  const [publicSex, setPublicSex] = useState("");
  return (
    <>
      <PublicHeader />
      <main className="public-main">
        <Link to="/" className="back-link">
          ← Todos os eventos
        </Link>
        {loading && !event ? (
          <Loading />
        ) : error ? (
          <Notice message={error} error />
        ) : (
          event && (
            <>
              <section
                className={`event-hero ${event.hero_url ? "custom-banner" : ""}`}
                style={
                  event.hero_url
                    ? { backgroundImage: `url(${event.hero_url})` }
                    : undefined
                }
              >
                <div>
                  <Badge status={event.status} />
                  <h1>{event.name}</h1>
                  <div className="event-meta">
                    <span>
                      <CalendarDays size={18} />
                      {dateBR(event.date)}
                    </span>
                    <span>
                      <MapPin size={18} />
                      {event.location}
                    </span>
                    <span>
                      <Flag size={18} />
                      {event.distance_km} km
                    </span>
                  </div>
                </div>
                <div className="event-distance">
                  {event.distance_km}
                  <span>QUILÔMETROS</span>
                </div>
              </section>
              <div className="tabs public-tabs">
                {[
                  ["inscricao", "Inscrição"],
                  ["inscritos", "Lista de inscritos"],
                  ["resultados", "Resultados"],
                ].map(([v, l]) => (
                  <button
                    key={v}
                    className={tab === v ? "active" : ""}
                    onClick={() => setTab(v)}
                  >
                    {l}
                  </button>
                ))}
              </div>
              {tab === "inscricao" ? (
                <div className="registration-layout">
                  <section className="panel">
                    <div className="panel-head">
                      <div>
                        <div className="eyebrow">FAÇA PARTE</div>
                        <h2>Sua próxima conquista começa aqui</h2>
                      </div>
                    </div>
                    <Notice message={message} />
                    <Notice message={submitError} error />
                    {event.registration_open ? (
                      <form
                        className="form"
                        onSubmit={async (e) => {
                          e.preventDefault();
                          const form = e.currentTarget;
                          const d = Object.fromEntries(new FormData(form));
                          const { category_id, consent, ...athlete } = d;
                          setBusy(true);
                          setSubmitError("");
                          try {
                            await api(
                              `/public/events/${slug}/registrations`,
                              "POST",
                              {
                                athlete,
                                category_id,
                                consent: consent === "on",
                              },
                            );
                            setMessage(
                              "Inscrição recebida! Seu cadastro foi registrado neste evento.",
                            );
                            form.reset();
                            setTick((t) => t + 1);
                          } catch (e) {
                            setSubmitError((e as Error).message);
                          } finally {
                            setBusy(false);
                          }
                        }}
                      >
                        <AthleteFields />
                        <Field label="Categoria do evento">
                          <select name="category_id" required defaultValue="">
                            <option value="" disabled>
                              Selecione sua categoria
                            </option>
                            {(event.categories || []).map((c: RecordData) => (
                              <option key={c.id} value={c.id}>
                                {c.name} · {c.min_age}–{c.max_age} anos
                              </option>
                            ))}
                          </select>
                        </Field>
                        <label className="check-field">
                          <input name="consent" type="checkbox" required />
                          <span>
                            Li a{" "}
                            <Link to="/privacidade" target="_blank">
                              Política de Privacidade
                            </Link>{" "}
                            e os{" "}
                            <Link to="/termos" target="_blank">
                              Termos de Uso
                            </Link>{" "}
                            e concordo com o tratamento dos dados para
                            participar deste evento.
                          </span>
                        </label>
                        <button
                          className="button primary"
                          disabled={busy || !event.categories?.length}
                        >
                          {busy ? "Enviando…" : "Confirmar inscrição"}
                          <ArrowRight size={18} />
                        </button>
                        {!event.categories?.length && (
                          <p className="muted">
                            A organização ainda está definindo as categorias.
                          </p>
                        )}
                      </form>
                    ) : (
                      <Empty
                        title="Inscrições encerradas ou ainda não abertas"
                        text="Acompanhe esta página para novidades da organização."
                      />
                    )}
                  </section>
                  <aside>
                    <section className="panel event-info">
                      <h3>Sobre o evento</h3>
                      <p>{event.description}</p>
                      <div>
                        <Timer size={20} />
                        <span>
                          Largada
                          <strong>
                            {event.start_time
                              ? new Date(event.start_time).toLocaleTimeString(
                                  "pt-BR",
                                  { hour: "2-digit", minute: "2-digit" },
                                )
                              : "A definir"}
                          </strong>
                        </span>
                      </div>
                      <div>
                        <ShieldCheck size={20} />
                        <span>
                          Classificação<strong>Por categoria e sexo</strong>
                        </span>
                      </div>
                      <div>
                        <Radio size={20} />
                        <span>
                          Cronometragem
                          <strong>Identificação por tag RFID</strong>
                        </span>
                      </div>
                      {(event.organizer_name ||
                        event.contact_email ||
                        event.contact_whatsapp ||
                        event.regulation_url) && (
                        <div className="event-contact">
                          <span>
                            Organização
                            <strong>
                              {event.organizer_name || "Equipe do evento"}
                            </strong>
                            {event.contact_email && (
                              <a href={`mailto:${event.contact_email}`}>
                                Enviar e-mail
                              </a>
                            )}
                            {event.contact_whatsapp && (
                              <a
                                href={`https://wa.me/${String(
                                  event.contact_whatsapp,
                                )
                                  .replace(/\D/g, "")
                                  .replace(/^(?!55)(\d{10,11})$/, "55$1")}`}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                WhatsApp da organização
                              </a>
                            )}
                            {event.regulation_url?.startsWith("https://") && (
                              <a
                                href={event.regulation_url}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                Consultar regulamento ↗
                              </a>
                            )}
                          </span>
                        </div>
                      )}
                    </section>
                    <div className="soft-note">
                      <ShieldCheck size={18} />
                      <p>
                        CPF e contatos são utilizados pela organização e não
                        aparecem na lista pública de inscritos.
                      </p>
                    </div>
                  </aside>
                </div>
              ) : (
                <section className="panel">
                  <div className="panel-head">
                    <div>
                      <h2>
                        {tab === "inscritos"
                          ? "Quem vai correr"
                          : "Classificação oficial"}
                      </h2>
                      <p className="muted">
                        {tab === "inscritos"
                          ? "Lista de participantes do evento."
                          : "Somente resultados revisados e publicados pela organização."}
                      </p>
                    </div>
                    <SearchBox
                      value={search}
                      onChange={setSearch}
                      placeholder="Buscar atleta ou equipe"
                    />
                  </div>
                  {tab === "inscritos" ? (
                    <RegistrationsTable
                      rows={(Array.isArray(entries.data)
                        ? entries.data
                        : []
                      ).filter((r: RecordData) =>
                        `${r.full_name || r.athlete?.full_name} ${r.team || r.athlete?.team}`
                          .toLowerCase()
                          .includes(search.toLowerCase()),
                      )}
                      publicView
                    />
                  ) : (
                    <>
                      <Notice message={results.error} error />
                      <div className="table-toolbar">
                        <select
                          aria-label="Filtrar categoria"
                          value={publicCategory}
                          onChange={(e) => setPublicCategory(e.target.value)}
                        >
                          <option value="">Todas as categorias</option>
                          {[
                            ...new Set(
                              rows
                                .map((r: RecordData) => r.category)
                                .filter(Boolean),
                            ),
                          ].map((c) => (
                            <option key={String(c)} value={String(c)}>
                              {String(c)}
                            </option>
                          ))}
                        </select>
                        <select
                          aria-label="Filtrar sexo"
                          value={publicSex}
                          onChange={(e) => setPublicSex(e.target.value)}
                        >
                          <option value="">Todos os sexos</option>
                          <option value="F">Feminino</option>
                          <option value="M">Masculino</option>
                          <option value="X">Outro</option>
                        </select>
                      </div>
                      {rows.length ? (
                        <ResultsTable
                          rows={rows.filter(
                            (r: RecordData) =>
                              (!publicCategory ||
                                r.category === publicCategory) &&
                              (!publicSex || r.sex === publicSex) &&
                              `${r.full_name} ${r.team}`
                                .toLowerCase()
                                .includes(search.toLowerCase()),
                          )}
                        />
                      ) : (
                        <Empty
                          title="A chegada ainda está por vir"
                          text="Os resultados oficiais aparecerão aqui após a validação e publicação pela organização."
                        />
                      )}
                    </>
                  )}
                </section>
              )}
            </>
          )
        )}
      </main>
      <Footer />
    </>
  );
}

export function Login() {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  useEffect(() => {
    api("/auth/me")
      .then(() => setDone(true))
      .catch(() => {});
  }, []);
  if (done) return <Navigate to="/admin" replace />;
  return (
    <div className="login-page">
      <section className="login-story">
        <Brand light />
        <div>
          <div className="eyebrow">MEU PERSONAL CRONO</div>
          <h1>
            Cada segundo.
            <br />
            Cada conquista.
          </h1>
          <p>
            O controle da sua prova, da primeira inscrição à última linha de
            chegada.
          </p>
          <div className="login-benefits">
            <span>
              <Radio size={20} /> Cronometragem conectada
            </span>
            <span>
              <Users size={20} /> Eventos e atletas em sintonia
            </span>
            <span>
              <ShieldCheck size={20} /> Resultados com aprovação
            </span>
          </div>
        </div>
        <small>Precisão que acompanha seu ritmo.</small>
      </section>
      <main className="login-main">
        <Link className="back-link" to="/">
          ← Voltar aos eventos
        </Link>
        <div className="login-form-wrap">
          <span className="login-icon">
            <Timer size={28} />
          </span>
          <div className="eyebrow">ÁREA DO ORGANIZADOR</div>
          <h2>Bom ter você de volta.</h2>
          <p className="muted">Acesse a central de operações do seu evento.</p>
          <form
            className="form"
            onSubmit={async (e) => {
              e.preventDefault();
              const d = Object.fromEntries(new FormData(e.currentTarget));
              setBusy(true);
              setError("");
              try {
                await api("/auth/login", "POST", d);
                setDone(true);
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Notice message={error} error />
            <Field label="E-mail">
              <input
                type="email"
                name="email"
                autoComplete="username"
                required
                placeholder="voce@empresa.com.br"
              />
            </Field>
            <Field label="Senha">
              <input
                type="password"
                name="password"
                autoComplete="current-password"
                required
                placeholder="Sua senha de acesso"
              />
            </Field>
            <button className="button primary full" disabled={busy}>
              {busy ? "Acessando…" : "Entrar na plataforma"}
              <ArrowRight size={18} />
            </button>
          </form>
          <div className="login-help">
            <ShieldCheck size={16} />
            <span>
              Acesso restrito à equipe autorizada. Para recuperar seu acesso,
              procure o super admin.
            </span>
          </div>
        </div>
        <div className="login-footer">
          <Link to="/privacidade">Privacidade</Link>
          <Link to="/termos">Termos de uso</Link>
        </div>
      </main>
    </div>
  );
}
export function Legal({ page }: { page: string }) {
  const content: Record<
    string,
    { title: string; sections: [string, string][] }
  > = {
    privacidade: {
      title: "Política de Privacidade",
      sections: [
        [
          "1. Sobre o tratamento dos dados",
          "O Meu Personal Crono é uma plataforma de inscrições e cronometragem de eventos. A organização de cada evento define a finalidade da coleta e é responsável pelo atendimento aos titulares. Esta política descreve o tratamento realizado na plataforma.",
        ],
        [
          "2. Dados necessários",
          "Coletamos nome completo, CPF, data de nascimento, sexo, e-mail, WhatsApp, equipe, categoria e informações da inscrição. Para a cronometragem, registramos tag RFID, número de peito, horário de passagem, tempos e classificação. A área administrativa registra acessos e alterações para segurança e auditoria.",
        ],
        [
          "3. Finalidades e bases legais",
          "Os dados são utilizados para identificar participantes, organizar inscrições, calcular categorias e resultados, comunicar orientações operacionais e prevenir fraudes. O tratamento pode decorrer da execução da inscrição, do cumprimento de obrigações legais e do interesse legítimo de segurança, conforme o caso. Autorizações adicionais devem ser solicitadas para finalidades como marketing e uso de imagem.",
        ],
        [
          "4. Divulgação e compartilhamento",
          "Listas públicas exibem apenas os dados esportivos necessários, como nome, equipe, categoria e número. Resultados publicados podem incluir classificação, sexo e tempos. CPF, e-mail e WhatsApp não são divulgados nas páginas públicas. Gerentes acessam apenas os eventos autorizados. Fornecedores de infraestrutura podem processar os dados sob instrução da organização.",
        ],
        [
          "5. Armazenamento e segurança",
          "A plataforma utiliza controle de acesso, senhas protegidas, registro de auditoria e separação de resultados internos e publicados. A organização deve definir e aplicar prazos de retenção compatíveis com as obrigações do evento, manter backups protegidos e remover dados quando não forem mais necessários.",
        ],
        [
          "6. Direitos dos participantes",
          "Você pode solicitar confirmação do tratamento, acesso, correção, informações sobre compartilhamento e, nas hipóteses legais, anonimização, bloqueio, exclusão ou revogação do consentimento. Solicitações devem ser dirigidas à organização responsável pelo evento, identificando a inscrição.",
        ],
        [
          "7. Menores de idade",
          "A inscrição de crianças e adolescentes deve respeitar o regulamento da prova, as restrições de idade e a autorização do responsável legal quando exigida. A organização deve verificar a documentação necessária antes da participação.",
        ],
        [
          "8. Cookies e atualização",
          "Utilizamos um cookie de sessão necessário para autenticação da equipe administrativa. O aplicativo pode armazenar arquivos públicos da interface para funcionamento básico sem internet. Não utilizamos cookies de publicidade nesta versão. Esta política pode ser atualizada para refletir mudanças na operação. Atualização: 16 de dezembro de 2026.",
        ],
      ],
    },
    termos: {
      title: "Termos de Uso",
      sections: [
        [
          "1. Uso da plataforma",
          "Ao realizar a inscrição, o participante declara fornecer dados corretos e verificar o regulamento específico, as condições, a distância, a idade mínima e as orientações divulgadas pela organização do evento.",
        ],
        [
          "2. Inscrição e participação",
          "O registro no sistema é específico por evento. Aprovações, pagamentos quando aplicáveis, entrega de kits, autorizações e condições de participação são definidos pela organização. A plataforma não presume pagamento ou aptidão física a partir do cadastro.",
        ],
        [
          "3. Identificação e cronometragem",
          "O participante deve conferir seus dados, número de peito, categoria e tag e seguir as instruções de posicionamento e utilização do equipamento. A troca de tag deve ser comunicada à organização para atualização do vínculo.",
        ],
        [
          "4. Resultados",
          "As leituras são processadas internamente e os resultados públicos dependem de revisão, aprovação e publicação pela organização. Correções, recursos e desclassificações seguem o regulamento da prova e podem gerar nova versão da classificação.",
        ],
        [
          "5. Responsabilidades",
          "A organização responde pelo evento, pelo regulamento, pelas condições da prova e pelo atendimento aos participantes. Atletas devem observar sua condição de saúde e as orientações de segurança. O uso da plataforma não substitui atendimento médico nem os controles presenciais do evento.",
        ],
        [
          "6. Acesso e disponibilidade",
          "O acesso administrativo é individual e deve ser mantido em sigilo. A operação sem internet exige instalação local e preparação prévia. O site público e a sincronização dependem de conectividade.",
        ],
        [
          "7. Privacidade e atendimento",
          "O tratamento dos dados é descrito na Política de Privacidade. Dúvidas sobre inscrição, alteração cadastral ou classificação devem ser enviadas à organização do evento. Atualização: 16 de dezembro de 2026.",
        ],
      ],
    },
    contato: {
      title: "Contato e atendimento",
      sections: [
        [
          "Atendimento ao atleta",
          "Para dúvidas sobre inscrição, regulamento, entrega de kit, alteração de dados ou resultados, entre em contato com a organização indicada nas informações do seu evento. Informe o nome do evento e seu nome completo; não publique seu CPF ou dados de contato em comentários públicos.",
        ],
        [
          "Solicitações de privacidade",
          "Envie à organização responsável pelo evento a sua solicitação de acesso, correção ou exclusão de dados. A organização poderá solicitar informações estritamente necessárias para confirmar sua identidade e proteger seus dados.",
        ],
        [
          "Suporte à operação",
          "Gerentes de eventos devem procurar o super admin da sua equipe. O manual de operação está disponível na Central de ajuda da área administrativa.",
        ],
      ],
    },
  };
  const c = content[page];
  return (
    <>
      <PublicHeader />
      <main className="legal-page">
        <Link className="back-link" to="/">
          ← Voltar aos eventos
        </Link>
        <div className="eyebrow">TRANSPARÊNCIA E CONFIANÇA</div>
        <h1>{c.title}</h1>
        {c.sections.map(([title, text]) => (
          <section key={title}>
            <h2>{title}</h2>
            <p>{text}</p>
          </section>
        ))}
      </main>
      <Footer />
    </>
  );
}
