/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import { createContext } from "react";
import openSocket from "socket.io-client";
import jwt from "jsonwebtoken";

// Trava contra loop de reload: o token novo (renovado por useAuth.js, que
// roda em paralelo) pode ainda não ter chegado no localStorage no instante
// em que este arquivo decide que o token atual "expirou" - sem essa trava,
// cada reload cai de novo na mesma corrida e recarrega de novo, em loop
// (visto em produção: várias mensagens "Expired token" seguidas). Só permite
// forçar um reload por esse motivo a cada 8 segundos.
const RECARGA_MIN_INTERVALO_MS = 8000;
function podeForcarRecarga() {
  const chave = "ultimoReloadTokenExpirado";
  const agora = Date.now();
  const ultimo = Number(sessionStorage.getItem(chave) || 0);
  if (agora - ultimo < RECARGA_MIN_INTERVALO_MS) {
    return false;
  }
  sessionStorage.setItem(chave, String(agora));
  return true;
}

class ManagedSocket {
  constructor(socketManager) {
    this.socketManager = socketManager;
    this.rawSocket = socketManager.currentSocket;
    this.callbacks = [];
    this.joins = [];

    // Proteção: se por algum motivo o socket "de verdade" ainda não existe
    // (ex: token acabou de expirar/mudar e a reconexão ainda não aconteceu),
    // não tenta registrar nada nele — os métodos abaixo já checam isso e
    // viram no-op, evitando o crash que travava a tela em branco.
    if (!this.rawSocket) {
      return;
    }

    this.rawSocket.on("connect", () => {
      if (!this.rawSocket.recovered) {
        const refreshJoinsOnReady = () => {
          for (const j of this.joins) {
            console.debug("refreshing join", j);
            this.rawSocket.emit(`join${j.event}`, ...j.params);
          }
          this.rawSocket.off("ready", refreshJoinsOnReady);
        };
        for (const j of this.callbacks) {
          this.rawSocket.off(j.event, j.callback);
          this.rawSocket.on(j.event, j.callback);
        }
        
        this.rawSocket.on("ready", refreshJoinsOnReady);
      }
    });
  }
  
  on(event, callback) {
    if (event === "ready" || event === "connect") {
      return this.socketManager.onReady(callback);
    }
    if (!this.rawSocket) {
      return;
    }
    this.callbacks.push({event, callback});
    return this.rawSocket.on(event, callback);
  }
  
  off(event, callback) {
    const i = this.callbacks.findIndex((c) => c.event === event && c.callback === callback);
    this.callbacks.splice(i, 1);
    if (!this.rawSocket) {
      return;
    }
    return this.rawSocket.off(event, callback);
  }
  
  emit(event, ...params) {
    if (event.startsWith("join")) {
      this.joins.push({ event: event.substring(4), params });
      console.log("Joining", { event: event.substring(4), params});
    }
    if (!this.rawSocket) {
      return;
    }
    return this.rawSocket.emit(event, ...params);
  }
  
  disconnect() {
    if (!this.rawSocket) {
      this.joins = [];
      this.callbacks = [];
      return;
    }
    for (const j of this.joins) {
      this.rawSocket.emit(`leave${j.event}`, ...j.params);
    }
    this.joins = [];
    for (const c of this.callbacks) {
      this.rawSocket.off(c.event, c.callback);
    }
    this.callbacks = [];
  }
}

class DummySocket {
  on(..._) {}
  off(..._) {}
  emit(..._) {}
  disconnect() {}
}

const SocketManager = {
  currentCompanyId: -1,
  currentUserId: -1,
  currentSocket: null,
  socketReady: false,

  getSocket: function(companyId) {
    let userId = null;
    if (localStorage.getItem("userId")) {
      userId = localStorage.getItem("userId");
    }

    if (!companyId && !this.currentSocket) {
      return new DummySocket();
    }

    if (companyId && typeof companyId !== "string") {
      companyId = `${companyId}`;
    }

    if (companyId !== this.currentCompanyId || userId !== this.currentUserId) {
      if (this.currentSocket) {
        console.warn("closing old socket - company or user changed");
        this.currentSocket.removeAllListeners();
        this.currentSocket.disconnect();
        this.currentSocket = null;
      }

      let token = JSON.parse(localStorage.getItem("token"));

      if (!token) {
        this.currentCompanyId = -1;
        this.currentUserId = -1;
        return new DummySocket();
      }

      const decoded = jwt.decode(token);
      if (!decoded || !decoded.exp) {
        console.warn("Invalid token, reload after refresh");
        this.currentCompanyId = -1;
        this.currentUserId = -1;
        if (podeForcarRecarga()) {
          setTimeout(() => {
            window.location.reload();
          },1000);
        }
        return new DummySocket();
      }
      const { exp } = decoded;

      if ( Date.now() >= exp*1000) {
        console.warn("Expired token, reload after refresh");
        this.currentCompanyId = -1;
        this.currentUserId = -1;
        if (podeForcarRecarga()) {
          setTimeout(() => {
            window.location.reload();
          },1000);
        }
        return new DummySocket();
      }

      this.currentCompanyId = companyId;
      this.currentUserId = userId;
      
      this.currentSocket = openSocket(process.env.REACT_APP_BACKEND_URL, {
        transports: ["websocket"],
        pingTimeout: 18000,
        pingInterval: 18000,
        query: { token },
      });
      
      this.currentSocket.on("disconnect", (reason) => {
        console.warn(`socket disconnected because: ${reason}`);
        if (reason.startsWith("io ")) {
          console.warn("tryng to reconnect", this.currentSocket);
          
          const { exp } = jwt.decode(token);
          if ( Date.now()-180 >= exp*1000) {
            if (podeForcarRecarga()) {
              console.warn("Expired token, reloading app");
              window.location.reload();
              return;
            }
          }

          this.currentSocket.connect();
        }        
      });
      
      this.currentSocket.on("connect", (...params) => {
        console.warn("socket connected", params);
      })
      
      this.currentSocket.onAny((event, ...args) => {
        console.debug("Event: ", { socket: this.currentSocket, event, args });
      });
      
      this.onReady(() => {
        this.socketReady = true;
      });

    }
    
    return new ManagedSocket(this);
  },
  
  onReady: function( callbackReady ) {
    if (this.socketReady) {
      callbackReady();
      return
    }

    if (!this.currentSocket) {
      return;
    }

    this.currentSocket.once("ready", () => {
      callbackReady();
    });
  },

};

const SocketContext = createContext()

export { SocketContext, SocketManager };
