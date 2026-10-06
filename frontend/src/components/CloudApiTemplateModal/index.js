/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import React, { useState, useRef } from "react";
import * as Yup from "yup";
import { Formik, Form, Field } from "formik";
import { toast } from "react-toastify";

import { makeStyles } from "@material-ui/core/styles";
import Button from "@material-ui/core/Button";
import TextField from "@material-ui/core/TextField";
import Dialog from "@material-ui/core/Dialog";
import DialogActions from "@material-ui/core/DialogActions";
import DialogContent from "@material-ui/core/DialogContent";
import DialogTitle from "@material-ui/core/DialogTitle";
import CircularProgress from "@material-ui/core/CircularProgress";
import { FormControl, InputLabel, MenuItem, Select, Grid } from "@material-ui/core";
import AttachFileIcon from "@material-ui/icons/AttachFile";

import api from "../../services/api";
import toastError from "../../errors/toastError";

const useStyles = makeStyles((theme) => ({
  root: { display: "flex", flexWrap: "wrap" },
  btnWrapper: { position: "relative" },
}));

const TemplateSchema = Yup.object().shape({
  name: Yup.string()
    .matches(/^[a-z0-9_]+$/, "Use só letras minúsculas, números e underline (_)")
    .required("Obrigatório"),
  category: Yup.string().required("Obrigatório"),
  bodyText: Yup.string().min(1, "Obrigatório").required("Obrigatório"),
});

const initialState = {
  name: "",
  category: "MARKETING",
  language: "pt_BR",
  bodyText: "",
};

const CloudApiTemplateModal = ({ open, onClose, whatsappId, reload }) => {
  const classes = useStyles();
  const [headerImage, setHeaderImage] = useState(null);
  const fileInputRef = useRef(null);

  const handleClose = () => {
    setHeaderImage(null);
    onClose();
  };

  const handleSave = async (values, actions) => {
    try {
      const formData = new FormData();
      formData.append("name", values.name);
      formData.append("category", values.category);
      formData.append("language", values.language || "pt_BR");
      formData.append("bodyText", values.bodyText);
      if (headerImage) {
        formData.append("file", headerImage);
      }

      await api.post(`/whatsapp/${whatsappId}/cloudapi-templates`, formData);
      toast.success(
        "Modelo enviado pra análise da Meta! A aprovação pode levar minutos a dias - acompanhe pela tela de campanhas."
      );
      if (typeof reload === "function") reload();
      handleClose();
    } catch (err) {
      toastError(err);
      // toastError só registra no console; aqui o motivo da recusa precisa
      // aparecer na tela, senão o botão parece não fazer nada.
      toast.error(
        err.response?.data?.error || "Não foi possível enviar o modelo. Tente de novo.",
        { autoClose: 12000 }
      );
    }
    actions.setSubmitting(false);
  };

  return (
    <div className={classes.root}>
      <Dialog open={open} onClose={handleClose} maxWidth="sm" fullWidth scroll="paper">
        <DialogTitle>Criar modelo de mensagem (Meta)</DialogTitle>
        <Formik
          initialValues={initialState}
          enableReinitialize
          validationSchema={TemplateSchema}
          onSubmit={(values, actions) => {
            setTimeout(() => {
              handleSave(values, actions);
            }, 300);
          }}
        >
          {({ touched, errors, isSubmitting, values }) => (
            <Form>
              <DialogContent dividers>
                <div style={{ fontSize: 12, color: "#888", marginBottom: 12 }}>
                  O modelo precisa ser aprovado pela Meta antes de poder ser
                  usado em campanhas (pode levar de minutos a alguns dias). Se
                  anexar uma imagem, ela fica salva e é usada automaticamente
                  em toda campanha que usar esse modelo - sem precisar anexar
                  de novo.
                </div>
                <Field
                  as={TextField}
                  label="Nome do modelo (ex: promocao_setembro)"
                  name="name"
                  error={touched.name && Boolean(errors.name)}
                  helperText={touched.name && errors.name}
                  variant="outlined"
                  margin="dense"
                  fullWidth
                />
                <Grid spacing={2} container>
                  <Grid xs={12} md={6} item>
                    <FormControl variant="outlined" fullWidth margin="dense">
                      <InputLabel id="category-label">Categoria</InputLabel>
                      <Field
                        as={Select}
                        label="Categoria"
                        name="category"
                        labelId="category-label"
                      >
                        <MenuItem value="MARKETING">Marketing</MenuItem>
                        <MenuItem value="UTILITY">Utilidade</MenuItem>
                        <MenuItem value="AUTHENTICATION">Autenticação</MenuItem>
                      </Field>
                    </FormControl>
                  </Grid>
                  <Grid xs={12} md={6} item>
                    <Field
                      as={TextField}
                      label="Idioma"
                      name="language"
                      variant="outlined"
                      margin="dense"
                      fullWidth
                      placeholder="pt_BR"
                    />
                  </Grid>
                </Grid>
                <Field
                  as={TextField}
                  label="Texto da mensagem"
                  name="bodyText"
                  multiline
                  rows={5}
                  error={touched.bodyText && Boolean(errors.bodyText)}
                  helperText={touched.bodyText && errors.bodyText}
                  variant="outlined"
                  margin="dense"
                  fullWidth
                />
                <div style={{ display: "none" }}>
                  <input
                    type="file"
                    accept="image/*"
                    ref={fileInputRef}
                    onChange={(e) => setHeaderImage(e.target.files?.[0] || null)}
                  />
                </div>
                <Button
                  startIcon={<AttachFileIcon />}
                  variant="outlined"
                  onClick={() => fileInputRef.current.click()}
                  style={{ marginTop: 8 }}
                >
                  {headerImage ? headerImage.name : "Anexar imagem no cabeçalho (opcional)"}
                </Button>
              </DialogContent>
              <DialogActions>
                <Button onClick={handleClose} color="secondary" disabled={isSubmitting} variant="outlined">
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  color="primary"
                  disabled={isSubmitting}
                  variant="contained"
                  className={classes.btnWrapper}
                >
                  Enviar pra aprovação
                  {isSubmitting && <CircularProgress size={24} className={classes.buttonProgress} />}
                </Button>
              </DialogActions>
            </Form>
          )}
        </Formik>
      </Dialog>
    </div>
  );
};

export default CloudApiTemplateModal;
