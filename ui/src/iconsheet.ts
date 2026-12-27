// Dev only (npm run dev, then http://localhost:1420/icons.html): every icon at 40 and 18 px. The
// theme comes from ?theme=leather, light or contrast. docs/icon-sheet.png is a picture of it.

import "./style.css";
import { h } from "./dom";
import { icon, iconNames } from "./icons";

document.documentElement.dataset.theme = new URLSearchParams(location.search).get("theme") ?? "leather";
document.body.append(h("section", {}, h("div", { class: "set" }, ...iconNames().map((n) => h("div", { class: "cell" }, h("div", {}, icon(n, 40), icon(n, 18)), n)))));
