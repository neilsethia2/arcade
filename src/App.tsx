import { useEffect } from "react";
import { onSystemThemeChange, applyAppearance } from "./app/theme";
import { useRoute } from "./app/router";
import { Sidebar } from "./components/Sidebar";
import { PlayGame } from "./games";
import { Home } from "./pages/Home";
import { Scores } from "./pages/Scores";
import { Settings } from "./pages/Settings";
import { Welcome } from "./pages/Welcome";
import { useCurrentProfile, useCurrentProfileData, useIsLoaded, useSaveError } from "./services/appStore";
import { setSoundEnabled } from "./services/sound";

/**
 * The top of the app. Shows the welcome screen until someone has a
 * profile, then the sidebar with the chosen page, or a game filling the
 * whole window.
 */
export function App() {
  const loaded = useIsLoaded();
  const profile = useCurrentProfile();
  const { settings } = useCurrentProfileData();
  const saveError = useSaveError();
  const route = useRoute();

  // Keep the colours and sound in step with whoever is playing.
  useEffect(() => {
    applyAppearance(settings.theme, settings.accent);
    if (settings.theme !== "auto") return;
    return onSystemThemeChange(() => applyAppearance("auto", settings.accent));
  }, [settings.theme, settings.accent]);

  useEffect(() => {
    setSoundEnabled(settings.sound);
  }, [settings.sound]);

  if (!loaded) return <div className="loading" />;

  let body;
  if (!profile) {
    body = <Welcome />;
  } else if (route.page === "play") {
    // The key makes switching player restart the game, so scores go to the right person.
    body = <PlayGame key={`${route.game}-${profile.id}`} game={route.game} />;
  } else {
    body = (
      <div className="app">
        <Sidebar route={route} />
        <main className="content">
          {route.page === "scores" ? <Scores /> : route.page === "settings" ? <Settings /> : <Home />}
        </main>
      </div>
    );
  }

  return (
    <>
      {body}
      {saveError && (
        <div className="save-banner" role="alert">
          Scores are not being saved: {saveError}
        </div>
      )}
    </>
  );
}
