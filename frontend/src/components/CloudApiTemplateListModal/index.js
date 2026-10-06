/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import React, { useCallback, useEffect, useState } from "react";

import { makeStyles } from "@material-ui/core/styles";
import Button from "@material-ui/core/Button";
import Chip from "@material-ui/core/Chip";
import CircularProgress from "@material-ui/core/CircularProgress";
import Dialog from "@material-ui/core/Dialog";
import DialogActions from "@material-ui/core/DialogActions";
import DialogContent from "@material-ui/core/DialogContent";
import DialogTitle from "@material-ui/core/DialogTitle";
import Table from "@material-ui/core/Table";
import TableBody from "@material-ui/core/TableBody";
import TableCell from "@material-ui/core/TableCell";
import TableHead from "@material-ui/core/TableHead";
import TableRow from "@material-ui/core/TableRow";
import Typography from "@material-ui/core/Typography";
import RefreshIcon from "@material-ui/icons/Refresh";

import api from "../../services/api";

// Situação do modelo na Meta, com o mesmo nome que o Gerenciador do WhatsApp mostra.
const STATUS = {
  APPROVED: { label: "Aprovado", color: "#2e7d32" },
  PENDING: { label: "Em análise", color: "#b26a00" },
  IN_APPEAL: { label: "Em recurso", color: "#b26a00" },
  REJECTED: { label: "Recusado", color: "#c62828" },
  PAUSED: { label: "Pausado", color: "#6d4c41" },
  DISABLED: { label: "Desativado", color: "#616161" },
  PENDING_DELETION: { label: "Em exclusão", color: "#616161" },
};

const CATEGORY = {
  MARKETING: "Marketing",
  UTILITY: "Utilidade",
  AUTHENTICATION: "Autenticação",
};

const useStyles = makeStyles(() => ({
  chip: { color: "#fff", fontWeight: 600 },
  name: { fontWeight: 600, wordBreak: "break-all" },
  preview: { color: "#777", fontSize: 12, marginTop: 2, whiteSpace: "pre-line" },
  reason: { color: "#c62828", fontSize: 12, marginTop: 4 },
  center: { display: "flex", justifyContent: "center", padding: 32 },
  hint: { fontSize: 12, color: "#888", marginBottom: 12 },
}));

const partsOf = (components = []) =>
  components
    .map((component) => {
      if (component.type === "HEADER") {
        if (component.format === "IMAGE") return "Imagem";
        if (component.format === "VIDEO") return "Vídeo";
        if (component.format === "DOCUMENT") return "Documento";
        return "Título";
      }
      if (component.type === "BODY") return "Texto";
      if (component.type === "FOOTER") return "Rodapé";
      if (component.type === "BUTTONS") {
        const total = (component.buttons || []).length;
        return total === 1 ? "1 botão" : `${total} botões`;
      }
      return null;
    })
    .filter(Boolean)
    .join(" + ");

const bodyOf = (components = []) => {
  const text = (components.find((component) => component.type === "BODY") || {}).text || "";
  return text.length > 160 ? `${text.slice(0, 160)}…` : text;
};

const CloudApiTemplateListModal = ({ open, onClose, whatsappId }) => {
  const classes = useStyles();
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!whatsappId) return;
    setLoading(true);
    setError("");
    try {
      const { data } = await api.get(`/whatsapp/${whatsappId}/cloudapi-templates`);
      setTemplates(Array.isArray(data) ? data : []);
    } catch (err) {
      setTemplates([]);
      setError(err.response?.data?.error || "Não foi possível consultar os modelos na Meta.");
    }
    setLoading(false);
  }, [whatsappId]);

  useEffect(() => {
    if (open) load();
  }, [open, load]);

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth scroll="paper">
      <DialogTitle>Modelos de mensagem na Meta</DialogTitle>
      <DialogContent dividers>
        <div className={classes.hint}>
          Situação consultada na Meta agora. Só os modelos aprovados podem ser usados em campanhas.
        </div>
        {loading && (
          <div className={classes.center}>
            <CircularProgress size={28} />
          </div>
        )}
        {!loading && error && <Typography color="error">{error}</Typography>}
        {!loading && !error && templates.length === 0 && (
          <Typography>Nenhum modelo cadastrado na Meta para esta conexão.</Typography>
        )}
        {!loading && !error && templates.length > 0 && (
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Modelo</TableCell>
                <TableCell>Categoria</TableCell>
                <TableCell>Idioma</TableCell>
                <TableCell>Composição</TableCell>
                <TableCell align="center">Situação</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {templates.map((template) => {
                const status = STATUS[template.status] || { label: template.status, color: "#616161" };
                const rejected =
                  template.rejected_reason && template.rejected_reason !== "NONE"
                    ? template.rejected_reason
                    : "";
                return (
                  <TableRow key={`${template.name}|${template.language}`}>
                    <TableCell>
                      <div className={classes.name}>{template.name}</div>
                      <div className={classes.preview}>{bodyOf(template.components)}</div>
                      {rejected && <div className={classes.reason}>Motivo informado pela Meta: {rejected}</div>}
                    </TableCell>
                    <TableCell>{CATEGORY[template.category] || template.category}</TableCell>
                    <TableCell>{template.language}</TableCell>
                    <TableCell>{partsOf(template.components)}</TableCell>
                    <TableCell align="center">
                      <Chip
                        size="small"
                        label={status.label}
                        className={classes.chip}
                        style={{ backgroundColor: status.color }}
                      />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={load} disabled={loading} startIcon={<RefreshIcon />} variant="outlined">
          Atualizar
        </Button>
        <Button onClick={onClose} color="primary" variant="contained">
          Fechar
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default CloudApiTemplateListModal;
