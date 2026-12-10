import "./App.css";
import Footer from "./components/Footer";
import NewComponent from "./components/NewComponent";
import ConfigToasts from "./components/ConfigToasts";

function App() {
  return (
    <div className="app-container gcp-css">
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
