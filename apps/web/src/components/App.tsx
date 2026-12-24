"use client";
import { useEffect } from "react";
import { DemoProvider, useDemo } from "@/data/store";
import { Shell } from "./Shell";
import { useHashRoute } from "./router";
import { Card, Button } from "./ui";
import { IcAlerta } from "./icons";
import { Painel } from "@/screens/Painel";
import { Abastecimento } from "@/screens/Abastecimento";
import { Estoque } from "@/screens/Estoque";
import { Maquinas, MaquinaDetalhe } from "@/screens/Maquinas";
import { Consumo } from "@/screens/Consumo";
import { Automacao } from "@/screens/Automacao";
import { Compras } from "@/screens/Compras";
import { Relatorios } from "@/screens/Relatorios";
import { Usuarios } from "@/screens/Usuarios";
import { Cadastros } from "@/screens/Cadastros";
import { Login, ChooseCompany } from "./Login";

function Screens() {
  const { route, go } = useHashRoute();
  const { status, retry, mode, error, logout } = useDemo();
  useServiceWorker(mode === "api");
  if (status === "login") return <Login />;
  if (status === "choose-company") return <ChooseCompany />;
  let body;
  if (status === "loading") body = <Loading />;
  else if (status === "error") body = (
    <Card className="p-8 max-w-xl mx-auto mt-6 text-center flex flex-col items-center gap-3">
      <span className="text-bad"><IcAlerta width={36} height={36} /></span>
      <h1 className="text-2xl font-extrabold">Não foi possível carregar os dados</h1>
      <p className="text-muted">Verifique a conexão e tente de novo. Nenhum registro foi perdido. {mode === "demo" ? "(Erro simulado pelo modo de demonstração.)" : error && `Detalhe: ${error}`}</p>
      <div className="flex gap-2"><Button variant="dark" onClick={retry}>Tentar novamente</Button>{mode === "api" && <Button onClick={logout}>Sair</Button>}</div>
    </Card>
  );
  else if (route === "painel") body = <Painel go={go} />;
  else if (route === "abastecimento") body = <Abastecimento />;
  else if (route === "estoque") body = <Estoque />;
  else if (route === "maquinas") body = <Maquinas go={go} />;
  else if (route.startsWith("maquina-")) body = <MaquinaDetalhe id={route.slice("maquina-".length)} />;
  else if (route === "consumo") body = <Consumo />;
  else if (route === "cadastros" && mode === "api") body = <Cadastros />;
  else if (route === "compras" && mode === "api") body = <Compras />;
  else if (route === "relatorios" && mode === "api") body = <Relatorios />;
  else if (route === "usuarios" && mode === "api") body = <Usuarios />;
  else if (route === "automacao") body = <Automacao />;
  else body = <Painel go={go} />;
  return <Shell route={route} go={go}>{body}</Shell>;
}

function Loading() {
  return (
    <div aria-busy="true" aria-label="Carregando">
      <div className="skeleton h-9 w-48 mb-6" />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-28" />)}</div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mt-4"><div className="skeleton h-64 lg:col-span-2" /><div className="skeleton h-64" /></div>
    </div>
  );
}

/** Modo conectado: registra o service worker para o app abrir sem internet. A demonstração não usa. */
function useServiceWorker(enabled: boolean) {
  useEffect(() => {
    if (!enabled || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("sw.js").catch(() => { /* sem service worker o app funciona, só não abre offline */ });
  }, [enabled]);
}

export function App() {
  return <DemoProvider><Screens /></DemoProvider>;
}
