import React from "react";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";
import { Provider } from "react-redux";
import "bootstrap/dist/css/bootstrap-grid.min.css";
import "bootstrap/dist/css/bootstrap-utilities.min.css";
import "@fontsource-variable/hanken-grotesk";
import "./style.css";
import { Shell } from "./components/Shell";
import { Observe } from "./pages/Observe";
import { Plan } from "./pages/Plan";
import { Publication } from "./pages/Publication";
import { Reconstruct } from "./pages/Reconstruct";
import { SignIn } from "./pages/SignIn";
import { CampaignProvider } from "./state/campaign";
import { SessionProvider, useSession } from "./state/session";
import { store } from "./state/store";
const home = { director: "plan", observer: "observe", analyst: "reconstruct" };
function App() {
  const { role } = useSession();
  useLocation();
  // Signing in happens in place, so a shared link keeps its destination.
  if (!role) return <SignIn />;
  const last = localStorage.getItem("umbra:last") || "eclipse";
  return (
    <Routes>
      <Route
        path="/c/:id"
        element={
          <CampaignProvider>
            <Shell />
          </CampaignProvider>
        }
      >
        <Route path="plan" element={<Plan />} />
        <Route path="observe" element={<Observe />} />
        <Route path="reconstruct" element={<Reconstruct />} />
        <Route path="publication" element={<Publication />} />
        <Route index element={<Navigate to={home[role]} replace />} />
      </Route>
      <Route
        path="*"
        element={<Navigate to={`/c/${last}/${home[role]}`} replace />}
      />
    </Routes>
  );
}
createRoot(document.getElementById("root")).render(
  <Provider store={store}>
    <BrowserRouter>
      <SessionProvider>
        <App />
      </SessionProvider>
    </BrowserRouter>
  </Provider>,
);
