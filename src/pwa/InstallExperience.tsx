import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Link, useLocation } from "react-router-dom";
import {
  ArrowRight,
  Check,
  Copy,
  Download,
  ExternalLink,
  Monitor,
  MoreHorizontal,
  PlusSquare,
  Share,
  ShieldCheck,
  Smartphone,
  Timer,
  X,
} from "lucide-react";
import { Footer, PublicHeader } from "../public-pages";
import {
  installController,
  shouldShowInstallInvitation,
  type InstallPlatform,
} from "./install-state";
import "./install.css";

export function useInstallState() {
  return useSyncExternalStore(
    installController.subscribe,
    installController.getSnapshot,
  );
}

function Feedback() {
  const { feedback } = useInstallState();
  if (!feedback) return null;
  const text =
    feedback === "accepted"
      ? "Instalação solicitada. Conclua a confirmação do navegador e abra o ícone Meu Personal Crono."
      : feedback === "dismissed"
        ? "Tudo bem. Você pode instalar mais tarde por esta página ou pelo menu do navegador."
        : "O navegador não concluiu o convite. Use as instruções abaixo ou tente novamente quando o botão de instalação estiver disponível.";
  return (
    <p className="pwa-feedback" role="status">
      {text}
    </p>
  );
}

function InstallAction({
  onGuide,
  compact = false,
}: {
  onGuide: () => void;
  compact?: boolean;
}) {
  const state = useInstallState();
  return (
    <button
      className={`button ${compact ? "compact lime" : "primary"} pwa-install-action`}
      disabled={state.pending}
      onClick={async () => {
        if (!state.canPrompt) {
          onGuide();
          return;
        }
        const outcome = await installController.requestInstall();
        if (outcome === "error" || outcome === "unavailable") onGuide();
      }}
    >
      <Download size={compact ? 15 : 18} />
      {state.pending
        ? "Aguardando confirmação…"
        : state.canPrompt
          ? "Instalar app"
          : state.environment.platform === "ios"
            ? "Como instalar"
            : "Ver instalação"}
    </button>
  );
}

function CopyAddress() {
  const [copied, setCopied] = useState(false);
  const [fallback, setFallback] = useState(false);
  const address = `${window.location.origin}/instalar`;
  return (
    <div className="pwa-copy-address">
      <button
        className="button outline compact"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(address);
            setCopied(true);
          } catch {
            setFallback(true);
          }
        }}
      >
        {copied ? <Check size={15} /> : <Copy size={15} />}{" "}
        {copied ? "Endereço copiado" : "Copiar endereço"}
      </button>
      <span role="status" className="pwa-copy-status">
        {copied ? "Cole o endereço no navegador do aparelho." : ""}
      </span>
      {fallback && (
        <label className="field">
          <span>Copie e abra no navegador</span>
          <input
            readOnly
            value={address}
            onFocus={(e) => e.currentTarget.select()}
            aria-label="Endereço de instalação"
          />
        </label>
      )}
    </div>
  );
}

