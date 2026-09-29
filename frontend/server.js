//simple express server to run frontend production build;
const express = require("express");
const path = require("path");
const app = express();
app.use(express.static(path.join(__dirname, "build")));
app.get("/*", function (req, res) {
	res.sendFile(path.join(__dirname, "build", "index.html"));
});
// Só localhost: o nginx (proxy_pass 127.0.0.1:3000) é o único ponto de
// entrada de verdade - escutar em 0.0.0.0 deixava esse servidor alcançável
// direto por qualquer dispositivo na rede local, pulando o nginx.
app.listen(3000, "127.0.0.1");

