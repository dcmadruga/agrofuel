// Serve a exportação estática em http://localhost:PORTA/ e também em /sub/path/
// (o segundo endereço prova que o protótipo funciona fora da raiz do domínio).
import http from "node:http";
import handler from "serve-handler";

const [dir = "out", port = 4500] = process.argv.slice(2);
http.createServer((req, res) => {
  if (req.url.startsWith("/sub/path/")) req.url = req.url.slice("/sub/path".length);
  return handler(req, res, { public: dir, cleanUrls: false });
}).listen(+port, () => console.log(`AgroFuel protótipo: http://localhost:${port}/`));
