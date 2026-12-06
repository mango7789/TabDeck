import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import "@/index.css"
import { CapturePopup } from "./capture-popup"

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <CapturePopup />
  </StrictMode>
)
