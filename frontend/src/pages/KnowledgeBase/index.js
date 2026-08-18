/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import React, { useContext, useEffect, useReducer, useState } from "react";

import {
  Button,
  IconButton,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
  Chip
} from "@material-ui/core";

import { makeStyles } from "@material-ui/core/styles";

import MainContainer from "../../components/MainContainer";
import MainHeader from "../../components/MainHeader";
import MainHeaderButtonsWrapper from "../../components/MainHeaderButtonsWrapper";
import TableRowSkeleton from "../../components/TableRowSkeleton";
import Title from "../../components/Title";
import toastError from "../../errors/toastError";
import api from "../../services/api";
import { DeleteOutline, Edit } from "@material-ui/icons";
import KnowledgeBaseItemModal from "../../components/KnowledgeBaseModal";
import { toast } from "react-toastify";
import ConfirmationModal from "../../components/ConfirmationModal";
import { AuthContext } from "../../context/Auth/AuthContext";

const useStyles = makeStyles((theme) => ({
  mainPaper: {
    flex: 1,
    padding: theme.spacing(1),
    overflowY: "scroll",
    ...theme.scrollbarStyles,
  },
  helperText: {
    padding: theme.spacing(1, 1, 2, 1),
    color: theme.palette.text.secondary,
  },
}));

const reducer = (state, action) => {
  if (action.type === "LOAD_ITEMS") {
    const items = action.payload;
    const newItems = [];

    items.forEach((item) => {
      const itemIndex = state.findIndex((i) => i.id === item.id);
      if (itemIndex !== -1) {
        state[itemIndex] = item;
      } else {
        newItems.push(item);
      }
    });

    return [...state, ...newItems];
  }

  if (action.type === "UPDATE_ITEM") {
    const item = action.payload;
    const itemIndex = state.findIndex((i) => i.id === item.id);

    if (itemIndex !== -1) {
      state[itemIndex] = item;
      return [...state];
    } else {
      return [item, ...state];
    }
  }

  if (action.type === "DELETE_ITEM") {
    const itemId = action.payload;
    const itemIndex = state.findIndex((i) => i.id === itemId);
    if (itemIndex !== -1) {
      state.splice(itemIndex, 1);
    }
    return [...state];
  }

  if (action.type === "RESET") {
    return [];
  }
};

const KnowledgeBase = () => {
  const classes = useStyles();

  const [items, dispatch] = useReducer(reducer, []);
  const [prompts, setPrompts] = useState([]);
  const [loading, setLoading] = useState(false);

  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [selectedItem, setSelectedItem] = useState(null);
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const { user } = useContext(AuthContext);

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const { data: promptData } = await api.get("/prompt");
        setPrompts(promptData.prompts);

        const { data } = await api.get("/knowledge-base");
        dispatch({ type: "LOAD_ITEMS", payload: data.items });

        setLoading(false);
      } catch (err) {
        toastError(err);
        setLoading(false);
      }
    })();
  }, []);

  const promptName = (promptId) => {
    const found = prompts.find((p) => p.id === promptId);
    return found ? found.name : "-";
  };

  const handleOpenItemModal = () => {
    if (!prompts.length) {
      toast.error("Cadastre primeiro uma IA em Prompts, antes de adicionar itens à base de conhecimento.");
      return;
    }
    setItemModalOpen(true);
    setSelectedItem(null);
  };

  const handleCloseItemModal = () => {
    setItemModalOpen(false);
    setSelectedItem(null);
    (async () => {
      try {
        const { data } = await api.get("/knowledge-base");
        dispatch({ type: "LOAD_ITEMS", payload: data.items });
      } catch (err) {
        toastError(err);
      }
    })();
  };

  const handleEditItem = (item) => {
    setSelectedItem(item);
    setItemModalOpen(true);
  };

  const handleCloseConfirmationModal = () => {
    setConfirmModalOpen(false);
    setSelectedItem(null);
  };

  const handleDeleteItem = async (itemId) => {
    try {
      await api.delete(`/knowledge-base/${itemId}`);
      dispatch({ type: "DELETE_ITEM", payload: itemId });
      toast.info("Informação removida da base de conhecimento");
    } catch (err) {
      toastError(err);
    }
    setSelectedItem(null);
  };

  return (
    <MainContainer>
      <ConfirmationModal
        title={
          selectedItem &&
          `Excluir "${selectedItem.title}"?`
        }
        open={confirmModalOpen}
        onClose={handleCloseConfirmationModal}
        onConfirm={() => handleDeleteItem(selectedItem.id)}
      >
        Essa informação deixará de ser usada pela IA para responder clientes.
      </ConfirmationModal>
      <KnowledgeBaseItemModal
        open={itemModalOpen}
        onClose={handleCloseItemModal}
        itemId={selectedItem?.id}
        prompts={prompts}
      />
      <MainHeader>
        <Title>Base de conhecimento</Title>
        <MainHeaderButtonsWrapper>
          <Button
            variant="contained"
            color="primary"
            onClick={handleOpenItemModal}
          >
            Adicionar informação
          </Button>
        </MainHeaderButtonsWrapper>
      </MainHeader>
      <Typography variant="body2" className={classes.helperText}>
        Cadastre aqui informações do seu negócio (preços, horários, políticas, produtos etc.)
        para que a IA atendente responda seus clientes com precisão, como se fosse uma
        funcionária que realmente conhece a empresa.
      </Typography>
      <Paper className={classes.mainPaper} variant="outlined">
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell align="left">Título</TableCell>
              <TableCell align="left">IA / fila</TableCell>
              <TableCell align="center">Ações</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            <>
              {items.map((item) => (
                <TableRow key={item.id}>
                  <TableCell align="left">{item.title}</TableCell>
                  <TableCell align="left">
                    <Chip size="small" label={promptName(item.promptId)} />
                  </TableCell>
                  <TableCell align="center">
                    <IconButton
                      size="small"
                      onClick={() => handleEditItem(item)}
                    >
                      <Edit />
                    </IconButton>

                    <IconButton
                      size="small"
                      onClick={() => {
                        setSelectedItem(item);
                        setConfirmModalOpen(true);
                      }}
                    >
                      <DeleteOutline />
                    </IconButton>
                  </TableCell>
                </TableRow>
              ))}
              {loading && <TableRowSkeleton columns={3} />}
            </>
          </TableBody>
        </Table>
      </Paper>
    </MainContainer>
  );
};

export default KnowledgeBase;
