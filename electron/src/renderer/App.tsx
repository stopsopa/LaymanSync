import "./App.css";
import Footer from "./components/Footer";
import NewComponent from "./components/NewComponent";
import ConfigToasts from "./components/ConfigToasts";

function App() {
  return (
    <div className="app-container gcp-css">
      {/* top bar of the console */}
      <header className="app-bar">
        <svg className="app-bar-logo" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
          <path
            fill="currentColor"
            d="M12 4V1L8 5l4 4V6c3.31 0 6 2.69 6 6 0 1.01-.25 1.97-.7 2.8l1.46 1.46A7.93 7.93 0 0 0 20 12c0-4.42-3.58-8-8-8zm0 14c-3.31 0-6-2.69-6-6 0-1.01.25-1.97.7-2.8L5.24 7.74A7.93 7.93 0 0 0 4 12c0 4.42 3.58 8 8 8v3l4-4-4-4v3z"
          />
        </svg>
        <span className="app-bar-title">LaymanSyncBulk</span>
        <span className="app-bar-subtitle">copy and sync folders with rclone</span>
      </header>

      {/* Main Viewport */}
      <div className="tab-viewport">
        <NewComponent />
      </div>

      {/* Footer */}
      <Footer />

      <ConfigToasts />
    </div>
  );
}

export default App;
