/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import React, { useState, useEffect } from "react";

import { toast } from "react-toastify";

import { makeStyles } from "@material-ui/core/styles";
import Dialog from "@material-ui/core/Dialog";
import DialogActions from "@material-ui/core/DialogActions";
import DialogContent from "@material-ui/core/DialogContent";
import DialogTitle from "@material-ui/core/DialogTitle";
import Button from "@material-ui/core/Button";
import CircularProgress from "@material-ui/core/CircularProgress";
import List from "@material-ui/core/List";
import ListItem from "@material-ui/core/ListItem";
import ListItemText from "@material-ui/core/ListItemText";
import ListItemSecondaryAction from "@material-ui/core/ListItemSecondaryAction";
import Switch from "@material-ui/core/Switch";
import Divider from "@material-ui/core/Divider";

import api from "../../services/api";
import toastError from "../../errors/toastError";

const useStyles = makeStyles(theme => ({
  root: {
    display: "flex",
    flexWrap: "wrap"
  }
}));

const ModalFeatures = ({ open, onClose, companyId, companyName }) => {
  const classes = useStyles();
  const [loading, setLoading] = useState(false);
  const [features, setFeatures] = useState([]);

  useEffect(() => {
    if (!open || !companyId) return;

    (async () => {
      setLoading(true);
      try {
        const { data } = await api.get(`/companies/${companyId}/features`);
        setFeatures(data);
      } catch (err) {
        toastError(err);
      } finally {
        setLoading(false);
      }
    })();
  }, [open, companyId]);

  const handleToggle = async (featureKey, currentEnabled) => {
    const nextEnabled = !currentEnabled;

    // Atualiza a tela na hora, sem esperar a resposta do servidor.
    setFeatures(prev =>
      prev.map(f =>
        f.key === featureKey ? { ...f, enabled: nextEnabled } : f
      )
    );

    try {
      await api.put(`/companies/${companyId}/features`, {
        featureKey,
        enabled: nextEnabled
      });
      toast.success("Atualizado com sucesso!");
    } catch (err) {
      // Se der erro, desfaz a mudança visual.
      setFeatures(prev =>
        prev.map(f =>
          f.key === featureKey ? { ...f, enabled: currentEnabled } : f
        )
      );
      toastError(err);
    }
  };

  const handleClose = () => {
    onClose();
  };

  return (
    <div className={classes.root}>
      <Dialog open={open} onClose={handleClose} maxWidth="sm" fullWidth scroll="paper">
        <DialogTitle>
          Funcionalidades liberadas {companyName ? `— ${companyName}` : ""}
        </DialogTitle>
        <DialogContent dividers>
          {loading ? (
            <div style={{ display: "flex", justifyContent: "center", padding: 24 }}>
              <CircularProgress size={28} />
            </div>
          ) : (
            <List>
              {features.map((feature, index) => (
                <React.Fragment key={feature.key}>
                  <ListItem>
                    <ListItemText
                      primary={feature.label}
                      secondary={feature.description}
                    />
                    <ListItemSecondaryAction>
                      <Switch
                        edge="end"
                        checked={!!feature.enabled}
                        onChange={() =>
                          handleToggle(feature.key, feature.enabled)
                        }
                      />
                    </ListItemSecondaryAction>
                  </ListItem>
                  {index < features.length - 1 && <Divider component="li" />}
                </React.Fragment>
              ))}
              {!features.length && (
                <ListItem>
                  <ListItemText primary="Nenhuma funcionalidade cadastrada ainda." />
                </ListItem>
              )}
            </List>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={handleClose} color="primary">
            Fechar
          </Button>
        </DialogActions>
      </Dialog>
    </div>
  );
};

export default ModalFeatures;
