/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import React, { useState, useEffect } from "react";

import "react-toastify/dist/ReactToastify.css";
import { QueryClient, QueryClientProvider } from "react-query";

import { ptBR } from "@material-ui/core/locale";
import { createTheme, ThemeProvider } from "@material-ui/core/styles";
import { useMediaQuery } from "@material-ui/core";
import ColorModeContext from "./layout/themeContext";
import { SocketContext, SocketManager } from './context/Socket/SocketContext';

import Routes from "./routes";

const queryClient = new QueryClient();

const App = () => {
    const [locale, setLocale] = useState();

    const prefersDarkMode = useMediaQuery("(prefers-color-scheme: dark)");
    const preferredTheme = window.localStorage.getItem("preferredTheme");
    const [mode, setMode] = useState(preferredTheme ? preferredTheme : prefersDarkMode ? "dark" : "light");

    const colorMode = React.useMemo(
        () => ({
            toggleColorMode: () => {
                setMode((prevMode) => (prevMode === "light" ? "dark" : "light"));
            },
        }),
        []
    );

    // Paleta padronizada com o CRM Base Premium (arquétipo "Suíço Minimal"):
    // acento único (índigo -> violeta), neutros levemente azulados em vez de
    // cinza puro, e a mesma escala de raio/tipografia. Os nomes dos tokens
    // seguem os mesmos de antes de propósito - são usados em dezenas de
    // componentes - só os valores foram realinhados à nova paleta.
    const corPrincipal = "#4f46e5";
    const corPrincipal2 = "#7c3aed";
    const gradPrincipal = `linear-gradient(135deg, ${corPrincipal}, ${corPrincipal2})`;

    const theme = createTheme(
        {
            scrollbarStyles: {
                "&::-webkit-scrollbar": {
                    width: '8px',
                    height: '8px',
                },
                "&::-webkit-scrollbar-thumb": {
                    boxShadow: 'inset 0 0 6px rgba(0, 0, 0, 0.3)',
                    backgroundColor: corPrincipal,
                },
            },
            scrollbarStylesSoft: {
                "&::-webkit-scrollbar": {
                    width: "8px",
                },
                "&::-webkit-scrollbar-thumb": {
                    backgroundColor: mode === "light" ? "#f4f5fb" : "#1c1e2b",
                },
            },
            typography: {
                fontFamily: "'Inter', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
            },
            shape: {
                borderRadius: 14,
            },
            palette: {
                type: mode,
                primary: { main: corPrincipal },
                secondary: { main: corPrincipal2 },
                success: { main: mode === "light" ? "#16a34a" : "#4ade80" },
                error: { main: mode === "light" ? "#dc2626" : "#f87171" },
                warning: { main: mode === "light" ? "#b45309" : "#fbbf24" },
                textPrimary: corPrincipal,
                borderPrimary: corPrincipal,
                dark: { main: mode === "light" ? "#1a1c2e" : "#eef0f6" },
                light: { main: mode === "light" ? "#f4f5fb" : "#1c1e2b" },
                tabHeaderBackground: mode === "light" ? "#f4f5fb" : "#1c1e2b",
                optionsBackground: mode === "light" ? "#f4f5fb" : "#0d0e15",
				options: mode === "light" ? "#f4f5fb" : "#1c1e2b",
				fontecor: mode === "light" ? "#128c7e" : "#fff",
                fancyBackground: mode === "light" ? "#f4f5fb" : "#0d0e15",
				bordabox: mode === "light" ? "#e4e5f0" : "#262838",
				newmessagebox: mode === "light" ? "#e4e5f0" : "#262838",
				inputdigita: mode === "light" ? "#fff" : "#1c1e2b",
				contactdrawer: mode === "light" ? "#fff" : "#0d0e15",
				announcements: mode === "light" ? "#f4f5fb" : "#1c1e2b",
				login: mode === "light" ? "#fff" : "#12131c",
				announcementspopover: mode === "light" ? "#fff" : "#1c1e2b",
				chatlist: mode === "light" ? "#f4f5fb" : "#1c1e2b",
				boxlist: mode === "light" ? "#f4f5fb" : "#1c1e2b",
				boxchatlist: mode === "light" ? "#f4f5fb" : "#0d0e15",
                total: mode === "light" ? "#fff" : "#0d0e15",
                messageIcons: mode === "light" ? "#7d8195" : "#9aa0b5",
                inputBackground: mode === "light" ? "#FFFFFF" : "#1c1e2b",
                barraSuperior: mode === "light" ? gradPrincipal : "#0d0e15",
				boxticket: mode === "light" ? "#f4f5fb" : "#1c1e2b",
				campaigntab: mode === "light" ? "#f4f5fb" : "#1c1e2b",
				mediainput: mode === "light" ? "#f4f5fb" : "#12131c",
            },
            mode,
        },
        locale
    );

    useEffect(() => {
        const i18nlocale = localStorage.getItem("i18nextLng");
        const browserLocale =
            i18nlocale.substring(0, 2) + i18nlocale.substring(3, 5);

        if (browserLocale === "ptBR") {
            setLocale(ptBR);
        }
    }, []);

    useEffect(() => {
        window.localStorage.setItem("preferredTheme", mode);
    }, [mode]);



    return (
        <ColorModeContext.Provider value={{ colorMode }}>
            <ThemeProvider theme={theme}>
                <QueryClientProvider client={queryClient}>
                  <SocketContext.Provider value={SocketManager}>
                      <Routes />
                  </SocketContext.Provider>
                </QueryClientProvider>
            </ThemeProvider>
        </ColorModeContext.Provider>
    );
};

export default App;