function InstallSteps({ platform }: { platform: InstallPlatform }) {
  if (platform === "ios")
    return (
      <ol className="pwa-steps">
        <li>
          <span>
            <Share size={20} />
          </span>
          <div>
            <strong>Abra no Safari e toque em Compartilhar</strong>
            <p>
              O botão pode estar na barra do navegador ou dentro do menu da
              página.
            </p>
          </div>
        </li>
        <li>
          <span>
            <PlusSquare size={20} />
          </span>
          <div>
            <strong>Escolha Adicionar à Tela de Início</strong>
            <p>Role as opções do compartilhamento até encontrar essa ação.</p>
          </div>
        </li>
        <li>
          <span>
            <Smartphone size={20} />
          </span>
          <div>
            <strong>Ative Abrir como App, se aparecer</strong>
            <p>
              Confirme em Adicionar. Depois, abra Meu Personal Crono pelo novo
              ícone.
            </p>
          </div>
        </li>
      </ol>
    );
  if (platform === "android")
    return (
      <ol className="pwa-steps">
        <li>
          <span>
            <ExternalLink size={20} />
          </span>
          <div>
            <strong>Abra este endereço no Chrome</strong>
            <p>
              Use o navegador do aparelho para acessar a opção de instalação.
            </p>
          </div>
        </li>
        <li>
          <span>
            <MoreHorizontal size={20} />
          </span>
          <div>
            <strong>Toque no menu do navegador</strong>
            <p>
              Escolha Instalar app ou Adicionar à tela inicial. O nome pode
              variar conforme o navegador.
            </p>
          </div>
        </li>
        <li>
          <span>
            <Check size={20} />
          </span>
          <div>
            <strong>Confirme a instalação</strong>
            <p>
              Abra Meu Personal Crono pelo ícone que aparecer na tela inicial ou
              na lista de aplicativos.
            </p>
          </div>
        </li>
      </ol>
    );
  return (
    <ol className="pwa-steps">
      <li>
        <span>
          <Monitor size={20} />
        </span>
        <div>
          <strong>Use um navegador com instalação de apps</strong>
          <p>
            No Chrome ou Edge, procure o ícone de instalação na barra de
            endereço ou a opção Instalar app no menu.
          </p>
        </div>
      </li>
      <li>
        <span>
          <Download size={20} />
        </span>
        <div>
          <strong>Confirme no navegador</strong>
          <p>
            No Safari do Mac, a opção pode aparecer em Arquivo → Adicionar ao
            Dock.
          </p>
        </div>
      </li>
      <li>
        <span>
          <Timer size={20} />
        </span>
        <div>
          <strong>Abra pelo atalho criado</strong>
          <p>
            Se a opção não estiver disponível, continue usando o sistema
            normalmente por este endereço.
          </p>
        </div>
      </li>
    </ol>
  );
}

function InstallGuide({ compact = false }: { compact?: boolean }) {
  const state = useInstallState();
  const [platform, setPlatform] = useState<InstallPlatform>(
    state.environment.platform,
  );
  return (
    <div className={compact ? "pwa-guide pwa-guide-compact" : "pwa-guide"}>
      {state.environment.inAppBrowser && (
        <div className="pwa-browser-note">
          <ExternalLink size={19} />
          <div>
            <strong>Abra no navegador do aparelho</strong>
            <p>
              Você está em um navegador de outro aplicativo. Toque no menu desse
              aplicativo e escolha Abrir no{" "}
              {state.environment.platform === "ios" ? "Safari" : "Chrome"}. Se a
              opção não aparecer, copie o endereço abaixo.
            </p>
            <CopyAddress />
          </div>
        </div>
      )}
      {!state.environment.secureContext && (
        <p className="pwa-feedback">
          A instalação exige uma conexão segura. Abra o domínio do sistema com
          HTTPS para instalar.
        </p>
      )}
      <div
        className="pwa-platform-picker"
        role="group"
        aria-label="Escolher aparelho para as instruções"
      >
        {(
          [
            ["ios", "iPhone / iPad"],
            ["android", "Android"],
            ["desktop", "Computador"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={platform === value}
            className={platform === value ? "selected" : ""}
            onClick={() => setPlatform(value)}
          >
            {label}
          </button>
        ))}
      </div>
      <InstallSteps platform={platform} />
      {platform === "ios" &&
        !state.environment.safari &&
        state.environment.platform === "ios" &&
        !state.environment.inAppBrowser && (
          <p className="pwa-inline-note">
            Para seguir estas instruções, abra este endereço no Safari.
          </p>
        )}
      {!state.environment.inAppBrowser && <CopyAddress />}
    </div>
  );
}

function InstallDialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const dialog = ref.current;
    if (typeof dialog?.showModal === "function") dialog.showModal();
    else window.location.assign("/instalar");
    return () => {
      dialog?.close();
      previous?.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="pwa-install-dialog"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="pwa-dialog-inner">
        <div className="pwa-dialog-heading">
          <div>
            <span className="eyebrow">SEMPRE POR PERTO</span>
            <h2 id={titleId}>Instale o Meu Personal Crono</h2>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label="Fechar instruções de instalação"
            autoFocus
          >
            <X size={20} />
          </button>
        </div>
        <p className="pwa-guide-intro">
          Adicione o app à tela inicial para acessar seus eventos com mais
          facilidade.
        </p>
        <Feedback />
        <InstallGuide compact />
        <Link to="/instalar" className="pwa-full-guide" onClick={onClose}>
          Abrir guia completo <ArrowRight size={15} />
        </Link>
      </div>
    </dialog>
  );
}

