import { copyFileSync } from "node:fs";
for (const file of ["index.html", "style.css", "motion.js", "scene.webp"])
  copyFileSync("src/" + file, "dist/" + file);
