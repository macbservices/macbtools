/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import React, { useState, useEffect, useCallback } from "react";
import { toast } from "react-toastify";

import { makeStyles } from "@material-ui/core/styles";
import Paper from "@material-ui/core/Paper";
import Button from "@material-ui/core/Button";
import Table from "@material-ui/core/Table";
import TableBody from "@material-ui/core/TableBody";
import TableCell from "@material-ui/core/TableCell";
import TableHead from "@material-ui/core/TableHead";
import TableRow from "@material-ui/core/TableRow";
import IconButton from "@material-ui/core/IconButton";
import DeleteOutlineIcon from "@material-ui/icons/DeleteOutline";
import EditIcon from "@material-ui/icons/Edit";
import Chip from "@material-ui/core/Chip";

import MainContainer from "../../components/MainContainer";
import MainHeader from "../../components/MainHeader";
import MainHeaderButtonsWrapper from "../../components/MainHeaderButtonsWrapper";
import Title from "../../components/Title";
import TableRowSkeleton from "../../components/TableRowSkeleton";
import ConfirmationModal from "../../components/ConfirmationModal";
import NfExpirationItemModal from "../../components/NfExpirationItemModal";

import api from "../../services/api";
import toastError from "../../errors/toastError";

const useStyles = makeStyles((theme) => ({
  mainPaper: {
    flex: 1,
    padding: theme.spacing(1),
    overflowY: "scroll",
    ...theme.scrollbarStyles,
  },
}));

const formatDate = (value) => {
  if (!value) return "";
  const [year, month, day] = value.split("-");
  return `${day}/${month}/${year}`;
};

const daysUntil = (value) => {
  if (!value) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(`${value}T00:00:00`);
  return Math.round((target - today) / (1000 * 60 * 60 * 24));
};

const NfExpirationTracker = () => {
  const classes = useStyles();

  const [loading, setLoading] = useState(false);
  const [records, setRecords] = useState([]);
  const [featureEnabled, setFeatureEnabled] = useState(true);
  const [selectedItem, setSelectedItem] = useState(null);
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [deletingItem, setDeletingItem] = useState(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const fetchRecords = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/nf-expiration-items");
      setRecords(data.records);
      setFeatureEnabled(true);
    } catch (err) {
      if (err?.response?.status === 403) {
        setFeatureEnabled(false);
      } else {
        toastError(err);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchRecords();
  }, [fetchRecords]);

  const handleOpenItemModal = (item) => {
    setSelectedItem(item);
    setItemModalOpen(true);
  };

  const handleCloseItemModal = () => {
    setSelectedItem(null);
    setItemModalOpen(false);
  };

  const handleDelete = async () => {
    try {
      await api.delete(`/nf-expiration-items/${deletingItem.id}`);
      toast.success("Item removido!");
      fetchRecords();
    } catch (err) {
      toastError(err);
    }
    setDeletingItem(null);
  };

  if (!featureEnabled) {
    return (
      <MainContainer>
        <Paper className={classes.mainPaper} variant="outlined">
          <div style={{ padding: 24, textAlign: "center" }}>
            Essa funcionalidade não está habilitada para sua empresa. Fale com o
            administrador do sistema.
          </div>
        </Paper>
      </MainContainer>
    );
  }

  return (
    <MainContainer>
      <ConfirmationModal
        title="Excluir item?"
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => {
          handleDelete();
          setConfirmOpen(false);
        }}
      >
        Essa ação não pode ser desfeita.
      </ConfirmationModal>
      <NfExpirationItemModal
        open={itemModalOpen}
        onClose={handleCloseItemModal}
        itemId={selectedItem?.id}
        reload={fetchRecords}
      />
      <MainHeader>
        <Title>Controle de validade por nota fiscal</Title>
        <MainHeaderButtonsWrapper>
          <Button
            variant="contained"
            color="primary"
            onClick={() => handleOpenItemModal(null)}
          >
            Adicionar
          </Button>
        </MainHeaderButtonsWrapper>
      </MainHeader>
      <Paper className={classes.mainPaper} variant="outlined">
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Cliente</TableCell>
              <TableCell>Descrição</TableCell>
              <TableCell>Vencimento</TableCell>
              <TableCell>Status</TableCell>
              <TableCell align="center">Ações</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {records.map((item) => {
              const remaining = daysUntil(item.expirationDate);
              return (
                <TableRow key={item.id}>
                  <TableCell>{item.contact?.name}</TableCell>
                  <TableCell>
                    {item.description}
                    {item.invoiceNumber ? ` (NF ${item.invoiceNumber})` : ""}
                  </TableCell>
                  <TableCell>{formatDate(item.expirationDate)}</TableCell>
                  <TableCell>
                    {item.notifiedAt ? (
                      <Chip size="small" label="Lembrete enviado" />
                    ) : remaining <= 15 ? (
                      <Chip size="small" color="secondary" label={`Vence em ${remaining}d`} />
                    ) : (
                      <Chip size="small" label="Em dia" />
                    )}
                  </TableCell>
                  <TableCell align="center">
                    <IconButton size="small" onClick={() => handleOpenItemModal(item)}>
                      <EditIcon />
                    </IconButton>
                    <IconButton
                      size="small"
                      onClick={() => {
                        setDeletingItem(item);
                        setConfirmOpen(true);
                      }}
                    >
                      <DeleteOutlineIcon />
                    </IconButton>
                  </TableCell>
                </TableRow>
              );
            })}
            {loading && <TableRowSkeleton columns={5} />}
          </TableBody>
        </Table>
      </Paper>
    </MainContainer>
  );
};

export default NfExpirationTracker;
