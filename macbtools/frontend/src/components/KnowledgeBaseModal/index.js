/**
 * MacbTools - Plataforma de atendimento multicanal com IA
 * Copyright (c) 2026 MacbTools / Macb Services. Todos os direitos reservados.
 * Uso, copia ou redistribuicao nao autorizada deste codigo e proibida.
 */

import React, { useState, useEffect } from "react";

import * as Yup from "yup";
import { Formik, Form, Field } from "formik";
import { toast } from "react-toastify";

import { makeStyles } from "@material-ui/core/styles";
import { green } from "@material-ui/core/colors";
import Button from "@material-ui/core/Button";
import TextField from "@material-ui/core/TextField";
import Dialog from "@material-ui/core/Dialog";
import DialogActions from "@material-ui/core/DialogActions";
import DialogContent from "@material-ui/core/DialogContent";
import DialogTitle from "@material-ui/core/DialogTitle";
import CircularProgress from "@material-ui/core/CircularProgress";
import { FormControl, InputLabel, MenuItem, Select } from "@material-ui/core";

import api from "../../services/api";
import toastError from "../../errors/toastError";

const useStyles = makeStyles(theme => ({
    root: {
        display: "flex",
        flexWrap: "wrap",
    },
    btnWrapper: {
        position: "relative",
    },
    buttonProgress: {
        color: green[500],
        position: "absolute",
        top: "50%",
        left: "50%",
        marginTop: -12,
        marginLeft: -12,
    },
}));

const KnowledgeBaseSchema = Yup.object().shape({
    title: Yup.string().min(3, "Muito curto!").max(150, "Muito longo!").required("Obrigatório"),
    content: Yup.string().min(5, "Descreva a informação com mais detalhes").required("Obrigatório"),
    promptId: Yup.number().required("Selecione a IA/fila relacionada")
});

const KnowledgeBaseItemModal = ({ open, onClose, itemId, prompts }) => {
    const classes = useStyles();

    const initialState = {
        title: "",
        content: "",
        active: true,
        promptId: prompts?.[0]?.id || ""
    };

    const [item, setItem] = useState(initialState);

    useEffect(() => {
        const fetchItem = async () => {
            if (!itemId) {
                setItem(initialState);
                return;
            }
            try {
                const { data } = await api.get(`/knowledge-base/${itemId}`);
                setItem(prevState => ({ ...prevState, ...data }));
            } catch (err) {
                toastError(err);
            }
        };

        fetchItem();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [itemId, open]);

    const handleClose = () => {
        setItem(initialState);
        onClose();
    };

    const handleSaveItem = async values => {
        try {
            if (itemId) {
                await api.put(`/knowledge-base/${itemId}`, values);
            } else {
                await api.post("/knowledge-base", values);
            }
            toast.success("Informação salva na base de conhecimento!");
        } catch (err) {
            toastError(err);
        }
        handleClose();
    };

    return (
        <div className={classes.root}>
            <Dialog
                open={open}
                onClose={handleClose}
                maxWidth="sm"
                scroll="paper"
                fullWidth
            >
                <DialogTitle id="form-dialog-title">
                    {itemId ? "Editar informação" : "Adicionar informação à base de conhecimento"}
                </DialogTitle>
                <Formik
                    initialValues={item}
                    enableReinitialize={true}
                    validationSchema={KnowledgeBaseSchema}
                    onSubmit={(values, actions) => {
                        setTimeout(() => {
                            handleSaveItem(values);
                            actions.setSubmitting(false);
                        }, 400);
                    }}
                >
                    {({ touched, errors, isSubmitting, values, handleChange }) => (
                        <Form style={{ width: "100%" }}>
                            <DialogContent dividers>
                                <FormControl fullWidth margin="dense" variant="outlined">
                                    <InputLabel>IA / fila relacionada</InputLabel>
                                    <Field
                                        as={Select}
                                        name="promptId"
                                        labelWidth={150}
                                    >
                                        {prompts?.map(p => (
                                            <MenuItem key={p.id} value={p.id}>{p.name}</MenuItem>
                                        ))}
                                    </Field>
                                </FormControl>
                                <Field
                                    as={TextField}
                                    label="Título (ex: Horário de funcionamento, Preço do plano X)"
                                    name="title"
                                    error={touched.title && Boolean(errors.title)}
                                    helperText={touched.title && errors.title}
                                    variant="outlined"
                                    margin="dense"
                                    fullWidth
                                />
                                <Field
                                    as={TextField}
                                    label="Informação (o que a IA deve saber e responder ao cliente)"
                                    name="content"
                                    error={touched.content && Boolean(errors.content)}
                                    helperText={touched.content && errors.content}
                                    variant="outlined"
                                    margin="dense"
                                    fullWidth
                                    rows={6}
                                    multiline
                                />
                            </DialogContent>
                            <DialogActions>
                                <Button
                                    onClick={handleClose}
                                    color="secondary"
                                    disabled={isSubmitting}
                                    variant="outlined"
                                >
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
                                    {isSubmitting && (
                                        <CircularProgress size={24} className={classes.buttonProgress} />
                                    )}
                                </Button>
                            </DialogActions>
                        </Form>
                    )}
                </Formik>
            </Dialog>
        </div>
    );
};

export default KnowledgeBaseItemModal;
