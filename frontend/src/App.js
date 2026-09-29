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

    // Paleta padronizada com o CRM Base Premium (arquétipo "Suíço Minimal"),
    // usando os MESMOS valores de styles/tokens.css daquele projeto (a cor
    // histórica do MacbTools, #682EE3 -> #8B5CF6) - não uma reinterpretação.
    // Neutros levemente arroxeados em vez de cinza puro, mesma escala de
    // raio/tipografia. Os nomes dos tokens seguem os mesmos de antes de
    // propósito - são usados em dezenas de componentes - só os valores foram
    // realinhados à paleta validada.
    const corPrincipal = "#682ee3";
    const corPrincipal2 = "#8b5cf6";
    const gradPrincipal = `linear-gradient(135deg, ${corPrincipal}, ${corPrincipal2})`;
    // Neutros de crm-base-premium/styles/tokens.css (--cor-superficie,
    // --cor-superficie-2, --cor-borda, --cor-fundo, --cor-texto).
    const superficie = mode === "light" ? "#f5f3fc" : "#100d19";
    const superficie2 = mode === "light" ? "#ece7fa" : "#211a33";
    const borda = mode === "light" ? "#e6e1f5" : "#2b2340";
    const fundo = mode === "light" ? "#ffffff" : "#15111f";
    const texto = mode === "light" ? "#1c1730" : "#efeaf8";
    const acaoQuieta = mode === "light" ? "#7d7595" : "#8b81a8";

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
                    backgroundColor: superficie,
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
                dark: { main: texto },
                light: { main: mode === "light" ? superficie : superficie2 },
                tabHeaderBackground: mode === "light" ? superficie : superficie2,
                optionsBackground: superficie,
				options: mode === "light" ? superficie : superficie2,
				fontecor: mode === "light" ? "#128c7e" : "#fff",
                fancyBackground: superficie,
				bordabox: borda,
				newmessagebox: borda,
				inputdigita: mode === "light" ? "#fff" : superficie2,
				contactdrawer: mode === "light" ? "#fff" : superficie,
				announcements: mode === "light" ? superficie : superficie2,
				login: mode === "light" ? "#fff" : fundo,
				announcementspopover: mode === "light" ? "#fff" : superficie2,
				chatlist: mode === "light" ? superficie : superficie2,
				boxlist: mode === "light" ? superficie : superficie2,
				boxchatlist: superficie,
                total: mode === "light" ? "#fff" : superficie,
                messageIcons: acaoQuieta,
                inputBackground: mode === "light" ? "#FFFFFF" : superficie2,
                barraSuperior: mode === "light" ? gradPrincipal : superficie,
				boxticket: mode === "light" ? superficie : superficie2,
				campaigntab: mode === "light" ? superficie : superficie2,
				mediainput: mode === "light" ? superficie : fundo,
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
