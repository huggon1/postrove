import { buildIdentity } from "../shared/build-identity";
import { BrowserWindow, nativeTheme } from "electron";
import { join } from "node:path";
export const applicationIcon = join(__dirname, "../assets/postrove.png");
export function createWindow(mode = "installed") {
  const window = new BrowserWindow({
    width: 1100,
    height: 760,
    minWidth: 640,
    minHeight: 480,
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#212121" : "#ffffff",
    title:
      mode === "installed"
        ? "Postrove"
        : `Postrove · ${mode} · ${buildIdentity.revision.slice(0, 8) + (buildIdentity.dirty ? " dirty" : "")} · ${process.env.POSTROVE_TEST_DATA}`,
    icon: applicationIcon,
    webPreferences: {
      preload: join(__dirname, "preload.cjs"),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      additionalArguments:
        mode === "review" && process.env.POSTROVE_DEMO === "1"
          ? ["--postrove-demo"]
          : [],
    },
  });
  if (mode !== "installed")
    window.on("page-title-updated", (event) => event.preventDefault());
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event) => event.preventDefault());
  void window.loadFile(join(__dirname, "../renderer/index.html"));
  return window;
}
