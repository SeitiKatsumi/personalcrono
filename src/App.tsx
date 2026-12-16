import { BrowserRouter, Routes, Route, Link } from "react-router-dom";
import Admin from "./admin";
import {
  PublicHome,
  EventPublic,
  Login,
  Legal,
  PublicHeader,
  Footer,
} from "./public-pages";
import { Empty } from "./ui";
export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<PublicHome />} />
        <Route path="/eventos/:slug" element={<EventPublic />} />
        <Route path="/login" element={<Login />} />
        <Route path="/admin/*" element={<Admin />} />
        <Route path="/privacidade" element={<Legal page="privacidade" />} />
        <Route path="/termos" element={<Legal page="termos" />} />
        <Route path="/contato" element={<Legal page="contato" />} />
        <Route
          path="*"
          element={
            <>
              <PublicHeader />
              <main className="public-main">
                <Empty
                  title="Página não encontrada"
                  text="O endereço pode ter mudado. Volte à lista de eventos para continuar."
                  action={
                    <Link className="button primary" to="/">
                      Ver eventos
                    </Link>
                  }
                />
              </main>
              <Footer />
            </>
          }
        />
      </Routes>
    </BrowserRouter>
  );
}
