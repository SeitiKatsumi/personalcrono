import { useSyncExternalStore } from "react";
import { RefreshCw } from "lucide-react";
import { applyUpdate, getUpdateState, subscribeToUpdates } from "./register";
import "./update.css";

export default function UpdateNotice() {
  const state = useSyncExternalStore(
    subscribeToUpdates,
    getUpdateState,
    getUpdateState,
  );
  if (!state.available) return null;
  return (
    <aside className="pwa-update-notice" aria-label="Atualização do aplicativo">
      <RefreshCw size={18} aria-hidden="true" />
      <div aria-live="polite">
        <strong>Nova versão disponível</strong>
        <span>
          {state.error ||
            "Atualize depois de concluir suas ações. A tela será recarregada."}
        </span>
      </div>
      <button
        className="button outline compact"
        onClick={applyUpdate}
        disabled={state.applying}
      >
        {state.applying ? "Atualizando…" : "Atualizar agora"}
      </button>
    </aside>
  );
}
