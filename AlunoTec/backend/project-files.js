"use strict";

const fs = require("node:fs");
const path = require("node:path");

// O servidor precisa das páginas na mesma pasta do projeto. Uma cópia só
// com as subpastas iniciava a API, mas deixava a entrada respondendo 404.
const requiredFiles = ["index.html", "admin/dashboard.html", "shared/access.js", "shared/backend-auth.js", "shared/permissions.js", "login/guest-login.js", "backend/credentials.js", "backend/school-overview.js", "backend/public-reports.js", "shared/dashboard-data.js", "shared/utils.js", "relat/relat.js", "inst/staff.js", "visitante/index.html", "visitante/visitor.js", "visitante/data.js", "visitante/reports.js"];
function assertProjectFiles(root) {
  const missing = requiredFiles.filter(name => {
    try {
      return !fs.statSync(path.join(root, name)).isFile();
    } catch {
      return true;
    }
  });
  if (missing.length) {
    throw new Error("A pasta do AlunoTec está incompleta. Arquivos ausentes: " + missing.join(", ") + ". Extraia toda a pasta AlunoTec do ZIP, incluindo os arquivos da pasta principal.");
  }
}
module.exports = {
  assertProjectFiles,
  requiredFiles
};
