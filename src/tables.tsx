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

export function RegistrationsTable({
  rows,
  publicView = false,
  onEdit,
}: {
  rows: RecordData[];
  publicView?: boolean;
  onEdit?: (r: RecordData) => void;
}) {
  return rows.length ? (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Número</th>
            <th>Atleta</th>
            <th>Categoria</th>
            <th>Equipe</th>
            {!publicView && (
              <>
                <th>Tag RFID</th>
                <th />
              </>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((r: RecordData, i) => (
            <tr key={r.id || i}>
              <td className="mono">{r.bib || "—"}</td>
              <td>
                <strong>{r.athlete?.full_name || r.full_name}</strong>
              </td>
              <td>
                {r.category?.name ||
                  r.category_name ||
                  (typeof r.category === "string" ? r.category : "—")}
              </td>
              <td>{r.athlete?.team || r.team || "—"}</td>
              {!publicView && (
                <>
                  <td className="mono">
                    {r.tag || <Badge status="pending">Sem tag</Badge>}
                  </td>
                  <td>
                    <button
                      className="button outline compact"
                      onClick={() => onEdit?.(r)}
                    >
                      Vincular tag
                    </button>
                  </td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <Empty
      title="Nenhuma inscrição encontrada"
      text="As inscrições deste evento aparecerão aqui."
    />
  );
}
export function ResultsTable({
  rows,
  onEdit,
}: {
  rows: RecordData[];
  onEdit?: (r: RecordData) => void;
}) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Pos.</th>
            <th>Atleta</th>
            <th>Categoria</th>
            <th>Bruto</th>
            <th>Líquido</th>
            <th>Pos. cat.</th>
            <th>Pos. sexo</th>
            <th>Status</th>
            {onEdit && <th />}
          </tr>
        </thead>
        <tbody>
          {rows.map((r: RecordData, i) => (
            <tr key={r.registration_id || i}>
              <td>
                <span className={`rank rank-${r.position}`}>
                  {r.position || "—"}
                </span>
              </td>
              <td>
                <strong>{r.full_name}</strong>
                <small>
                  #{r.bib || "—"} · {r.team}
                </small>
              </td>
              <td>{r.category || "—"}</td>
              <td className="mono">{time(r.gross_ms)}</td>
              <td className="mono">{time(r.net_ms)}</td>
              <td>{r.category_position || "—"}</td>
              <td>{r.sex_position || "—"}</td>
              <td>
                <Badge status={r.status} />
              </td>
              {onEdit && (
                <td>
                  <button
                    className="button outline compact"
                    onClick={() => onEdit(r)}
                  >
                    Revisar
                  </button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