/** A non-modal invitation appears automatically on mobile, without covering forms. */
export function InstallExperience() {
  const state = useInstallState();
  const location = useLocation();
  const [guideOpen, setGuideOpen] = useState(false);
  const invitation = shouldShowInstallInvitation({
    platform: state.environment.platform,
    installed: state.installed,
    dismissedUntil: state.dismissedUntil,
    now: Date.now(),
  });
  useEffect(() => {
    if (state.installed) setGuideOpen(false);
    document.documentElement.classList.toggle(
      "pwa-standalone",
      state.installed,
    );
  }, [state.installed]);
  if (state.installed || location.pathname === "/instalar") return null;
  return (
    <>
      <aside
        className={`pwa-install-bar ${invitation ? "invitation" : "shortcut"} ${location.pathname.startsWith("/admin") ? "pwa-admin" : ""}`}
        aria-label="Instalação do aplicativo"
      >
        {invitation ? (
          <>
            <span className="pwa-invitation-icon">
              <Timer size={22} />
            </span>
            <div className="pwa-invitation-copy">
              <strong>Seu Crono, na tela inicial.</strong>
              <span>Acesse como app no seu celular.</span>
            </div>
            <InstallAction compact onGuide={() => setGuideOpen(true)} />
            <button
              type="button"
              className="icon-button pwa-dismiss"
              aria-label="Dispensar convite de instalação por sete dias"
              onClick={installController.dismiss}
            >
              <X size={18} />
            </button>
          </>
        ) : (
          <>
            <span>Meu Personal Crono no seu aparelho</span>
            <button
              className="pwa-install-shortcut"
              type="button"
              disabled={state.pending}
              onClick={async () => {
                if (!state.canPrompt) {
                  setGuideOpen(true);
                  return;
                }
                const outcome = await installController.requestInstall();
                if (outcome === "error" || outcome === "unavailable")
                  setGuideOpen(true);
              }}
            >
              <Download size={13} />{" "}
              {state.pending ? "Aguardando…" : "Instalar app"}{" "}
              <ArrowRight size={12} />
            </button>
          </>
        )}
      </aside>
      {guideOpen && <InstallDialog onClose={() => setGuideOpen(false)} />}
    </>
  );
}

export function InstallPage() {
  const state = useInstallState();
  const guideRef = useRef<HTMLHeadingElement>(null);
  return (
    <>
      <PublicHeader />
      <main className="pwa-install-page">
        <Link to="/" className="back-link">
          ← Voltar aos eventos
        </Link>
        <section className="pwa-install-hero">
          <div className="pwa-app-mark">
            <Timer size={42} />
          </div>
          <div>
            <span className="eyebrow">MEU PERSONAL CRONO</span>
            <h1>
              Sua próxima chegada.
              <br />
              <span>Agora na tela inicial.</span>
            </h1>
            <p>
              Instale o app para abrir seus eventos, inscrições e a central de
              operações com um toque.
            </p>
            {state.installed ? (
              <p className="pwa-installed-state" role="status">
                <Check size={18} /> Você está usando o app instalado.
              </p>
            ) : (
              <InstallAction
                onGuide={() => {
                  guideRef.current?.scrollIntoView({
                    block: "start",
                    behavior: window.matchMedia(
                      "(prefers-reduced-motion: reduce)",
                    ).matches
                      ? "instant"
                      : "smooth",
                  });
                  guideRef.current?.focus({ preventScroll: true });
                }}
              />
            )}
          </div>
        </section>
        <Feedback />
        {!state.installed && (
          <section className="pwa-instructions-panel">
            <div className="pwa-instructions-heading">
              <span className="eyebrow">PRONTO EM POUCOS PASSOS</span>
              <h2 ref={guideRef} tabIndex={-1}>
                Instalação no seu aparelho
              </h2>
              <p>
                A confirmação é feita por você no navegador. No iPhone e iPad,
                siga os passos do Safari.
              </p>
            </div>
            <InstallGuide />
          </section>
        )}
        <section className="pwa-offline-explainer">
          <ShieldCheck size={22} />
          <div>
            <h3>Preparado para acompanhar sua operação</h3>
            <p>
              O app usa a mesma conta e as mesmas permissões do site. Para
              cronometrar sem internet, mantenha o servidor local e os dados do
              evento preparados conforme o manual da operação.
            </p>
            <Link to="/admin/offline">
              Preparar operação offline <ArrowRight size={14} />
            </Link>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
