// Prueba del robot contra un LinkedIn simulado. Necesita un Chromium: el de Playwright o ROBOT_CHROMIUM.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { crearRobot } from "../robot.mjs";

const pag = (c) => `<!doctype html><meta charset=utf-8><body>${c}</body>`;
function linkedinFalso() {
  let recibido = null;
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, "http://x");
    if (u.pathname === "/login") {
      if (req.method === "POST") { res.writeHead(302, { "Set-Cookie": "li_at=abc; Path=/; Max-Age=86400", Location: "/feed/" }); return res.end(); }
      return res.end(pag(`<form method=post><input id=username name=session_key><input type=password name=p><button>Entrar</button></form>`));
    }
    if (!/li_at=/.test(req.headers.cookie || "")) { res.writeHead(302, { Location: "/login" }); return res.end(); }
    if (u.pathname === "/recibido" && req.method === "POST") {
      let b = ""; req.on("data", (d) => (b += d)); req.on("end", () => { recibido = JSON.parse(b); res.end("ok"); }); return;
    }
    if (u.pathname === "/article/new/") return res.end(pag(`
      <div id=portada>Sin portada</div><button id=subir>Subir desde el ordenador</button><input type=file accept="image/*" hidden id=f>
      <textarea placeholder="Título"></textarea><div contenteditable=true aria-label="Escribe aquí" style="min-height:200px"></div>
      <button id=sig>Siguiente</button>
      <dialog id=d><textarea placeholder="Cuéntale a tu red"></textarea><button id=pub>Publicar</button></dialog>
      <script>
        subir.onclick=()=>f.click(); f.onchange=()=>portada.textContent='Portada '+f.files[0].size;
        sig.onclick=()=>d.showModal();
        pub.onclick=async()=>{ await fetch('/recibido',{method:'POST',body:JSON.stringify({t:document.querySelector('textarea').value,c:document.querySelector('[contenteditable]').innerHTML,p:portada.textContent,h:d.querySelector('textarea').value})}); location.href='/pulse/hola-123'; };
      </script>`));
    if (u.pathname.startsWith("/pulse/")) return res.end(pag("<h1>Publicado</h1>"));
    res.writeHead(404); res.end();
  });
  return { srv, recibido: () => recibido };
}

let hayNavegador = Boolean(process.env.ROBOT_CHROMIUM);
if (!hayNavegador) {
  try {
    const { chromium } = await import("playwright");
    hayNavegador = fs.existsSync(chromium.executablePath());
  } catch {}
}

test("el robot entra, prepara el artículo, se para y publica al confirmar", { skip: !hayNavegador && "no hay Chromium" }, async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "flow-robot-"));
  const { srv, recibido } = linkedinFalso();
  await new Promise((ok) => srv.listen(0, ok));
  const url = `http://127.0.0.1:${srv.address().port}`;
  const robot = crearRobot({ dataDir, linkedinUrl: url, ejecutable: process.env.ROBOT_CHROMIUM });
  const esperar = async (cond) => { for (let i = 0; i < 60; i++) { const e = await robot.estado(); if (cond(e)) return e; await new Promise((r) => setTimeout(r, 500)); } throw new Error("tiempo agotado"); };
  try {
    // Entrar como lo haría Roberto en la ventana en directo.
    await robot.irA(url + "/login");
    await robot.accion({ tipo: "tecla", tecla: "Tab" });
    await robot.accion({ tipo: "texto", texto: "yo@ejemplo.es" });
    await robot.accion({ tipo: "tecla", tecla: "Enter" });
    await esperar((e) => e.conectado);
    const portada = path.join(dataDir, "p.jpg");
    fs.writeFileSync(portada, Buffer.from([255, 216, 255, 224]));
    await robot.preparar({ id: "a1", titulo: "Mi título", texto: "Uno\nDos", html: "<p>Uno</p><p><strong>Dos</strong></p>", portada, hashtags: ["diseño"] });
    const listo = await esperar((e) => e.trabajo.estado !== "preparando");
    assert.equal(listo.trabajo.estado, "listo", listo.trabajo.error);
    assert.equal(recibido(), null, "no debe publicar antes de confirmar");
    let avisado = null;
    await robot.confirmar((t) => (avisado = t));
    assert.equal(avisado.url, url + "/pulse/hola-123");
    const r = recibido();
    assert.equal(r.t, "Mi título");
    assert.match(r.c, /<strong>Dos<\/strong>/);
    assert.match(r.p, /Portada 4/);
    assert.match(r.h, /#diseño/);
  } finally {
    await robot.cerrar();
    srv.close();
  }
});
