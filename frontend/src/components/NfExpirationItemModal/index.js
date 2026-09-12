/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import React, { useState, useEffect, useContext } from "react";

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
import { FormControl } from "@material-ui/core";
import Autocomplete from "@material-ui/lab/Autocomplete";
import { isArray } from "lodash";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import { AuthContext } from "../../context/Auth/AuthContext";

const useStyles = makeStyles((theme) => ({
  root: {
    display: "flex",
    flexWrap: "wrap",
  },
  multFieldLine: {
    display: "flex",
    "& > *:not(:last-child)": {
      marginRight: theme.spacing(1),
    },
  },
  btnWrapper: {
    position: "relative",
  },
}));

const NfExpirationItemSchema = Yup.object().shape({
  description: Yup.string().min(3, "Descrição muito curta").required("Obrigatório"),
  contactId: Yup.number().required("Obrigatório"),
  expirationDate: Yup.string().required("Obrigatório"),
});

const initialContact = { id: "", name: "" };

const NfExpirationItemModal = ({ open, onClose, itemId, reload }) => {
  const classes = useStyles();
  const { user } = useContext(AuthContext);

  const initialState = {
    contactId: "",
    description: "",
    invoiceNumber: "",
    purchaseDate: "",
    expirationDate: "",
  };

  const [item, setItem] = useState(initialState);
  const [currentContact, setCurrentContact] = useState(initialContact);
  const [contacts, setContacts] = useState([initialContact]);

  useEffect(() => {
    if (!open) return;

    (async () => {
      try {
        const { data: contactList } = await api.get("/contacts/list", {
          params: { companyId: user.companyId },
        });
        const customList = contactList.map((c) => ({ id: c.id, name: c.name }));
        if (isArray(customList)) {
          setContacts([initialContact, ...customList]);
        }

        if (!itemId) return;

        const { data } = await api.get(`/nf-expiration-items/${itemId}`);
        setItem({
          contactId: data.contactId,
          description: data.description || "",
          invoiceNumber: data.invoiceNumber || "",
          purchaseDate: data.purchaseDate || "",
          expirationDate: data.expirationDate || "",
        });
        if (data.contact) {
          setCurrentContact(data.contact);
        }
      } catch (err) {
        toastError(err);
      }
    })();
  }, [itemId, open, user]);

  const handleClose = () => {
    onClose();
    setItem(initialState);
    setCurrentContact(initialContact);
  };

  const handleSave = async (values) => {
    try {
      if (itemId) {
        await api.put(`/nf-expiration-items/${itemId}`, values);
      } else {
        await api.post("/nf-expiration-items", values);
      }
      toast.success("Salvo com sucesso!");
      if (typeof reload === "function") reload();
    } catch (err) {
      toastError(err);
    }
    handleClose();
  };

  return (
    <div className={classes.root}>
      <Dialog open={open} onClose={handleClose} maxWidth="xs" fullWidth scroll="paper">
        <DialogTitle>
          {itemId ? "Editar item" : "Novo item de controle de validade"}
        </DialogTitle>
        <Formik
          initialValues={item}
          enableReinitialize
          validationSchema={NfExpirationItemSchema}
          onSubmit={(values, actions) => {
            setTimeout(() => {
              handleSave(values);
              actions.setSubmitting(false);
            }, 300);
          }}
        >
          {({ touched, errors, isSubmitting, setFieldValue }) => (
            <Form>
              <DialogContent dividers>
                <div className={classes.multFieldLine}>
                  <FormControl variant="outlined" fullWidth>
                    <Autocomplete
                      fullWidth
                      value={currentContact}
                      options={contacts}
                      onChange={(e, contact) => {
                        setFieldValue("contactId", contact ? contact.id : "");
                        setCurrentContact(contact || initialContact);
                      }}
                      getOptionLabel={(option) => option.name}
                      getOptionSelected={(option, value) => value.id === option.id}
                      renderInput={(params) => (
                        <TextField {...params} variant="outlined" label="Cliente" />
                      )}
                    />
                  </FormControl>
                </div>
                <br />
                <div className={classes.multFieldLine}>
                  <Field
                    as={TextField}
                    label="Descrição (ex: Nota fiscal 12345 - Produto X)"
                    name="description"
                    error={touched.description && Boolean(errors.description)}
                    helperText={touched.description && errors.description}
                    variant="outlined"
                    margin="dense"
                    fullWidth
                  />
                </div>
                <div className={classes.multFieldLine}>
                  <Field
                    as={TextField}
                    label="Número da nota fiscal (opcional)"
                    name="invoiceNumber"
                    variant="outlined"
                    margin="dense"
                    fullWidth
                  />
                </div>
                <div className={classes.multFieldLine}>
                  <Field
                    as={TextField}
                    label="Data da compra"
                    type="date"
                    name="purchaseDate"
                    InputLabelProps={{ shrink: true }}
                    variant="outlined"
                    margin="dense"
                    fullWidth
                  />
                  <Field
                    as={TextField}
                    label="Data de vencimento"
                    type="date"
                    name="expirationDate"
                    InputLabelProps={{ shrink: true }}
                    error={touched.expirationDate && Boolean(errors.expirationDate)}
                    helperText={touched.expirationDate && errors.expirationDate}
                    variant="outlined"
                    margin="dense"
                    fullWidth
                  />
                </div>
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
                  {itemId ? "Salvar" : "Adicionar"}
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

export default NfExpirationItemModal;
